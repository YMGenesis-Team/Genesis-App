package app.genesis.yandexmusic.widgets

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import app.genesis.yandexmusic.MediaPlaybackService
import app.genesis.yandexmusic.R
import java.util.concurrent.Executors

object WidgetUpdater {
  private val DARK_BG_START = Color.parseColor("#1D1D26")
  private val DARK_BG_END = Color.parseColor("#0F0F15")

  private val widgetExecutor = Executors.newSingleThreadExecutor { r ->
    Thread(r, "GenesisWidgetRender").apply { isDaemon = true }
  }
  private val debounceHandler = Handler(Looper.getMainLooper())
  private const val DEBOUNCE_MS = 150L

  @Volatile
  private var pendingPlayerCtx: Context? = null
  @Volatile
  private var pendingStatsCtx: Context? = null
  @Volatile
  private var pendingPinnedCtx: Context? = null

  private var cachedPaletteKey: String? = null
  private var cachedPalette: DynamicPalette = WidgetGraphics.GENESIS_FALLBACK

  private val playerFlushRunnable = Runnable {
    val ctx = pendingPlayerCtx ?: return@Runnable
    pendingPlayerCtx = null
    widgetExecutor.execute {
      try {
        updatePlayerWidgetsInternal(ctx, null)
      } catch (_: Exception) {
      }
    }
  }

  private val statsFlushRunnable = Runnable {
    val ctx = pendingStatsCtx ?: return@Runnable
    pendingStatsCtx = null
    widgetExecutor.execute {
      try {
        updateStatsWidgetsInternal(ctx, null)
      } catch (_: Exception) {
      }
    }
  }

  private val pinnedFlushRunnable = Runnable {
    val ctx = pendingPinnedCtx ?: return@Runnable
    pendingPinnedCtx = null
    widgetExecutor.execute {
      try {
        updatePinnedWidgetsInternal(ctx, null)
      } catch (_: Exception) {
      }
    }
  }

  private fun getCachedCoverAndPalette(appCtx: Context, coverUrl: String): Pair<Bitmap?, DynamicPalette> {
    val coverFile = WidgetStore.currentCoverFile(appCtx)
    val fileStamp = if (coverFile.exists()) "${coverFile.lastModified()}|${coverFile.length()}" else "missing"
    val coverBmp = WidgetStore.loadCurrentCover(appCtx)
    if (coverBmp == null) {
      cachedPaletteKey = null
      cachedPalette = WidgetGraphics.GENESIS_FALLBACK
      return null to WidgetGraphics.GENESIS_FALLBACK
    }
    val key = "$coverUrl|$fileStamp|${coverBmp.width}x${coverBmp.height}"
    if (key != cachedPaletteKey) {
      cachedPalette = WidgetGraphics.extractDynamicColors(coverBmp)
      cachedPaletteKey = key
    }
    return coverBmp to cachedPalette
  }

  fun updateAllWidgets(context: Context) {
    updatePlayerWidgets(context)
    updateStatsWidgets(context)
    updatePinnedWidgets(context)
  }

  fun updatePlayerWidgets(context: Context, specificWidgetId: Int? = null) {
    val appCtx = context.applicationContext
    if (specificWidgetId != null) {
      widgetExecutor.execute {
        try {
          updatePlayerWidgetsInternal(appCtx, specificWidgetId)
        } catch (_: Exception) {
        }
      }
      return
    }
    pendingPlayerCtx = appCtx
    debounceHandler.removeCallbacks(playerFlushRunnable)
    debounceHandler.postDelayed(playerFlushRunnable, DEBOUNCE_MS)
  }

