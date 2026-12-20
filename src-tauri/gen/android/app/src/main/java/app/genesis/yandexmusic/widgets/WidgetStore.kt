package app.genesis.yandexmusic.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

data class PlaybackSnapshot(
  val title: String,
  val artist: String,
  val album: String,
  val coverUrl: String,
  val isPlaying: Boolean,
  val isLiked: Boolean,
  val isDisliked: Boolean,
  val isWave: Boolean,
  val waveLabel: String,
  val trackId: String,
)

data class StatsSnapshot(
  val period: String,
  val totalSeconds: Long,
  val totalPlays: Int,
  val streakDays: Int,
  val topArtist: String,
  val topTrackTitle: String,
  val topTrackArtist: String,
  val updatedAt: Long,
)

data class WidgetConfig(
  val bgStyle: String = "dynamic", // "dynamic" | "dark" | "transparent"
  val bgOpacity: Int = 100, // 0..100
  val showControls: Boolean = true,
  val showReactions: Boolean = true,
  val showText: Boolean = true,
  val showPlayIcon: Boolean = true,
  val statsPeriod: String = "week", // "today" | "week" | "month" | "all"
  val statsMetrics: List<String> = DEFAULT_STATS_METRICS,
) {
  fun effectiveOpacity(): Int = if (bgStyle == "transparent") 0 else bgOpacity.coerceIn(0, 100)

  fun toJson(): JSONObject = JSONObject()
    .put("bgStyle", bgStyle)
    .put("bgOpacity", bgOpacity.coerceIn(0, 100))
    .put("showControls", showControls)
    .put("showReactions", showReactions)
    .put("showText", showText)
    .put("showPlayIcon", showPlayIcon)
    .put("statsPeriod", statsPeriod)
    .put("statsMetrics", JSONArray(statsMetrics))

  companion object {
    val ALL_STATS_METRICS = listOf("duration", "plays", "top_artist", "top_track", "streak")
    val DEFAULT_STATS_METRICS = listOf("duration", "plays", "top_artist", "top_track")

    fun defaultForKind(kind: String): WidgetConfig = when (kind) {
      "my_wave", "stats" -> WidgetConfig(bgStyle = "dark", bgOpacity = 96)
      else -> WidgetConfig(bgStyle = "dynamic", bgOpacity = 100)
    }

    fun fromJson(obj: JSONObject, kind: String): WidgetConfig {
      val base = defaultForKind(kind)
      val rawStyle = obj.optString("bgStyle", base.bgStyle)
      val bgStyle = when (rawStyle) {
        "dynamic", "dark", "transparent" -> rawStyle
        else -> base.bgStyle
      }
      val rawPeriod = obj.optString("statsPeriod", base.statsPeriod)
      val statsPeriod = when (rawPeriod) {
        "today", "week", "month", "all" -> rawPeriod
        else -> "week"
      }
      val metricsArr = obj.optJSONArray("statsMetrics")
      val metrics = if (metricsArr != null) {
        val list = ArrayList<String>(metricsArr.length())
        for (i in 0 until metricsArr.length()) {
          val m = metricsArr.optString(i)
          if (m in ALL_STATS_METRICS && m !in list) list.add(m)
        }
        if (list.isEmpty()) DEFAULT_STATS_METRICS else list
      } else {
        DEFAULT_STATS_METRICS
      }
      return WidgetConfig(
        bgStyle = bgStyle,
        bgOpacity = obj.optInt("bgOpacity", base.bgOpacity).coerceIn(0, 100),
        showControls = obj.optBoolean("showControls", base.showControls),
        showReactions = obj.optBoolean("showReactions", base.showReactions),
        showText = obj.optBoolean("showText", base.showText),
        showPlayIcon = obj.optBoolean("showPlayIcon", base.showPlayIcon),
        statsPeriod = statsPeriod,
        statsMetrics = metrics,
      )
    }
  }
}

data class PinnedEntity(
  val type: String, // "track" | "album" | "artist"
  val id: String,
  val albumId: String,
  val title: String,
  val subtitle: String,
  val coverUrl: String,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("type", type)
    .put("id", id)
    .put("albumId", albumId)
    .put("title", title)
    .put("subtitle", subtitle)
    .put("coverUrl", coverUrl)

  companion object {
    fun fromJson(obj: JSONObject?): PinnedEntity? {
      if (obj == null) return null
      val type = obj.optString("type").trim()
      val id = obj.optString("id").trim()
      if (type.isEmpty() || id.isEmpty()) return null
      return PinnedEntity(
        type = type,
        id = id,
        albumId = obj.optString("albumId").trim(),
        title = obj.optString("title").trim(),
        subtitle = obj.optString("subtitle").trim(),
        coverUrl = obj.optString("coverUrl").trim(),
      )
    }

    fun fromJsonString(raw: String?): PinnedEntity? {
      if (raw.isNullOrBlank()) return null
      return try {
        fromJson(JSONObject(raw))
      } catch (_: Exception) {
        null
      }
    }
  }
}

