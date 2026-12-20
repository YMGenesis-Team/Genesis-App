package app.genesis.yandexmusic.widgets

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import app.genesis.yandexmusic.R

object WidgetUpdater {
  fun updateAllWidgets(context: Context) {
    updatePlayerWidgets(context)
    updateStatsWidgets(context)
    updatePinnedWidgets(context)
  }

  fun updatePlayerWidgets(context: Context) {
    val appCtx = context.applicationContext
    val manager = AppWidgetManager.getInstance(appCtx)
    val snapshot = WidgetStore.getPlayback(appCtx)
    val lang = WidgetStore.getLanguage(appCtx)
    val coverBmp = WidgetStore.loadCurrentCover(appCtx)
    val palette = WidgetGraphics.extractDynamicColors(coverBmp)

    // 1. Compact player (4x1)
    val compactIds = manager.getAppWidgetIds(ComponentName(appCtx, PlayerCompactWidgetProvider::class.java))
    for (id in compactIds) {
      val views = buildCompactPlayerViews(appCtx, snapshot, lang, coverBmp, palette)
      manager.updateAppWidget(id, views)
    }

    // 2. Expanded player (4x2)
    val largeIds = manager.getAppWidgetIds(ComponentName(appCtx, PlayerLargeWidgetProvider::class.java))
    for (id in largeIds) {
      val views = buildLargePlayerViews(appCtx, snapshot, lang, coverBmp, palette)
      manager.updateAppWidget(id, views)
    }

    // 3. My Wave (2x2)
    val waveIds = manager.getAppWidgetIds(ComponentName(appCtx, MyWaveWidgetProvider::class.java))
    for (id in waveIds) {
      val views = buildMyWaveViews(appCtx, snapshot, lang)
      manager.updateAppWidget(id, views)
    }
  }

  fun updateStatsWidgets(context: Context, specificWidgetId: Int? = null) {
    val appCtx = context.applicationContext
    val manager = AppWidgetManager.getInstance(appCtx)
    val lang = WidgetStore.getLanguage(appCtx)
    val ids = if (specificWidgetId != null) {
      intArrayOf(specificWidgetId)
    } else {
      manager.getAppWidgetIds(ComponentName(appCtx, StatsWidgetProvider::class.java))
    }
    for (id in ids) {
      val options = manager.getAppWidgetOptions(id)
      val views = buildStatsViews(appCtx, id, lang, options)
      manager.updateAppWidget(id, views)
    }
  }

  fun updatePinnedWidgets(context: Context, specificWidgetId: Int? = null) {
    val appCtx = context.applicationContext
    val manager = AppWidgetManager.getInstance(appCtx)
    val lang = WidgetStore.getLanguage(appCtx)
    val ids = if (specificWidgetId != null) {
      intArrayOf(specificWidgetId)
    } else {
      manager.getAppWidgetIds(ComponentName(appCtx, PinnedItemWidgetProvider::class.java))
    }
    for (id in ids) {
      val views = buildPinnedItemViews(appCtx, id, lang)
      manager.updateAppWidget(id, views)
    }
  }

  private fun buildCompactPlayerViews(
    context: Context,
    snapshot: PlaybackSnapshot,
    lang: String,
    coverBmp: android.graphics.Bitmap?,
    palette: DynamicPalette,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_player_compact)
    val bgBmp = WidgetGraphics.renderRoundedGradientBackground(
      widthPx = 380,
      heightPx = 110,
      radiusPx = 28f,
      startColor = palette.bgStart,
      endColor = palette.bgEnd,
    )
    views.setImageViewBitmap(R.id.widget_bg, bgBmp)

    val hasTrack = snapshot.title.isNotBlank()
    views.setTextViewText(R.id.widget_title, if (hasTrack) snapshot.title else WidgetStrings.startMyWave(lang))
    views.setTextViewText(R.id.widget_artist, if (hasTrack) snapshot.artist.ifBlank { WidgetStrings.appName() } else WidgetStrings.appName())

    if (coverBmp != null) {
      val rounded = WidgetGraphics.roundCorners(coverBmp, 128, 22f)
      views.setImageViewBitmap(R.id.widget_cover, rounded)
    } else {
      views.setImageViewResource(R.id.widget_cover, R.drawable.widget_cover_placeholder)
    }

    views.setImageViewResource(
      R.id.widget_btn_play,
      if (snapshot.isPlaying) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
    )
    views.setInt(R.id.widget_btn_play, "setColorFilter", palette.onAccent)
    views.setImageViewBitmap(
      R.id.widget_play_bg,
      WidgetGraphics.renderAccentCircle(96, palette.accent),
    )

