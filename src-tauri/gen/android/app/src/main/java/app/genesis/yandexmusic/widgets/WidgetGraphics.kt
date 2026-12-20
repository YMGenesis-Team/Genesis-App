package app.genesis.yandexmusic.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class DynamicPalette(
  val bgStart: Int,
  val bgEnd: Int,
  val accent: Int,
  val onAccent: Int,
)

object WidgetGraphics {
  private val ioPool = Executors.newSingleThreadExecutor()

  val GENESIS_FALLBACK = DynamicPalette(
    bgStart = Color.parseColor("#1D1D24"),
    bgEnd = Color.parseColor("#101014"),
    accent = Color.parseColor("#FFCC00"),
    onAccent = Color.parseColor("#111114"),
  )

  fun dpToPx(context: Context, dp: Float): Int =
    (dp * context.resources.displayMetrics.density).roundToInt().coerceAtLeast(1)

  fun downscaleIfNeeded(src: Bitmap, maxDim: Int): Bitmap {
    val w = src.width
    val h = src.height
    if (w <= maxDim && h <= maxDim) return src
    val scale = maxDim.toFloat() / max(w, h).toFloat()
    val nw = (w * scale).roundToInt().coerceAtLeast(1)
    val nh = (h * scale).roundToInt().coerceAtLeast(1)
    return Bitmap.createScaledBitmap(src, nw, nh, true)
  }

  fun extractDynamicColors(bitmap: Bitmap?): DynamicPalette {
    if (bitmap == null || bitmap.width <= 0 || bitmap.height <= 0) {
      return GENESIS_FALLBACK
    }
    return try {
      val sample = Bitmap.createScaledBitmap(bitmap, 24, 24, true)
      val hsv = FloatArray(3)
      var sumHueX = 0.0
      var sumHueY = 0.0
      var sumSat = 0.0
      var totalWeight = 0.0
      var bestWeight = -1.0
      var bestHue = 48f
      var bestSat = 0.45f

      for (y in 0 until sample.height) {
        for (x in 0 until sample.width) {
          val pixel = sample.getPixel(x, y)
          if (Color.alpha(pixel) < 128) continue
          Color.colorToHSV(pixel, hsv)
          val sat = hsv[1]
          val valC = hsv[2]
          // Favor chromatic, mid-bright colors
          if (valC < 0.10f) continue
          val weight = (sat * 1.6f + 0.12f) * (1f - kotlin.math.abs(valC - 0.55f) * 0.6f)
          val rad = Math.toRadians(hsv[0].toDouble())
          sumHueX += kotlin.math.cos(rad) * weight
          sumHueY += kotlin.math.sin(rad) * weight
          sumSat += sat * weight
          totalWeight += weight
          if (sat > 0.18f && weight > bestWeight) {
            bestWeight = weight.toDouble()
            bestHue = hsv[0]
            bestSat = sat
          }
        }
      }

      if (sample != bitmap) sample.recycle()

      if (totalWeight <= 0.1 || bestWeight < 0.25) {
        return GENESIS_FALLBACK
      }

      val avgSat = (sumSat / totalWeight).toFloat().coerceIn(0.22f, 0.75f)
      val avgHue = if (bestWeight > 0.0) {
        bestHue
      } else {
        var deg = Math.toDegrees(kotlin.math.atan2(sumHueY, sumHueX)).toFloat()
        if (deg < 0f) deg += 360f
        deg
      }

      val bgStart = Color.HSVToColor(floatArrayOf(avgHue, min(avgSat, 0.55f), 0.26f))
      val bgEnd = Color.HSVToColor(floatArrayOf((avgHue + 12f) % 360f, min(avgSat, 0.62f), 0.12f))
      val accent = Color.HSVToColor(floatArrayOf(avgHue, bestSat.coerceIn(0.45f, 0.85f), 0.96f))
      val lum = Color.red(accent) * 0.299 + Color.green(accent) * 0.587 + Color.blue(accent) * 0.114
      val onAccent = if (lum > 150.0) Color.parseColor("#111114") else Color.WHITE

      DynamicPalette(bgStart = bgStart, bgEnd = bgEnd, accent = accent, onAccent = onAccent)
    } catch (_: Exception) {
      GENESIS_FALLBACK
    }
  }

  fun renderRoundedGradientBackground(
    widthPx: Int,
    heightPx: Int,
    radiusPx: Float,
    startColor: Int,
    endColor: Int,
    strokeColor: Int = Color.argb(38, 255, 255, 255),
  ): Bitmap {
    val w = widthPx.coerceAtLeast(32)
    val h = heightPx.coerceAtLeast(32)
    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val rect = RectF(0f, 0f, w.toFloat(), h.toFloat())
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      shader = LinearGradient(0f, 0f, w.toFloat(), h.toFloat(), startColor, endColor, Shader.TileMode.CLAMP)
    }
    canvas.drawRoundRect(rect, radiusPx, radiusPx, paint)

    val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 2f
      color = strokeColor
    }
    val inset = RectF(1f, 1f, w - 1f, h - 1f)
    canvas.drawRoundRect(inset, radiusPx - 1f, radiusPx - 1f, strokePaint)
    return out
  }

  fun roundCorners(source: Bitmap, sizePx: Int, radiusPx: Float): Bitmap {
    val s = sizePx.coerceAtLeast(16)
    val srcW = source.width
    val srcH = source.height
    val cropSize = min(srcW, srcH)
    val left = (srcW - cropSize) / 2
    val top = (srcH - cropSize) / 2
    val srcRect = Rect(left, top, left + cropSize, top + cropSize)
    val dstRect = RectF(0f, 0f, s.toFloat(), s.toFloat())

    val out = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    canvas.drawRoundRect(dstRect, radiusPx, radiusPx, paint)
    paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
    canvas.drawBitmap(source, srcRect, dstRect, paint)
    return out
  }

  fun renderAccentCircle(sizePx: Int, color: Int): Bitmap {
    val s = sizePx.coerceAtLeast(16)
    val out = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }
    val r = s / 2f
    canvas.drawCircle(r, r, r, paint)
    return out
  }

  fun downloadAndCacheCover(
    url: String,
    targetFile: File,
    onDone: (Bitmap?) -> Unit,
  ) {
    if (!url.startsWith("http")) {
      onDone(null)
      return
    }
    ioPool.execute {
      val bmp = try {
        val raw = URL(url).openStream().use { BitmapFactory.decodeStream(it) }
        if (raw != null) {
          val scaled = downscaleIfNeeded(raw, 260)
          FileOutputStream(targetFile).use { out ->
            scaled.compress(Bitmap.CompressFormat.JPEG, 88, out)
            out.flush()
          }
          scaled
        } else {
          null
        }
      } catch (_: Exception) {
        null
      }
      onDone(bmp)
    }
  }
}
