package app.genesis.yandexmusic.widgets

import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class WidgetPinReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_PIN_CALLBACK = "app.genesis.yandexmusic.widget.PIN_CALLBACK"
    const val EXTRA_ENTITY_JSON = "entity_json"
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != ACTION_PIN_CALLBACK) return
    val appWidgetId = intent.getIntExtra(
      AppWidgetManager.EXTRA_APPWIDGET_ID,
      AppWidgetManager.INVALID_APPWIDGET_ID,
    )
    if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return

    val entity = PinnedEntity.fromJsonString(intent.getStringExtra(EXTRA_ENTITY_JSON)) ?: return
    WidgetStore.setPinnedItem(context, appWidgetId, entity)
    WidgetUpdater.updatePinnedWidgets(context, appWidgetId)

    if (entity.coverUrl.startsWith("http")) {
      WidgetGraphics.downloadAndCacheCover(
        url = entity.coverUrl,
        targetFile = WidgetStore.pinnedCoverFile(context, appWidgetId),
      ) { bmp ->
        if (bmp != null) {
          WidgetUpdater.updatePinnedWidgets(context, appWidgetId)
        }
      }
    }
  }
}