    views.setImageViewResource(
      R.id.widget_btn_like,
      if (snapshot.isLiked) R.drawable.ic_media_like_filled else R.drawable.ic_media_like,
    )

    views.setOnClickPendingIntent(R.id.widget_root, WidgetActionReceiver.pendingOpenApp(context, 100))
    views.setOnClickPendingIntent(R.id.widget_btn_like, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_LIKE, 101))
    views.setOnClickPendingIntent(R.id.widget_play_wrap, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_PLAY_PAUSE, 102))
    views.setOnClickPendingIntent(R.id.widget_btn_next, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_NEXT, 103))
    return views
  }

  private fun buildLargePlayerViews(
    context: Context,
    snapshot: PlaybackSnapshot,
    lang: String,
    coverBmp: android.graphics.Bitmap?,
    palette: DynamicPalette,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_player_large)
    val bgBmp = WidgetGraphics.renderRoundedGradientBackground(
      widthPx = 380,
      heightPx = 220,
      radiusPx = 32f,
      startColor = palette.bgStart,
      endColor = palette.bgEnd,
    )
    views.setImageViewBitmap(R.id.widget_bg, bgBmp)

    val hasTrack = snapshot.title.isNotBlank()
    views.setTextViewText(R.id.widget_title, if (hasTrack) snapshot.title else WidgetStrings.startMyWave(lang))
    views.setTextViewText(R.id.widget_artist, if (hasTrack) snapshot.artist.ifBlank { WidgetStrings.appName() } else WidgetStrings.tapToStart(lang))
    views.setTextViewText(R.id.widget_badge, if (snapshot.isWave) WidgetStrings.myWave(lang) else WidgetStrings.appName())

    if (coverBmp != null) {
      val rounded = WidgetGraphics.roundCorners(coverBmp, 200, 28f)
      views.setImageViewBitmap(R.id.widget_cover, rounded)
    } else {
      views.setImageViewResource(R.id.widget_cover, R.drawable.widget_cover_placeholder)
    }

    views.setImageViewResource(
      R.id.widget_btn_play,
      if (snapshot.isPlaying) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
    )
    views.setInt(R.id.widget_btn_play, "setColorFilter", palette.onAccent)
    views.setImageViewBitmap(
      R.id.widget_play_bg,
      WidgetGraphics.renderAccentCircle(112, palette.accent),
    )

    views.setImageViewResource(
      R.id.widget_btn_dislike,
      if (snapshot.isDisliked) R.drawable.ic_media_dislike_filled else R.drawable.ic_media_dislike,
    )
    views.setImageViewResource(
      R.id.widget_btn_like,
      if (snapshot.isLiked) R.drawable.ic_media_like_filled else R.drawable.ic_media_like,
    )

    views.setOnClickPendingIntent(R.id.widget_root, WidgetActionReceiver.pendingOpenApp(context, 200))
    views.setOnClickPendingIntent(R.id.widget_btn_dislike, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_DISLIKE, 201))
    views.setOnClickPendingIntent(R.id.widget_btn_prev, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_PREV, 202))
    views.setOnClickPendingIntent(R.id.widget_play_wrap, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_PLAY_PAUSE, 203))
    views.setOnClickPendingIntent(R.id.widget_btn_next, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_NEXT, 204))
    views.setOnClickPendingIntent(R.id.widget_btn_like, WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_LIKE, 205))
    return views
  }

  private fun buildMyWaveViews(
    context: Context,
    snapshot: PlaybackSnapshot,
    lang: String,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_my_wave)
    val accent = ContextCompat.getColor(context, R.color.widget_accent)
    val onAccent = ContextCompat.getColor(context, R.color.widget_on_accent)
    val isWaveActive = snapshot.isWave && snapshot.isPlaying

    views.setTextViewText(R.id.widget_wave_title, WidgetStrings.myWave(lang))
    val statusText = when {
      isWaveActive -> WidgetStrings.wavePlaying(lang)
      snapshot.isWave && snapshot.title.isNotBlank() -> WidgetStrings.wavePaused(lang)
      else -> WidgetStrings.tapToStart(lang)
    }
    views.setTextViewText(R.id.widget_wave_status, statusText)
    views.setTextViewText(
      R.id.widget_wave_track,
      if (snapshot.isWave && snapshot.title.isNotBlank()) snapshot.title else snapshot.waveLabel,
    )

    views.setImageViewBitmap(
      R.id.widget_wave_play_bg,
      WidgetGraphics.renderAccentCircle(116, accent),
    )
    views.setImageViewResource(
      R.id.widget_wave_play_icon,
      if (isWaveActive) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
    )
    views.setInt(R.id.widget_wave_play_icon, "setColorFilter", onAccent)

    views.setOnClickPendingIntent(
      R.id.widget_root,
      WidgetActionReceiver.pendingAction(context, WidgetActionReceiver.ACTION_TOGGLE_WAVE, 300),
    )
    return views
  }

  private fun buildStatsViews(
    context: Context,
    appWidgetId: Int,
    lang: String,
    options: Bundle?,
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_stats)
    val period = WidgetStore.getStatsPeriod(context, appWidgetId)
    val snapshot = WidgetStore.getStatsSnapshot(context, period)
    val minWidth = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250) ?: 250
    val isCompact = minWidth < 195

    views.setTextViewText(R.id.widget_stats_title, WidgetStrings.statsTitle(lang))
    views.setTextViewText(R.id.widget_stats_period, WidgetStrings.periodLabel(period, lang))

    if (snapshot == null) {
      views.setTextViewText(R.id.widget_stats_duration, "—")
      views.setTextViewText(R.id.widget_stats_plays, WidgetStrings.statsEmpty(lang))
      views.setViewVisibility(R.id.widget_stats_tops, View.GONE)
    } else {
      views.setTextViewText(R.id.widget_stats_duration, WidgetStrings.formatDuration(snapshot.totalSeconds, lang))
      views.setTextViewText(R.id.widget_stats_plays, WidgetStrings.formatPlays(snapshot.totalPlays, lang))

      if (isCompact) {
        views.setViewVisibility(R.id.widget_stats_tops, View.GONE)
      } else {
        views.setViewVisibility(R.id.widget_stats_tops, View.VISIBLE)
        views.setTextViewText(R.id.widget_stats_top_artist_label, WidgetStrings.topArtistLabel(lang))
        views.setTextViewText(
          R.id.widget_stats_top_artist,
          snapshot.topArtist.ifBlank { "—" },
        )
        views.setTextViewText(R.id.widget_stats_top_track_label, WidgetStrings.topTrackLabel(lang))
        val trackText = if (snapshot.topTrackTitle.isNotBlank()) {
          if (snapshot.topTrackArtist.isNotBlank()) "${snapshot.topTrackTitle} — ${snapshot.topTrackArtist}"
          else snapshot.topTrackTitle
        } else {
          "—"
        }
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
  ): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_pinned_item)
    val entity = WidgetStore.getPinnedItem(context, appWidgetId)
    val coverBmp = if (entity != null) WidgetStore.loadPinnedCover(context, appWidgetId) else null
    val palette = WidgetGraphics.extractDynamicColors(coverBmp)

    val bgBmp = WidgetGraphics.renderRoundedGradientBackground(
      widthPx = 240,
      heightPx = 240,
      radiusPx = 32f,
      startColor = palette.bgStart,
      endColor = palette.bgEnd,
    )
    views.setImageViewBitmap(R.id.widget_bg, bgBmp)

    if (entity == null) {
      views.setTextViewText(R.id.widget_pinned_badge, WidgetStrings.appName())
      views.setTextViewText(R.id.widget_pinned_title, WidgetStrings.pinnedEmptyTitle(lang))
      views.setTextViewText(R.id.widget_pinned_subtitle, WidgetStrings.pinnedEmptySubtitle(lang))
      views.setImageViewResource(R.id.widget_pinned_cover, R.drawable.widget_cover_placeholder)
      views.setImageViewBitmap(
        R.id.widget_pinned_play_bg,
        WidgetGraphics.renderAccentCircle(76, palette.accent),
      )
      views.setInt(R.id.widget_pinned_play_icon, "setColorFilter", palette.onAccent)

      val configIntent = Intent(context, PinnedItemConfigActivity::class.java).apply {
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

    views.setTextViewText(R.id.widget_pinned_badge, WidgetStrings.entityBadge(entity.type, lang))
    views.setTextViewText(R.id.widget_pinned_title, entity.title.ifBlank { WidgetStrings.appName() })
    views.setTextViewText(R.id.widget_pinned_subtitle, entity.subtitle)

    if (coverBmp != null) {
      val radius = if (entity.type == "artist") 96f else 24f
      val rounded = WidgetGraphics.roundCorners(coverBmp, 160, radius)
      views.setImageViewBitmap(R.id.widget_pinned_cover, rounded)
    } else {
      views.setImageViewResource(R.id.widget_pinned_cover, R.drawable.widget_cover_placeholder)
    }

    views.setImageViewBitmap(
      R.id.widget_pinned_play_bg,
      WidgetGraphics.renderAccentCircle(76, palette.accent),
    )
    views.setInt(R.id.widget_pinned_play_icon, "setColorFilter", palette.onAccent)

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