  private fun updatePlayerWidgetsInternal(appCtx: Context, specificWidgetId: Int?) {
    val manager = AppWidgetManager.getInstance(appCtx)
    val realCompactIds = manager.getAppWidgetIds(ComponentName(appCtx, PlayerCompactWidgetProvider::class.java))
    val realLargeIds = manager.getAppWidgetIds(ComponentName(appCtx, PlayerLargeWidgetProvider::class.java))
    val realWaveIds = manager.getAppWidgetIds(ComponentName(appCtx, MyWaveWidgetProvider::class.java))

    if (realCompactIds.isEmpty() && realLargeIds.isEmpty() && realWaveIds.isEmpty()) {
      return
    }

    val snapshot = WidgetStore.getPlayback(appCtx)
    val lang = WidgetStore.getLanguage(appCtx)
    val (coverBmp, palette) = getCachedCoverAndPalette(appCtx, snapshot.coverUrl)

    // 1. Compact player (4x1)
    val compactIds = if (specificWidgetId != null) intArrayOf(specificWidgetId) else realCompactIds
    val realCompactSet = realCompactIds.toSet()
    for (id in compactIds) {
      if (id !in realCompactSet) continue
      val cfg = WidgetStore.getWidgetConfig(appCtx, id, "player_compact")
      val views = buildCompactPlayerViews(appCtx, snapshot, lang, coverBmp, palette, cfg)
      manager.updateAppWidget(id, views)
    }

    // 2. Expanded player (4x2)
    val largeIds = if (specificWidgetId != null) intArrayOf(specificWidgetId) else realLargeIds
    val realLargeSet = realLargeIds.toSet()
    for (id in largeIds) {
      if (id !in realLargeSet) continue
      val cfg = WidgetStore.getWidgetConfig(appCtx, id, "player_large")
      val views = buildLargePlayerViews(appCtx, snapshot, lang, coverBmp, palette, cfg)
      manager.updateAppWidget(id, views)
    }

    // 3. My Wave (1x1+)
    val waveIds = if (specificWidgetId != null) intArrayOf(specificWidgetId) else realWaveIds
    val realWaveSet = realWaveIds.toSet()
    for (id in waveIds) {
      if (id !in realWaveSet) continue
      val cfg = WidgetStore.getWidgetConfig(appCtx, id, "my_wave")
      val options = manager.getAppWidgetOptions(id)
      val views = buildMyWaveViews(appCtx, snapshot, lang, coverBmp, palette, cfg, options)
      manager.updateAppWidget(id, views)
    }
  }

  fun updateStatsWidgets(context: Context, specificWidgetId: Int? = null) {
    val appCtx = context.applicationContext
    if (specificWidgetId != null) {
      widgetExecutor.execute {
        try {
          updateStatsWidgetsInternal(appCtx, specificWidgetId)
        } catch (_: Exception) {
        }
      }
      return
    }
    pendingStatsCtx = appCtx
    debounceHandler.removeCallbacks(statsFlushRunnable)
    debounceHandler.postDelayed(statsFlushRunnable, DEBOUNCE_MS)
  }

  private fun updateStatsWidgetsInternal(appCtx: Context, specificWidgetId: Int?) {
    val manager = AppWidgetManager.getInstance(appCtx)
    val realIds = manager.getAppWidgetIds(ComponentName(appCtx, StatsWidgetProvider::class.java))
    if (realIds.isEmpty()) return
    val ids = if (specificWidgetId != null) intArrayOf(specificWidgetId) else realIds
    val realSet = realIds.toSet()

    val snapshot = WidgetStore.getPlayback(appCtx)
    val lang = WidgetStore.getLanguage(appCtx)
    val (_, palette) = getCachedCoverAndPalette(appCtx, snapshot.coverUrl)
    for (id in ids) {
      if (id !in realSet) continue
      val cfg = WidgetStore.getWidgetConfig(appCtx, id, "stats")
      val options = manager.getAppWidgetOptions(id)
      val views = buildStatsViews(appCtx, id, lang, palette, cfg, options)
      manager.updateAppWidget(id, views)
    }
  }

