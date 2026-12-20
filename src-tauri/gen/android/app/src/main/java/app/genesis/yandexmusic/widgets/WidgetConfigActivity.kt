package app.genesis.yandexmusic.widgets

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import app.genesis.yandexmusic.MainActivity
import app.genesis.yandexmusic.R

class WidgetConfigActivity : AppCompatActivity() {
  private var appWidgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID
  private var kind: String = "player_compact"
  private lateinit var lang: String
  private lateinit var cfg: WidgetConfig

  private var selectedEntity: PinnedEntity? = null
  private var selectedEntityCover: Bitmap? = null
  private var allItems: List<PinnedEntity> = emptyList()
  private var activeFilter: String = "all"
  private var searchQuery: String = ""

  private lateinit var previewContainer: FrameLayout
  private lateinit var opacityRow: View
  private lateinit var opacitySeek: SeekBar
  private lateinit var opacityValue: TextView

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setResult(RESULT_CANCELED)

    appWidgetId = intent?.extras?.getInt(
      AppWidgetManager.EXTRA_APPWIDGET_ID,
      AppWidgetManager.INVALID_APPWIDGET_ID,
    ) ?: AppWidgetManager.INVALID_APPWIDGET_ID

    if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
      finish()
      return
    }

    kind = resolveWidgetKind(appWidgetId)
    lang = WidgetStore.getLanguage(this)
    cfg = WidgetStore.getWidgetConfig(this, appWidgetId, kind)

    if (kind == "pinned_item") {
      selectedEntity = WidgetStore.getPinnedItem(this, appWidgetId)
      selectedEntityCover = WidgetStore.loadPinnedCover(this, appWidgetId)
    }

    setContentView(R.layout.activity_widget_config)

    findViewById<TextView>(R.id.cfg_title).text = WidgetStrings.configTitleForKind(kind, lang)
    findViewById<TextView>(R.id.cfg_preview_label).text = WidgetStrings.previewLabel(lang)
    previewContainer = findViewById(R.id.cfg_preview_container)

    setupBackgroundCard()
    when (kind) {
      "player_compact", "player_large" -> setupPlayerCard()
      "stats" -> setupStatsCard()
      "pinned_item" -> setupPinnedCard()
    }

    val saveBtn = findViewById<Button>(R.id.cfg_btn_save)
    saveBtn.text = WidgetStrings.save(lang)
    saveBtn.setOnClickListener { saveAndFinish() }

    renderPreview()
  }

  private fun resolveWidgetKind(id: Int): String {
    val info = AppWidgetManager.getInstance(this).getAppWidgetInfo(id) ?: return "player_compact"
    val cls = info.provider.className
    return when {
      cls.endsWith("PlayerLargeWidgetProvider") -> "player_large"
      cls.endsWith("MyWaveWidgetProvider") -> "my_wave"
      cls.endsWith("StatsWidgetProvider") -> "stats"
      cls.endsWith("PinnedItemWidgetProvider") -> "pinned_item"
      else -> "player_compact"
    }
  }

  private fun setupBackgroundCard() {
    findViewById<TextView>(R.id.cfg_bg_section_title).text = WidgetStrings.backgroundSection(lang)
    val btnDynamic = findViewById<Button>(R.id.cfg_bg_dynamic)
    val btnDark = findViewById<Button>(R.id.cfg_bg_dark)
    val btnTransparent = findViewById<Button>(R.id.cfg_bg_transparent)
    btnDynamic.text = WidgetStrings.bgDynamic(lang)
    btnDark.text = WidgetStrings.bgDark(lang)
    btnTransparent.text = WidgetStrings.bgTransparent(lang)

    opacityRow = findViewById(R.id.cfg_opacity_row)
    opacitySeek = findViewById(R.id.cfg_opacity_seek)
    opacityValue = findViewById(R.id.cfg_opacity_value)
    findViewById<TextView>(R.id.cfg_opacity_label).text = WidgetStrings.opacityLabel(lang)

    fun refreshBgButtons() {
      val items = listOf(
        btnDynamic to "dynamic",
        btnDark to "dark",
        btnTransparent to "transparent",
      )
      for ((btn, key) in items) {
        val active = cfg.bgStyle == key
        btn.setBackgroundResource(
          if (active) R.drawable.widget_btn_pill_active else R.drawable.widget_btn_pill,
        )
        btn.setTextColor(if (active) 0xFF111114.toInt() else 0xFFE6E6EC.toInt())
      }
      val showSlider = cfg.bgStyle != "transparent"
      opacityRow.visibility = if (showSlider) View.VISIBLE else View.GONE
      opacitySeek.visibility = if (showSlider) View.VISIBLE else View.GONE
      opacitySeek.progress = cfg.bgOpacity
      opacityValue.text = "${cfg.bgOpacity}%"
    }

    btnDynamic.setOnClickListener {
      cfg = cfg.copy(bgStyle = "dynamic", bgOpacity = if (cfg.bgOpacity == 0) 100 else cfg.bgOpacity)
      refreshBgButtons()
      renderPreview()
    }
    btnDark.setOnClickListener {
      cfg = cfg.copy(bgStyle = "dark", bgOpacity = if (cfg.bgOpacity == 0) 96 else cfg.bgOpacity)
      refreshBgButtons()
      renderPreview()
    }
    btnTransparent.setOnClickListener {
      cfg = cfg.copy(bgStyle = "transparent")
      refreshBgButtons()
      renderPreview()
    }

    opacitySeek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
      override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
        if (!fromUser) return
        cfg = cfg.copy(bgOpacity = progress.coerceIn(0, 100))
        opacityValue.text = "${cfg.bgOpacity}%"
        renderPreview()
      }
      override fun onStartTrackingTouch(seekBar: SeekBar?) {}
      override fun onStopTrackingTouch(seekBar: SeekBar?) {}
    })

    refreshBgButtons()
  }

  private fun setupPlayerCard() {
    val card = findViewById<View>(R.id.cfg_player_card)
    card.visibility = View.VISIBLE
    findViewById<TextView>(R.id.cfg_player_section_title).text = WidgetStrings.playerSection(lang)

    val switchControls = findViewById<Switch>(R.id.cfg_switch_controls)
    val switchReactions = findViewById<Switch>(R.id.cfg_switch_reactions)
    switchControls.text = WidgetStrings.showControls(lang)
    switchReactions.text = WidgetStrings.showReactions(lang)

    switchControls.isChecked = cfg.showControls
    switchReactions.isChecked = cfg.showReactions
    switchReactions.isEnabled = cfg.showControls

    switchControls.setOnCheckedChangeListener { _, isChecked ->
      cfg = cfg.copy(showControls = isChecked)
      switchReactions.isEnabled = isChecked
      renderPreview()
    }
    switchReactions.setOnCheckedChangeListener { _, isChecked ->
      cfg = cfg.copy(showReactions = isChecked)
      renderPreview()
    }
  }

  private fun setupStatsCard() {
    val card = findViewById<View>(R.id.cfg_stats_card)
    card.visibility = View.VISIBLE
    findViewById<TextView>(R.id.cfg_stats_period_title).text = WidgetStrings.statsPeriodSection(lang)
    findViewById<TextView>(R.id.cfg_stats_metrics_title).text = WidgetStrings.statsMetricsSection(lang)

    val buttons = listOf(
      findViewById<Button>(R.id.cfg_period_today) to "today",
      findViewById<Button>(R.id.cfg_period_week) to "week",
      findViewById<Button>(R.id.cfg_period_month) to "month",
      findViewById<Button>(R.id.cfg_period_all) to "all",
    )

    fun refreshPeriods() {
      for ((btn, key) in buttons) {
        btn.text = WidgetStrings.periodLabel(key, lang)
        val active = cfg.statsPeriod == key
        btn.setBackgroundResource(
          if (active) R.drawable.widget_btn_pill_active else R.drawable.widget_btn_pill,
        )
        btn.setTextColor(if (active) 0xFF111114.toInt() else 0xFFE6E6EC.toInt())
      }
    }

    for ((btn, key) in buttons) {
      btn.setOnClickListener {
        cfg = cfg.copy(statsPeriod = key)
        refreshPeriods()
        renderPreview()
      }
    }
    refreshPeriods()

    val checks = listOf(
      findViewById<CheckBox>(R.id.cfg_metric_duration) to "duration",
      findViewById<CheckBox>(R.id.cfg_metric_plays) to "plays",
      findViewById<CheckBox>(R.id.cfg_metric_top_artist) to "top_artist",
      findViewById<CheckBox>(R.id.cfg_metric_top_track) to "top_track",
      findViewById<CheckBox>(R.id.cfg_metric_streak) to "streak",
    )

    for ((cb, key) in checks) {
      cb.text = WidgetStrings.metricLabel(key, lang)
      cb.isChecked = key in cfg.statsMetrics
      cb.setOnCheckedChangeListener { _, isChecked ->
        val next = cfg.statsMetrics.toMutableList()
        if (isChecked && key !in next) {
          next.add(key)
        } else if (!isChecked && key in next && next.size > 1) {
          next.remove(key)
        } else if (!isChecked && next.size <= 1) {
          cb.isChecked = true
          return@setOnCheckedChangeListener
        }
        cfg = cfg.copy(statsMetrics = next)
        renderPreview()
      }
    }
  }

  private fun setupPinnedCard() {
    val card = findViewById<View>(R.id.cfg_pinned_card)
    card.visibility = View.VISIBLE
    findViewById<TextView>(R.id.cfg_pinned_options_title).text = WidgetStrings.pinnedOptionsSection(lang)
    findViewById<TextView>(R.id.cfg_pinned_picker_title).text = WidgetStrings.selectedItemSection(lang)

    // Hide background card for full-bleed cover widgets (cover fills 100%)
    findViewById<View>(R.id.cfg_bg_card).visibility = View.GONE

    val switchText = findViewById<Switch>(R.id.cfg_switch_show_text)
    val switchPlay = findViewById<Switch>(R.id.cfg_switch_show_play)
    switchText.text = WidgetStrings.showTextOverlay(lang)
    switchPlay.text = WidgetStrings.showPlayIcon(lang)
    switchText.isChecked = cfg.showText
    switchPlay.isChecked = cfg.showPlayIcon

    switchText.setOnCheckedChangeListener { _, isChecked ->
      cfg = cfg.copy(showText = isChecked)
      renderPreview()
    }
    switchPlay.setOnCheckedChangeListener { _, isChecked ->
      cfg = cfg.copy(showPlayIcon = isChecked)
      renderPreview()
    }

    val searchInput = findViewById<EditText>(R.id.cfg_pinned_search)
    searchInput.hint = WidgetStrings.searchHint(lang)

    val chipAll = findViewById<Button>(R.id.cfg_chip_all)
    val chipTrack = findViewById<Button>(R.id.cfg_chip_track)
    val chipAlbum = findViewById<Button>(R.id.cfg_chip_album)
    val chipArtist = findViewById<Button>(R.id.cfg_chip_artist)
    chipAll.text = WidgetStrings.filterAll(lang)
    chipTrack.text = WidgetStrings.filterTracks(lang)
    chipAlbum.text = WidgetStrings.filterAlbums(lang)
    chipArtist.text = WidgetStrings.filterArtists(lang)

    val listContainer = findViewById<LinearLayout>(R.id.cfg_pinned_list_container)
    val emptyContainer = findViewById<View>(R.id.cfg_pinned_empty)
    findViewById<TextView>(R.id.cfg_pinned_empty_text).text = WidgetStrings.pickerEmpty(lang)
    val openBtn = findViewById<Button>(R.id.cfg_btn_open_genesis)
    openBtn.text = WidgetStrings.openGenesis(lang)
    openBtn.setOnClickListener {
      startActivity(Intent(this, MainActivity::class.java))
      finish()
    }

    allItems = WidgetStore.getCatalogItems(this)

    fun refreshChips() {
      val pairs = listOf(
        chipAll to "all",
        chipTrack to "track",
        chipAlbum to "album",
        chipArtist to "artist",
      )
      for ((btn, key) in pairs) {
        val active = activeFilter == key
        btn.setBackgroundResource(
          if (active) R.drawable.widget_btn_pill_active else R.drawable.widget_btn_pill,
        )
        btn.setTextColor(if (active) 0xFF111114.toInt() else 0xFFE6E6EC.toInt())
      }
    }

    fun populateList() {
      refreshChips()
      listContainer.removeAllViews()
      if (allItems.isEmpty()) {
        emptyContainer.visibility = View.VISIBLE
        return
      }
      emptyContainer.visibility = View.GONE

      val q = searchQuery.trim().lowercase()
      val inflater = LayoutInflater.from(this)
      var shown = 0
      for (item in allItems) {
        if (activeFilter != "all" && item.type != activeFilter) continue
        if (q.isNotEmpty()) {
          if (!item.title.lowercase().contains(q) && !item.subtitle.lowercase().contains(q)) continue
        }
        val row = inflater.inflate(R.layout.item_widget_picker_row, listContainer, false)
        val isSelected = selectedEntity?.id == item.id && selectedEntity?.type == item.type
        if (isSelected) {
          row.setBackgroundResource(R.drawable.widget_btn_pill)
        }
        val coverIv = row.findViewById<ImageView>(R.id.picker_row_cover)
        row.findViewById<TextView>(R.id.picker_row_title).text = item.title
        row.findViewById<TextView>(R.id.picker_row_subtitle).text =
          item.subtitle.ifBlank { WidgetStrings.entityBadge(item.type, lang) }
        row.findViewById<TextView>(R.id.picker_row_badge).text = WidgetStrings.entityBadge(item.type, lang)

        if (item.coverUrl.startsWith("http")) {
          coverIv.tag = item.coverUrl
          WidgetGraphics.loadThumbnailAsync(item.coverUrl, item.type == "artist") { bmp ->
            if (bmp != null && coverIv.tag == item.coverUrl) {
              coverIv.setImageBitmap(bmp)
            }
          }
        } else {
          coverIv.setImageResource(R.drawable.widget_cover_placeholder)
        }

        row.setOnClickListener {
          selectedEntity = item
          selectedEntityCover = null
          populateList()
          renderPreview()
          if (item.coverUrl.startsWith("http")) {
            WidgetGraphics.loadThumbnailAsync(item.coverUrl, false) { bmp ->
              if (bmp != null && selectedEntity?.id == item.id) {
                selectedEntityCover = bmp
                renderPreview()
              }
            }
          }
        }

        listContainer.addView(row)
        shown++
        if (shown >= 80) break
      }
    }

    chipAll.setOnClickListener { activeFilter = "all"; populateList() }
    chipTrack.setOnClickListener { activeFilter = "track"; populateList() }
    chipAlbum.setOnClickListener { activeFilter = "album"; populateList() }
    chipArtist.setOnClickListener { activeFilter = "artist"; populateList() }

    searchInput.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
        searchQuery = s?.toString() ?: ""
        populateList()
      }
      override fun afterTextChanged(s: Editable?) {}
    })

    populateList()
  }

  private fun renderPreview() {
    previewContainer.removeAllViews()
    val inflater = LayoutInflater.from(this)
    val coverBmp = WidgetStore.loadCurrentCover(this)
    val palette = WidgetGraphics.extractDynamicColors(coverBmp)
    val snapshot = WidgetStore.getPlayback(this)

    when (kind) {
      "player_compact" -> {
        val v = inflater.inflate(R.layout.widget_player_compact, previewContainer, false)
        val lp = FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          WidgetGraphics.dpToPx(this, 68f),
        )
        v.layoutParams = lp
        applyPreviewBg(v.findViewById(R.id.widget_bg), 360, 100, 28f, palette)
        v.findViewById<TextView>(R.id.widget_title).text = snapshot.title.ifBlank { "Midnight Drive" }
        v.findViewById<TextView>(R.id.widget_artist).text = snapshot.artist.ifBlank { "Genesis Mix" }
        val cov = v.findViewById<ImageView>(R.id.widget_cover)
        if (coverBmp != null) cov.setImageBitmap(WidgetGraphics.roundCorners(coverBmp, 130, 22f))
        else cov.setImageResource(R.drawable.widget_preview_cover)

        val controls = v.findViewById<View>(R.id.widget_controls_container)
        controls.visibility = if (cfg.showControls) View.VISIBLE else View.GONE
        v.findViewById<View>(R.id.widget_btn_like).visibility = if (cfg.showReactions) View.VISIBLE else View.GONE
        val accent = if (cfg.bgStyle == "dynamic") palette.accent else ContextCompat.getColor(this, R.color.widget_accent)
        val onAccent = if (cfg.bgStyle == "dynamic") palette.onAccent else ContextCompat.getColor(this, R.color.widget_on_accent)
        v.findViewById<ImageView>(R.id.widget_play_bg).setImageBitmap(WidgetGraphics.renderAccentCircle(104, accent))
        v.findViewById<ImageView>(R.id.widget_btn_play).setColorFilter(onAccent)
        previewContainer.addView(v)
      }
      "player_large" -> {
        val v = inflater.inflate(R.layout.widget_player_large, previewContainer, false)
        val lp = FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          WidgetGraphics.dpToPx(this, 168f),
        )
        v.layoutParams = lp
        applyPreviewBg(v.findViewById(R.id.widget_bg), 360, 210, 32f, palette)
        v.findViewById<TextView>(R.id.widget_title).text = snapshot.title.ifBlank { "Midnight Drive" }
        v.findViewById<TextView>(R.id.widget_artist).text = snapshot.artist.ifBlank { "Genesis Mix" }
        val cov = v.findViewById<ImageView>(R.id.widget_cover)
        if (coverBmp != null) cov.setImageBitmap(WidgetGraphics.roundCorners(coverBmp, 200, 28f))
        else cov.setImageResource(R.drawable.widget_preview_cover)

        val controls = v.findViewById<View>(R.id.widget_controls_container)
        controls.visibility = if (cfg.showControls) View.VISIBLE else View.GONE
        val rVis = if (cfg.showReactions) View.VISIBLE else View.GONE
        v.findViewById<View>(R.id.widget_btn_like).visibility = rVis
        v.findViewById<View>(R.id.widget_btn_dislike).visibility = rVis
        val accent = if (cfg.bgStyle == "dynamic") palette.accent else ContextCompat.getColor(this, R.color.widget_accent)
        val onAccent = if (cfg.bgStyle == "dynamic") palette.onAccent else ContextCompat.getColor(this, R.color.widget_on_accent)
        v.findViewById<ImageView>(R.id.widget_play_bg).setImageBitmap(WidgetGraphics.renderAccentCircle(120, accent))
        v.findViewById<ImageView>(R.id.widget_btn_play).setColorFilter(onAccent)
        previewContainer.addView(v)
      }
      "my_wave" -> {
        val v = inflater.inflate(R.layout.widget_my_wave, previewContainer, false)
        val size = WidgetGraphics.dpToPx(this, 138f)
        val lp = FrameLayout.LayoutParams(size, size).apply { gravity = android.view.Gravity.CENTER }
        v.layoutParams = lp
        applyPreviewBg(v.findViewById(R.id.widget_bg), 220, 220, 32f, palette)
        val accent = if (cfg.bgStyle == "dynamic") palette.accent else ContextCompat.getColor(this, R.color.widget_accent)
        val onAccent = if (cfg.bgStyle == "dynamic") palette.onAccent else ContextCompat.getColor(this, R.color.widget_on_accent)
        v.findViewById<ImageView>(R.id.widget_wave_play_bg).setImageBitmap(WidgetGraphics.renderAccentCircle(120, accent))
        v.findViewById<ImageView>(R.id.widget_wave_play_icon).setColorFilter(onAccent)
        v.findViewById<TextView>(R.id.widget_wave_title).text = WidgetStrings.myWave(lang)
        v.findViewById<TextView>(R.id.widget_wave_status).text = WidgetStrings.tapToStart(lang)
        previewContainer.addView(v)
      }
      "stats" -> {
        val v = inflater.inflate(R.layout.widget_stats, previewContainer, false)
        val lp = FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          WidgetGraphics.dpToPx(this, 140f),
        )
        v.layoutParams = lp
        applyPreviewBg(v.findViewById(R.id.widget_bg), 360, 190, 32f, palette)
        val stats = WidgetStore.getStatsSnapshot(this, cfg.statsPeriod)
        val m = cfg.statsMetrics.toSet()
        v.findViewById<TextView>(R.id.widget_stats_title).text = WidgetStrings.statsTitle(lang)
        v.findViewById<TextView>(R.id.widget_stats_period).text = WidgetStrings.periodLabel(cfg.statsPeriod, lang)

        v.findViewById<View>(R.id.widget_stats_duration).visibility = if ("duration" in m) View.VISIBLE else View.GONE
        v.findViewById<TextView>(R.id.widget_stats_duration).text =
          if (stats != null) WidgetStrings.formatDuration(stats.totalSeconds, lang) else "14h 20m"

        v.findViewById<View>(R.id.widget_stats_plays).visibility = if ("plays" in m) View.VISIBLE else View.GONE
        v.findViewById<TextView>(R.id.widget_stats_plays).text =
          if (stats != null) WidgetStrings.formatPlays(stats.totalPlays, lang) else WidgetStrings.formatPlays(218, lang)

        v.findViewById<View>(R.id.widget_stats_streak).visibility = if ("streak" in m) View.VISIBLE else View.GONE
        v.findViewById<TextView>(R.id.widget_stats_streak).text =
          WidgetStrings.formatStreak(stats?.streakDays ?: 7, lang)

        val anyTop = "top_artist" in m || "top_track" in m
        v.findViewById<View>(R.id.widget_stats_tops).visibility = if (anyTop) View.VISIBLE else View.GONE
        v.findViewById<View>(R.id.widget_stats_top_artist_group).visibility = if ("top_artist" in m) View.VISIBLE else View.GONE
        v.findViewById<TextView>(R.id.widget_stats_top_artist_label).text = WidgetStrings.topArtistLabel(lang)
        v.findViewById<TextView>(R.id.widget_stats_top_artist).text = stats?.topArtist?.ifBlank { "Daft Punk" } ?: "Daft Punk"

        v.findViewById<View>(R.id.widget_stats_top_track_group).visibility = if ("top_track" in m) View.VISIBLE else View.GONE
        v.findViewById<TextView>(R.id.widget_stats_top_track_label).text = WidgetStrings.topTrackLabel(lang)
        v.findViewById<TextView>(R.id.widget_stats_top_track).text = stats?.topTrackTitle?.ifBlank { "Instant Crush" } ?: "Instant Crush"
        previewContainer.addView(v)
      }
      "pinned_item" -> {
        val v = inflater.inflate(R.layout.widget_pinned_item, previewContainer, false)
        val size = WidgetGraphics.dpToPx(this, 146f)
        val lp = FrameLayout.LayoutParams(size, size).apply { gravity = android.view.Gravity.CENTER }
        v.layoutParams = lp
        val cov = v.findViewById<ImageView>(R.id.widget_pinned_cover)
        val entity = selectedEntity
        val bmp = selectedEntityCover
        if (bmp != null) {
          cov.setImageBitmap(WidgetGraphics.renderFullBleedCover(bmp, 240, 240, 30f, cfg.showText))
        } else {
          cov.setImageResource(R.drawable.widget_preview_cover)
        }
        v.findViewById<View>(R.id.widget_pinned_text_wrap).visibility = if (cfg.showText) View.VISIBLE else View.GONE
        v.findViewById<TextView>(R.id.widget_pinned_badge).text =
          WidgetStrings.entityBadge(entity?.type ?: "album", lang)
        v.findViewById<TextView>(R.id.widget_pinned_title).text =
          entity?.title ?: WidgetStrings.pinnedEmptyTitle(lang)
        v.findViewById<TextView>(R.id.widget_pinned_subtitle).text =
          entity?.subtitle ?: WidgetStrings.pinnedEmptySubtitle(lang)

        v.findViewById<View>(R.id.widget_pinned_play_wrap).visibility = if (cfg.showPlayIcon) View.VISIBLE else View.GONE
        val pal = WidgetGraphics.extractDynamicColors(bmp)
        v.findViewById<ImageView>(R.id.widget_pinned_play_bg).setImageBitmap(WidgetGraphics.renderAccentCircle(76, pal.accent))
        v.findViewById<ImageView>(R.id.widget_pinned_play_icon).setColorFilter(pal.onAccent)
        previewContainer.addView(v)
      }
    }
  }

  private fun applyPreviewBg(iv: ImageView, w: Int, h: Int, r: Float, palette: DynamicPalette) {
    val alpha = cfg.effectiveOpacity()
    if (alpha <= 0) {
      iv.visibility = View.GONE
      return
    }
    val start = if (cfg.bgStyle == "dynamic") palette.bgStart else Color.parseColor("#1D1D26")
    val end = if (cfg.bgStyle == "dynamic") palette.bgEnd else Color.parseColor("#0F0F15")
    val bmp = WidgetGraphics.renderRoundedGradientBackground(w, h, r, start, end, alpha)
    if (bmp == null) {
      iv.visibility = View.GONE
    } else {
      iv.visibility = View.VISIBLE
      iv.setImageBitmap(bmp)
    }
  }

  private fun saveAndFinish() {
    WidgetStore.setWidgetConfig(this, appWidgetId, cfg)

    if (kind == "pinned_item") {
      val entity = selectedEntity
      if (entity != null) {
        WidgetStore.setPinnedItem(this, appWidgetId, entity)
        if (entity.coverUrl.startsWith("http")) {
          WidgetGraphics.downloadAndCacheCover(
            url = entity.coverUrl,
            targetFile = WidgetStore.pinnedCoverFile(this, appWidgetId),
          ) { bmp ->
            if (bmp != null) {
              WidgetUpdater.updatePinnedWidgets(this, appWidgetId)
            }
          }
        }
      }
      WidgetUpdater.updatePinnedWidgets(this, appWidgetId)
    } else if (kind == "stats") {
      WidgetUpdater.updateStatsWidgets(this, appWidgetId)
    } else {
      WidgetUpdater.updatePlayerWidgets(this, appWidgetId)
    }

    val result = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
    setResult(RESULT_OK, result)
    finish()
  }
}
