package app.genesis.yandexmusic

import android.Manifest
import android.annotation.SuppressLint
import android.app.Dialog
import android.content.BroadcastReceiver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.ViewGroup
import kotlin.math.roundToInt
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import app.genesis.yandexmusic.widgets.PinnedEntity
import app.genesis.yandexmusic.widgets.WidgetStore
import app.genesis.yandexmusic.widgets.WidgetUpdater
import java.io.File
import java.lang.ref.WeakReference

class MainActivity : TauriActivity() {
  companion object {
    const val EXTRA_WIDGET_COMMAND = "genesis_widget_command"

    private var instanceRef: WeakReference<MainActivity>? = null

    @Volatile
    var isActivityVisible: Boolean = false

    @Volatile
    var webViewPaused: Boolean = false

    fun isWebViewActiveForJs(): Boolean {
      if (!isActivityVisible || webViewPaused) return false
      val act = instanceRef?.get() ?: return false
      return !act.isDestroyed && !act.isFinishing && act.mainWebView != null
    }

    fun dispatchWidgetCommandIfAlive(commandJson: String): Boolean {
      if (!isWebViewActiveForJs()) return false
      val act = instanceRef?.get() ?: return false
      val wv = act.mainWebView ?: return false
      val quoted = org.json.JSONObject.quote(commandJson)
      act.runOnUiThread {
        wv.evaluateJavascript(
          "window.__genesisWidgetCommand && window.__genesisWidgetCommand($quoted)",
          null
        )
      }
      return true
    }

    fun queuePendingWidgetCommand(commandJson: String) {
      val act = instanceRef?.get() ?: return
      if (act.isDestroyed || act.isFinishing) return
      act.pendingWidgetCommand = commandJson
      act.flushPendingWidgetCommand()
    }

    fun dispatchMediaAction(action: String, seekSec: Double) {
      val act = instanceRef?.get() ?: return
      if (act.isDestroyed || act.isFinishing) return
      act.runOnUiThread {
        val wv = act.mainWebView ?: return@runOnUiThread
        if (!isActivityVisible && webViewPaused) {
          act.wakeWebViewBrieflyForBackgroundJs(wv)
        }
        wv.evaluateJavascript(
          "window.__genesisMediaAction && window.__genesisMediaAction('$action', $seekSec)",
          null
        )
      }
    }

    fun dispatchNativeAudioEvent(eventType: String, jsonPayload: String) {
      if (!isWebViewActiveForJs()) return
      val act = instanceRef?.get() ?: return
      act.runOnUiThread {
        act.mainWebView?.evaluateJavascript(
          "window.__genesisNativeAudioEvent && window.__genesisNativeAudioEvent('$eventType', $jsonPayload)",
          null
        )
      }
    }

    fun dispatchNativeAudioEventWithAck(
      eventType: String,
      jsonPayload: String,
      onResult: (Boolean) -> Unit
    ) {
      if (!isWebViewActiveForJs()) {
        onResult(false)
        return
      }
      val act = instanceRef?.get() ?: run {
        onResult(false)
        return
      }
      act.runOnUiThread {
        val wv = act.mainWebView
        if (wv == null || act.isDestroyed || act.isFinishing) {
          onResult(false)
          return@runOnUiThread
        }
        wv.evaluateJavascript(
          "(function(){try{if(typeof window.__genesisNativeAudioEvent==='function'){window.__genesisNativeAudioEvent('$eventType', $jsonPayload);return true;}}catch(e){}return false;})()"
        ) { res ->
          onResult(res == "true")
        }
      }
    }

    fun dispatchNativeAudioEventWakeIfAlive(eventType: String, jsonPayload: String): Boolean {
      val act = instanceRef?.get() ?: return false
      if (act.isDestroyed || act.isFinishing) return false
      act.runOnUiThread {
        val wv = act.mainWebView ?: return@runOnUiThread
        if (!isActivityVisible && webViewPaused) {
          act.wakeWebViewBrieflyForBackgroundJs(wv, 5000L)
        }
        wv.evaluateJavascript(
          "window.__genesisNativeAudioEvent && window.__genesisNativeAudioEvent('$eventType', $jsonPayload)",
          null
        )
      }
      return true
    }

    fun pauseWebViewIfBackground() {
      val act = instanceRef?.get() ?: return
      act.runOnUiThread {
        if (!isActivityVisible && !MediaPlaybackService.shouldKeepBackgroundWebViewAlive()) {
          act.cancelBackgroundRePause()
          webViewPaused = true
          act.mainWebView?.onPause()
        }
      }
    }
  }

  private var mainWebView: WebView? = null
  private var oauthDialog: Dialog? = null

  @Volatile
  private var remoteControlActive: Boolean = false

  @Volatile
  private var pendingDeepLinkUrl: String? = null

  @Volatile
  private var pendingGaddonBase64: String? = null

  @Volatile
  private var pendingWidgetCommand: String? = null

  @Volatile
  private var pendingInstallApkFile: File? = null

  private var lastEmittedPowerStateJson: String? = null
  private var powerStateReceiverRegistered: Boolean = false
  private var networkCallbackRegistered: Boolean = false