  fun updatePinnedWidgets(context: Context, specificWidgetId: Int? = null) {
    val appCtx = context.applicationContext
    if (specificWidgetId != null) {
      widgetExecutor.execute {
        try {
          updatePinnedWidgetsInternal(appCtx, specificWidgetId)
        } catch (_: Exception) {
        }
      }
      return
    }
    pendingPinnedCtx = appCtx
    debounceHandler.removeCallbacks(pinnedFlushRunnable)
    debounceHandler.postDelayed(pinnedFlushRunnable, DEBOUNCE_MS)
  }

  private fun updatePinnedWidgetsInternal(appCtx: Context, specificWidgetId: Int?) {
    val manager = AppWidgetManager.getInstance(appCtx)
    val realIds = manager.getAppWidgetIds(ComponentName(appCtx, PinnedItemWidgetProvider::class.java))
    if (realIds.isEmpty()) return
    val ids = if (specificWidgetId != null) intArrayOf(specificWidgetId) else realIds
    val realSet = realIds.toSet()

    val lang = WidgetStore.getLanguage(appCtx)
    for (id in ids) {
      if (id !in realSet) continue
      val cfg = WidgetStore.getWidgetConfig(appCtx, id, "pinned_item")
      val options = manager.getAppWidgetOptions(id)
      val views = buildPinnedItemViews(appCtx, id, lang, cfg, options)
      manager.updateAppWidget(id, views)
    }
  }

  private fun applyBackground(
    views: RemoteViews,
    widthPx: Int,
    heightPx: Int,
    radiusPx: Float,
    cfg: WidgetConfig,
    palette: DynamicPalette,
  ) {
    val alpha = cfg.effectiveOpacity()
    if (alpha <= 0) {
      views.setViewVisibility(R.id.widget_bg, View.GONE)
      return
    }
    val start = if (cfg.bgStyle == "dynamic") palette.bgStart else DARK_BG_START
    val end = if (cfg.bgStyle == "dynamic") palette.bgEnd else DARK_BG_END
    val bgBmp = WidgetGraphics.renderRoundedGradientBackground(
      widthPx = widthPx,
      heightPx = heightPx,
      radiusPx = radiusPx,
      startColor = start,
      endColor = end,
      alphaPercent = alpha,
    )
    if (bgBmp == null) {
      views.setViewVisibility(R.id.widget_bg, View.GONE)
    } else {
      views.setViewVisibility(R.id.widget_bg, View.VISIBLE)
      views.setImageViewBitmap(R.id.widget_bg, bgBmp)
    }
  }

  private fun buildCompactPlayerViews(
    context: Context,
    snapshot: PlaybackSnapshot,
    lang: String,
    coverBmp: Bitmap?,
    palette: DynamicPalette,
    cfg: WidgetConfig,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_player_compact)
    val accent = if (cfg.bgStyle == "dynamic") palette.accent else ContextCompat.getColor(context, R.color.widget_accent)
    val onAccent = if (cfg.bgStyle == "dynamic") palette.onAccent else ContextCompat.getColor(context, R.color.widget_on_accent)

    applyBackground(views, 380, 110, 30f, cfg, palette)

    val hasTrack = snapshot.title.isNotBlank()
    views.setTextViewText(R.id.widget_title, if (hasTrack) snapshot.title else WidgetStrings.startMyWave(lang))
    views.setTextViewText(R.id.widget_artist, if (hasTrack) snapshot.artist.ifBlank { WidgetStrings.appName() } else WidgetStrings.appName())

    if (coverBmp != null) {
      views.setImageViewBitmap(R.id.widget_cover, WidgetGraphics.roundCorners(coverBmp, 140, 24f))
    } else {
      views.setImageViewResource(R.id.widget_cover, R.drawable.widget_cover_placeholder)
    }

