package app.genesis.yandexmusic.widgets

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.genesis.yandexmusic.MainActivity
import app.genesis.yandexmusic.MediaPlaybackService
import org.json.JSONObject

class WidgetActionReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_PLAY_PAUSE = "app.genesis.yandexmusic.widget.PLAY_PAUSE"
    const val ACTION_NEXT = "app.genesis.yandexmusic.widget.NEXT"
    const val ACTION_PREV = "app.genesis.yandexmusic.widget.PREV"
    const val ACTION_LIKE = "app.genesis.yandexmusic.widget.LIKE"
    const val ACTION_DISLIKE = "app.genesis.yandexmusic.widget.DISLIKE"
    const val ACTION_TOGGLE_WAVE = "app.genesis.yandexmusic.widget.TOGGLE_WAVE"
    const val ACTION_PLAY_PINNED = "app.genesis.yandexmusic.widget.PLAY_PINNED"
    const val ACTION_OPEN_APP = "app.genesis.yandexmusic.widget.OPEN_APP"
    const val ACTION_OPEN_STATS = "app.genesis.yandexmusic.widget.OPEN_STATS"

    const val EXTRA_ENTITY_TYPE = "entity_type"
    const val EXTRA_ENTITY_ID = "entity_id"
    const val EXTRA_ENTITY_ALBUM_ID = "entity_album_id"
    const val EXTRA_ENTITY_TITLE = "entity_title"
    const val EXTRA_ENTITY_SUBTITLE = "entity_subtitle"
    const val EXTRA_ENTITY_COVER = "entity_cover"

    fun pendingAction(context: Context, action: String, requestCode: Int): PendingIntent {
      val intent = Intent(context, WidgetActionReceiver::class.java).apply {
        this.action = action
      }
      return PendingIntent.getBroadcast(
        context,
        requestCode,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    private fun pendingActivityCommand(
      context: Context,
      requestCode: Int,
      commandJson: String,
      intentAction: String,
    ): PendingIntent {
      val launch = Intent(context, MainActivity::class.java).apply {
        action = intentAction
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP
        putExtra(MainActivity.EXTRA_WIDGET_COMMAND, commandJson)
      }
      return PendingIntent.getActivity(
        context,
        requestCode,
        launch,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    fun pendingOpenApp(context: Context, requestCode: Int): PendingIntent {
      val cmd = JSONObject().put("type", "open_now_playing").toString()
      return pendingActivityCommand(context, requestCode, cmd, ACTION_OPEN_APP)
    }

    fun pendingOpenStats(context: Context, requestCode: Int): PendingIntent {
      val cmd = JSONObject().put("type", "open_stats").toString()
      return pendingActivityCommand(context, requestCode, cmd, ACTION_OPEN_STATS)
    }

    fun pendingStartWave(context: Context, requestCode: Int): PendingIntent {
      val cmd = JSONObject().put("type", "start_wave").toString()
      return pendingActivityCommand(context, requestCode, cmd, ACTION_TOGGLE_WAVE)
    }

    fun pendingResumeOrWave(context: Context, requestCode: Int): PendingIntent {
      val cmd = JSONObject().put("type", "resume_or_wave").toString()
      return pendingActivityCommand(context, requestCode, cmd, ACTION_PLAY_PAUSE)
    }

    fun pendingMediaCommand(
      context: Context,
      requestCode: Int,
      broadcastAction: String,
      jsAction: String,
    ): PendingIntent {
      val cmd = JSONObject()
        .put("type", "media")
        .put("action", jsAction)
        .toString()
      return pendingActivityCommand(context, requestCode, cmd, broadcastAction)
    }

    fun pendingPlayPinned(
      context: Context,
      appWidgetId: Int,
      entity: PinnedEntity,
    ): PendingIntent {
      val cmd = JSONObject()
        .put("type", "play_entity")
        .put("entityType", entity.type)
        .put("id", entity.id)
        .put("albumId", entity.albumId)
        .put("title", entity.title)
        .put("subtitle", entity.subtitle)
        .put("coverUrl", entity.coverUrl)
        .toString()
      return pendingActivityCommand(
        context,
        10000 + appWidgetId,
        cmd,
        "$ACTION_PLAY_PINNED.$appWidgetId",
      )
    }
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_PLAY_PAUSE -> {
        if (MediaPlaybackService.isServiceAlive()) {
          val nextAction = if (MediaPlaybackService.isCurrentlyPlaying()) {
            MediaPlaybackService.ACTION_PAUSE
          } else {
            MediaPlaybackService.ACTION_PLAY
          }
          MediaPlaybackService.startOrDispatch(
            context,
            Intent(context, MediaPlaybackService::class.java).setAction(nextAction),
          )
        } else {
          WidgetStore.setPlaybackPlaying(context, false)
          WidgetUpdater.updatePlayerWidgets(context)
          val cmd = JSONObject().put("type", "resume_or_wave").toString()
          if (!MainActivity.dispatchWidgetCommandIfAlive(cmd)) {
            launchMainWithCommand(context, cmd)
          }
        }
      }
      ACTION_NEXT -> dispatchMediaOrLaunch(context, MediaPlaybackService.ACTION_NEXT, "next")
      ACTION_PREV -> dispatchMediaOrLaunch(context, MediaPlaybackService.ACTION_PREV, "prev")
      ACTION_LIKE -> dispatchMediaOrLaunch(context, MediaPlaybackService.ACTION_LIKE, "like")
      ACTION_DISLIKE -> dispatchMediaOrLaunch(context, MediaPlaybackService.ACTION_DISLIKE, "dislike")
      ACTION_TOGGLE_WAVE -> {
        val snapshot = WidgetStore.getPlayback(context)
        if (MediaPlaybackService.isServiceAlive() && snapshot.isWave) {
          val nextAction = if (MediaPlaybackService.isCurrentlyPlaying()) {
            MediaPlaybackService.ACTION_PAUSE
          } else {
            MediaPlaybackService.ACTION_PLAY
          }
          MediaPlaybackService.startOrDispatch(
            context,
            Intent(context, MediaPlaybackService::class.java).setAction(nextAction),
          )
        } else {
          if (!MediaPlaybackService.isServiceAlive()) {
            WidgetStore.setPlaybackPlaying(context, false)
          }
          WidgetUpdater.updatePlayerWidgets(context)
          val cmd = JSONObject().put("type", "start_wave").toString()
          if (!MainActivity.dispatchWidgetCommandIfAlive(cmd)) {
            launchMainWithCommand(context, cmd)
          }
        }
      }
      ACTION_PLAY_PINNED -> {
        WidgetUpdater.updatePinnedWidgets(context)
        val type = intent.getStringExtra(EXTRA_ENTITY_TYPE) ?: return
        val id = intent.getStringExtra(EXTRA_ENTITY_ID) ?: return
        val cmd = JSONObject()
          .put("type", "play_entity")
          .put("entityType", type)
          .put("id", id)
          .put("albumId", intent.getStringExtra(EXTRA_ENTITY_ALBUM_ID) ?: "")
          .put("title", intent.getStringExtra(EXTRA_ENTITY_TITLE) ?: "")
          .put("subtitle", intent.getStringExtra(EXTRA_ENTITY_SUBTITLE) ?: "")
          .put("coverUrl", intent.getStringExtra(EXTRA_ENTITY_COVER) ?: "")
          .toString()
        if (!MainActivity.dispatchWidgetCommandIfAlive(cmd)) {
          launchMainWithCommand(context, cmd)
        }
      }
      ACTION_OPEN_STATS -> {
        WidgetUpdater.updateStatsWidgets(context)
        val cmd = JSONObject().put("type", "open_stats").toString()
        if (!MainActivity.dispatchWidgetCommandIfAlive(cmd)) {
          launchMainWithCommand(context, cmd)
        }
      }
      ACTION_OPEN_APP -> {
        WidgetUpdater.updatePlayerWidgets(context)
        val cmd = JSONObject().put("type", "open_now_playing").toString()
        if (!MainActivity.dispatchWidgetCommandIfAlive(cmd)) {
          launchMainWithCommand(context, cmd)
        }
      }
    }
  }

  private fun dispatchMediaOrLaunch(context: Context, serviceAction: String, jsAction: String) {
    if (MediaPlaybackService.isServiceAlive()) {
      MediaPlaybackService.startOrDispatch(
        context,
        Intent(context, MediaPlaybackService::class.java).setAction(serviceAction),
      )
    } else {
      WidgetStore.setPlaybackPlaying(context, false)
      WidgetUpdater.updatePlayerWidgets(context)
      val cmd = JSONObject()
        .put("type", "media")
        .put("action", jsAction)
        .toString()
      if (!MainActivity.dispatchWidgetCommandIfAlive(cmd)) {
        launchMainWithCommand(context, cmd)
      }
    }
  }

  private fun launchMainWithCommand(context: Context, commandJson: String) {
    val launch = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or
        Intent.FLAG_ACTIVITY_SINGLE_TOP or
        Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(MainActivity.EXTRA_WIDGET_COMMAND, commandJson)
    }
    try {
      context.startActivity(launch)
    } catch (_: Exception) {
      // ignore if system blocks launch
    }
  }
}