  private val powerStateReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      emitPowerStateIfChanged()
    }
  }

  private val networkCallback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) {
      emitPowerStateIfChanged()
    }

    override fun onLost(network: Network) {
      emitPowerStateIfChanged()
    }

    override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
      emitPowerStateIfChanged()
    }
  }

  private fun readPowerStateJson(): String {
    var batteryLevel = -1
    var isCharging = false
    var isWifi = true
    var isCellular = false
    var isSystemPowerSave = false
    try {
      val batteryIntent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      if (batteryIntent != null) {
        val level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
        if (level >= 0 && scale > 0) {
          batteryLevel = ((level * 100f) / scale).roundToInt().coerceIn(0, 100)
        }
        val plugged = batteryIntent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        isCharging = plugged != 0
      }
    } catch (_: Exception) {
      // ignore battery query errors
    }
    try {
      val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
      val net = cm?.activeNetwork
      val caps = if (net != null) cm.getNetworkCapabilities(net) else null
      if (caps != null) {
        isWifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
          caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
        isCellular = caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) && !isWifi
      } else if (cm != null) {
        isWifi = false
        isCellular = false
      }
    } catch (_: Exception) {
      // ignore connectivity query errors
    }
    try {
      val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
      isSystemPowerSave = pm?.isPowerSaveMode == true
    } catch (_: Exception) {
      // ignore power manager errors
    }
    return org.json.JSONObject()
      .put("batteryLevel", batteryLevel)
      .put("isCharging", isCharging)
      .put("isCellular", isCellular)
      .put("isWifi", isWifi)
      .put("isSystemPowerSave", isSystemPowerSave)
      .toString()
  }

  private fun emitPowerStateIfChanged() {
    if (!isWebViewActiveForJs()) return
    val json = readPowerStateJson()
    if (json == lastEmittedPowerStateJson) return
    lastEmittedPowerStateJson = json
    val quoted = org.json.JSONObject.quote(json)
    runOnUiThread {
      if (!isWebViewActiveForJs()) return@runOnUiThread
      mainWebView?.evaluateJavascript(
        "window.__genesisPowerStateChanged && window.__genesisPowerStateChanged($quoted)",
        null
      )
    }
  }

  private fun registerPowerObservers() {
    if (!powerStateReceiverRegistered) {
      try {
        val filter = IntentFilter().apply {
          addAction(Intent.ACTION_BATTERY_CHANGED)
          addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
        }
        ContextCompat.registerReceiver(
          this,
          powerStateReceiver,
          filter,
          ContextCompat.RECEIVER_NOT_EXPORTED
        )
        powerStateReceiverRegistered = true
      } catch (_: Exception) {
        // ignore
      }
    }
    if (!networkCallbackRegistered) {
      try {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        if (cm != null) {
          cm.registerDefaultNetworkCallback(networkCallback)
          networkCallbackRegistered = true
        }
      } catch (_: Exception) {
        // ignore
      }
    }
  }

  private fun unregisterPowerObservers() {
    if (powerStateReceiverRegistered) {
      try {
        unregisterReceiver(powerStateReceiver)
      } catch (_: Exception) {
        // ignore
      } finally {
        powerStateReceiverRegistered = false
      }
    }
    if (networkCallbackRegistered) {
      try {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        cm?.unregisterNetworkCallback(networkCallback)
      } catch (_: Exception) {
        // ignore
      } finally {
        networkCallbackRegistered = false
      }
    }
  }

  private val backgroundRePauseRunnable = Runnable {
    if (!isActivityVisible && !MediaPlaybackService.shouldKeepBackgroundWebViewAlive() && !isDestroyed && !isFinishing) {
      webViewPaused = true
      mainWebView?.onPause()
    }
  }

  private fun cancelBackgroundRePause() {
    mainWebView?.removeCallbacks(backgroundRePauseRunnable)
  }

  private fun wakeWebViewBrieflyForBackgroundJs(wv: WebView, durationMs: Long = 4000L) {
    wv.removeCallbacks(backgroundRePauseRunnable)
    if (webViewPaused) {
      webViewPaused = false
      wv.onResume()
    }
    wv.postDelayed(backgroundRePauseRunnable, durationMs)
  }

  private val restoreSettingsLauncher = registerForActivityResult(
    ActivityResultContracts.OpenDocument()
  ) { uri: Uri? ->
    if (uri == null) return@registerForActivityResult
    try {
      val raw = contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use {
        it.readText()
      } ?: return@registerForActivityResult
      val quoted = org.json.JSONObject.quote(raw)
      runOnUiThread {
        mainWebView?.evaluateJavascript(
          "window.__genesisSettingsBackupRestored && window.__genesisSettingsBackupRestored($quoted)",
          null
        )
      }
    } catch (_: Exception) {
      runOnUiThread {
        mainWebView?.evaluateJavascript(
          "window.__genesisSettingsBackupRestored && window.__genesisSettingsBackupRestored('')",
          null
        )
      }
    }
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (
      (remoteControlActive || MediaPlaybackService.isRemoteModeActive()) &&
      (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP || event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN)
    ) {
      if (event.action == KeyEvent.ACTION_DOWN) {
        val delta = if (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP) 0.05 else -0.05
        mainWebView?.evaluateJavascript(
          "window.__genesisRemoteVolumeStep && window.__genesisRemoteVolumeStep($delta)",
          null
        )
      }
      return true
    }
    return super.dispatchKeyEvent(event)
  }

  private fun queryUriDisplayName(uri: Uri): String? {
    return try {
      if (uri.scheme.equals("content", ignoreCase = true)) {
        contentResolver.query(
          uri,
          arrayOf(OpenableColumns.DISPLAY_NAME),
          null,
          null,
          null
        )?.use { cursor ->
          if (cursor.moveToFirst()) {
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0) return cursor.getString(idx)
          }
        }
      }
      uri.lastPathSegment
    } catch (_: Exception) {
      uri.lastPathSegment
    }
  }

  private fun captureGaddonIntent(intent: Intent?): Boolean {
    if (intent?.action != Intent.ACTION_VIEW) return false
    val uri = intent.data ?: return false
    val scheme = uri.scheme?.lowercase() ?: return false
    if (scheme != "content" && scheme != "file") return false
    val displayName = queryUriDisplayName(uri)?.trim().orEmpty()
    val pathStr = uri.path?.trim().orEmpty()
    if (
      !displayName.lowercase().endsWith(".gaddon") &&
      !pathStr.lowercase().endsWith(".gaddon")
    ) {
      return false
    }
    return try {
      val maxBytes = 20 * 1024 * 1024
      val bytes = contentResolver.openInputStream(uri)?.use { stream ->
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var total = 0
        while (true) {
          val n = stream.read(buf)
          if (n <= 0) break
          total += n
          if (total > maxBytes) return false
          out.write(buf, 0, n)
        }
        out.toByteArray()
      } ?: return false
      if (bytes.isEmpty()) return false

      // Delete source .gaddon file after reading so it does not clutter storage
      try {
        if (scheme == "file") {
          uri.path?.let { File(it).delete() }
        } else {
          contentResolver.delete(uri, null, null)
        }
      } catch (_: Exception) {
      }

      val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
      pendingGaddonBase64 = b64
      val wv = mainWebView
      if (wv != null) {
        val quoted = org.json.JSONObject.quote(b64)
        runOnUiThread {
          wv.evaluateJavascript(
            "(function(){try{if(typeof window.__genesisOpenGaddonBase64==='function'){window.__genesisOpenGaddonBase64($quoted);return true;}}catch(e){}return false;})()"
          ) { result ->
            if (result == "true" && pendingGaddonBase64 == b64) {
              pendingGaddonBase64 = null
            }
          }
        }
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun captureDeepLink(intent: Intent?) {
    if (captureGaddonIntent(intent)) {
      return
    }
    val raw = intent?.dataString?.trim()
    if (
      !raw.isNullOrEmpty() && (
        raw.contains("music.yandex.") ||
        raw.startsWith("yandexmusic://") ||
        raw.startsWith("ymgenesis://") ||
        raw.contains("genesis.ikuza.space/jam")
      )
    ) {
      pendingDeepLinkUrl = raw
      val wv = mainWebView ?: return
      val quoted = org.json.JSONObject.quote(raw)
      runOnUiThread {
        wv.evaluateJavascript(
          "window.__genesisOpenExternalUrl && window.__genesisOpenExternalUrl($quoted)",
          null
        )
      }
    }
  }

  private fun captureWidgetCommand(intent: Intent?) {
    val raw = intent?.getStringExtra(EXTRA_WIDGET_COMMAND)?.trim()
    if (!raw.isNullOrEmpty()) {
      intent.removeExtra(EXTRA_WIDGET_COMMAND)
      pendingWidgetCommand = raw
      flushPendingWidgetCommand()
    }
  }

  private fun flushPendingWidgetCommand() {
    val raw = pendingWidgetCommand ?: return
    if (!isWebViewActiveForJs()) return
    val wv = mainWebView ?: return
    val quoted = org.json.JSONObject.quote(raw)
    runOnUiThread {
      if (!isWebViewActiveForJs() || pendingWidgetCommand != raw) return@runOnUiThread
      wv.evaluateJavascript(
        "(function(){try{if(typeof window.__genesisWidgetCommand==='function'){window.__genesisWidgetCommand($quoted);return true;}}catch(e){}return false;})()"
      ) { result ->
        if (result == "true" && pendingWidgetCommand == raw) {
          pendingWidgetCommand = null
        }
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    instanceRef = WeakReference(this)
    captureDeepLink(intent)
    captureWidgetCommand(intent)
    registerAudioDeviceObserver()

    // Request runtime notification permission on Android 13+ so the media player widget can appear
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      if (
        ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
        != PackageManager.PERMISSION_GRANTED
      ) {
        ActivityCompat.requestPermissions(
          this,
          arrayOf(Manifest.permission.POST_NOTIFICATIONS),
          101
        )
      }
    }

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val wv = mainWebView
          if (wv == null) {
            moveTaskToBack(true)
            return
          }
          wv.evaluateJavascript(
            "(function(){try{return !!(window.__genesisHandleBack && window.__genesisHandleBack());}catch(e){return false;}})()"
          ) { result ->
            val handled = result == "true" || result == "\"true\""
            if (!handled) {
              moveTaskToBack(true)
            }
          }
        }
      }
    )
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    captureDeepLink(intent)
    captureWidgetCommand(intent)
    registerAudioDeviceObserver()
  }

  private fun dispatchForegroundReconcile() {
    mainWebView?.evaluateJavascript(
      "(function(){try{" +
        "if(window.__genesisSetBackground){window.__genesisSetBackground(false);}" +
        "if(window.__genesisForegroundReconcile){window.__genesisForegroundReconcile();}" +
        "else{window.dispatchEvent(new CustomEvent('genesis:foreground-reconcile'));}" +
      "}catch(e){}})()",
      null
    )
  }

  override fun onStart() {
    super.onStart()
    cancelBackgroundRePause()
    isActivityVisible = true
    webViewPaused = false
    mainWebView?.onResume()
    MediaPlaybackService.setActivityVisible(true)
    mainWebView?.evaluateJavascript(
      "window.__genesisSetBackground && window.__genesisSetBackground(false)",
      null
    )
    MediaPlaybackService.pushPositionSnapshotToJs()
    registerPowerObservers()
    emitPowerStateIfChanged()
  }

  override fun onResume() {
    super.onResume()
    cancelBackgroundRePause()
    isActivityVisible = true
    webViewPaused = false
    mainWebView?.onResume()
    MediaPlaybackService.setActivityVisible(true)
    MediaPlaybackService.pushPositionSnapshotToJs()
    dispatchForegroundReconcile()
    flushPendingWidgetCommand()
    val pendingApk = pendingInstallApkFile
    if (pendingApk != null && (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls())) {
      pendingInstallApkFile = null
      launchApkInstaller(pendingApk)
    }
  }

  override fun onPause() {
    super.onPause()
    if (MediaPlaybackService.shouldKeepBackgroundWebViewAlive()) {
      webViewPaused = false
      mainWebView?.onResume()
    }
  }

  override fun onStop() {
    unregisterPowerObservers()
    isActivityVisible = false
    MediaPlaybackService.setActivityVisible(false)
    val wv = mainWebView
    if (MediaPlaybackService.shouldKeepBackgroundWebViewAlive()) {
      wv?.evaluateJavascript(
        "window.__genesisSetBackground && window.__genesisSetBackground(true)",
        null
      )
      webViewPaused = false
      wv?.onResume()
    } else if (wv != null) {
      var pausedAlready = false
      val pauseNow = Runnable {
        if (!pausedAlready && !isActivityVisible && !MediaPlaybackService.shouldKeepBackgroundWebViewAlive()) {
          pausedAlready = true
          webViewPaused = true
          wv.onPause()
        }
      }
      wv.evaluateJavascript(
        "window.__genesisSetBackground && window.__genesisSetBackground(true)"
      ) {
        wv.post(pauseNow)
      }
      wv.postDelayed(pauseNow, 120L)
    }
    super.onStop()
  }

  override fun onDestroy() {
    unregisterAudioDeviceObserver()
    unregisterPowerObservers()
    cancelBackgroundRePause()
    isActivityVisible = false
    webViewPaused = true
    if (instanceRef?.get() === this) {
      instanceRef = null
    }
    super.onDestroy()
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    mainWebView = webView
    webView.addJavascriptInterface(AndroidAuthBridge(), "AndroidAuth")
    webView.addJavascriptInterface(AndroidMediaBridge(), "AndroidMedia")
    webView.addJavascriptInterface(AndroidHapticsBridge(), "AndroidHaptics")
    webView.addJavascriptInterface(AndroidNetworkBridge(), "AndroidNetwork")
    webView.addJavascriptInterface(AndroidPowerBridge(), "AndroidPower")
    webView.addJavascriptInterface(AndroidLinksBridge(), "AndroidLinks")
    webView.addJavascriptInterface(AndroidSettingsBackupBridge(), "AndroidSettingsBackup")
    webView.addJavascriptInterface(AndroidUpdaterBridge(), "AndroidUpdater")
    webView.addJavascriptInterface(AndroidWidgetsBridge(), "AndroidWidgets")
    webView.addJavascriptInterface(AndroidShareBridge(), "AndroidShare")
  }

  private fun launchApkInstaller(apkFile: File): Boolean {
    if (!apkFile.exists() || !apkFile.isFile || apkFile.length() <= 0L) {
      return false
    }
    return try {
      val cacheRootPath = cacheDir.canonicalPath
      val apkCanonical = apkFile.canonicalPath
      val targetFile = if (
        apkCanonical.startsWith(cacheRootPath + File.separator) ||
        apkCanonical == cacheRootPath
      ) {
        apkFile
      } else {
        val updatesCacheDir = File(cacheDir, "updates").apply { mkdirs() }
        val copied = File(updatesCacheDir, "genesis-update.apk")
        apkFile.copyTo(copied, overwrite = true)
        copied
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
        pendingInstallApkFile = targetFile
        val permIntent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:$packageName")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runOnUiThread {
          try {
            startActivity(permIntent)
          } catch (_: Exception) {
            pendingInstallApkFile = null
          }
        }
        return true
      }

      pendingInstallApkFile = null
      val apkUri = FileProvider.getUriForFile(this, "$packageName.fileprovider", targetFile)
      val installIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(apkUri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      runOnUiThread {
        try {
          startActivity(installIntent)
        } catch (_: Exception) {
        }
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  inner class AndroidUpdaterBridge {
    @JavascriptInterface
    fun installApk(apkPath: String): Boolean {
      if (apkPath.isBlank()) return false
      return launchApkInstaller(File(apkPath))
    }
  }

  inner class AndroidShareBridge {
    @JavascriptInterface
    fun isSupported(): Boolean = true

    private fun sanitizeFileName(raw: String): String {
      val cleaned = raw.replace(Regex("[^a-zA-Z0-9._-]"), "_").trim('_', '.')
      val base = if (cleaned.isBlank()) "genesis-card.png" else cleaned
      return if (base.lowercase().endsWith(".png")) base else "$base.png"
    }

    private fun decodePng(base64Data: String): ByteArray? {
      if (base64Data.isBlank()) return null
      val stripped = base64Data.substringAfter("base64,", base64Data)
      return try {
        val bytes = Base64.decode(stripped, Base64.DEFAULT)
        if (bytes.isEmpty()) null else bytes
      } catch (_: Exception) {
        null
      }
    }

    @JavascriptInterface
    fun sharePng(base64Data: String, fileName: String, title: String): Boolean {
      val bytes = decodePng(base64Data) ?: return false
      val safeName = sanitizeFileName(fileName)
      return try {
        val sharesDir = File(cacheDir, "shares").apply { mkdirs() }
        val outFile = File(sharesDir, safeName)
        outFile.writeBytes(bytes)
        val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", outFile)
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
          type = "image/png"
          putExtra(Intent.EXTRA_STREAM, uri)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(shareIntent, title.ifBlank { "Share" }).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runOnUiThread {
          try {
            startActivity(chooser)
          } catch (_: Exception) {
          }
        }
        true
      } catch (_: Exception) {
        false
      }
    }

    @JavascriptInterface
    fun savePng(base64Data: String, fileName: String): Boolean {
      val bytes = decodePng(base64Data) ?: return false
      val safeName = sanitizeFileName(fileName)
      return try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val resolver = contentResolver
          val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, safeName)
            put(MediaStore.Images.Media.MIME_TYPE, "image/png")
            put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Genesis")
            put(MediaStore.Images.Media.IS_PENDING, 1)
          }
          val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
          try {
            resolver.openOutputStream(uri)?.use { stream ->
              stream.write(bytes)
              stream.flush()
            } ?: run {
              resolver.delete(uri, null, null)
              return false
            }
            val done = ContentValues().apply {
              put(MediaStore.Images.Media.IS_PENDING, 0)
            }
            resolver.update(uri, done, null, null)
            true
          } catch (_: Exception) {
            resolver.delete(uri, null, null)
            false
          }
        } else {
          @Suppress("DEPRECATION")
          val picturesDir = File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
            "Genesis"
          ).apply { mkdirs() }
          val outFile = File(picturesDir, safeName)
          outFile.writeBytes(bytes)
          true
        }
      } catch (_: Exception) {
        false
      }
    }
  }

  inner class AndroidWidgetsBridge {
    @JavascriptInterface
    fun isSupported(): Boolean = true

    @JavascriptInterface
    fun canPinWidgets(): Boolean = WidgetUpdater.canPinWidgets(this@MainActivity)

    @JavascriptInterface
    fun setLanguage(lang: String) {
      WidgetStore.setLanguage(this@MainActivity, lang)
      WidgetUpdater.updateAllWidgets(this@MainActivity)
    }

    @JavascriptInterface
    fun updateWaveState(isWave: Boolean, waveLabel: String) {
      WidgetStore.saveWaveState(this@MainActivity, isWave, waveLabel)
      WidgetUpdater.updatePlayerWidgets(this@MainActivity)
    }

    @JavascriptInterface
    fun updateStatsSnapshot(json: String) {
      WidgetStore.saveStatsJson(this@MainActivity, json)
      WidgetUpdater.updateStatsWidgets(this@MainActivity)
    }

    @JavascriptInterface
    fun updatePickerCatalog(json: String) {
      WidgetStore.saveCatalogJson(this@MainActivity, json)
    }

    @JavascriptInterface
    fun requestPinWidget(kind: String): Boolean {
      return WidgetUpdater.requestPinWidget(this@MainActivity, kind)
    }

    @JavascriptInterface
    fun pinEntityWidget(
      type: String,
      id: String,
      albumId: String,
      title: String,
      subtitle: String,
      coverUrl: String,
    ): Boolean {
      val entity = PinnedEntity(
        type = type.trim(),
        id = id.trim(),
        albumId = albumId.trim(),
        title = title.trim(),
        subtitle = subtitle.trim(),
        coverUrl = coverUrl.trim(),
      )
      return WidgetUpdater.requestPinWidget(this@MainActivity, "pinned_item", entity)
    }

    @JavascriptInterface
    fun consumePendingCommand(): String? {
      val cmd = pendingWidgetCommand
      pendingWidgetCommand = null
      return cmd
    }
  }

  inner class AndroidSettingsBackupBridge {
    @Synchronized
    @JavascriptInterface
    fun saveBackup(json: String): Boolean {
      return try {
        val bytes = json.toByteArray(Charsets.UTF_8)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val collection = MediaStore.Files.getContentUri("external")
          val relativePath = Environment.DIRECTORY_DOCUMENTS + "/Genesis/"
          var existingUri: Uri? = null
          contentResolver.query(
            collection,
            arrayOf(MediaStore.MediaColumns._ID),
            "${MediaStore.MediaColumns.DISPLAY_NAME} = ? AND ${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
            arrayOf("genesis-settings.json", "Documents/Genesis%"),
            null
          )?.use { cursor ->
            if (cursor.moveToFirst()) {
              val id = cursor.getLong(0)
              existingUri = ContentUris.withAppendedId(collection, id)
            }
          }

          var wroteExisting = false
          if (existingUri != null) {
            try {
              contentResolver.openOutputStream(existingUri!!, "wt")?.use { out ->
                out.write(bytes)
                out.flush()
              }
              wroteExisting = true
            } catch (_: Exception) {
              wroteExisting = false
            }
          }

          if (!wroteExisting) {
            val values = ContentValues().apply {
              put(MediaStore.MediaColumns.DISPLAY_NAME, "genesis-settings.json")
              put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
              put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath)
              put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val newUri = contentResolver.insert(collection, values) ?: return false
            contentResolver.openOutputStream(newUri, "wt")?.use { out ->
              out.write(bytes)
              out.flush()
            }
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            contentResolver.update(newUri, values, null, null)
          }
          true
        } else {
          @Suppress("DEPRECATION")
          val docsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
          val targetDir = File(docsDir, "Genesis")
          if (!targetDir.exists()) targetDir.mkdirs()
          val outFile = File(targetDir, "genesis-settings.json")
          outFile.writeBytes(bytes)
          true
        }
      } catch (_: Exception) {
        false
      }
    }

    @JavascriptInterface
    fun openRestorePicker() {
      runOnUiThread {
        try {
          restoreSettingsLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
        } catch (_: Exception) {
          // ignore
        }
      }
    }
  }

  inner class AndroidLinksBridge {
    @JavascriptInterface
    fun consumePendingUrl(): String? {
      val url = pendingDeepLinkUrl
      pendingDeepLinkUrl = null
      return url
    }

    @JavascriptInterface
    fun consumePendingGaddonBase64(): String? {
      val data = pendingGaddonBase64
      pendingGaddonBase64 = null
      return data
    }
  }

  inner class AndroidAuthBridge {
    @JavascriptInterface
    fun openOAuth() {
      runOnUiThread { showOAuthDialog() }
    }

    @JavascriptInterface
    fun clearCookies() {
      runOnUiThread {
        try {
          val cm = CookieManager.getInstance()
          cm.removeAllCookies(null)
          cm.flush()
        } catch (_: Exception) {
          // ignore
        }
      }
    }
  }

  private var audioDeviceCallback: AudioDeviceCallback? = null

  private fun readActiveAudioOutputJson(): String {
    return try {
      val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        ?: return org.json.JSONObject()
          .put("id", "speaker:default")
          .put("name", "Speaker")
          .put("kind", "speaker")
          .toString()

      val outputs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
      } else {
        emptyArray()
      }

      var bestPriority = -1
      var bestKind = "speaker"
      var bestName = "Speaker"

      for (dev in outputs) {
        val (prio, kind) = when (dev.type) {
          AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
          AudioDeviceInfo.TYPE_BLE_HEADSET,
          AudioDeviceInfo.TYPE_BLE_SPEAKER,
          AudioDeviceInfo.TYPE_BLE_BROADCAST -> 40 to "bluetooth"
          AudioDeviceInfo.TYPE_USB_HEADSET,
          AudioDeviceInfo.TYPE_USB_DEVICE -> 30 to "usb"
          AudioDeviceInfo.TYPE_WIRED_HEADSET,
          AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> 20 to "wired"
          AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> 10 to "speaker"
          else -> -1 to "speaker"
        }
        if (prio > bestPriority) {
          bestPriority = prio
          bestKind = kind
          val product = dev.productName?.toString()?.trim().orEmpty()
          bestName = if (product.isNotEmpty()) {
            product
          } else {
            when (kind) {
              "bluetooth" -> "Bluetooth Audio"
              "usb" -> "USB Audio"
              "wired" -> "Wired Headphones"
              else -> "Speaker"
            }
          }
        }
      }

      val safeId = bestName.lowercase().replace(Regex("[^a-z0-9а-яё_-]+"), "_").trim('_').ifEmpty { "default" }
      org.json.JSONObject()
        .put("id", "$bestKind:$safeId")
        .put("name", bestName)
        .put("kind", bestKind)
        .toString()
    } catch (_: Exception) {
      org.json.JSONObject()
        .put("id", "speaker:default")
        .put("name", "Speaker")
        .put("kind", "speaker")
        .toString()
    }
  }

  private fun notifyAudioOutputChanged() {
    if (!isWebViewActiveForJs()) return
    val wv = mainWebView ?: return
    val json = readActiveAudioOutputJson()
    val quoted = org.json.JSONObject.quote(json)
    runOnUiThread {
      wv.evaluateJavascript(
        "window.__genesisAudioOutputChanged && window.__genesisAudioOutputChanged($quoted)",
        null
      )
    }
  }

  private fun registerAudioDeviceObserver() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || audioDeviceCallback != null) return
    val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    val cb = object : AudioDeviceCallback() {
      override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) {
        notifyAudioOutputChanged()
      }

      override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) {
        notifyAudioOutputChanged()
      }
    }
    try {
      am.registerAudioDeviceCallback(cb, null)
      audioDeviceCallback = cb
    } catch (_: Exception) {
    }
  }

  private fun unregisterAudioDeviceObserver() {
    val cb = audioDeviceCallback ?: return
    audioDeviceCallback = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      try {
        val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        am?.unregisterAudioDeviceCallback(cb)
      } catch (_: Exception) {
      }
    }
  }

  inner class AndroidMediaBridge {
    @JavascriptInterface
    fun isNativePlayer(): Boolean = true

    @JavascriptInterface
    fun loadSource(
      url: String,
      startMs: Long,
      autoplay: Boolean,
      title: String,
      artist: String,
      album: String,
      coverUrl: String,
      durationMs: Long,
      isLiked: Boolean,
      isDisliked: Boolean
    ) {
      val intent = Intent(this@MainActivity, MediaPlaybackService::class.java).apply {
        action = MediaPlaybackService.ACTION_LOAD
        putExtra(MediaPlaybackService.EXTRA_URL, url)
        putExtra(MediaPlaybackService.EXTRA_START_MS, startMs)
        putExtra(MediaPlaybackService.EXTRA_AUTOPLAY, autoplay)
        putExtra(MediaPlaybackService.EXTRA_TITLE, title)
        putExtra(MediaPlaybackService.EXTRA_ARTIST, artist)
        putExtra(MediaPlaybackService.EXTRA_ALBUM, album)
        putExtra(MediaPlaybackService.EXTRA_COVER_URL, coverUrl)
        putExtra(MediaPlaybackService.EXTRA_DURATION_MS, durationMs)
        putExtra(MediaPlaybackService.EXTRA_IS_LIKED, isLiked)
        putExtra(MediaPlaybackService.EXTRA_IS_DISLIKED, isDisliked)
      }
      MediaPlaybackService.startOrDispatch(this@MainActivity, intent)
    }

    @JavascriptInterface
    fun play() {
      MediaPlaybackService.playDirect()
    }

    @JavascriptInterface
    fun pause() {
      MediaPlaybackService.pauseDirect()
    }

    @JavascriptInterface
    fun seek(positionMs: Long) {
      MediaPlaybackService.seekDirect(positionMs)
    }

    @JavascriptInterface
    fun setVolume(volume: Float) {
      MediaPlaybackService.setVolumeDirect(volume)
    }

    @JavascriptInterface
    fun setEqualizer(enabled: Boolean, gainsJson: String) {
      MediaPlaybackService.setEqualizerDirect(enabled, gainsJson)
    }

    @JavascriptInterface
    fun getActiveAudioOutputJson(): String {
      return readActiveAudioOutputJson()
    }

    @JavascriptInterface
    fun syncAutoCatalog(json: String) {
      MediaPlaybackService.saveAutoCatalog(this@MainActivity, json)
    }

    @JavascriptInterface
    fun syncQueue(queueJson: String, currentIndex: Int, repeatMode: String) {
      MediaPlaybackService.syncQueueDirect(queueJson, currentIndex, repeatMode)
    }

    @JavascriptInterface
    fun getPlaybackSnapshot(consumeChanged: Boolean): String {
      return MediaPlaybackService.getPlaybackSnapshotJson(consumeChanged)
    }

    @JavascriptInterface
    fun getNativeQueueSnapshot(): String {
      return MediaPlaybackService.getNativeQueueSnapshotJson()
    }

    @JavascriptInterface
    fun setRemoteControlActive(active: Boolean) {
      remoteControlActive = active
      MediaPlaybackService.setRemoteMode(active)
    }

    @JavascriptInterface
    fun setRemoteMode(enabled: Boolean) {
      setRemoteControlActive(enabled)
    }

    @JavascriptInterface
    fun isRemoteMode(): Boolean = remoteControlActive || MediaPlaybackService.isRemoteModeActive()

    @JavascriptInterface
    fun setSystemVolume(fraction: Float) {
      val clamped = fraction.coerceIn(0f, 1f)
      val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
      val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
      if (maxVol > 0) {
        val target = (clamped * maxVol).roundToInt().coerceIn(0, maxVol)
        am.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
      }
    }

    @JavascriptInterface
    fun update(
      title: String,
      artist: String,
      album: String,
      coverUrl: String,
      isPlaying: Boolean,
      positionMs: Long,
      durationMs: Long,
      isLiked: Boolean,
      isDisliked: Boolean
    ) {
      updateRemote(
        title = title,
        artist = artist,
        album = album,
        coverUrl = coverUrl,
        isPlaying = isPlaying,
        positionMs = positionMs,
        durationMs = durationMs,
        playbackSpeed = 1.0f,
        isLiked = isLiked,
        isDisliked = isDisliked
      )
    }

    @JavascriptInterface
    fun updateRemote(
      title: String,
      artist: String,
      album: String,
      coverUrl: String,
      isPlaying: Boolean,
      positionMs: Long,
      durationMs: Long,
      playbackSpeed: Float,
      isLiked: Boolean,
      isDisliked: Boolean
    ) {
      val intent = Intent(this@MainActivity, MediaPlaybackService::class.java).apply {
        action = MediaPlaybackService.ACTION_UPDATE
        putExtra(MediaPlaybackService.EXTRA_TITLE, title)
        putExtra(MediaPlaybackService.EXTRA_ARTIST, artist)
        putExtra(MediaPlaybackService.EXTRA_ALBUM, album)
        putExtra(MediaPlaybackService.EXTRA_COVER_URL, coverUrl)
        putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, isPlaying)
        putExtra(MediaPlaybackService.EXTRA_POSITION_MS, positionMs)
        putExtra(MediaPlaybackService.EXTRA_DURATION_MS, durationMs)
        putExtra(MediaPlaybackService.EXTRA_PLAYBACK_SPEED, playbackSpeed)
        putExtra(MediaPlaybackService.EXTRA_IS_LIKED, isLiked)
        putExtra(MediaPlaybackService.EXTRA_IS_DISLIKED, isDisliked)
      }
      MediaPlaybackService.startOrDispatch(this@MainActivity, intent)
    }
  }

  inner class AndroidHapticsBridge {
    @JavascriptInterface
    fun trigger(kind: String) {
      runOnUiThread {
        val wv = mainWebView
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && wv != null) {
          val flag = when (kind) {
            "threshold_activate" -> HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
            "threshold_deactivate" -> HapticFeedbackConstants.GESTURE_THRESHOLD_DEACTIVATE
            "confirm" -> HapticFeedbackConstants.CONFIRM
            "long_press" -> HapticFeedbackConstants.LONG_PRESS
            else -> HapticFeedbackConstants.CLOCK_TICK
          }
          if (wv.performHapticFeedback(flag)) {
            return@runOnUiThread
          }
        }
        vibrateFallback(kind)
      }
    }

    private fun vibrateFallback(kind: String) {
      val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
        vm?.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
      }
      if (vibrator == null || !vibrator.hasVibrator()) return

      val (ms, amp) = when (kind) {
        "threshold_activate" -> 14L to 165
        "threshold_deactivate" -> 8L to 75
        "confirm" -> 12L to 130
        "long_press" -> 24L to 180
        else -> 6L to 65
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        vibrator.vibrate(VibrationEffect.createOneShot(ms, amp))
      } else {
        @Suppress("DEPRECATION")
        vibrator.vibrate(ms)
      }
    }
  }

  inner class AndroidNetworkBridge {
    @JavascriptInterface
    fun isWifi(): Boolean {
      return try {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val net = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(net) ?: return false
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
          caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
      } catch (_: Exception) {
        true
      }
    }
  }

  inner class AndroidPowerBridge {
    @JavascriptInterface
    fun getPowerStateJson(): String {
      return readPowerStateJson()
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun showOAuthDialog() {
    oauthDialog?.dismiss()

    val dialog = Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
    val root = FrameLayout(this)
    root.setBackgroundColor(Color.parseColor("#141519"))

    val authWebView = WebView(this)
    authWebView.settings.javaScriptEnabled = true
    authWebView.settings.domStorageEnabled = true

    fun checkUrlForToken(url: String?): Boolean {
      if (url == null) return false
      val marker = "access_token="
      val idx = url.indexOf(marker)
      if (idx == -1) return false
      val rest = url.substring(idx + marker.length)
      val end = rest.indexOf('&').let { if (it == -1) rest.length else it }
      val token = rest.substring(0, end).trim()
      if (token.isEmpty()) return false

      val escaped = token.replace("\\", "\\\\").replace("'", "\\'")
      runOnUiThread {
        dialog.dismiss()
        oauthDialog = null
        mainWebView?.evaluateJavascript(
          "window.__genesisAndroidOAuthToken && window.__genesisAndroidOAuthToken('$escaped')",
          null
        )
      }
      return true
    }

    authWebView.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
        return checkUrlForToken(request?.url?.toString())
      }

      override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        checkUrlForToken(url)
      }
    }

    root.addView(
      authWebView,
      FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
      )
    )

    val closeBtn = ImageButton(this).apply {
      setImageResource(android.R.drawable.ic_menu_close_clear_cancel)
      setBackgroundColor(Color.argb(180, 20, 21, 25))
      setColorFilter(Color.WHITE)
      setOnClickListener {
        dialog.dismiss()
        oauthDialog = null
      }
    }
    val btnLp = FrameLayout.LayoutParams(120, 120).apply {
      topMargin = 96
      marginStart = 24
    }
    root.addView(closeBtn, btnLp)

    dialog.setContentView(root)
    dialog.show()
    oauthDialog = dialog

    authWebView.loadUrl(
      "https://oauth.yandex.ru/authorize?response_type=token&client_id=23cabbbdc6cd418abb4b39c32c41195d"
    )
  }
}