    if (cfg.showControls) {
      views.setViewVisibility(R.id.widget_controls_container, View.VISIBLE)
      views.setViewVisibility(R.id.widget_btn_like, if (cfg.showReactions) View.VISIBLE else View.GONE)
      views.setImageViewResource(
        R.id.widget_btn_play,
        if (snapshot.isPlaying) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
      )
      views.setInt(R.id.widget_btn_play, "setColorFilter", onAccent)
      views.setImageViewBitmap(R.id.widget_play_bg, WidgetGraphics.renderAccentCircle(104, accent))
      views.setImageViewResource(
        R.id.widget_btn_like,
        if (snapshot.isLiked) R.drawable.ic_media_like_filled else R.drawable.ic_media_like,
      )
    } else {
      views.setViewVisibility(R.id.widget_controls_container, View.GONE)
    }

    val serviceAlive = MediaPlaybackService.isServiceAlive()
    views.setOnClickPendingIntent(R.id.widget_root, WidgetActionReceiver.pendingOpenApp(context, 100))
    views.setOnClickPendingIntent(
      R.id.widget_btn_like,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_LIKE, 101)
      } else {
        WidgetActionReceiver.pendingMediaCommand(context, 101, WidgetActionReceiver.ACTION_LIKE, "like")
      },
    )
    views.setOnClickPendingIntent(
      R.id.widget_play_wrap,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_PLAY_PAUSE, 102)
      } else {
        WidgetActionReceiver.pendingResumeOrWave(context, 102)
      },
    )
    views.setOnClickPendingIntent(
      R.id.widget_btn_next,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_NEXT, 103)
      } else {
        WidgetActionReceiver.pendingMediaCommand(context, 103, WidgetActionReceiver.ACTION_NEXT, "next")
      },
    )
    return views
  }

  private fun buildLargePlayerViews(
    context: Context,
    snapshot: PlaybackSnapshot,
    lang: String,
    coverBmp: Bitmap?,
    palette: DynamicPalette,
    cfg: WidgetConfig,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_player_large)
    val accent = if (cfg.bgStyle == "dynamic") palette.accent else ContextCompat.getColor(context, R.color.widget_accent)
    val onAccent = if (cfg.bgStyle == "dynamic") palette.onAccent else ContextCompat.getColor(context, R.color.widget_on_accent)

    applyBackground(views, 380, 220, 34f, cfg, palette)

    val hasTrack = snapshot.title.isNotBlank()
    views.setTextViewText(R.id.widget_title, if (hasTrack) snapshot.title else WidgetStrings.startMyWave(lang))
    views.setTextViewText(R.id.widget_artist, if (hasTrack) snapshot.artist.ifBlank { WidgetStrings.appName() } else WidgetStrings.tapToStart(lang))
    views.setTextViewText(R.id.widget_badge, if (snapshot.isWave) WidgetStrings.myWave(lang) else WidgetStrings.appName())

    if (coverBmp != null) {
      views.setImageViewBitmap(R.id.widget_cover, WidgetGraphics.roundCorners(coverBmp, 220, 30f))
    } else {
      views.setImageViewResource(R.id.widget_cover, R.drawable.widget_cover_placeholder)
    }

    if (cfg.showControls) {
      views.setViewVisibility(R.id.widget_controls_container, View.VISIBLE)
      val reactionVis = if (cfg.showReactions) View.VISIBLE else View.GONE
      views.setViewVisibility(R.id.widget_btn_dislike, reactionVis)
      views.setViewVisibility(R.id.widget_btn_like, reactionVis)

      views.setImageViewResource(
        R.id.widget_btn_play,
        if (snapshot.isPlaying) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
      )
      views.setInt(R.id.widget_btn_play, "setColorFilter", onAccent)
      views.setImageViewBitmap(R.id.widget_play_bg, WidgetGraphics.renderAccentCircle(124, accent))
      views.setImageViewResource(
        R.id.widget_btn_dislike,
        if (snapshot.isDisliked) R.drawable.ic_media_dislike_filled else R.drawable.ic_media_dislike,
      )
      views.setImageViewResource(
        R.id.widget_btn_like,
        if (snapshot.isLiked) R.drawable.ic_media_like_filled else R.drawable.ic_media_like,
      )
    } else {
      views.setViewVisibility(R.id.widget_controls_container, View.GONE)
    }

    val serviceAlive = MediaPlaybackService.isServiceAlive()
    views.setOnClickPendingIntent(R.id.widget_root, WidgetActionReceiver.pendingOpenApp(context, 200))
    views.setOnClickPendingIntent(
      R.id.widget_btn_dislike,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_DISLIKE, 201)
      } else {
        WidgetActionReceiver.pendingMediaCommand(context, 201, WidgetActionReceiver.ACTION_DISLIKE, "dislike")
      },
    )
    views.setOnClickPendingIntent(
      R.id.widget_btn_prev,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_PREV, 202)
      } else {
        WidgetActionReceiver.pendingMediaCommand(context, 202, WidgetActionReceiver.ACTION_PREV, "prev")
      },
    )
    views.setOnClickPendingIntent(
      R.id.widget_play_wrap,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_PLAY_PAUSE, 203)
      } else {
        WidgetActionReceiver.pendingResumeOrWave(context, 203)
      },
    )
    views.setOnClickPendingIntent(
      R.id.widget_btn_next,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_NEXT, 204)
      } else {
        WidgetActionReceiver.pendingMediaCommand(context, 204, WidgetActionReceiver.ACTION_NEXT, "next")
      },
    )
    views.setOnClickPendingIntent(
      R.id.widget_btn_like,
      if (serviceAlive) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_LIKE, 205)
      } else {
        WidgetActionReceiver.pendingMediaCommand(context, 205, WidgetActionReceiver.ACTION_LIKE, "like")
      },
    )
    return views
  }

  private fun buildMyWaveViews(
    context: Context,
    snapshot: PlaybackSnapshot,
    lang: String,
    coverBmp: Bitmap?,
    palette: DynamicPalette,
    cfg: WidgetConfig,
    options: Bundle?,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_my_wave)
    val accent = if (cfg.bgStyle == "dynamic") palette.accent else ContextCompat.getColor(context, R.color.widget_accent)
    val onAccent = if (cfg.bgStyle == "dynamic") palette.onAccent else ContextCompat.getColor(context, R.color.widget_on_accent)
    val isWaveActive = snapshot.isWave && snapshot.isPlaying

    val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 110) ?: 110
    val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110) ?: 110
    val isTiny = minW < 108 || minH < 100

    applyBackground(views, 220, 220, 34f, cfg, palette)

    views.setImageViewBitmap(R.id.widget_wave_play_bg, WidgetGraphics.renderAccentCircle(120, accent))
    views.setImageViewResource(
      R.id.widget_wave_play_icon,
      if (isWaveActive) R.drawable.ic_widget_pause else R.drawable.ic_widget_wave,
    )
    views.setInt(R.id.widget_wave_play_icon, "setColorFilter", onAccent)

    if (isTiny) {
      views.setViewVisibility(R.id.widget_wave_text_group, View.GONE)
    } else {
      views.setViewVisibility(R.id.widget_wave_text_group, View.VISIBLE)
      views.setTextViewText(R.id.widget_wave_title, WidgetStrings.myWave(lang))
      val statusText = when {
        isWaveActive -> WidgetStrings.wavePlaying(lang)
        snapshot.isWave && snapshot.title.isNotBlank() -> WidgetStrings.wavePaused(lang)
        else -> WidgetStrings.tapToStart(lang)
      }
      views.setTextViewText(R.id.widget_wave_status, statusText)
      val trackLine = if (snapshot.isWave && snapshot.title.isNotBlank()) snapshot.title else snapshot.waveLabel
      views.setTextViewText(R.id.widget_wave_track, trackLine)
      views.setViewVisibility(R.id.widget_wave_track, if (trackLine.isBlank()) View.GONE else View.VISIBLE)
    }

    val canToggleWaveInBackground = MediaPlaybackService.isServiceAlive() && snapshot.isWave
    views.setOnClickPendingIntent(
      R.id.widget_root,
      if (canToggleWaveInBackground) {
        WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_TOGGLE_WAVE, 300)
      } else {
        WidgetActionReceiver.pendingStartWave(context, 300)
      },
    )
    return views
  }

  private fun buildStatsViews(
    context: Context,
    appWidgetId: Int,
    lang: String,
    palette: DynamicPalette,
    cfg: WidgetConfig,
    options: Bundle?,
  ): RemoteViews {
    val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250) ?: 250
    val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110) ?: 110
    val isCompact = minW < 150 || minH < 95
    val layoutId = if (isCompact) R.layout.widget_stats_compact else R.layout.widget_stats
    val views = RemoteViews(context.packageName, layoutId)

    val period = cfg.statsPeriod
    val snapshot = WidgetStore.getStatsSnapshot(context, period)
    val metrics = cfg.statsMetrics.toSet()

    applyBackground(
      views = views,
      widthPx = if (isCompact) 180 else 360,
      heightPx = if (isCompact) 240 else 200,
      radiusPx = 32f,
      cfg = cfg,
      palette = palette,
    )

    views.setTextViewText(R.id.widget_stats_period, WidgetStrings.periodLabel(period, lang))
    if (!isCompact) {
      views.setTextViewText(R.id.widget_stats_title, WidgetStrings.statsTitle(lang))
    }

    val showDuration = "duration" in metrics
    val showPlays = "plays" in metrics
    val showStreak = "streak" in metrics
    val showTopArtist = "top_artist" in metrics
    val showTopTrack = "top_track" in metrics

    if (snapshot == null) {
      views.setTextViewText(R.id.widget_stats_duration, "—")
      views.setViewVisibility(R.id.widget_stats_duration, View.VISIBLE)
      views.setTextViewText(R.id.widget_stats_plays, WidgetStrings.statsEmpty(lang))
      views.setViewVisibility(R.id.widget_stats_plays, View.VISIBLE)
      views.setViewVisibility(R.id.widget_stats_streak, View.GONE)
      if (isCompact) {
        views.setViewVisibility(R.id.widget_stats_top_artist, View.GONE)
        views.setViewVisibility(R.id.widget_stats_top_track, View.GONE)
      } else {
        views.setViewVisibility(R.id.widget_stats_tops, View.GONE)
      }
    } else {
      views.setViewVisibility(R.id.widget_stats_duration, if (showDuration) View.VISIBLE else View.GONE)
      views.setTextViewText(R.id.widget_stats_duration, WidgetStrings.formatDuration(snapshot.totalSeconds, lang))

      views.setViewVisibility(R.id.widget_stats_plays, if (showPlays) View.VISIBLE else View.GONE)
      views.setTextViewText(R.id.widget_stats_plays, WidgetStrings.formatPlays(snapshot.totalPlays, lang))

      views.setViewVisibility(R.id.widget_stats_streak, if (showStreak) View.VISIBLE else View.GONE)
      views.setTextViewText(R.id.widget_stats_streak, WidgetStrings.formatStreak(snapshot.streakDays, lang))

      val artistText = snapshot.topArtist.ifBlank { "—" }
      val trackText = if (snapshot.topTrackTitle.isNotBlank()) {
        if (snapshot.topTrackArtist.isNotBlank()) "${snapshot.topTrackTitle} — ${snapshot.topTrackArtist}"
        else snapshot.topTrackTitle
      } else {
        "—"
      }

      if (isCompact) {
        views.setViewVisibility(R.id.widget_stats_top_artist, if (showTopArtist) View.VISIBLE else View.GONE)
        views.setTextViewText(R.id.widget_stats_top_artist, artistText)
        views.setViewVisibility(R.id.widget_stats_top_track, if (showTopTrack) View.VISIBLE else View.GONE)
        views.setTextViewText(R.id.widget_stats_top_track, trackText)
      } else {
        val anyTop = showTopArtist || showTopTrack
        views.setViewVisibility(R.id.widget_stats_tops, if (anyTop) View.VISIBLE else View.GONE)
        views.setViewVisibility(R.id.widget_stats_top_artist_group, if (showTopArtist) View.VISIBLE else View.GONE)
        views.setTextViewText(R.id.widget_stats_top_artist_label, WidgetStrings.topArtistLabel(lang))
        views.setTextViewText(R.id.widget_stats_top_artist, artistText)

        views.setViewVisibility(R.id.widget_stats_top_track_group, if (showTopTrack) View.VISIBLE else View.GONE)
        views.setTextViewText(R.id.widget_stats_top_track_label, WidgetStrings.topTrackLabel(lang))
        views.setTextViewText(R.id.widget_stats_top_track, trackText)
      }
    }

    views.setOnClickPendingIntent(
      R.id.widget_root,
      WidgetActionReceiver.pendingOpenStats(context, 400 + (appWidgetId % 500)),
    )
    return views
  }

  private fun buildPinnedItemViews(
    context: Context,
    appWidgetId: Int,
    lang: String,
    cfg: WidgetConfig,
    options: Bundle?,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_pinned_item)
    val entity = WidgetStore.getPinnedItem(context, appWidgetId)
    val coverBmp = if (entity != null) WidgetStore.loadPinnedCover(context, appWidgetId) else null
    val palette = WidgetGraphics.extractDynamicColors(coverBmp)

    val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 110) ?: 110
    val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110) ?: 110
    val isTiny = minW < 100 || minH < 95
    val aspect = (minW.coerceAtLeast(40).toFloat() / minH.coerceAtLeast(40).toFloat()).coerceIn(0.45f, 2.6f)
    val targetW = if (aspect >= 1f) 280 else (280f * aspect).toInt().coerceAtLeast(140)
    val targetH = if (aspect >= 1f) (280f / aspect).toInt().coerceAtLeast(140) else 280

    val showTextNow = cfg.showText && !isTiny
    val accent = if (cfg.bgStyle == "dynamic") palette.accent else ContextCompat.getColor(context, R.color.widget_accent)
    val onAccent = if (cfg.bgStyle == "dynamic") palette.onAccent else ContextCompat.getColor(context, R.color.widget_on_accent)

    if (entity == null) {
      val fallbackBg = WidgetGraphics.renderRoundedGradientBackground(
        widthPx = targetW,
        heightPx = targetH,
        radiusPx = 32f,
        startColor = DARK_BG_START,
        endColor = DARK_BG_END,
        alphaPercent = cfg.effectiveOpacity().coerceAtLeast(70),
      )
      if (fallbackBg != null) {
        views.setImageViewBitmap(R.id.widget_pinned_cover, fallbackBg)
      } else {
        views.setImageViewResource(R.id.widget_pinned_cover, R.drawable.widget_cover_placeholder)
      }
      views.setViewVisibility(R.id.widget_pinned_text_wrap, if (isTiny) View.GONE else View.VISIBLE)
      views.setTextViewText(R.id.widget_pinned_badge, WidgetStrings.appName())
      views.setTextViewText(R.id.widget_pinned_title, WidgetStrings.pinnedEmptyTitle(lang))
      views.setTextViewText(R.id.widget_pinned_subtitle, WidgetStrings.pinnedEmptySubtitle(lang))
      views.setViewVisibility(R.id.widget_pinned_play_wrap, View.VISIBLE)
      views.setImageViewBitmap(R.id.widget_pinned_play_bg, WidgetGraphics.renderAccentCircle(76, accent))
      views.setInt(R.id.widget_pinned_play_icon, "setColorFilter", onAccent)

      val configIntent = Intent(context, WidgetConfigActivity::class.java).apply {
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val configPi = PendingIntent.getActivity(
        context,
        5000 + appWidgetId,
        configIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      views.setOnClickPendingIntent(R.id.widget_root, configPi)
      return views
    }

    if (coverBmp != null) {
      val fullCover = WidgetGraphics.renderFullBleedCover(
        source = coverBmp,
        widthPx = targetW,
        heightPx = targetH,
        radiusPx = 32f,
        addBottomScrim = showTextNow,
      )
      views.setImageViewBitmap(R.id.widget_pinned_cover, fullCover)
    } else {
      val fallback = WidgetGraphics.renderRoundedGradientBackground(
        widthPx = targetW,
        heightPx = targetH,
        radiusPx = 32f,
        startColor = palette.bgStart,
        endColor = palette.bgEnd,
        alphaPercent = cfg.effectiveOpacity().coerceAtLeast(80),
      )
      if (fallback != null) {
        views.setImageViewBitmap(R.id.widget_pinned_cover, fallback)
      } else {
        views.setImageViewResource(R.id.widget_pinned_cover, R.drawable.widget_cover_placeholder)
      }
    }

    if (showTextNow) {
      views.setViewVisibility(R.id.widget_pinned_text_wrap, View.VISIBLE)
      views.setTextViewText(R.id.widget_pinned_badge, WidgetStrings.entityBadge(entity.type, lang))
      views.setTextViewText(R.id.widget_pinned_title, entity.title.ifBlank { WidgetStrings.appName() })
      views.setTextViewText(R.id.widget_pinned_subtitle, entity.subtitle)
      views.setViewVisibility(
        R.id.widget_pinned_subtitle,
        if (entity.subtitle.isBlank()) View.GONE else View.VISIBLE,
      )
    } else {
      views.setViewVisibility(R.id.widget_pinned_text_wrap, View.GONE)
    }

    if (cfg.showPlayIcon) {
      views.setViewVisibility(R.id.widget_pinned_play_wrap, View.VISIBLE)
      views.setImageViewBitmap(R.id.widget_pinned_play_bg, WidgetGraphics.renderAccentCircle(76, accent))
      views.setInt(R.id.widget_pinned_play_icon, "setColorFilter", onAccent)
    } else {
      views.setViewVisibility(R.id.widget_pinned_play_wrap, View.GONE)
    }

    views.setOnClickPendingIntent(
      R.id.widget_root,
      WidgetActionReceiver.pendingPlayPinned(context, appWidgetId, entity),
    )
    return views
  }

  fun canPinWidgets(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
    return try {
      AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported
    } catch (_: Exception) {
      false
    }
  }

  fun requestPinWidget(
    activity: Activity,
    kind: String,
    pinnedItem: PinnedEntity? = null,
  ): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
    val manager = AppWidgetManager.getInstance(activity)
    if (!manager.isRequestPinAppWidgetSupported) return false

    val providerClass = when (kind) {
      "player_compact" -> PlayerCompactWidgetProvider::class.java
      "player_large" -> PlayerLargeWidgetProvider::class.java
      "my_wave" -> MyWaveWidgetProvider::class.java
      "stats" -> StatsWidgetProvider::class.java
      "pinned_item" -> PinnedItemWidgetProvider::class.java
      else -> return false
    }

    val provider = ComponentName(activity, providerClass)
    val callbackPi = if (pinnedItem != null && kind == "pinned_item") {
      val callbackIntent = Intent(activity, WidgetPinReceiver::class.java).apply {
        action = WidgetPinReceiver.ACTION_PIN_CALLBACK
        putExtra(WidgetPinReceiver.EXTRA_ENTITY_JSON, pinnedItem.toJson().toString())
      }
      val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
      } else {
        PendingIntent.FLAG_UPDATE_CURRENT
      }
      PendingIntent.getBroadcast(
        activity,
        System.currentTimeMillis().toInt(),
        callbackIntent,
        flags,
      )
    } else {
      null
    }

    return try {
      manager.requestPinAppWidget(provider, null, callbackPi)
    } catch (_: Exception) {
      false
    }
  }
}
