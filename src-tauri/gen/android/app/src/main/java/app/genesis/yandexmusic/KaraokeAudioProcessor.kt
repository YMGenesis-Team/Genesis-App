package app.genesis.yandexmusic

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.exp

/**
 * Lightweight real-time Mid-Side vocal reduction processor for ExoPlayer.
 * Preserves bass (< 180 Hz) and stereo side channels while attenuating
 * center-panned mid vocals when enabled.
 */
@UnstableApi
class KaraokeAudioProcessor : BaseAudioProcessor() {
  @Volatile
  var enabled: Boolean = false

  @Volatile
  var strength: Float = 0.85f

  private var lpAlpha: Float = 0.025f
  private var lowMidState: Float = 0f

  override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT || inputAudioFormat.channelCount != 2) {
      return AudioProcessor.AudioFormat.NOT_SET
    }
    val sr = inputAudioFormat.sampleRate.coerceAtLeast(8000).toFloat()
    // 1st-order low-pass coefficient at ~180 Hz to retain kick & bass in mono center
    lpAlpha = (1.0 - exp(-2.0 * PI * 180.0 / sr)).toFloat().coerceIn(0.001f, 0.5f)
    return inputAudioFormat
  }

  override fun onFlush() {
    lowMidState = 0f
  }

  override fun onReset() {
    lowMidState = 0f
  }

  override fun queueInput(inputBuffer: ByteBuffer) {
    val position = inputBuffer.position()
    val limit = inputBuffer.limit()
    val size = limit - position
    if (size <= 0) return

    val outBuffer = replaceOutputBuffer(size)
    if (!enabled || strength <= 0.001f) {
      outBuffer.put(inputBuffer)
      outBuffer.flip()
      return
    }

    val vocalKeep = (1f - strength.coerceIn(0f, 1f))
    val alpha = lpAlpha
    var lp = lowMidState

    var i = position
    while (i + 3 < limit) {
      val left = inputBuffer.getShort(i).toFloat()
      val right = inputBuffer.getShort(i + 2).toFloat()

      val mid = (left + right) * 0.5f
      val side = (left - right) * 0.5f

      lp += alpha * (mid - lp)
      val vocalMid = mid - lp
      val newMid = lp + vocalMid * vocalKeep

      val outL = (newMid + side).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
      val outR = (newMid - side).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()

      outBuffer.putShort(outL)
      outBuffer.putShort(outR)
      i += 4
    }

    lowMidState = lp
    inputBuffer.position(limit)
    outBuffer.flip()
  }
}
