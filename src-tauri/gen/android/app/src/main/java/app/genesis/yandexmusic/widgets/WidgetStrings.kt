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
    if (lang == "en") "Open Genesis" else "Откройте Genesis"

  fun topArtistLabel(lang: String): String =
    if (lang == "en") "Top artist" else "Топ-артист"

  fun topTrackLabel(lang: String): String =
    if (lang == "en") "Top track" else "Топ-трек"

  fun streakLabel(lang: String): String =
    if (lang == "en") "Streak" else "Серия"

  fun durationLabel(lang: String): String =
    if (lang == "en") "Listening time" else "Время"

  fun playsLabel(lang: String): String =
    if (lang == "en") "Tracks played" else "Треки"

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

  fun formatStreak(days: Int, lang: String): String {
    val safe = days.coerceAtLeast(0)
    if (lang == "en") {
      return if (safe == 1) "1 day" else "$safe days"
    }
    val mod100 = safe % 100
    val mod10 = safe % 10
    val word = when {
      mod100 in 11..14 -> "дней"
      mod10 == 1 -> "день"
      mod10 in 2..4 -> "дня"
      else -> "дней"
    }
    return "$safe $word"
  }

  // Config Activity strings
  fun configTitleForKind(kind: String, lang: String): String = when (kind) {
    "player_compact" -> if (lang == "en") "Player (4×1)" else "Плеер Genesis (4×1)"
    "player_large" -> if (lang == "en") "Player (4×2)" else "Плеер Genesis (4×2)"
    "my_wave" -> if (lang == "en") "My Wave" else "Моя волна"
    "stats" -> if (lang == "en") "Statistics" else "Статистика"
    "pinned_item" -> if (lang == "en") "Track / Album / Artist" else "Трек / Альбом / Артист"
    else -> if (lang == "en") "Widget settings" else "Настройка виджета"
  }

  fun previewLabel(lang: String): String = if (lang == "en") "PREVIEW" else "ПРЕДПРОСМОТР"
  fun backgroundSection(lang: String): String = if (lang == "en") "Background" else "Фон"
  fun bgDynamic(lang: String): String = if (lang == "en") "Dynamic" else "Обложка"
  fun bgDark(lang: String): String = if (lang == "en") "Dark" else "Тёмный"
  fun bgTransparent(lang: String): String = if (lang == "en") "Transparent" else "Прозрачный"
  fun opacityLabel(lang: String): String = if (lang == "en") "Background opacity" else "Непрозрачность фона"

  fun playerSection(lang: String): String = if (lang == "en") "Controls" else "Элементы управления"
  fun showControls(lang: String): String = if (lang == "en") "Show playback buttons" else "Показывать кнопки управления"
  fun showReactions(lang: String): String = if (lang == "en") "Show Like / Dislike" else "Показывать Лайк / Дизлайк"

  fun pinnedOptionsSection(lang: String): String = if (lang == "en") "Display" else "Отображение"
  fun showTextOverlay(lang: String): String = if (lang == "en") "Text over cover" else "Текст поверх обложки"
  fun showPlayIcon(lang: String): String = if (lang == "en") "Play icon" else "Иконка Play"
  fun selectedItemSection(lang: String): String = if (lang == "en") "Selected item" else "Выбранный объект"

  fun statsPeriodSection(lang: String): String = if (lang == "en") "Period" else "Период"
  fun statsMetricsSection(lang: String): String = if (lang == "en") "Metrics to show" else "Что показывать"

  fun metricLabel(key: String, lang: String): String = when (key) {
    "duration" -> if (lang == "en") "Listening time" else "Время прослушивания"
    "plays" -> if (lang == "en") "Tracks played" else "Количество треков"
    "top_artist" -> if (lang == "en") "Top artist" else "Топ-артист"
    "top_track" -> if (lang == "en") "Top track" else "Топ-трек"
    "streak" -> if (lang == "en") "Day streak" else "Серия дней"
    else -> key
  }

  fun save(lang: String): String = if (lang == "en") "Save" else "Сохранить"
  fun searchHint(lang: String): String =
    if (lang == "en") "Search tracks, albums, artists" else "Поиск треков, альбомов, артистов"
  fun filterAll(lang: String): String = if (lang == "en") "All" else "Все"
  fun filterTracks(lang: String): String = if (lang == "en") "Tracks" else "Треки"
  fun filterAlbums(lang: String): String = if (lang == "en") "Albums" else "Альбомы"
  fun filterArtists(lang: String): String = if (lang == "en") "Artists" else "Артисты"
  fun pickerEmpty(lang: String): String =
    if (lang == "en") "Open Genesis first so your tracks, albums, and artists sync for selection."
    else "Сначала откройте Genesis, чтобы список треков, альбомов и артистов синхронизировался."
  fun openGenesis(lang: String): String = if (lang == "en") "Open Genesis" else "Открыть Genesis"
}
