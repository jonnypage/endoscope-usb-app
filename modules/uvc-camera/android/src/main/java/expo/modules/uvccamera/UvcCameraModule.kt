package expo.modules.uvccamera

import android.content.Intent
import android.hardware.usb.UsbManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UvcCameraModule : Module() {
  private var controller: UvcCameraController? = null

  private fun getOrCreateController(): UvcCameraController {
    val existing = controller
    if (existing != null) return existing

    val context = appContext.reactContext
      ?: throw IllegalStateException("React context is not available")

    val created = UvcCameraController(
      context = context,
      onStateChange = { state -> sendEvent("onCameraStateChange", state) },
      onDeviceListChange = { devices ->
        sendEvent("onDeviceListChange", mapOf("devices" to devices))
      },
      onRecordingProgress = { durationMs ->
        sendEvent("onRecordingProgress", mapOf("durationMs" to durationMs))
      },
      onError = { code, message ->
        sendEvent("onError", mapOf("code" to code, "message" to message))
      }
    )
    controller = created
    return created
  }

  override fun definition() = ModuleDefinition {
    Name("UvcCamera")

    Events(
      "onCameraStateChange",
      "onDeviceListChange",
      "onRecordingProgress",
      "onError"
    )

    OnCreate {
      try {
        getOrCreateController()
      } catch (_: Exception) {
      }
    }

    OnActivityEntersForeground {
      controller?.registerMonitor()
    }

    OnNewIntent { intent: Intent ->
      if (intent.action == UsbManager.ACTION_USB_DEVICE_ATTACHED) {
        controller?.scanAndConnect(null)
      }
    }

    OnDestroy {
      controller?.destroy()
      controller = null
    }

    AsyncFunction("isUsbHostSupported") {
      getOrCreateController().isUsbHostSupported()
    }

    AsyncFunction("getConnectedDevices") {
      getOrCreateController().getConnectedDevices()
    }

    AsyncFunction("getState") {
      getOrCreateController().getStateMap()
    }

    AsyncFunction("connect") { deviceId: Int? ->
      getOrCreateController().scanAndConnect(deviceId)
    }

    AsyncFunction("disconnect") {
      getOrCreateController().disconnect()
    }

    AsyncFunction("setResolution") { width: Int, height: Int, frameFormat: Int ->
      getOrCreateController().setResolution(width, height, frameFormat)
    }

    AsyncFunction("setControl") { controlKey: String, value: Int ->
      getOrCreateController().setControl(controlKey, value)
    }

    AsyncFunction("setAutoFocus") { enabled: Boolean ->
      getOrCreateController().setAutoFocus(enabled)
    }

    AsyncFunction("resetControls") {
      getOrCreateController().resetControls()
    }

    AsyncFunction("takePhoto") {
      getOrCreateController().takePhoto()
    }

    AsyncFunction("startRecording") {
      getOrCreateController().startRecording()
    }

    AsyncFunction("stopRecording") {
      getOrCreateController().stopRecording()
    }

    View(UvcCameraView::class) {
      Prop("autoConnect") { view: UvcCameraView, enabled: Boolean ->
        val ctrl = getOrCreateController()
        view.controller = ctrl
        ctrl.setAutoConnect(enabled)
      }

      Prop("rotation") { view: UvcCameraView, degrees: Int ->
        view.rotationDegrees = degrees
      }

      Prop("mirrorHorizontal") { view: UvcCameraView, mirrored: Boolean ->
        view.mirrorHorizontal = mirrored
      }

      Prop("mirrorVertical") { view: UvcCameraView, mirrored: Boolean ->
        view.mirrorVertical = mirrored
      }

      Prop("resizeMode") { view: UvcCameraView, mode: String ->
        view.resizeMode = mode
      }

      OnViewDidUpdateProps { view: UvcCameraView ->
        if (view.controller == null) {
          view.controller = getOrCreateController()
        }
      }

      OnViewDestroys { view: UvcCameraView ->
        view.cleanup()
      }
    }
  }
}
