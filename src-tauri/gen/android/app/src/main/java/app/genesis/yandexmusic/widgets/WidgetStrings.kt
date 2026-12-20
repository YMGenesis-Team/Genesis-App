package app.genesis.yandexmusic.widgets

object WidgetStrings {
  fun appName(): String = "Genesis"

  fun myWave(lang: String): String =
    if (lang == "en") "My Wave" else "Моя волна"

  fun startMyWave(lang: String): String =
    if (lang == "en") "Start My Wave" else "Запустить Мою волну"

  fun tapToStart(lang: String): String =
    if (lang == "en") "Tap to start" else "Нажмите, чтобы начать"

  fun wavePlaying(lang: String): String =
    if (lang == "en") "Playing" else "Играет"

  fun wavePaused(lang: String): String =
    if (lang == "en") "Paused" else "На паузе"

  fun statsTitle(lang: String): String =
    if (lang == "en") "Statistics" else "Статистика"

  fun statsEmpty(lang: String): String =
    if (lang == "en") "Open Genesis to load stats" else "Откройте Genesis для загрузки"

  fun topArtistLabel(lang: String): String =
    if (lang == "en") "Top artist" else "Топ-артист"

  fun topTrackLabel(lang: String): String =
    if (lang == "en") "Top track" else "Топ-трек"

  fun periodLabel(period: String, lang: String): String = when (period) {
    "today" -> if (lang == "en") "Today" else "Сегодня"
    "month" -> if (lang == "en") "Month" else "Месяц"
    "all" -> if (lang == "en") "All time" else "Всё время"
    else -> if (lang == "en") "Week" else "Неделя"
  }

  fun entityBadge(type: String, lang: String): String = when (type) {
    "album" -> if (lang == "en") "Album" else "Альбом"
    "artist" -> if (lang == "en") "Artist" else "Исполнитель"
    else -> if (lang == "en") "Track" else "Трек"
  }

  fun pinnedEmptyTitle(lang: String): String =
    if (lang == "en") "Choose music" else "Выберите музыку"

  fun pinnedEmptySubtitle(lang: String): String =
    if (lang == "en") "Tap to configure" else "Нажмите для настройки"

  fun formatDuration(totalSeconds: Long, lang: String): String {
    val safe = totalSeconds.coerceAtLeast(0L)
    val totalMinutes = safe / 60L
    val hours = totalMinutes / 60L
    val minutes = totalMinutes % 60L
    return if (lang == "en") {
      if (hours > 0) "${hours}h ${minutes}m" else "${minutes}m"
    } else {
      if (hours > 0) "${hours}ч ${minutes}м" else "${minutes}м"
    }
  }

  fun formatPlays(count: Int, lang: String): String {
    val safe = count.coerceAtLeast(0)
    if (lang == "en") {
      return if (safe == 1) "1 track" else "$safe tracks"
    }
    val mod100 = safe % 100
    val mod10 = safe % 10
    val word = when {
      mod100 in 11..14 -> "треков"
      mod10 == 1 -> "трек"
      mod10 in 2..4 -> "трека"
      else -> "треков"
    }
    return "$safe $word"
  }

  fun statsConfigTitle(lang: String): String =
    if (lang == "en") "Stats widget period" else "Период статистики"

  fun statsConfigSubtitle(lang: String): String =
    if (lang == "en") "Choose the time range shown in this widget." else "Выберите период, который будет показан в виджете."

  fun save(lang: String): String =
    if (lang == "en") "Save" else "Сохранить"

  fun pinnedConfigTitle(lang: String): String =
    if (lang == "en") "Choose item" else "Выберите объект"

  fun searchHint(lang: String): String =
    if (lang == "en") "Search tracks, albums, artists" else "Поиск треков, альбомов, артистов"

  fun filterAll(lang: String): String = if (lang == "en") "All" else "Все"
  fun filterTracks(lang: String): String = if (lang == "en") "Tracks" else "Треки"
  fun filterAlbums(lang: String): String = if (lang == "en") "Albums" else "Альбомы"
  fun filterArtists(lang: String): String = if (lang == "en") "Artists" else "Артисты"

  fun pickerEmpty(lang: String): String =
    if (lang == "en") "Open Genesis first so your tracks, albums, and artists sync for selection."
    else "Сначала откройте Genesis, чтобы список треков, альбомов и артистов синхронизировался."

  fun openGenesis(lang: String): String =
    if (lang == "en") "Open Genesis" else "Открыть Genesis"
}
