package expo.modules.uvccamera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.widget.FrameLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import kotlin.math.max
import kotlin.math.min

/**
 * Native Android view hosting a TextureView for live UVC video rendering with
 * aspect-ratio scaling, rotation (0/90/180/270), and horizontal/vertical mirroring.
 */
class UvcCameraView(
  context: Context,
  appContext: AppContext
) : ExpoView(context, appContext), TextureView.SurfaceTextureListener {

  override val shouldUseAndroidLayout: Boolean = true

  private val container = FrameLayout(context).apply {
    setBackgroundColor(Color.BLACK)
  }

  private val textureView = TextureView(context)
  private var activeSurface: Surface? = null

  var controller: UvcCameraController? = null
    set(value) {
      field = value
      value?.attachView(this)
      activeSurface?.let { value?.attachSurface(it) }
    }

  var videoWidth: Int = 1280
    private set
  var videoHeight: Int = 720
    private set

  var rotationDegrees: Int = 0
    set(value) {
      val normalized = ((value % 360) + 360) % 360
      if (field != normalized) {
        field = normalized
        post { applyLayoutAndTransform() }
      }
    }

  var mirrorHorizontal: Boolean = false
    set(value) {
      if (field != value) {
        field = value
        post { applyLayoutAndTransform() }
      }
    }

  var mirrorVertical: Boolean = false
    set(value) {
      if (field != value) {
        field = value
        post { applyLayoutAndTransform() }
      }
    }

  var resizeMode: String = "contain"
    set(value) {
      if (field != value) {
        field = value
        post { applyLayoutAndTransform() }
      }
    }

  init {
    setBackgroundColor(Color.BLACK)
    container.addView(
      textureView,
      FrameLayout.LayoutParams(
        LayoutParams.MATCH_PARENT,
        LayoutParams.MATCH_PARENT,
        Gravity.CENTER
      )
    )
    addView(
      container,
      LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    )
    textureView.surfaceTextureListener = this
  }

  fun setVideoSize(width: Int, height: Int) {
    if (width <= 0 || height <= 0) return
    videoWidth = width
    videoHeight = height
    post { applyLayoutAndTransform() }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    post { applyLayoutAndTransform() }
  }

  override fun onSurfaceTextureAvailable(surfaceTexture: SurfaceTexture, width: Int, height: Int) {
    activeSurface?.release()
    val surface = Surface(surfaceTexture)
    activeSurface = surface
    controller?.attachSurface(surface)
    post { applyLayoutAndTransform() }
  }

  override fun onSurfaceTextureSizeChanged(surfaceTexture: SurfaceTexture, width: Int, height: Int) {
    post { applyLayoutAndTransform() }
  }

  override fun onSurfaceTextureDestroyed(surfaceTexture: SurfaceTexture): Boolean {
    controller?.detachSurface()
    activeSurface?.release()
    activeSurface = null
    return true
  }

  override fun onSurfaceTextureUpdated(surfaceTexture: SurfaceTexture) = Unit

  /**
   * Captures the live video frame at full native camera resolution and applies the current
   * rotation and mirror transform so the saved JPEG matches what the user sees.
   */
  fun captureBitmap(): Bitmap? {
    if (!textureView.isAvailable) return null
    val raw = textureView.getBitmap(videoWidth, videoHeight) ?: return null

    if (rotationDegrees == 0 && !mirrorHorizontal && !mirrorVertical) {
      return raw
    }

    val matrix = Matrix().apply {
      postTranslate(-raw.width / 2f, -raw.height / 2f)
      postScale(if (mirrorHorizontal) -1f else 1f, if (mirrorVertical) -1f else 1f)
      postRotate(rotationDegrees.toFloat())
    }
    return try {
      val transformed = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true)
      if (transformed !== raw) raw.recycle()
      transformed
    } catch (_: Exception) {
      raw
    }
  }

  fun cleanup() {
    controller?.detachSurface()
    activeSurface?.release()
    activeSurface = null
  }

  private fun applyLayoutAndTransform() {
    val viewW = width.toFloat()
    val viewH = height.toFloat()
    if (viewW <= 0f || viewH <= 0f || videoWidth <= 0 || videoHeight <= 0) return

    // Keep TextureView full-container and map the video frame with a clean TextureView Matrix
    val lp = textureView.layoutParams as FrameLayout.LayoutParams
    if (lp.width != width || lp.height != height) {
      lp.width = width
      lp.height = height
      textureView.layoutParams = lp
    }

    val isQuarterTurn = rotationDegrees == 90 || rotationDegrees == 270
    val effectiveVideoW = if (isQuarterTurn) videoHeight.toFloat() else videoWidth.toFloat()
    val effectiveVideoH = if (isQuarterTurn) videoWidth.toFloat() else videoHeight.toFloat()

    val scaleXRatio = viewW / effectiveVideoW
    val scaleYRatio = viewH / effectiveVideoH
    val targetScale = if (resizeMode == "cover") {
      max(scaleXRatio, scaleYRatio)
    } else {
      min(scaleXRatio, scaleYRatio)
    }

    // TextureView's default identity matrix stretches the buffer to (viewW, viewH).
    // Undo that stretch first, then apply mirror, rotation, and uniform aspect-fit scale.
    val renderedW = videoWidth * targetScale
    val renderedH = videoHeight * targetScale

    val matrix = Matrix().apply {
      postScale(renderedW / viewW, renderedH / viewH, viewW / 2f, viewH / 2f)
      postScale(
        if (mirrorHorizontal) -1f else 1f,
        if (mirrorVertical) -1f else 1f,
        viewW / 2f,
        viewH / 2f
      )
      postRotate(rotationDegrees.toFloat(), viewW / 2f, viewH / 2f)
    }
    textureView.setTransform(matrix)
  }
}
