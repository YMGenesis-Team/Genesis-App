package app.genesis.yandexmusic.widgets

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.ListView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import app.genesis.yandexmusic.MainActivity
import app.genesis.yandexmusic.R

class PinnedItemConfigActivity : AppCompatActivity() {
  private var appWidgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID
  private var allItems: List<PinnedEntity> = emptyList()
  private var filteredItems: MutableList<PinnedEntity> = mutableListOf()
  private var activeFilter: String = "all"
  private var searchQuery: String = ""
  private lateinit var adapter: PickerAdapter
  private lateinit var lang: String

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

    setContentView(R.layout.activity_widget_pinned_config)
    lang = WidgetStore.getLanguage(this)

    findViewById<TextView>(R.id.pinned_config_title).text = WidgetStrings.pinnedConfigTitle(lang)
    val searchInput = findViewById<EditText>(R.id.pinned_search_input)
    searchInput.hint = WidgetStrings.searchHint(lang)

    val chipAll = findViewById<Button>(R.id.chip_filter_all)
    val chipTrack = findViewById<Button>(R.id.chip_filter_track)
    val chipAlbum = findViewById<Button>(R.id.chip_filter_album)
    val chipArtist = findViewById<Button>(R.id.chip_filter_artist)

    chipAll.text = WidgetStrings.filterAll(lang)
    chipTrack.text = WidgetStrings.filterTracks(lang)
    chipAlbum.text = WidgetStrings.filterAlbums(lang)
    chipArtist.text = WidgetStrings.filterArtists(lang)

    val listView = findViewById<ListView>(R.id.pinned_items_list)
    val emptyContainer = findViewById<View>(R.id.pinned_empty_container)
    val emptyText = findViewById<TextView>(R.id.pinned_empty_text)
    val openAppBtn = findViewById<Button>(R.id.btn_open_genesis)

    emptyText.text = WidgetStrings.pickerEmpty(lang)
    openAppBtn.text = WidgetStrings.openGenesis(lang)
    openAppBtn.setOnClickListener {
      startActivity(Intent(this, MainActivity::class.java))
      finish()
    }

    allItems = WidgetStore.getCatalogItems(this)
    adapter = PickerAdapter()
    listView.adapter = adapter

    fun updateChipStyles() {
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

    fun applyFilter() {
      val q = searchQuery.trim().lowercase()
      filteredItems.clear()
      for (item in allItems) {
        if (activeFilter != "all" && item.type != activeFilter) continue
        if (q.isNotEmpty()) {
          val matchesTitle = item.title.lowercase().contains(q)
          val matchesSub = item.subtitle.lowercase().contains(q)
          if (!matchesTitle && !matchesSub) continue
        }
        filteredItems.add(item)
      }
      adapter.notifyDataSetChanged()
      if (allItems.isEmpty()) {
        listView.visibility = View.GONE
        emptyContainer.visibility = View.VISIBLE
      } else {
        listView.visibility = View.VISIBLE
        emptyContainer.visibility = View.GONE
      }
      updateChipStyles()
    }

    chipAll.setOnClickListener { activeFilter = "all"; applyFilter() }
    chipTrack.setOnClickListener { activeFilter = "track"; applyFilter() }
    chipAlbum.setOnClickListener { activeFilter = "album"; applyFilter() }
    chipArtist.setOnClickListener { activeFilter = "artist"; applyFilter() }

    searchInput.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
        searchQuery = s?.toString() ?: ""
        applyFilter()
      }
      override fun afterTextChanged(s: Editable?) {}
    })

    listView.setOnItemClickListener { _, _, position, _ ->
      val entity = filteredItems.getOrNull(position) ?: return@setOnItemClickListener
      WidgetStore.setPinnedItem(this, appWidgetId, entity)
      WidgetUpdater.updatePinnedWidgets(this, appWidgetId)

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

      val result = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
      setResult(RESULT_OK, result)
      finish()
    }

    applyFilter()
  }

  private inner class PickerAdapter : BaseAdapter() {
    override fun getCount(): Int = filteredItems.size
    override fun getItem(position: Int): PinnedEntity = filteredItems[position]
    override fun getItemId(position: Int): Long = position.toLong()

    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
      val row = convertView ?: LayoutInflater.from(this@PinnedItemConfigActivity)
        .inflate(R.layout.item_widget_picker_row, parent, false)
      val item = filteredItems[position]
      row.findViewById<TextView>(R.id.picker_row_badge).text = WidgetStrings.entityBadge(item.type, lang)
      row.findViewById<TextView>(R.id.picker_row_title).text = item.title
      row.findViewById<TextView>(R.id.picker_row_subtitle).text = item.subtitle
      return row
    }
  }
}
