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
import android.os.Handler
import android.os.Looper
import android.util.LruCache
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
  private val ioPool = Executors.newFixedThreadPool(3)
  private val mainHandler = Handler(Looper.getMainLooper())
  private val thumbCache = object : LruCache<String, Bitmap>(64) {}

  val GENESIS_FALLBACK = DynamicPalette(
    bgStart = Color.parseColor("#202029"),
    bgEnd = Color.parseColor("#111117"),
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

  fun withAlpha(color: Int, alphaPercent: Int): Int {
    val pct = alphaPercent.coerceIn(0, 100)
    val a = (Color.alpha(color) * pct / 100f).roundToInt().coerceIn(0, 255)
    return Color.argb(a, Color.red(color), Color.green(color), Color.blue(color))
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

      val avgSat = (sumSat / totalWeight).toFloat().coerceIn(0.24f, 0.78f)
      val avgHue = if (bestWeight > 0.0) {
        bestHue
      } else {
        var deg = Math.toDegrees(kotlin.math.atan2(sumHueY, sumHueX)).toFloat()
        if (deg < 0f) deg += 360f
        deg
      }

      val bgStart = Color.HSVToColor(floatArrayOf(avgHue, min(avgSat, 0.58f), 0.30f))
      val bgEnd = Color.HSVToColor(floatArrayOf((avgHue + 14f) % 360f, min(avgSat, 0.65f), 0.13f))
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
    alphaPercent: Int = 100,
    strokeColor: Int = Color.argb(42, 255, 255, 255),
  ): Bitmap? {
    val pct = alphaPercent.coerceIn(0, 100)
    if (pct <= 0) return null

    val w = widthPx.coerceAtLeast(32)
    val h = heightPx.coerceAtLeast(32)
    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val rect = RectF(0f, 0f, w.toFloat(), h.toFloat())
    val sColor = withAlpha(startColor, pct)
    val eColor = withAlpha(endColor, pct)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      shader = LinearGradient(0f, 0f, w.toFloat(), h.toFloat(), sColor, eColor, Shader.TileMode.CLAMP)
    }
    canvas.drawRoundRect(rect, radiusPx, radiusPx, paint)

    val strokeAlpha = (Color.alpha(strokeColor) * (pct / 100f)).roundToInt().coerceIn(0, 255)
    if (strokeAlpha > 4) {
      val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 2f
        color = Color.argb(strokeAlpha, Color.red(strokeColor), Color.green(strokeColor), Color.blue(strokeColor))
      }
      val inset = RectF(1f, 1f, w - 1f, h - 1f)
      canvas.drawRoundRect(inset, (radiusPx - 1f).coerceAtLeast(0f), (radiusPx - 1f).coerceAtLeast(0f), strokePaint)
    }
    return out
  }

  fun renderFullBleedCover(
    source: Bitmap,
    widthPx: Int,
    heightPx: Int,
    radiusPx: Float,
    addBottomScrim: Boolean,
  ): Bitmap {
    val w = widthPx.coerceAtLeast(64)
    val h = heightPx.coerceAtLeast(64)
    val targetRatio = w.toFloat() / h.toFloat()
    val srcW = source.width
    val srcH = source.height
    val srcRatio = srcW.toFloat() / srcH.toFloat()

    val cropW: Int
    val cropH: Int
    if (srcRatio > targetRatio) {
      cropH = srcH
      cropW = (srcH * targetRatio).roundToInt().coerceIn(1, srcW)
    } else {
      cropW = srcW
      cropH = (srcW / targetRatio).roundToInt().coerceIn(1, srcH)
    }
    val left = (srcW - cropW) / 2
    val top = (srcH - cropH) / 2
    val srcRect = Rect(left, top, left + cropW, top + cropH)
    val dstRect = RectF(0f, 0f, w.toFloat(), h.toFloat())

    val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    canvas.drawRoundRect(dstRect, radiusPx, radiusPx, paint)
    paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
    canvas.drawBitmap(source, srcRect, dstRect, paint)

    if (addBottomScrim) {
      val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_ATOP)
        shader = LinearGradient(
          0f,
          h * 0.34f,
          0f,
          h.toFloat(),
          intArrayOf(
            Color.argb(0, 0, 0, 0),
            Color.argb(135, 8, 8, 12),
            Color.argb(225, 6, 6, 10),
          ),
          floatArrayOf(0f, 0.55f, 1f),
          Shader.TileMode.CLAMP,
        )
      }
      canvas.drawRect(dstRect, scrimPaint)
    }

    val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 2f
      color = Color.argb(46, 255, 255, 255)
    }
    val inset = RectF(1f, 1f, w - 1f, h - 1f)
    canvas.drawRoundRect(inset, (radiusPx - 1f).coerceAtLeast(0f), (radiusPx - 1f).coerceAtLeast(0f), borderPaint)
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
          val scaled = downscaleIfNeeded(raw, 340)
          FileOutputStream(targetFile).use { out ->
            scaled.compress(Bitmap.CompressFormat.JPEG, 90, out)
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

  fun loadThumbnailAsync(
    url: String,
    isCircle: Boolean,
    onReady: (Bitmap?) -> Unit,
  ) {
    if (!url.startsWith("http")) {
      onReady(null)
      return
    }
    val key = "$url|$isCircle"
    thumbCache.get(key)?.let {
      onReady(it)
      return
    }
    ioPool.execute {
      val result = try {
        val raw = URL(url).openStream().use { BitmapFactory.decodeStream(it) }
        if (raw != null) {
          val rounded = roundCorners(raw, 112, if (isCircle) 56f else 20f)
          thumbCache.put(key, rounded)
          rounded
        } else {
          null
        }
      } catch (_: Exception) {
        null
      }
      mainHandler.post { onReady(result) }
    }
  }
}
