package expo.modules.uvccamera

import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Log
import android.view.Surface
import androidx.core.content.ContextCompat
import com.serenegiant.usb.IFrameCallback
import com.serenegiant.usb.Size
import com.serenegiant.usb.USBMonitor
import com.serenegiant.usb.UVCCamera
import java.io.ByteArrayOutputStream
import java.lang.ref.WeakReference
import java.nio.ByteBuffer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

data class ResolutionOption(
  val width: Int,
  val height: Int,
  val frameFormat: Int,
  val formatLabel: String,
  val fps: Int
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "width" to width,
    "height" to height,
    "frameFormat" to frameFormat,
    "formatLabel" to formatLabel,
    "fps" to fps
  )
}

data class ControlState(
  val key: String,
  val label: String,
  val supported: Boolean,
  val value: Int
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "key" to key,
    "label" to label,
    "supported" to supported,
    "value" to value
  )
}

private data class ControlSpec(
  val key: String,
  val label: String,
  val flag: Int,
  val getter: (UVCCamera) -> Int,
  val setter: (UVCCamera, Int) -> Unit,
  val resetter: (UVCCamera) -> Unit
)

/**
 * Coordinates USB host monitoring, UVC camera streaming, resolution negotiation,
 * hardware UVC image controls, JPEG snapshots, and MP4 video recording.
 */
