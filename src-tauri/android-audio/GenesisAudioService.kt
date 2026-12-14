package ru.genesis.yandexmusic.audio

import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/**
 * Native Android Foreground Service powered by Jetpack Media3 / ExoPlayer.
 * Streams decrypted FLAC/AAC audio from the local Rust ym-stream proxy (127.0.0.1)
 * with lockscreen controls, Bluetooth/headset events, and AudioFocus management.
 */
class GenesisAudioService : MediaSessionService() {
    private var mediaSession: MediaSession? = null

    override fun onCreate() {
        super.onCreate()
        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        val player = ExoPlayer.Builder(this)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .build()

        mediaSession = MediaSession.Builder(this, player).build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    fun playLocalProxyUrl(url: String, startPositionMs: Long = 0L) {
        val player = mediaSession?.player ?: return
        val item = MediaItem.fromUri(url)
        player.setMediaItem(item, startPositionMs)
        player.prepare()
        player.play()
    }

    override fun onDestroy() {
        mediaSession?.run {
            player.release()
            release()
            mediaSession = null
        }
        super.onDestroy()
    }
}
