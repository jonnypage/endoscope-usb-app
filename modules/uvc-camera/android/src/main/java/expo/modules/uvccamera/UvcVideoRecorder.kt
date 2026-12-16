package expo.modules.uvccamera

import android.content.ContentValues
import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.HandlerThread
import android.provider.MediaStore
import android.util.Log
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

data class RecordedVideoResult(
  val uri: String,
  val fileName: String,
  val width: Int,
  val height: Int,
  val durationMs: Long
)

/**
 * Encodes NV21 frames from UVCCamera into an H.264 MP4 file using MediaCodec + MediaMuxer,
 * then publishes the finished clip to Android MediaStore (Movies/EndoscopeCamera).
 */
class UvcVideoRecorder(
  private val context: Context,
  private val width: Int,
  private val height: Int,
  private val fps: Int = 30,
  private val orientationHint: Int = 0,
  private val mirrorHorizontal: Boolean = false,
  private val mirrorVertical: Boolean = false,
  private val onProgress: ((Long) -> Unit)? = null,
  private val onError: ((String) -> Unit)? = null
) {
  companion object {
    private const val TAG = "UvcVideoRecorder"
    private const val MIME_TYPE = MediaFormat.MIMETYPE_VIDEO_AVC
    private const val TIMEOUT_US = 10_000L
  }

  private val expectedNv21Size = width * height * 3 / 2
  private val yPlaneSize = width * height

  private var mediaCodec: MediaCodec? = null
  private var mediaMuxer: MediaMuxer? = null
  private var trackIndex: Int = -1
  private var muxerStarted = false
  private var useSemiPlanar = true // true = NV12, false = I420

  private var tempFile: File? = null
  private var outputFileName: String = ""

  private var handlerThread: HandlerThread? = null
  private var handler: Handler? = null

  private val isRecording = AtomicBoolean(false)
  private val isStopping = AtomicBoolean(false)
  private var startTimeNs: Long = 0L
  private var lastProgressMs: Long = 0L

  // Small reusable buffer pool to avoid GC churn on frame callback thread
  private val bufferPool = ArrayBlockingQueue<ByteArray>(4)
  private var scratchConvertBuffer = ByteArray(expectedNv21Size)

  fun start(): Boolean {
    if (isRecording.get()) return false

    return try {
      val codecInfo = selectAvcCodec()
        ?: throw IllegalStateException("No H.264 video encoder found on device")
      val colorFormat = selectColorFormat(codecInfo)
        ?: throw IllegalStateException("No supported YUV420 color format found on H.264 encoder")

      useSemiPlanar =
        colorFormat == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar ||
          colorFormat == MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible

      val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
      outputFileName = "ENDOSCOPE_$timestamp.mp4"
      tempFile = File(context.cacheDir, outputFileName)

      val bitrate = (width * height * 4).coerceIn(1_500_000, 10_000_000)
      val format = MediaFormat.createVideoFormat(MIME_TYPE, width, height).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, colorFormat)
        setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
        setInteger(MediaFormat.KEY_FRAME_RATE, fps)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
      }

      mediaCodec = MediaCodec.createByCodecName(codecInfo.name).apply {
        configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        start()
      }

      mediaMuxer = MediaMuxer(
        tempFile!!.absolutePath,
        MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4
      ).apply {
        setOrientationHint(((orientationHint % 360) + 360) % 360)
      }

      repeat(3) { bufferPool.offer(ByteArray(expectedNv21Size)) }

      handlerThread = HandlerThread("UvcVideoEncoder").apply { start() }
      handler = Handler(handlerThread!!.looper)

      startTimeNs = System.nanoTime()
      lastProgressMs = 0L
      trackIndex = -1
      muxerStarted = false
      isStopping.set(false)
      isRecording.set(true)
      true
    } catch (e: Exception) {
      Log.e(TAG, "Failed to start video recorder", e)
      releaseResources()
      tempFile?.delete()
      onError?.invoke(e.message ?: "Failed to start video recording")
      false
    }
  }

  /**
   * Called on the native UVC frame callback thread. Copies the NV21 frame into a pooled buffer
   * and dispatches encoding asynchronously so USB streaming never stalls.
   */
  fun onFrame(frame: ByteBuffer) {
    if (!isRecording.get() || isStopping.get()) return
    if (frame.remaining() < expectedNv21Size) return

    val copy = bufferPool.poll() ?: return // Drop frame gracefully if encoder falls behind
    val pos = frame.position()
    frame.get(copy, 0, expectedNv21Size)
    frame.position(pos)

    val ptsUs = (System.nanoTime() - startTimeNs) / 1_000L
    handler?.post {
      try {
        if (isRecording.get() && !isStopping.get()) {
          encodeFrame(copy, ptsUs)
          val elapsedMs = ptsUs / 1_000L
          if (elapsedMs - lastProgressMs >= 250L) {
            lastProgressMs = elapsedMs
            onProgress?.invoke(elapsedMs)
          }
        }
      } catch (e: Exception) {
        Log.e(TAG, "Error encoding frame", e)
      } finally {
        bufferPool.offer(copy)
      }
    }
  }

  fun stop(): RecordedVideoResult? {
    if (!isRecording.getAndSet(false)) return null
    isStopping.set(true)

    val durationMs = (System.nanoTime() - startTimeNs) / 1_000_000L
    val latch = CountDownLatch(1)

    handler?.post {
      try {
        signalEndOfStream()
        drainEncoder(endOfStream = true)
      } catch (e: Exception) {
        Log.e(TAG, "Error finalizing video stream", e)
      } finally {
        latch.countDown()
      }
    } ?: latch.countDown()

    latch.await(3, TimeUnit.SECONDS)
    releaseResources()

    val file = tempFile ?: return null
    if (!file.exists() || file.length() == 0L) {
      file.delete()
      return null
    }

    return try {
      val uri = saveVideoToMediaStore(file, outputFileName)
      file.delete()
      RecordedVideoResult(
        uri = uri.toString(),
        fileName = outputFileName,
        width = width,
        height = height,
        durationMs = durationMs
      )
    } catch (e: Exception) {
      Log.e(TAG, "Failed to save video to MediaStore", e)
      onError?.invoke(e.message ?: "Failed to save recorded video")
      null
    }
  }

  private fun encodeFrame(nv21: ByteArray, ptsUs: Long) {
    val codec = mediaCodec ?: return
    val inputIndex = codec.dequeueInputBuffer(TIMEOUT_US)
    if (inputIndex < 0) return

    val inputBuffer = codec.getInputBuffer(inputIndex) ?: return
    inputBuffer.clear()

    val converted = convertNv21(nv21)
    val bytesToWrite = minOf(converted.size, inputBuffer.remaining())
    inputBuffer.put(converted, 0, bytesToWrite)
    codec.queueInputBuffer(inputIndex, 0, bytesToWrite, ptsUs, 0)

    drainEncoder(endOfStream = false)
  }

  private fun signalEndOfStream() {
    val codec = mediaCodec ?: return
    val inputIndex = codec.dequeueInputBuffer(TIMEOUT_US)
    if (inputIndex >= 0) {
      val ptsUs = (System.nanoTime() - startTimeNs) / 1_000L
      codec.queueInputBuffer(inputIndex, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
    }
  }

  private fun drainEncoder(endOfStream: Boolean) {
    val codec = mediaCodec ?: return
    val muxer = mediaMuxer ?: return
    val bufferInfo = MediaCodec.BufferInfo()

    while (true) {
      val outputIndex = codec.dequeueOutputBuffer(bufferInfo, TIMEOUT_US)
      when {
        outputIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> {
          if (!endOfStream) break
        }
        outputIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
          if (!muxerStarted) {
            trackIndex = muxer.addTrack(codec.outputFormat)
            muxer.start()
            muxerStarted = true
          }
        }
        outputIndex >= 0 -> {
          val encodedData = codec.getOutputBuffer(outputIndex)
          if (encodedData != null && bufferInfo.size > 0 &&
            (bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 &&
            muxerStarted
          ) {
            encodedData.position(bufferInfo.offset)
            encodedData.limit(bufferInfo.offset + bufferInfo.size)
            muxer.writeSampleData(trackIndex, encodedData, bufferInfo)
          }
          codec.releaseOutputBuffer(outputIndex, false)
          if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
            break
          }
        }
      }
    }
  }

  /**
   * Converts NV21 (Y + VU) to NV12 (Y + UV) or I420 (Y + U + V), applying mirror transforms
   * when active so recorded footage matches the live preview.
   */
  private fun convertNv21(nv21: ByteArray): ByteArray {
    val out = scratchConvertBuffer
    val flipH = mirrorHorizontal
    val flipV = mirrorVertical

    if (!flipH && !flipV) {
      System.arraycopy(nv21, 0, out, 0, yPlaneSize)
      if (useSemiPlanar) {
        var i = yPlaneSize
        while (i + 1 < expectedNv21Size) {
          out[i] = nv21[i + 1]
          out[i + 1] = nv21[i]
          i += 2
        }
      } else {
        val quarter = yPlaneSize / 4
        var src = yPlaneSize
        var uIdx = yPlaneSize
        var vIdx = yPlaneSize + quarter
        while (src + 1 < expectedNv21Size) {
          out[vIdx++] = nv21[src]
          out[uIdx++] = nv21[src + 1]
          src += 2
        }
      }
      return out
    }

    // Mirror-aware Y plane copy
    for (y in 0 until height) {
      val srcY = if (flipV) height - 1 - y else y
      val dstRow = y * width
      val srcRow = srcY * width
      if (!flipH) {
        System.arraycopy(nv21, srcRow, out, dstRow, width)
      } else {
        for (x in 0 until width) {
          out[dstRow + x] = nv21[srcRow + (width - 1 - x)]
        }
      }
    }

    // Mirror-aware chroma conversion (2x2 subsampled)
    val chromaHeight = height / 2
    val chromaWidth = width / 2
    val quarter = yPlaneSize / 4

    for (cy in 0 until chromaHeight) {
      val srcCy = if (flipV) chromaHeight - 1 - cy else cy
      for (cx in 0 until chromaWidth) {
        val srcCx = if (flipH) chromaWidth - 1 - cx else cx
        val srcPos = yPlaneSize + (srcCy * chromaWidth + srcCx) * 2
        val v = nv21[srcPos]
        val u = nv21[srcPos + 1]
        if (useSemiPlanar) {
          val dstPos = yPlaneSize + (cy * chromaWidth + cx) * 2
          out[dstPos] = u
          out[dstPos + 1] = v
        } else {
          val dstOffset = cy * chromaWidth + cx
          out[yPlaneSize + dstOffset] = u
          out[yPlaneSize + quarter + dstOffset] = v
        }
      }
    }
    return out
  }

  private fun saveVideoToMediaStore(sourceFile: File, fileName: String): Uri {
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Video.Media.DISPLAY_NAME, fileName)
      put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/EndoscopeCamera")
        put(MediaStore.Video.Media.IS_PENDING, 1)
      }
    }

    val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
      ?: throw IllegalStateException("Failed to create MediaStore video entry")

    resolver.openOutputStream(uri)?.use { out ->
      FileInputStream(sourceFile).use { input ->
        input.copyTo(out)
      }
    } ?: throw IllegalStateException("Failed to open MediaStore output stream")

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      values.clear()
      values.put(MediaStore.Video.Media.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
    }

    return uri
  }

  private fun selectAvcCodec(): MediaCodecInfo? {
    val list = MediaCodecList(MediaCodecList.REGULAR_CODECS)
    return list.codecInfos.firstOrNull { info ->
      info.isEncoder && info.supportedTypes.any { it.equals(MIME_TYPE, ignoreCase = true) }
    }
  }

  private fun selectColorFormat(codecInfo: MediaCodecInfo): Int? {
    val caps = codecInfo.getCapabilitiesForType(MIME_TYPE)
    val preferred = intArrayOf(
      MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar,
      MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar,
      MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible
    )
    return preferred.firstOrNull { candidate -> caps.colorFormats.any { it == candidate } }
  }

  private fun releaseResources() {
    try {
      mediaCodec?.stop()
    } catch (_: Exception) {
    }
    try {
      mediaCodec?.release()
    } catch (_: Exception) {
    }
    mediaCodec = null

    try {
      if (muxerStarted) {
        mediaMuxer?.stop()
      }
    } catch (_: Exception) {
    }
    try {
      mediaMuxer?.release()
    } catch (_: Exception) {
    }
    mediaMuxer = null
    muxerStarted = false

    handlerThread?.quitSafely()
    handlerThread = null
    handler = null
    bufferPool.clear()
  }
}