object WidgetStore {
  private const val PREFS_NAME = "genesis_widgets_prefs"

  private const val KEY_LANG = "lang"
  private const val KEY_PB_TITLE = "pb_title"
  private const val KEY_PB_ARTIST = "pb_artist"
  private const val KEY_PB_ALBUM = "pb_album"
  private const val KEY_PB_COVER_URL = "pb_cover_url"
  private const val KEY_PB_PLAYING = "pb_playing"
  private const val KEY_PB_LIKED = "pb_liked"
  private const val KEY_PB_DISLIKED = "pb_disliked"
  private const val KEY_PB_IS_WAVE = "pb_is_wave"
  private const val KEY_PB_WAVE_LABEL = "pb_wave_label"
  private const val KEY_PB_TRACK_ID = "pb_track_id"

  private const val KEY_STATS_JSON = "stats_json"
  private const val KEY_CATALOG_JSON = "catalog_json"

  private const val PREFIX_STATS_PERIOD = "stats_period_"
  private const val PREFIX_PINNED_ENTITY = "pinned_entity_"
  private const val PREFIX_WIDGET_CFG = "widget_cfg_"

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun coverDir(context: Context): File =
    File(context.applicationContext.filesDir, "widget_covers").apply {
      if (!exists()) mkdirs()
    }

  fun currentCoverFile(context: Context): File =
    File(coverDir(context), "current_cover.jpg")

  fun pinnedCoverFile(context: Context, appWidgetId: Int): File =
    File(coverDir(context), "pinned_$appWidgetId.jpg")

  fun getLanguage(context: Context): String {
    val raw = prefs(context).getString(KEY_LANG, "ru") ?: "ru"
    return if (raw.lowercase().startsWith("en")) "en" else "ru"
  }

  fun setLanguage(context: Context, lang: String) {
    val normalized = if (lang.lowercase().startsWith("en")) "en" else "ru"
    prefs(context).edit().putString(KEY_LANG, normalized).apply()
  }

  fun getPlayback(context: Context): PlaybackSnapshot {
    val p = prefs(context)
    return PlaybackSnapshot(
      title = p.getString(KEY_PB_TITLE, "") ?: "",
      artist = p.getString(KEY_PB_ARTIST, "") ?: "",
      album = p.getString(KEY_PB_ALBUM, "") ?: "",
      coverUrl = p.getString(KEY_PB_COVER_URL, "") ?: "",
      isPlaying = p.getBoolean(KEY_PB_PLAYING, false),
      isLiked = p.getBoolean(KEY_PB_LIKED, false),
      isDisliked = p.getBoolean(KEY_PB_DISLIKED, false),
      isWave = p.getBoolean(KEY_PB_IS_WAVE, false),
      waveLabel = p.getString(KEY_PB_WAVE_LABEL, "") ?: "",
      trackId = p.getString(KEY_PB_TRACK_ID, "") ?: "",
    )
  }

  fun savePlayback(
    context: Context,
    title: String,
    artist: String,
    album: String,
    coverUrl: String,
    isPlaying: Boolean,
    isLiked: Boolean,
    isDisliked: Boolean,
    trackId: String? = null,
  ) {
    val editor = prefs(context).edit()
      .putString(KEY_PB_TITLE, title)
      .putString(KEY_PB_ARTIST, artist)
      .putString(KEY_PB_ALBUM, album)
      .putString(KEY_PB_COVER_URL, coverUrl)
      .putBoolean(KEY_PB_PLAYING, isPlaying)
      .putBoolean(KEY_PB_LIKED, isLiked)
      .putBoolean(KEY_PB_DISLIKED, isDisliked)
    if (trackId != null) {
      editor.putString(KEY_PB_TRACK_ID, trackId)
    }
    editor.apply()
  }

  fun saveWaveState(context: Context, isWave: Boolean, waveLabel: String) {
    prefs(context).edit()
      .putBoolean(KEY_PB_IS_WAVE, isWave)
      .putString(KEY_PB_WAVE_LABEL, waveLabel)
      .apply()
  }

  fun setPlaybackPlaying(context: Context, isPlaying: Boolean) {
    prefs(context).edit()
      .putBoolean(KEY_PB_PLAYING, isPlaying)
      .apply()
  }

  fun saveCurrentCover(context: Context, bitmap: Bitmap?) {
    val file = currentCoverFile(context)
    if (bitmap == null) {
      if (file.exists()) file.delete()
      return
    }
    saveBitmapToFile(bitmap, file)
  }

  fun loadCurrentCover(context: Context): Bitmap? =
    loadBitmapFromFile(currentCoverFile(context))

  fun savePinnedCover(context: Context, appWidgetId: Int, bitmap: Bitmap?) {
    val file = pinnedCoverFile(context, appWidgetId)
    if (bitmap == null) {
      if (file.exists()) file.delete()
      return
    }
    saveBitmapToFile(bitmap, file)
  }

