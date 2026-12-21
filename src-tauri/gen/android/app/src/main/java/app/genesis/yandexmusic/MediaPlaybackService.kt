package app.genesis.yandexmusic

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaDescription
import android.media.MediaMetadata
import android.media.audiofx.Equalizer
import android.media.browse.MediaBrowser
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.media.MediaBrowserService
import androidx.core.content.ContextCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import app.genesis.yandexmusic.widgets.WidgetStore
import app.genesis.yandexmusic.widgets.WidgetUpdater
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.net.URL
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.ln

class MediaPlaybackService : MediaBrowserService() {
  companion object {
    const val CHANNEL_ID = "genesis_media_playback"
    const val NOTIF_ID = 1001

    const val AUTO_PREFS = "genesis_auto_catalog"
    const val KEY_AUTO_CATALOG_JSON = "catalog_json"
    const val AUTO_ROOT_ID = "genesis_root"
    const val AUTO_NODE_LIKED = "node:liked"
    const val AUTO_NODE_PLAYLISTS = "node:playlists"
    const val AUTO_NODE_QUEUE = "node:queue"
    const val AUTO_WAVE_ID = "wave:my_wave"
    const val AUTO_ACTION_PLAY_LIKED = "action:play_liked"

    const val ACTION_LOAD = "app.genesis.yandexmusic.ACTION_LOAD"
    const val ACTION_UPDATE = "app.genesis.yandexmusic.ACTION_UPDATE"
    const val ACTION_PLAY = "app.genesis.yandexmusic.ACTION_PLAY"
    const val ACTION_PAUSE = "app.genesis.yandexmusic.ACTION_PAUSE"
    const val ACTION_NEXT = "app.genesis.yandexmusic.ACTION_NEXT"
    const val ACTION_PREV = "app.genesis.yandexmusic.ACTION_PREV"
    const val ACTION_LIKE = "app.genesis.yandexmusic.ACTION_LIKE"
    const val ACTION_DISLIKE = "app.genesis.yandexmusic.ACTION_DISLIKE"
    const val ACTION_DISMISS = "app.genesis.yandexmusic.ACTION_DISMISS"

    const val CUSTOM_ACTION_LIKE = "genesis_like"
    const val CUSTOM_ACTION_DISLIKE = "genesis_dislike"

    const val EXTRA_URL = "url"
    const val EXTRA_START_MS = "startMs"
    const val EXTRA_AUTOPLAY = "autoplay"
    const val EXTRA_TITLE = "title"
    const val EXTRA_ARTIST = "artist"
    const val EXTRA_ALBUM = "album"
    const val EXTRA_COVER_URL = "coverUrl"
    const val EXTRA_IS_PLAYING = "isPlaying"
    const val EXTRA_POSITION_MS = "positionMs"
    const val EXTRA_DURATION_MS = "durationMs"
    const val EXTRA_IS_LIKED = "isLiked"
    const val EXTRA_IS_DISLIKED = "isDisliked"
    const val EXTRA_PLAYBACK_SPEED = "playbackSpeed"

    @Volatile
    private var activeRef: WeakReference<MediaPlaybackService>? = null

    fun isServiceAlive(): Boolean = activeRef?.get()?.let { !it.isDestroyed } == true

    fun isCurrentlyPlaying(): Boolean = activeRef?.get()?.let { !it.isDestroyed && it.curPlaying } == true

    fun isRemoteModeActive(): Boolean =
      remoteModeFlag || (activeRef?.get()?.let { !it.isDestroyed && it.remoteMode } == true)

    fun isForegroundActive(): Boolean = activeRef?.get()?.let { !it.isDestroyed && it.isForeground } == true

    fun shouldKeepBackgroundWebViewAlive(): Boolean {
      val svc = activeRef?.get() ?: return false
      if (svc.isDestroyed) return false
      // Native ExoPlayer + native queue handles local background playback & auto-advance,
      // so WebView can safely sleep in background unless remote control is actively playing.
      return (svc.remoteMode || remoteModeFlag) && svc.curPlaying && svc.isForeground
    }

    fun syncQueueDirect(queueJson: String, currentIndex: Int, repeatMode: String) {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed) {
          svc.applyNativeQueue(queueJson, currentIndex, repeatMode)
        }
      }
    }

    fun getPlaybackSnapshotJson(consumeChanged: Boolean): String {
      val svc = activeRef?.get()
      if (svc == null || svc.isDestroyed) {
        return JSONObject().put("hasMedia", false).toString()
      }
      val hasMedia = svc.curPlaying || svc.exoPlayer.mediaItemCount > 0 || svc.nativeTrackId.isNotEmpty()
      val posMs = try {
        if (!svc.remoteMode && svc.exoPlayer.mediaItemCount > 0) {
          svc.exoPlayer.currentPosition.coerceAtLeast(0L)
        } else {
          svc.curPositionMs
        }
      } catch (_: Exception) {
        svc.curPositionMs
      }
      val durMs = try {
        if (!svc.remoteMode && svc.exoPlayer.mediaItemCount > 0 && svc.exoPlayer.duration > 0) {
          svc.exoPlayer.duration
        } else {
          svc.curDurationMs
        }
      } catch (_: Exception) {
        svc.curDurationMs
      }
      val changed = svc.nativeChangedWhileHeadless
      if (consumeChanged) {
        svc.nativeChangedWhileHeadless = false
      }
      return JSONObject()
        .put("hasMedia", hasMedia)
        .put("trackId", svc.nativeTrackId)
        .put("queueIndex", svc.nativeQueueIndex)
        .put("positionMs", posMs)
        .put("durationMs", durMs)
        .put("isPlaying", svc.curPlaying)
        .put("changedWhileHeadless", changed)
        .toString()
    }

    fun startOrDispatch(context: Context, intent: Intent) {
      val svc = activeRef?.get()
      if (svc != null && !svc.isDestroyed) {
        svc.mainHandler.post {
          if (!svc.isDestroyed) {
            svc.handleCommandIntent(intent)
          }
        }
        return
      }
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          ContextCompat.startForegroundService(context, intent)
        } else {
          context.startService(intent)
        }
      } catch (_: Exception) {
        // Avoid crashing with ForegroundServiceStartNotAllowedException on Android 12+
      }
    }

    fun playDirect() {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed && !svc.remoteMode && !remoteModeFlag && svc.exoPlayer.mediaItemCount > 0) {
          svc.ensureForeground()
          svc.exoPlayer.play()
        }
      }
    }

    fun pauseDirect() {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed && !svc.remoteMode && !remoteModeFlag) {
          svc.exoPlayer.pause()
        }
      }
    }

    fun seekDirect(positionMs: Long) {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed && !svc.remoteMode && !remoteModeFlag && svc.exoPlayer.mediaItemCount > 0) {
          val clamped = positionMs.coerceAtLeast(0L)
          svc.exoPlayer.seekTo(clamped)
          svc.curPositionMs = clamped
          svc.updateSessionAndNotification()
          svc.dispatchTimeUpdateToJs()
        }
      }
    }

    fun setVolumeDirect(volume: Float) {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed && !svc.remoteMode && !remoteModeFlag) {
          svc.exoPlayer.volume = volume.coerceIn(0f, 1f)
        }
      }
    }

    fun setKaraokeDirect(enabled: Boolean, strength: Float) {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed) {
          val clamped = strength.coerceIn(0.2f, 1f)
          svc.karaokeProcessor.enabled = enabled
          svc.karaokeProcessor.strength = clamped
          svc.updateAudioOffloadMode()
        }
      }
    }

    fun saveAutoCatalog(context: Context, json: String) {
      try {
        context.getSharedPreferences(AUTO_PREFS, Context.MODE_PRIVATE)
          .edit()
          .putString(KEY_AUTO_CATALOG_JSON, json)
          .apply()
      } catch (_: Exception) {
      }
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed) {
          try {
            svc.notifyChildrenChanged(AUTO_ROOT_ID)
            svc.notifyChildrenChanged(AUTO_NODE_LIKED)
            svc.notifyChildrenChanged(AUTO_NODE_PLAYLISTS)
          } catch (_: Exception) {
          }
        }
      }
    }

    fun setEqualizerDirect(enabled: Boolean, gainsJson: String) {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed) {
          svc.eqEnabled = enabled
          try {
            val arr = JSONArray(gainsJson)
            val next = FloatArray(10) { 0f }
            val n = minOf(arr.length(), 10)
            for (i in 0 until n) {
              next[i] = arr.optDouble(i, 0.0).toFloat().coerceIn(-12f, 12f)
            }
            svc.eqBands10 = next
          } catch (_: Exception) {
          }
          svc.updateAudioOffloadMode()
          svc.attachOrUpdateEqualizer()
        }
      }
    }

    @Volatile
    private var remoteModeFlag: Boolean = false

    fun setRemoteMode(enabled: Boolean) {
      remoteModeFlag = enabled
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed) {
          val wasRemote = svc.remoteMode
          svc.remoteMode = enabled
          if (enabled) {
            svc.mainHandler.removeCallbacks(svc.progressTicker)
            if (!wasRemote) {
              svc.curPlaying = false
            }
            if (svc.exoPlayer.playWhenReady || svc.exoPlayer.isPlaying) {
              svc.exoPlayer.playWhenReady = false
              svc.exoPlayer.pause()
            }
          } else if (wasRemote) {
            svc.curPlaying = svc.exoPlayer.isPlaying
            svc.curPositionMs = if (svc.exoPlayer.mediaItemCount > 0) {
              svc.exoPlayer.currentPosition.coerceAtLeast(0L)
            } else {
              0L
            }
            if (svc.exoPlayer.mediaItemCount > 0 && svc.exoPlayer.duration > 0) {
              svc.curDurationMs = svc.exoPlayer.duration
            }
            svc.curPlaybackSpeed = 1.0f
          }
          svc.updateSessionAndNotification()
        }
      }
    }

    fun pushPositionSnapshotToJs() {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (!svc.isDestroyed && !svc.remoteMode && !remoteModeFlag && svc.exoPlayer.mediaItemCount > 0) {
          svc.dispatchTimeUpdateToJs()
        }
      }
    }

    fun setActivityVisible(visible: Boolean) {
      val svc = activeRef?.get() ?: return
      svc.mainHandler.post {
        if (svc.isDestroyed) return@post
        svc.mainHandler.removeCallbacks(svc.progressTicker)
        if (visible && svc.curPlaying && !svc.isForeground) {
          svc.ensureForeground()
        }
        if (visible && !svc.remoteMode && !remoteModeFlag && svc.exoPlayer.isPlaying) {
          svc.dispatchTimeUpdateToJs()
          svc.mainHandler.postDelayed(svc.progressTicker, 500L)
        }
      }
    }
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private lateinit var mediaSession: MediaSession
  private val karaokeProcessor = KaraokeAudioProcessor()
  private var systemEqualizer: Equalizer? = null
  private var eqEnabled: Boolean = false
  private var eqBands10: FloatArray = FloatArray(10) { 0f }
  private lateinit var exoPlayer: ExoPlayer

  private fun updateAudioOffloadMode() {
    if (!::exoPlayer.isInitialized || isDestroyed) return
    val needsSoftware = karaokeProcessor.enabled || (eqEnabled && eqBands10.any { abs(it) > 0.05f })
    val offloadMode = if (needsSoftware) {
      TrackSelectionParameters.AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_DISABLED
    } else {
      TrackSelectionParameters.AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_ENABLED
    }
    val offloadPrefs = TrackSelectionParameters.AudioOffloadPreferences.Builder()
      .setAudioOffloadMode(offloadMode)
      .setIsGaplessSupportRequired(false)
      .setIsSpeedChangeSupportRequired(false)
      .build()
    exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters
      .buildUpon()
      .setAudioOffloadPreferences(offloadPrefs)
      .build()
  }

  private fun releaseEqualizer() {
    try {
      systemEqualizer?.release()
    } catch (_: Exception) {
    }
    systemEqualizer = null
  }

  private fun attachOrUpdateEqualizer() {
    if (!::exoPlayer.isInitialized || isDestroyed) return
    val sessionId = try {
      exoPlayer.audioSessionId
    } catch (_: Exception) {
      return
    }
    if (sessionId == C.AUDIO_SESSION_ID_UNSET || sessionId == 0) return

    val eq = systemEqualizer ?: try {
      Equalizer(0, sessionId).also { systemEqualizer = it }
    } catch (_: Exception) {
      return
    }

    try {
      eq.enabled = eqEnabled
      val numBands = eq.numberOfBands.toInt()
      if (numBands <= 0) return
      val range = eq.bandLevelRange
      val minMb = range[0].toInt()
      val maxMb = range[1].toInt()
      val srcFreqs = floatArrayOf(32f, 64f, 125f, 250f, 500f, 1000f, 2000f, 4000f, 8000f, 16000f)

      for (band in 0 until numBands) {
        val centerHz = (eq.getCenterFreq(band.toShort()) / 1000f).coerceAtLeast(20f)
        val logCenter = ln(centerHz)
        var bestGainDb = 0f

        when {
          centerHz <= srcFreqs.first() -> bestGainDb = eqBands10.first()
          centerHz >= srcFreqs.last() -> bestGainDb = eqBands10.last()
          else -> {
            for (i in 0 until srcFreqs.size - 1) {
              val f0 = srcFreqs[i]
              val f1 = srcFreqs[i + 1]
              if (centerHz >= f0 && centerHz <= f1) {
                val t = ((logCenter - ln(f0)) / (ln(f1) - ln(f0))).coerceIn(0f, 1f)
                bestGainDb = eqBands10[i] + (eqBands10[i + 1] - eqBands10[i]) * t
                break
              }
            }
          }
        }

        val mb = (bestGainDb * 100f).toInt().coerceIn(minMb, maxMb).toShort()
        eq.setBandLevel(band.toShort(), mb)
      }
    } catch (_: Exception) {
    }
  }
  private val ioPool = Executors.newSingleThreadExecutor()

  @Volatile
  private var isDestroyed = false
  @Volatile
  private var isForeground = false
  @Volatile
  private var remoteMode = false

  private data class NativeQueueItem(
    val trackId: String,
    val streamUrl: String,
    val title: String,
    val artist: String,
    val album: String,
    val coverUrl: String,
    val durationMs: Long,
    val isLiked: Boolean,
    val isDisliked: Boolean,
  )

  private var nativeQueue: List<NativeQueueItem> = emptyList()
  @Volatile
  private var nativeQueueIndex: Int = -1
  private var nativeRepeatMode: String = "off"
  @Volatile
  private var nativeTrackId: String = ""
  @Volatile
  private var nativeChangedWhileHeadless: Boolean = false
  private var lastWidgetSignature: String = ""

  private var curTitle: String = "Genesis"
  private var curArtist: String = ""
  private var curAlbum: String = ""
  private var curCoverUrl: String = ""
  private var curBitmap: Bitmap? = null
  @Volatile
  private var curPlaying: Boolean = false
  private var curPositionMs: Long = 0L
  private var curDurationMs: Long = 0L
  private var curPlaybackSpeed: Float = 1.0f
  private var curLiked: Boolean = false
  private var curDisliked: Boolean = false
  private var currentMediaUrl: String = ""

  private val progressTicker = object : Runnable {
    override fun run() {
      if (isDestroyed || remoteMode || remoteModeFlag || !exoPlayer.isPlaying || !MainActivity.isActivityVisible) return
      dispatchTimeUpdateToJs()
      mainHandler.postDelayed(this, 500L)
    }
  }

  override fun onCreate() {
    super.onCreate()
    isDestroyed = false
    remoteMode = remoteModeFlag
    activeRef = WeakReference(this)
    createChannel()

    val audioAttrs = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
      .build()

    val renderersFactory = object : DefaultRenderersFactory(this) {
      override fun buildAudioSink(
        context: Context,
        enableFloatOutput: Boolean,
        enableAudioTrackPlaybackParams: Boolean,
      ): AudioSink {
        return DefaultAudioSink.Builder(context)
          .setAudioProcessors(arrayOf(karaokeProcessor))
          .setEnableFloatOutput(enableFloatOutput)
          .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
          .build()
      }
    }

    exoPlayer = ExoPlayer.Builder(this, renderersFactory)
      .setAudioAttributes(audioAttrs, /* handleAudioFocus = */ true)
      .setHandleAudioBecomingNoisy(true)
      .setWakeMode(C.WAKE_MODE_LOCAL)
      .build()

    val offloadPrefs = TrackSelectionParameters.AudioOffloadPreferences.Builder()
      .setAudioOffloadMode(TrackSelectionParameters.AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_ENABLED)
      .setIsGaplessSupportRequired(false)
      .setIsSpeedChangeSupportRequired(false)
      .build()

    exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters
      .buildUpon()
      .setAudioOffloadPreferences(offloadPrefs)
      .build()

    exoPlayer.addListener(object : Player.Listener {
      override fun onAudioSessionIdChanged(audioSessionId: Int) {
        if (isDestroyed) return
        releaseEqualizer()
        attachOrUpdateEqualizer()
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isDestroyed || remoteMode || remoteModeFlag) return
        curPlaying = isPlaying
        curPositionMs = exoPlayer.currentPosition.coerceAtLeast(0L)
        if (exoPlayer.duration > 0) {
          curDurationMs = exoPlayer.duration
        }
        if (isPlaying) {
          ensureForeground()
        } else if (!MainActivity.isActivityVisible) {
          detachForegroundCompat()
        }
        updateSessionAndNotification()

        val payload = JSONObject().put("playing", isPlaying).toString()
        MainActivity.dispatchNativeAudioEvent("playState", payload)
        dispatchTimeUpdateToJs()

        mainHandler.removeCallbacks(progressTicker)
        if (isPlaying && MainActivity.isActivityVisible) {
          mainHandler.postDelayed(progressTicker, 500L)
        } else if (!isPlaying && !MainActivity.isActivityVisible) {
          MainActivity.pauseWebViewIfBackground()
        }
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        if (isDestroyed || remoteMode || remoteModeFlag) return
        if (playbackState == Player.STATE_READY) {
          if (exoPlayer.duration > 0) {
            curDurationMs = exoPlayer.duration
          }
          curPositionMs = exoPlayer.currentPosition.coerceAtLeast(0L)
          updateSessionAndNotification()
          dispatchTimeUpdateToJs()
        } else if (playbackState == Player.STATE_ENDED) {
          curPlaying = false
          mainHandler.removeCallbacks(progressTicker)
          if (MainActivity.isWebViewActiveForJs()) {
            updateSessionAndNotification()
            MainActivity.dispatchNativeAudioEvent("ended", "{}")
          } else if (!advanceNativeQueue(forward = true, fromEnded = true)) {
            updateSessionAndNotification()
            MainActivity.dispatchNativeAudioEventWakeIfAlive("ended", "{}")
          }
        }
      }

      override fun onPlayerError(error: PlaybackException) {
        if (isDestroyed || remoteMode || remoteModeFlag) return
        curPlaying = false
        mainHandler.removeCallbacks(progressTicker)
        updateSessionAndNotification()
        val msg = error.message ?: "Ошибка воспроизведения (${error.errorCodeName})"
        val payload = JSONObject().put("message", msg).toString()
        MainActivity.dispatchNativeAudioEvent("error", payload)
      }
    })

    mediaSession = MediaSession(this, "GenesisMediaSession").apply {
      setCallback(object : MediaSession.Callback() {
        override fun onPlay() {
          mainHandler.post {
            if (!isDestroyed) {
              if (!remoteMode && !remoteModeFlag && exoPlayer.mediaItemCount > 0) {
                ensureForeground()
                exoPlayer.play()
              } else {
                MainActivity.dispatchMediaAction("play", 0.0)
              }
            }
          }
        }

        override fun onPause() {
          mainHandler.post {
            if (!isDestroyed) {
              if (!remoteMode && !remoteModeFlag && exoPlayer.mediaItemCount > 0) {
                exoPlayer.pause()
              } else {
                MainActivity.dispatchMediaAction("pause", 0.0)
              }
            }
          }
        }

        override fun onPlayFromMediaId(mediaId: String?, extras: Bundle?) {
          if (mediaId.isNullOrBlank()) return
          mainHandler.post {
            if (!isDestroyed) {
              handleAutoPlayMediaId(mediaId)
            }
          }
        }

        override fun onSkipToNext() {
          mainHandler.post {
            if (!isDestroyed) {
              handleSkipAction(forward = true)
            }
          }
        }

        override fun onSkipToPrevious() {
          mainHandler.post {
            if (!isDestroyed) {
              handleSkipAction(forward = false)
            }
          }
        }

        override fun onSeekTo(pos: Long) {
          mainHandler.post {
            if (isDestroyed) return@post
            if (remoteMode || remoteModeFlag || exoPlayer.mediaItemCount == 0) {
              curPositionMs = pos.coerceAtLeast(0L)
              updateSessionAndNotification()
              MainActivity.dispatchMediaAction("seek", pos.coerceAtLeast(0L) / 1000.0)
            } else {
              seekDirect(pos)
            }
          }
        }

        override fun onCustomAction(action: String, extras: android.os.Bundle?) {
          when (action) {
            CUSTOM_ACTION_LIKE -> MainActivity.dispatchMediaAction("like", 0.0)
            CUSTOM_ACTION_DISLIKE -> MainActivity.dispatchMediaAction("dislike", 0.0)
          }
        }
      })
      isActive = true
    }
    sessionToken = mediaSession.sessionToken
  }

  private fun isEnLang(): Boolean {
    return try {
      WidgetStore.getLanguage(this).lowercase().startsWith("en")
    } catch (_: Exception) {
      false
    }
  }

  private fun buildAutoItem(
    mediaId: String,
    title: String,
    subtitle: String = "",
    browsable: Boolean = false,
  ): MediaBrowser.MediaItem {
    val desc = MediaDescription.Builder()
      .setMediaId(mediaId)
      .setTitle(title)
      .setSubtitle(subtitle)
      .build()
    val flags = if (browsable) {
      MediaBrowser.MediaItem.FLAG_BROWSABLE
    } else {
      MediaBrowser.MediaItem.FLAG_PLAYABLE
    }
    return MediaBrowser.MediaItem(desc, flags)
  }

  private fun dispatchAutoCommand(json: JSONObject) {
    val cmd = json.toString()
    if (!MainActivity.dispatchWidgetCommandIfAlive(cmd)) {
      WidgetStore.setPendingCommand(this, cmd)
      try {
        val launchIntent = Intent(this, MainActivity::class.java).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
          putExtra(MainActivity.EXTRA_WIDGET_COMMAND, cmd)
        }
        startActivity(launchIntent)
      } catch (_: Exception) {
      }
    }
  }

  private fun handleAutoPlayMediaId(mediaId: String) {
    when {
      mediaId.startsWith("queue:") -> {
        val idx = mediaId.removePrefix("queue:").toIntOrNull() ?: return
        if (!remoteMode && !remoteModeFlag && idx in 0 until exoPlayer.mediaItemCount) {
          ensureForeground()
          exoPlayer.seekToDefaultPosition(idx)
          exoPlayer.play()
        }
      }
      mediaId == AUTO_WAVE_ID -> {
        dispatchAutoCommand(JSONObject().put("type", "start_wave"))
      }
      mediaId == AUTO_ACTION_PLAY_LIKED -> {
        dispatchAutoCommand(JSONObject().put("type", "play_liked"))
      }
      mediaId.startsWith("track:") -> {
        val id = mediaId.removePrefix("track:")
        if (id.isNotBlank()) {
          dispatchAutoCommand(
            JSONObject()
              .put("type", "play_entity")
              .put("entityType", "track")
              .put("id", id)
          )
        }
      }
      mediaId.startsWith("playlist:") -> {
        val parts = mediaId.removePrefix("playlist:").split(":", limit = 2)
        if (parts.size == 2 && parts[0].isNotBlank() && parts[1].isNotBlank()) {
          dispatchAutoCommand(
            JSONObject()
              .put("type", "play_playlist")
              .put("ownerUid", parts[0])
              .put("kind", parts[1])
          )
        }
      }
    }
  }

  override fun onGetRoot(
    clientPackageName: String,
    clientUid: Int,
    rootHints: Bundle?,
  ): BrowserRoot {
    return BrowserRoot(AUTO_ROOT_ID, null)
  }

  override fun onLoadChildren(
    parentId: String,
    result: Result<MutableList<MediaBrowser.MediaItem>>,
  ) {
    val items = mutableListOf<MediaBrowser.MediaItem>()
    val en = isEnLang()
    val rawCatalog = try {
      getSharedPreferences(AUTO_PREFS, Context.MODE_PRIVATE).getString(KEY_AUTO_CATALOG_JSON, null)
    } catch (_: Exception) {
      null
    }
    val catalog = try {
      if (!rawCatalog.isNullOrBlank()) JSONObject(rawCatalog) else null
    } catch (_: Exception) {
      null
    }

    when (parentId) {
      AUTO_ROOT_ID -> {
        items.add(
          buildAutoItem(
            mediaId = AUTO_WAVE_ID,
            title = if (en) "My Wave" else "Моя волна",
            subtitle = if (en) "Endless personal stream" else "Бесконечный поток",
            browsable = false,
          )
        )
        items.add(
          buildAutoItem(
            mediaId = AUTO_NODE_LIKED,
            title = if (en) "Liked" else "Мне нравится",
            browsable = true,
          )
        )
        items.add(
          buildAutoItem(
            mediaId = AUTO_NODE_PLAYLISTS,
            title = if (en) "Playlists" else "Плейлисты",
            browsable = true,
          )
        )
        items.add(
          buildAutoItem(
            mediaId = AUTO_NODE_QUEUE,
            title = if (en) "Queue" else "Очередь",
            browsable = true,
          )
        )
      }
      AUTO_NODE_LIKED -> {
        items.add(
          buildAutoItem(
            mediaId = AUTO_ACTION_PLAY_LIKED,
            title = if (en) "Play all" else "Включить всё",
            browsable = false,
          )
        )
        val likedArr = catalog?.optJSONArray("liked")
        if (likedArr != null) {
          val n = minOf(likedArr.length(), 40)
          for (i in 0 until n) {
            val obj = likedArr.optJSONObject(i) ?: continue
            val id = obj.optString("id")
            if (id.isBlank()) continue
            items.add(
              buildAutoItem(
                mediaId = "track:$id",
                title = obj.optString("title", id),
                subtitle = obj.optString("artist", ""),
                browsable = false,
              )
            )
          }
        }
      }
      AUTO_NODE_PLAYLISTS -> {
        val plArr = catalog?.optJSONArray("playlists")
        if (plArr != null) {
          val n = minOf(plArr.length(), 30)
          for (i in 0 until n) {
            val obj = plArr.optJSONObject(i) ?: continue
            val ownerUid = obj.optString("ownerUid")
            val kind = obj.optString("kind")
            if (ownerUid.isBlank() || kind.isBlank()) continue
            val count = obj.optInt("trackCount", 0)
            val sub = if (count > 0) {
              if (en) "$count tracks" else "$count тр."
            } else ""
            items.add(
              buildAutoItem(
                mediaId = "playlist:$ownerUid:$kind",
                title = obj.optString("title", kind),
                subtitle = sub,
                browsable = false,
              )
            )
          }
        }
      }
      AUTO_NODE_QUEUE -> {
        val count = minOf(exoPlayer.mediaItemCount, 50)
        for (i in 0 until count) {
          val meta = exoPlayer.getMediaItemAt(i).mediaMetadata
          items.add(
            buildAutoItem(
              mediaId = "queue:$i",
              title = meta.title?.toString().orEmpty().ifBlank { "#${i + 1}" },
              subtitle = meta.artist?.toString().orEmpty(),
              browsable = false,
            )
          )
        }
      }
    }

    result.sendResult(items)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (isDestroyed) return START_NOT_STICKY

    if (intent?.action == ACTION_DISMISS) {
      handleCommandIntent(intent)
      return START_NOT_STICKY
    }

    // Satisfy Android 8+ startForeground contract on foreground start commands
    ensureForeground()

    if (intent == null) {
      if (exoPlayer.mediaItemCount == 0 && !curPlaying && !remoteMode && !remoteModeFlag) {
        stopForegroundCompat()
        stopSelf(startId)
      }
      return START_NOT_STICKY
    }

    handleCommandIntent(intent)
    return if (!isDestroyed && (curPlaying || exoPlayer.mediaItemCount > 0 || remoteMode || remoteModeFlag)) {
      START_STICKY
    } else {
      START_NOT_STICKY
    }
  }

  private fun handleCommandIntent(intent: Intent) {
    when (intent.action) {
      ACTION_PLAY -> {
        if (!remoteMode && !remoteModeFlag && exoPlayer.mediaItemCount > 0) {
          ensureForeground()
          exoPlayer.play()
        } else {
          MainActivity.dispatchMediaAction("play", 0.0)
        }
      }
      ACTION_PAUSE -> {
        if (!remoteMode && !remoteModeFlag && exoPlayer.mediaItemCount > 0) {
          exoPlayer.pause()
        } else {
          MainActivity.dispatchMediaAction("pause", 0.0)
        }
      }
      ACTION_NEXT -> handleSkipAction(forward = true)
      ACTION_PREV -> handleSkipAction(forward = false)
      ACTION_LIKE -> MainActivity.dispatchMediaAction("like", 0.0)
      ACTION_DISLIKE -> MainActivity.dispatchMediaAction("dislike", 0.0)
      ACTION_DISMISS -> {
        curPlaying = false
        try {
          if (exoPlayer.isPlaying || exoPlayer.playWhenReady) {
            exoPlayer.playWhenReady = false
            exoPlayer.pause()
          }
        } catch (_: Exception) {
        }
        stopForegroundCompat()
        try {
          val nm = getSystemService(NotificationManager::class.java)
          nm?.cancel(NOTIF_ID)
        } catch (_: Exception) {
        }
        stopSelf()
      }
      ACTION_LOAD -> {
        if (remoteMode || remoteModeFlag) return
        val url = intent.getStringExtra(EXTRA_URL) ?: return
        val startMs = intent.getLongExtra(EXTRA_START_MS, 0L).coerceAtLeast(0L)
        val autoplay = intent.getBooleanExtra(EXTRA_AUTOPLAY, true)
        applyMetadataFromIntent(intent)
        nativeChangedWhileHeadless = false
        curPlaying = autoplay
        curPositionMs = startMs
        curPlaybackSpeed = 1.0f

        if (url != currentMediaUrl || exoPlayer.mediaItemCount == 0) {
          currentMediaUrl = url
          exoPlayer.setMediaItem(MediaItem.fromUri(url), startMs)
          exoPlayer.prepare()
        } else if (startMs > 0L) {
          exoPlayer.seekTo(startMs)
        }
        if (autoplay) {
          ensureForeground()
        }
        exoPlayer.playWhenReady = autoplay
        updateSessionAndNotification()
      }
      ACTION_UPDATE -> {
        applyMetadataFromIntent(intent)
        if (remoteMode || remoteModeFlag || exoPlayer.mediaItemCount == 0) {
          curPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, curPlaying)
          curPositionMs = intent.getLongExtra(EXTRA_POSITION_MS, curPositionMs).coerceAtLeast(0L)
          val dur = intent.getLongExtra(EXTRA_DURATION_MS, curDurationMs)
          if (dur >= 0L) {
            curDurationMs = dur
          }
          val spd = intent.getFloatExtra(EXTRA_PLAYBACK_SPEED, curPlaybackSpeed)
          if (spd > 0f && spd.isFinite()) {
            curPlaybackSpeed = spd
          }
        } else {
          curPositionMs = exoPlayer.currentPosition.coerceAtLeast(0L)
          if (exoPlayer.duration > 0) {
            curDurationMs = exoPlayer.duration
          }
          curPlaybackSpeed = 1.0f
        }
        updateSessionAndNotification()
      }
    }
  }

  private fun applyNativeQueue(queueJson: String, currentIndex: Int, repeatMode: String) {
    try {
      val arr = JSONArray(queueJson)
      val list = ArrayList<NativeQueueItem>(arr.length())
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val url = obj.optString("streamUrl").trim()
        if (url.isEmpty()) continue
        list.add(
          NativeQueueItem(
            trackId = obj.optString("trackId"),
            streamUrl = url,
            title = obj.optString("title"),
            artist = obj.optString("artist"),
            album = obj.optString("album"),
            coverUrl = obj.optString("coverUrl"),
            durationMs = obj.optLong("durationMs", 0L).coerceAtLeast(0L),
            isLiked = obj.optBoolean("isLiked", false),
            isDisliked = obj.optBoolean("isDisliked", false),
          )
        )
      }
      nativeQueue = list
      nativeQueueIndex = if (list.isEmpty()) -1 else currentIndex.coerceIn(0, list.size - 1)
      nativeRepeatMode = when (repeatMode) {
        "one", "all" -> repeatMode
        else -> "off"
      }
      if (nativeQueueIndex in list.indices) {
        nativeTrackId = list[nativeQueueIndex].trackId
      }
      nativeChangedWhileHeadless = false
    } catch (_: Exception) {
    }
  }

  private fun handleSkipAction(forward: Boolean) {
    if (remoteMode || remoteModeFlag || MainActivity.isWebViewActiveForJs()) {
      MainActivity.dispatchMediaAction(if (forward) "next" else "prev", 0.0)
      return
    }
    if (!advanceNativeQueue(forward = forward, fromEnded = false)) {
      MainActivity.dispatchMediaAction(if (forward) "next" else "prev", 0.0)
    }
  }

  private fun advanceNativeQueue(forward: Boolean, fromEnded: Boolean): Boolean {
    if (remoteMode || remoteModeFlag || nativeQueue.isEmpty()) return false
    if (fromEnded && nativeRepeatMode == "one") {
      ensureForeground()
      exoPlayer.seekTo(0L)
      curPositionMs = 0L
      curPlaying = true
      exoPlayer.playWhenReady = true
      exoPlayer.play()
      updateSessionAndNotification()
      return true
    }
    if (!forward && !fromEnded && exoPlayer.mediaItemCount > 0 && exoPlayer.currentPosition > 5000L) {
      seekDirect(0L)
      return true
    }

    val curIdx = if (nativeQueueIndex in nativeQueue.indices) nativeQueueIndex else 0
    val nextIdx = if (forward) {
      if (curIdx + 1 < nativeQueue.size) {
        curIdx + 1
      } else if (nativeRepeatMode == "all") {
        0
      } else {
        return false
      }
    } else {
      if (curIdx > 0) {
        curIdx - 1
      } else if (nativeRepeatMode == "all") {
        nativeQueue.size - 1
      } else {
        seekDirect(0L)
        return true
      }
    }

    val item = nativeQueue[nextIdx]
    nativeQueueIndex = nextIdx
    nativeTrackId = item.trackId
    nativeChangedWhileHeadless = true

    curTitle = item.title.ifEmpty { curTitle }
    curArtist = item.artist
    curAlbum = item.album
    curDurationMs = item.durationMs
    curLiked = item.isLiked
    curDisliked = item.isDisliked
    curPositionMs = 0L
    curPlaybackSpeed = 1.0f
    curPlaying = true
    updateCoverAsync(item.coverUrl)

    ensureForeground()
    currentMediaUrl = item.streamUrl
    exoPlayer.setMediaItem(MediaItem.fromUri(item.streamUrl), 0L)
    exoPlayer.prepare()
    exoPlayer.playWhenReady = true
    updateSessionAndNotification()
    return true
  }

  private fun updateCoverAsync(newCover: String) {
    if (newCover == curCoverUrl) return
    curCoverUrl = newCover
    curBitmap = null
    if (newCover.startsWith("http")) {
      val targetUrl = newCover
      ioPool.execute {
        val bmp = try {
          URL(targetUrl).openStream().use { BitmapFactory.decodeStream(it) }
        } catch (_: Exception) {
          null
        }
        if (bmp != null && !isDestroyed) {
          mainHandler.post {
            if (!isDestroyed && targetUrl == curCoverUrl) {
              curBitmap = bmp
              ioPool.execute {
                WidgetStore.saveCurrentCover(this@MediaPlaybackService, bmp)
                mainHandler.post {
                  if (!isDestroyed) {
                    WidgetUpdater.updatePlayerWidgets(this@MediaPlaybackService)
                  }
                }
              }
              updateSessionAndNotification()
            }
          }
        }
      }
    }
  }

  private fun applyMetadataFromIntent(intent: Intent) {
    curTitle = intent.getStringExtra(EXTRA_TITLE)?.ifEmpty { curTitle } ?: curTitle
    curArtist = intent.getStringExtra(EXTRA_ARTIST) ?: curArtist
    curAlbum = intent.getStringExtra(EXTRA_ALBUM) ?: curAlbum
    curLiked = intent.getBooleanExtra(EXTRA_IS_LIKED, curLiked)
    curDisliked = intent.getBooleanExtra(EXTRA_IS_DISLIKED, curDisliked)
    val durExtra = intent.getLongExtra(EXTRA_DURATION_MS, 0L)
    if (durExtra > 0L) curDurationMs = durExtra

    val newCover = intent.getStringExtra(EXTRA_COVER_URL) ?: ""
    updateCoverAsync(newCover)
  }

  private fun dispatchTimeUpdateToJs() {
    if (isDestroyed || remoteMode || remoteModeFlag || !MainActivity.isWebViewActiveForJs()) return
    val posSec = (exoPlayer.currentPosition.coerceAtLeast(0L)) / 1000.0
    val durMs = if (exoPlayer.duration > 0) exoPlayer.duration else curDurationMs
    val durSec = durMs.coerceAtLeast(0L) / 1000.0
    val payload = JSONObject()
      .put("currentSec", posSec)
      .put("durationSec", durSec)
      .toString()
    MainActivity.dispatchNativeAudioEvent("timeUpdate", payload)
  }

  private fun ensureForeground() {
    if (isForeground || isDestroyed) return
    val notification = buildNotification()
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(
          NOTIF_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
        )
      } else {
        startForeground(NOTIF_ID, notification)
      }
      isForeground = true
    } catch (_: Exception) {
      // Ignored if Android 12+ ForegroundServiceStartNotAllowedException or system restriction applies
      isForeground = false
    }
  }

  private fun stopForegroundCompat() {
    if (!isForeground) return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        stopForeground(STOP_FOREGROUND_REMOVE)
      } else {
        @Suppress("DEPRECATION")
        stopForeground(true)
      }
    } catch (_: Exception) {
    }
    isForeground = false
  }

  private fun detachForegroundCompat() {
    if (!isForeground) return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        stopForeground(STOP_FOREGROUND_DETACH)
      } else {
        @Suppress("DEPRECATION")
        stopForeground(false)
      }
    } catch (_: Exception) {
    }
    isForeground = false
  }

  private fun updateSessionAndNotification() {
    if (isDestroyed) return

    val posMs = if (!remoteMode && exoPlayer.mediaItemCount > 0) {
      exoPlayer.currentPosition.coerceAtLeast(0L)
    } else {
      curPositionMs
    }
    val durMs = if (!remoteMode && exoPlayer.mediaItemCount > 0 && exoPlayer.duration > 0) {
      exoPlayer.duration
    } else {
      curDurationMs
    }

    val metaBuilder = MediaMetadata.Builder()
      .putString(MediaMetadata.METADATA_KEY_TITLE, curTitle)
      .putString(MediaMetadata.METADATA_KEY_ARTIST, curArtist)
      .putString(MediaMetadata.METADATA_KEY_ALBUM, curAlbum)
      .putLong(MediaMetadata.METADATA_KEY_DURATION, durMs)

    curBitmap?.let {
      metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it)
      metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, it)
    }
    mediaSession.setMetadata(metaBuilder.build())

    val actions = PlaybackState.ACTION_PLAY or
      PlaybackState.ACTION_PAUSE or
      PlaybackState.ACTION_PLAY_PAUSE or
      PlaybackState.ACTION_SKIP_TO_NEXT or
      PlaybackState.ACTION_SKIP_TO_PREVIOUS or
      PlaybackState.ACTION_SEEK_TO

    val dislikeIcon = if (curDisliked) R.drawable.ic_media_dislike_filled else R.drawable.ic_media_dislike
    val likeIcon = if (curLiked) R.drawable.ic_media_like_filled else R.drawable.ic_media_like

    val speed = if (curPlaying) curPlaybackSpeed else 0.0f
    val state = PlaybackState.Builder()
      .setActions(actions)
      .setState(
        if (curPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
        posMs,
        speed,
        SystemClock.elapsedRealtime()
      )
      .addCustomAction(
        PlaybackState.CustomAction.Builder(
          CUSTOM_ACTION_DISLIKE,
          if (curDisliked) "Убрать дизлайк" else "Не нравится",
          dislikeIcon
        ).build()
      )
      .addCustomAction(
        PlaybackState.CustomAction.Builder(
          CUSTOM_ACTION_LIKE,
          if (curLiked) "Убрать лайк" else "Мне нравится",
          likeIcon
        ).build()
      )
      .build()
    mediaSession.setPlaybackState(state)

    val hasMediaContent = curPlaying || curTitle != "Genesis" || curArtist.isNotEmpty() || exoPlayer.mediaItemCount > 0
    val notification = buildNotification()
    if (!isForeground) {
      val canPromote = (MainActivity.isActivityVisible || (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && curPlaying)) && hasMediaContent
      if (canPromote) {
        try {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
              NOTIF_ID,
              notification,
              ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            )
          } else {
            startForeground(NOTIF_ID, notification)
          }
          isForeground = true
        } catch (_: Exception) {
          isForeground = false
          try {
            val nm = getSystemService(NotificationManager::class.java)
            nm?.notify(NOTIF_ID, notification)
          } catch (_: Exception) {
          }
        }
      } else if (hasMediaContent) {
        try {
          val nm = getSystemService(NotificationManager::class.java)
          nm?.notify(NOTIF_ID, notification)
        } catch (_: Exception) {
        }
      }
    } else {
      try {
        val nm = getSystemService(NotificationManager::class.java)
        nm?.notify(NOTIF_ID, notification)
      } catch (_: Exception) {
      }
    }

    val widgetSig = "$curTitle|$curArtist|$curAlbum|$curCoverUrl|$curPlaying|$curLiked|$curDisliked"
    if (widgetSig != lastWidgetSignature) {
      lastWidgetSignature = widgetSig
      WidgetStore.savePlayback(
        context = this,
        title = curTitle,
        artist = curArtist,
        album = curAlbum,
        coverUrl = curCoverUrl,
        isPlaying = curPlaying,
        isLiked = curLiked,
        isDisliked = curDisliked,
      )
      WidgetUpdater.updatePlayerWidgets(this)
    }
  }

  private fun buildNotification(): Notification {
    val openIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val contentPi = PendingIntent.getActivity(
      this,
      0,
      openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val dislikePi = servicePendingIntent(ACTION_DISLIKE, 4)
    val prevPi = servicePendingIntent(ACTION_PREV, 1)
    val playPausePi = servicePendingIntent(
      if (curPlaying) ACTION_PAUSE else ACTION_PLAY,
      2
    )
    val nextPi = servicePendingIntent(ACTION_NEXT, 3)
    val likePi = servicePendingIntent(ACTION_LIKE, 5)

    val dislikeIcon = if (curDisliked) R.drawable.ic_media_dislike_filled else R.drawable.ic_media_dislike
    val likeIcon = if (curLiked) R.drawable.ic_media_like_filled else R.drawable.ic_media_like

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }

    val dismissPi = servicePendingIntent(ACTION_DISMISS, 6)

    builder
      .setContentTitle(curTitle)
      .setContentText(curArtist)
      .setSubText(curAlbum.ifEmpty { null })
      .setSmallIcon(R.drawable.ic_media_genesis)
      .setContentIntent(contentPi)
      .setDeleteIntent(dismissPi)
      .setOngoing(curPlaying)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .addAction(
        Notification.Action.Builder(
          dislikeIcon,
          if (curDisliked) "Убрать дизлайк" else "Не нравится",
          dislikePi
        ).build()
      )
      .addAction(
        Notification.Action.Builder(
          android.R.drawable.ic_media_previous,
          "Назад",
          prevPi
        ).build()
      )
      .addAction(
        Notification.Action.Builder(
          if (curPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
          if (curPlaying) "Пауза" else "Играть",
          playPausePi
        ).build()
      )
      .addAction(
        Notification.Action.Builder(
          android.R.drawable.ic_media_next,
          "Вперёд",
          nextPi
        ).build()
      )
      .addAction(
        Notification.Action.Builder(
          likeIcon,
          if (curLiked) "Убрать лайк" else "Мне нравится",
          likePi
        ).build()
      )
      .setStyle(
        Notification.MediaStyle()
          .setMediaSession(mediaSession.sessionToken)
          .setShowActionsInCompactView(1, 2, 3)
      )

    curBitmap?.let { builder.setLargeIcon(it) }
    return builder.build()
  }

  private fun servicePendingIntent(action: String, code: Int): PendingIntent {
    val intent = Intent(this, MediaPlaybackService::class.java).apply {
      this.action = action
    }
    return PendingIntent.getService(
      this,
      code,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun createChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Воспроизведение музыки",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Плеер и управление на экране блокировки"
        setShowBadge(false)
      }
      val nm = getSystemService(NotificationManager::class.java)
      nm?.createNotificationChannel(channel)
    }
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    val hasMediaContent =
      curPlaying || curTitle != "Genesis" || curArtist.isNotEmpty() || exoPlayer.mediaItemCount > 0
    if (curPlaying) {
      // Keep running in foreground when audio is actively playing
      ensureForeground()
      updateSessionAndNotification()
    } else if (hasMediaContent) {
      // Keep notification visible while paused until user manually dismisses it or resumes playback
      detachForegroundCompat()
      updateSessionAndNotification()
    } else {
      stopForegroundCompat()
      stopSelf()
    }
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    isDestroyed = true
    mainHandler.removeCallbacksAndMessages(null)
    activeRef = null
    releaseEqualizer()
    try {
      WidgetStore.setPlaybackPlaying(this, false)
      WidgetUpdater.updatePlayerWidgets(this)
    } catch (_: Exception) {
    }
    try {
      exoPlayer.release()
    } catch (_: Exception) {
    }
    try {
      mediaSession.isActive = false
      mediaSession.release()
    } catch (_: Exception) {
    }
    ioPool.shutdownNow()
    super.onDestroy()
  }
}
