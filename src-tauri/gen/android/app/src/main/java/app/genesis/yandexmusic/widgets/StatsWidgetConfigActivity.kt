package app.genesis.yandexmusic.widgets

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import app.genesis.yandexmusic.R

class StatsWidgetConfigActivity : AppCompatActivity() {
  private var appWidgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID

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

    setContentView(R.layout.activity_widget_stats_config)
    val lang = WidgetStore.getLanguage(this)

    findViewById<TextView>(R.id.stats_config_title).text = WidgetStrings.statsConfigTitle(lang)
    findViewById<TextView>(R.id.stats_config_subtitle).text = WidgetStrings.statsConfigSubtitle(lang)

    val rbToday = findViewById<RadioButton>(R.id.rb_period_today)
    val rbWeek = findViewById<RadioButton>(R.id.rb_period_week)
    val rbMonth = findViewById<RadioButton>(R.id.rb_period_month)
    val rbAll = findViewById<RadioButton>(R.id.rb_period_all)

    rbToday.text = WidgetStrings.periodLabel("today", lang)
    rbWeek.text = WidgetStrings.periodLabel("week", lang)
    rbMonth.text = WidgetStrings.periodLabel("month", lang)
    rbAll.text = WidgetStrings.periodLabel("all", lang)

    val group = findViewById<RadioGroup>(R.id.stats_period_group)
    when (WidgetStore.getStatsPeriod(this, appWidgetId)) {
      "today" -> group.check(R.id.rb_period_today)
      "month" -> group.check(R.id.rb_period_month)
      "all" -> group.check(R.id.rb_period_all)
      else -> group.check(R.id.rb_period_week)
    }

    val saveBtn = findViewById<Button>(R.id.btn_stats_save)
    saveBtn.text = WidgetStrings.save(lang)
    saveBtn.setOnClickListener {
      val selected = when (group.checkedRadioButtonId) {
        R.id.rb_period_today -> "today"
        R.id.rb_period_month -> "month"
        R.id.rb_period_all -> "all"
        else -> "week"
      }
      WidgetStore.setStatsPeriod(this, appWidgetId, selected)
      WidgetUpdater.updateStatsWidgets(this, appWidgetId)

      val result = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
      setResult(RESULT_OK, result)
      finish()
    }
  }
}