class UvcCameraController(
  private val context: Context,
  private val onStateChange: (Map<String, Any?>) -> Unit,
  private val onDeviceListChange: (List<Map<String, Any?>>) -> Unit,
  private val onRecordingProgress: (Long) -> Unit,
  private val onError: (String, String) -> Unit
) {
  companion object {
    private const val TAG = "UvcCameraController"

    private val CONTROL_SPECS = listOf(
      ControlSpec("brightness", "Brightness", UVCCamera.PU_BRIGHTNESS, { it.brightness }, { c, v -> c.brightness = v }, { it.resetBrightness() }),
      ControlSpec("contrast", "Contrast", UVCCamera.PU_CONTRAST, { it.contrast }, { c, v -> c.contrast = v }, { it.resetContrast() }),
      ControlSpec("saturation", "Saturation", UVCCamera.PU_SATURATION, { it.saturation }, { c, v -> c.saturation = v }, { it.resetSaturation() }),
      ControlSpec("sharpness", "Sharpness", UVCCamera.PU_SHARPNESS, { it.sharpness }, { c, v -> c.sharpness = v }, { it.resetSharpness() }),
      ControlSpec("hue", "Hue", UVCCamera.PU_HUE, { it.hue }, { c, v -> c.hue = v }, { it.resetHue() }),
      ControlSpec("gamma", "Gamma", UVCCamera.PU_GAMMA, { it.gamma }, { c, v -> c.gamma = v }, { it.resetGamma() }),
      ControlSpec("gain", "Gain", UVCCamera.PU_GAIN, { it.gain }, { c, v -> c.gain = v }, { it.resetGain() }),
      ControlSpec("whiteBalance", "White Balance", UVCCamera.PU_WB_TEMP, { it.whiteBlance }, { c, v -> c.whiteBlance = v }, { it.resetWhiteBlance() }),
      ControlSpec("focus", "Focus", UVCCamera.CTRL_FOCUS_ABS, { it.focus }, { c, v -> c.focus = v }, { it.resetFocus() }),
      ControlSpec("zoom", "Zoom", UVCCamera.CTRL_ZOOM_ABS, { it.zoom }, { c, v -> c.zoom = v }, { it.resetZoom() })
    )
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val executor = Executors.newSingleThreadExecutor()
  private val usbManager = context.getSystemService(Context.USB_SERVICE) as UsbManager
  private val cameraLock = Any()

  private var viewRef: WeakReference<UvcCameraView> = WeakReference(null)
  private var currentSurface: Surface? = null

  private var uvcCamera: UVCCamera? = null
  private var activeDevice: UsbDevice? = null
  private var connectionState: String = "disconnected" // disconnected | requesting_permission | connecting | connected | error
  private var statusMessage: String? = null
  private var autoConnectEnabled: Boolean = true

  private var currentWidth: Int = 1280
  private var currentHeight: Int = 720
  private var currentFrameFormat: Int = UVCCamera.FRAME_FORMAT_MJPEG
  private var supportedResolutions: List<ResolutionOption> = emptyList()

  @Volatile
  private var activeRecorder: UvcVideoRecorder? = null
  @Volatile
  private var isRecording: Boolean = false

  private val frameCallback = IFrameCallback { frame: ByteBuffer ->
    activeRecorder?.onFrame(frame)
  }

  private val deviceConnectListener = object : USBMonitor.OnDeviceConnectListener {
    override fun onAttach(device: UsbDevice) {
      Log.d(TAG, "USB device attached: ${device.deviceName}")
      if (!isUvcDevice(device)) return
      emitDeviceList()
      if (autoConnectEnabled && uvcCamera == null && hasCameraPermission()) {
        connectionState = "requesting_permission"
        statusMessage = "Requesting USB permission..."
        emitState()
        mainHandler.post { usbMonitor.requestPermission(device) }
      }
    }

    override fun onDettach(device: UsbDevice) {
      Log.d(TAG, "USB device detached: ${device.deviceName}")
      if (activeDevice?.deviceId == device.deviceId) {
        executor.execute { closeCameraInternal(resetStatus = true) }
      }
      emitDeviceList()
    }

    override fun onConnect(
      device: UsbDevice,
      ctrlBlock: USBMonitor.UsbControlBlock,
      createNew: Boolean
    ) {
      Log.d(TAG, "USB device connected: ${device.deviceName}, createNew=$createNew")
      if (!isUvcDevice(device)) return
      executor.execute { openCameraInternal(device, ctrlBlock) }
    }

    override fun onDisconnect(device: UsbDevice, ctrlBlock: USBMonitor.UsbControlBlock) {
      Log.d(TAG, "USB device disconnected: ${device.deviceName}")
      if (activeDevice?.deviceId == device.deviceId) {
        executor.execute { closeCameraInternal(resetStatus = true) }
      }
      emitDeviceList()
    }

    override fun onCancel(device: UsbDevice) {
      Log.w(TAG, "USB permission cancelled for ${device.deviceName}")
      connectionState = "disconnected"
      statusMessage = "USB permission was denied"
      emitState()
      onError("PERMISSION_DENIED", "USB permission denied for ${device.productName ?: device.deviceName}")
    }
  }

  private val usbMonitor: USBMonitor = USBMonitor(context.applicationContext, deviceConnectListener)

  init {
    registerMonitor()
  }

  fun registerMonitor() {
    try {
      if (!usbMonitor.isRegistered) {
        usbMonitor.register()
      }
    } catch (e: Exception) {
      Log.e(TAG, "Failed to register USBMonitor", e)
    }
  }

  fun isUsbHostSupported(): Boolean {
    return context.packageManager.hasSystemFeature(PackageManager.FEATURE_USB_HOST)
  }

  fun setAutoConnect(enabled: Boolean) {
    autoConnectEnabled = enabled
    if (enabled && uvcCamera == null) {
      scanAndConnect(null)
    }
  }

  fun attachView(view: UvcCameraView) {
    viewRef = WeakReference(view)
    if (currentWidth > 0 && currentHeight > 0) {
      view.setVideoSize(currentWidth, currentHeight)
    }
  }

  fun attachSurface(surface: Surface) {
    synchronized(cameraLock) {
      currentSurface = surface
      val cam = uvcCamera ?: return
      try {
        cam.setPreviewDisplay(surface)
        cam.startPreview()
      } catch (e: Exception) {
        Log.e(TAG, "Error attaching preview surface", e)
      }
    }
  }

  fun detachSurface() {
    synchronized(cameraLock) {
      currentSurface = null
      try {
        uvcCamera?.stopPreview()
      } catch (_: Exception) {
      }
    }
  }

  fun getConnectedDevices(): List<Map<String, Any?>> {
    return getUvcDevices().map { device ->
      mapOf(
        "deviceId" to device.deviceId,
        "deviceName" to device.deviceName,
        "productName" to (device.productName ?: "USB Camera"),
        "manufacturerName" to device.manufacturerName,
        "vendorId" to device.vendorId,
        "productId" to device.productId,
        "hasPermission" to usbManager.hasPermission(device),
        "isConnected" to (activeDevice?.deviceId == device.deviceId && uvcCamera != null)
      )
    }
  }

  fun scanAndConnect(deviceId: Int?): Boolean {
    registerMonitor()
    val devices = getUvcDevices()
    emitDeviceList()

    if (devices.isEmpty()) {
      if (uvcCamera == null) {
        connectionState = "disconnected"
        statusMessage = "No USB UVC camera detected"
        emitState()
      }
      return false
    }

    if (!hasCameraPermission()) {
      connectionState = "disconnected"
      statusMessage = "Camera permission required to access USB video devices"
      emitState()
      return false
    }

    val target = if (deviceId != null) {
      devices.firstOrNull { it.deviceId == deviceId }
    } else {
      devices.firstOrNull()
    } ?: return false

    if (activeDevice?.deviceId == target.deviceId && uvcCamera != null) {
      return true
    }

    connectionState = "requesting_permission"
    statusMessage = "Connecting to ${target.productName ?: "USB Camera"}..."
    emitState()
    mainHandler.post { usbMonitor.requestPermission(target) }
    return true
  }

  fun disconnect() {
    executor.execute { closeCameraInternal(resetStatus = true) }
  }

  fun setResolution(width: Int, height: Int, frameFormat: Int): Map<String, Any?> {
    if (isRecording) {
      throw IllegalStateException("Stop video recording before changing resolution")
    }
    synchronized(cameraLock) {
      val cam = uvcCamera ?: throw IllegalStateException("Camera is not connected")
      cam.stopPreview()
      cam.setPreviewSize(width, height, frameFormat)
      currentWidth = width
      currentHeight = height
      currentFrameFormat = frameFormat
      viewRef.get()?.setVideoSize(width, height)
      currentSurface?.let { surface ->
        cam.setPreviewDisplay(surface)
        cam.startPreview()
        cam.setFrameCallback(frameCallback, UVCCamera.PIXEL_FORMAT_NV21)
      }
    }
    emitState()
    return getStateMap()
  }

  fun setControl(controlKey: String, value: Int): Map<String, Any?> {
    val spec = CONTROL_SPECS.firstOrNull { it.key == controlKey }
      ?: throw IllegalArgumentException("Unknown control: $controlKey")
    val clamped = value.coerceIn(0, 100)
    synchronized(cameraLock) {
      val cam = uvcCamera ?: throw IllegalStateException("Camera is not connected")
      if (!cam.checkSupportFlag(spec.flag.toLong())) {
        throw IllegalStateException("${spec.label} is not supported by this camera")
      }
      spec.setter(cam, clamped)
    }
    emitState()
    return getStateMap()
  }

  fun setAutoFocus(enabled: Boolean): Boolean {
    synchronized(cameraLock) {
      val cam = uvcCamera ?: throw IllegalStateException("Camera is not connected")
      if (!cam.checkSupportFlag(UVCCamera.CTRL_FOCUS_AUTO.toLong())) {
        throw IllegalStateException("Auto-focus is not supported by this camera")
      }
      cam.autoFocus = enabled
    }
    emitState()
    return enabled
  }

  fun resetControls(): Map<String, Any?> {
    synchronized(cameraLock) {
      val cam = uvcCamera ?: throw IllegalStateException("Camera is not connected")
      for (spec in CONTROL_SPECS) {
        if (cam.checkSupportFlag(spec.flag.toLong())) {
          try {
            spec.resetter(cam)
          } catch (_: Exception) {
          }
        }
      }
    }
    emitState()
    return getStateMap()
  }

  fun takePhoto(): Map<String, Any?> {
    val view = viewRef.get() ?: throw IllegalStateException("Camera preview is not ready")
    if (uvcCamera == null) throw IllegalStateException("Camera is not connected")

    var bitmap: Bitmap? = null
    val latch = CountDownLatch(1)
    mainHandler.post {
      try {
        bitmap = view.captureBitmap()
      } finally {
        latch.countDown()
      }
    }
    latch.await(2, TimeUnit.SECONDS)

    val captured = bitmap ?: throw IllegalStateException("Failed to capture frame from preview")
    return try {
      val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss_SSS", Locale.US).format(Date())
      val fileName = "ENDOSCOPE_$timestamp.jpg"
      val uri = saveBitmapToMediaStore(captured, fileName)
      mapOf(
        "uri" to uri,
        "fileName" to fileName,
        "width" to captured.width,
        "height" to captured.height
      )
    } finally {
      if (!captured.isRecycled) captured.recycle()
    }
  }

  fun startRecording(): Boolean {
    if (isRecording) return true
    if (uvcCamera == null) throw IllegalStateException("Camera is not connected")

    val view = viewRef.get()
    val recorder = UvcVideoRecorder(
      context = context,
      width = currentWidth,
      height = currentHeight,
      fps = 30,
      orientationHint = view?.rotationDegrees ?: 0,
      mirrorHorizontal = view?.mirrorHorizontal ?: false,
      mirrorVertical = view?.mirrorVertical ?: false,
      onProgress = { durationMs -> onRecordingProgress(durationMs) },
      onError = { message -> onError("RECORDING_ERROR", message) }
    )

    if (!recorder.start()) {
      return false
    }

    activeRecorder = recorder
    isRecording = true
    synchronized(cameraLock) {
      uvcCamera?.setFrameCallback(frameCallback, UVCCamera.PIXEL_FORMAT_NV21)
    }
    emitState()
    return true
  }

  fun stopRecording(): Map<String, Any?>? {
    val recorder = activeRecorder ?: return null
    isRecording = false
    activeRecorder = null
    val result = recorder.stop()
    emitState()
    return result?.let {
      mapOf(
        "uri" to it.uri,
        "fileName" to it.fileName,
        "width" to it.width,
        "height" to it.height,
        "durationMs" to it.durationMs
      )
    }
  }

  fun getStateMap(): Map<String, Any?> {
    val controls = mutableListOf<Map<String, Any?>>()
    var autoFocusSupported = false
    var autoFocusEnabled = false

    synchronized(cameraLock) {
      val cam = uvcCamera
      if (cam != null) {
        for (spec in CONTROL_SPECS) {
          val supported = try {
            cam.checkSupportFlag(spec.flag.toLong())
          } catch (_: Exception) {
            false
          }
          val currentVal = if (supported) {
            try {
              spec.getter(cam).coerceIn(0, 100)
            } catch (_: Exception) {
              50
            }
          } else {
            0
          }
          controls.add(ControlState(spec.key, spec.label, supported, currentVal).toMap())
        }
        autoFocusSupported = try {
          cam.checkSupportFlag(UVCCamera.CTRL_FOCUS_AUTO.toLong())
        } catch (_: Exception) {
          false
        }
        if (autoFocusSupported) {
          autoFocusEnabled = try {
            cam.autoFocus
          } catch (_: Exception) {
            false
          }
        }
      }
    }

    return mapOf(
      "connectionState" to connectionState,
      "statusMessage" to statusMessage,
      "isConnected" to (uvcCamera != null),
      "isRecording" to isRecording,
      "deviceName" to activeDevice?.deviceName,
      "productName" to (activeDevice?.productName ?: activeDevice?.deviceName),
      "deviceId" to activeDevice?.deviceId,
      "width" to currentWidth,
      "height" to currentHeight,
      "frameFormat" to currentFrameFormat,
      "supportedResolutions" to supportedResolutions.map { it.toMap() },
      "controls" to controls,
      "autoFocusSupported" to autoFocusSupported,
      "autoFocusEnabled" to autoFocusEnabled
    )
  }

  fun destroy() {
    stopRecording()
    executor.execute { closeCameraInternal(resetStatus = false) }
    try {
      if (usbMonitor.isRegistered) usbMonitor.unregister()
      usbMonitor.destroy()
    } catch (_: Exception) {
    }
    executor.shutdown()
  }

  private fun openCameraInternal(device: UsbDevice, ctrlBlock: USBMonitor.UsbControlBlock) {
    synchronized(cameraLock) {
      closeCameraInternal(resetStatus = false)
      connectionState = "connecting"
      statusMessage = "Opening ${device.productName ?: "USB Camera"}..."
      emitState()

      try {
        val cam = UVCCamera()
        cam.open(ctrlBlock)

        val options = parseSupportedResolutions(cam)
        supportedResolutions = options
        val chosen = pickBestResolution(options)

        try {
          cam.setPreviewSize(chosen.width, chosen.height, chosen.frameFormat)
          currentWidth = chosen.width
          currentHeight = chosen.height
          currentFrameFormat = chosen.frameFormat
        } catch (e: Exception) {
          Log.w(TAG, "Preferred size ${chosen.width}x${chosen.height} failed, trying fallback", e)
          var opened = false
          for (fallback in options) {
            try {
              cam.setPreviewSize(fallback.width, fallback.height, fallback.frameFormat)
              currentWidth = fallback.width
              currentHeight = fallback.height
              currentFrameFormat = fallback.frameFormat
              opened = true
              break
            } catch (_: Exception) {
            }
          }
          if (!opened) {
            cam.setPreviewSize(
              UVCCamera.DEFAULT_PREVIEW_WIDTH,
              UVCCamera.DEFAULT_PREVIEW_HEIGHT,
              UVCCamera.FRAME_FORMAT_YUYV
            )
            currentWidth = UVCCamera.DEFAULT_PREVIEW_WIDTH
            currentHeight = UVCCamera.DEFAULT_PREVIEW_HEIGHT
            currentFrameFormat = UVCCamera.FRAME_FORMAT_YUYV
          }
        }

        uvcCamera = cam
        activeDevice = device
        viewRef.get()?.setVideoSize(currentWidth, currentHeight)

        currentSurface?.let { surface ->
          cam.setPreviewDisplay(surface)
          cam.startPreview()
          cam.setFrameCallback(frameCallback, UVCCamera.PIXEL_FORMAT_NV21)
        }

        connectionState = "connected"
        statusMessage = "Connected to ${device.productName ?: "USB Camera"}"
        emitState()
        emitDeviceList()
      } catch (e: Exception) {
        Log.e(TAG, "Failed to open UVC camera", e)
        closeCameraInternal(resetStatus = false)
        connectionState = "error"
        statusMessage = e.message ?: "Failed to open USB camera"
        emitState()
        onError("CAMERA_OPEN_FAILED", statusMessage ?: "Failed to open USB camera")
      }
    }
  }

  private fun closeCameraInternal(resetStatus: Boolean) {
    if (isRecording) {
      try {
        stopRecording()
      } catch (_: Exception) {
      }
    }
    synchronized(cameraLock) {
      val cam = uvcCamera
      uvcCamera = null
      activeDevice = null
      supportedResolutions = emptyList()
      if (cam != null) {
        try {
          cam.setFrameCallback(null, 0)
        } catch (_: Exception) {
        }
        try {
          cam.stopPreview()
        } catch (_: Exception) {
        }
        try {
          cam.close()
        } catch (_: Exception) {
        }
        try {
          cam.destroy()
        } catch (_: Exception) {
        }
      }
    }
    if (resetStatus) {
      connectionState = "disconnected"
      statusMessage = "USB camera disconnected"
      emitState()
    }
  }

  private fun parseSupportedResolutions(cam: UVCCamera): List<ResolutionOption> {
    val rawJson = cam.supportedSize ?: return emptyList()
    val results = mutableListOf<ResolutionOption>()

    fun collect(formatTypeCode: Int, frameFormat: Int, label: String) {
      val sizes: List<Size> = try {
        UVCCamera.getSupportedSize(formatTypeCode, rawJson)
      } catch (_: Exception) {
        emptyList()
      }
      for (s in sizes) {
        val maxFps = s.fps?.maxOrNull()?.toInt() ?: 30
        results.add(
          ResolutionOption(
            width = s.width,
            height = s.height,
            frameFormat = frameFormat,
            formatLabel = label,
            fps = maxFps
          )
        )
      }
    }

    // UVC descriptor format codes in libuvc: 6 = VS_FORMAT_MJPEG, 4 = VS_FORMAT_UNCOMPRESSED (YUYV)
    collect(6, UVCCamera.FRAME_FORMAT_MJPEG, "MJPEG")
    collect(4, UVCCamera.FRAME_FORMAT_YUYV, "YUYV")

    return results
      .distinctBy { Triple(it.width, it.height, it.frameFormat) }
      .sortedWith(
        compareByDescending<ResolutionOption> { it.frameFormat == UVCCamera.FRAME_FORMAT_MJPEG }
          .thenByDescending { it.width * it.height }
      )
  }

  private fun pickBestResolution(options: List<ResolutionOption>): ResolutionOption {
    if (options.isEmpty()) {
      return ResolutionOption(1280, 720, UVCCamera.FRAME_FORMAT_MJPEG, "MJPEG", 30)
    }
    // Prefer 1280x720 MJPEG for smooth latency/quality balance, then 640x480 MJPEG, then best available
    return options.firstOrNull { it.frameFormat == UVCCamera.FRAME_FORMAT_MJPEG && it.width == 1280 && it.height == 720 }
      ?: options.firstOrNull { it.frameFormat == UVCCamera.FRAME_FORMAT_MJPEG && it.width == 640 && it.height == 480 }
      ?: options.firstOrNull { it.frameFormat == UVCCamera.FRAME_FORMAT_MJPEG }
      ?: options.first()
  }

  private fun saveBitmapToMediaStore(bitmap: Bitmap, fileName: String): String {
    val bytes = ByteArrayOutputStream().use { out ->
      bitmap.compress(Bitmap.CompressFormat.JPEG, 95, out)
      out.toByteArray()
    }

    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
      put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/EndoscopeCamera")
        put(MediaStore.Images.Media.IS_PENDING, 1)
      }
    }

    val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
      ?: throw IllegalStateException("Failed to create MediaStore image entry")

    resolver.openOutputStream(uri)?.use { out ->
      out.write(bytes)
    } ?: throw IllegalStateException("Failed to write image to MediaStore")

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      values.clear()
      values.put(MediaStore.Images.Media.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
    }

    return uri.toString()
  }

  private fun getUvcDevices(): List<UsbDevice> {
    return usbManager.deviceList.values.filter { isUvcDevice(it) }
  }

  private fun isUvcDevice(device: UsbDevice): Boolean {
    if (device.deviceClass == UsbConstants.USB_CLASS_VIDEO) return true
    if (device.deviceClass == UsbConstants.USB_CLASS_MISC && device.deviceSubclass == 2) {
      for (i in 0 until device.interfaceCount) {
        if (device.getInterface(i).interfaceClass == UsbConstants.USB_CLASS_VIDEO) return true
      }
    }
    for (i in 0 until device.interfaceCount) {
      if (device.getInterface(i).interfaceClass == UsbConstants.USB_CLASS_VIDEO) return true
    }
    return false
  }

  private fun hasCameraPermission(): Boolean {
    return ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.CAMERA
    ) == PackageManager.PERMISSION_GRANTED
  }

  private fun emitState() {
    val state = getStateMap()
    mainHandler.post { onStateChange(state) }
  }

  private fun emitDeviceList() {
    val list = getConnectedDevices()
    mainHandler.post { onDeviceListChange(list) }
  }
}