  fun loadPinnedCover(context: Context, appWidgetId: Int): Bitmap? =
    loadBitmapFromFile(pinnedCoverFile(context, appWidgetId))

  private fun saveBitmapToFile(bitmap: Bitmap, file: File) {
    try {
      val scaled = WidgetGraphics.downscaleIfNeeded(bitmap, 340)
      FileOutputStream(file).use { out ->
        scaled.compress(Bitmap.CompressFormat.JPEG, 90, out)
        out.flush()
      }
    } catch (_: Exception) {
      // ignore cache write failure
    }
  }

  private fun loadBitmapFromFile(file: File): Bitmap? {
    if (!file.exists() || file.length() <= 0L) return null
    return try {
      BitmapFactory.decodeFile(file.absolutePath)
    } catch (_: Exception) {
      null
    }
  }

  fun getWidgetConfig(context: Context, appWidgetId: Int, kind: String): WidgetConfig {
    val p = prefs(context)
    val raw = p.getString("$PREFIX_WIDGET_CFG$appWidgetId", null)
    if (!raw.isNullOrBlank()) {
      try {
        return WidgetConfig.fromJson(JSONObject(raw), kind)
      } catch (_: Exception) {
        // fallback below
      }
    }
    val legacyPeriod = p.getString("$PREFIX_STATS_PERIOD$appWidgetId", null)
    val base = WidgetConfig.defaultForKind(kind)
    return if (legacyPeriod in listOf("today", "week", "month", "all")) {
      base.copy(statsPeriod = legacyPeriod!!)
    } else {
      base
    }
  }

  fun setWidgetConfig(context: Context, appWidgetId: Int, config: WidgetConfig) {
    prefs(context).edit()
      .putString("$PREFIX_WIDGET_CFG$appWidgetId", config.toJson().toString())
      .putString("$PREFIX_STATS_PERIOD$appWidgetId", config.statsPeriod)
      .apply()
  }

  fun saveStatsJson(context: Context, rawJson: String) {
    prefs(context).edit().putString(KEY_STATS_JSON, rawJson).apply()
  }

  fun getStatsSnapshot(context: Context, period: String): StatsSnapshot? {
    val raw = prefs(context).getString(KEY_STATS_JSON, null) ?: return null
    return try {
      val root = JSONObject(raw)
      val obj = root.optJSONObject(period) ?: return null
      StatsSnapshot(
        period = period,
        totalSeconds = obj.optLong("totalSeconds", 0L),
        totalPlays = obj.optInt("totalPlays", 0),
        streakDays = obj.optInt("streakDays", 0),
        topArtist = obj.optString("topArtist", "").trim(),
        topTrackTitle = obj.optString("topTrackTitle", "").trim(),
        topTrackArtist = obj.optString("topTrackArtist", "").trim(),
        updatedAt = obj.optLong("updatedAt", 0L),
      )
    } catch (_: Exception) {
      null
    }
  }

  fun getStatsPeriod(context: Context, appWidgetId: Int): String =
    getWidgetConfig(context, appWidgetId, "stats").statsPeriod

  fun setStatsPeriod(context: Context, appWidgetId: Int, period: String) {
    val cur = getWidgetConfig(context, appWidgetId, "stats")
    val normalized = when (period) {
      "today", "week", "month", "all" -> period
      else -> "week"
    }
    setWidgetConfig(context, appWidgetId, cur.copy(statsPeriod = normalized))
  }

  fun saveCatalogJson(context: Context, rawJson: String) {
    prefs(context).edit().putString(KEY_CATALOG_JSON, rawJson).apply()
  }

  fun getCatalogItems(context: Context): List<PinnedEntity> {
    val raw = prefs(context).getString(KEY_CATALOG_JSON, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      val out = ArrayList<PinnedEntity>(arr.length())
      for (i in 0 until arr.length()) {
        PinnedEntity.fromJson(arr.optJSONObject(i))?.let { out.add(it) }
      }
      out
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun getPinnedItem(context: Context, appWidgetId: Int): PinnedEntity? {
    val raw = prefs(context).getString("$PREFIX_PINNED_ENTITY$appWidgetId", null)
    return PinnedEntity.fromJsonString(raw)
  }

  fun setPinnedItem(context: Context, appWidgetId: Int, entity: PinnedEntity) {
    prefs(context).edit()
      .putString("$PREFIX_PINNED_ENTITY$appWidgetId", entity.toJson().toString())
      .apply()
  }

  fun removeWidgetConfig(context: Context, appWidgetId: Int) {
    prefs(context).edit()
      .remove("$PREFIX_STATS_PERIOD$appWidgetId")
      .remove("$PREFIX_PINNED_ENTITY$appWidgetId")
      .remove("$PREFIX_WIDGET_CFG$appWidgetId")
      .apply()
    val coverFile = pinnedCoverFile(context, appWidgetId)
    if (coverFile.exists()) {
      coverFile.delete()
    }
  }
}
