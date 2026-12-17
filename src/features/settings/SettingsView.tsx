import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  CaretDown,
  CaretRight,
  Desktop,
  Disc,
  DownloadSimple,
  Gauge,
  HeartBreak,
  Keyboard,
  MagnifyingGlass,
  MusicNotes,
  Palette,
  SignIn,
  SignOut,
  SpeakerHigh,
  SquaresFour,
  Trash,
  UploadSimple,
  User,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import { isTauriRuntime, tauriApi, type MonitorInfo } from "../../api/tauriApi";
import {
  useAppStore,
  type LyricsProviderId,
  type SettingsTabId,
  type TrackLyricsSyncMode,
} from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { DesktopSystemSettings } from "./DesktopSystemSettings";
import { GlobalHotkeysSection } from "./GlobalHotkeysSection";
import { GraphicEqualizer } from "./GraphicEqualizer";
import {
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
  SettingsSelect,
  SettingsSliderRow,
  SettingsSwitch,
} from "./SettingsPrimitives";

const ACCENT_PRESETS = [
  { label: "Фиолетовый", rgb: "124, 92, 255" },
  { label: "Малиновый", rgb: "244, 63, 94" },
  { label: "Янтарный", rgb: "245, 158, 11" },
  { label: "Изумрудный", rgb: "16, 185, 129" },
  { label: "Небесный", rgb: "56, 189, 248" },
  { label: "Коралловый", rgb: "251, 113, 133" },
  { label: "Лайм", rgb: "163, 230, 53" },
  { label: "Индиго", rgb: "99, 102, 241" },
] as const;

function rgbStringToHex(rgb: string): string {
  const parts = rgb
    .split(",")
    .map((n) => Math.max(0, Math.min(255, Number(n.trim()) || 0)));
  const safe = parts.length === 3 ? parts : [124, 92, 255];
  return `#${safe.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function hexToRgbString(hex: string): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return "124, 92, 255";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return "124, 92, 255";
  return `${r}, ${g}, ${b}`;
}

const PROVIDER_META: Record<
  LyricsProviderId,
  { name: string; desc: string }
> = {
  better_lyrics: {
    name: "Better Lyrics",
    desc: "TTML · пословная синхронизация (как в Apple Music)",
  },
  lrcmux: {
    name: "LrcMux",
    desc: "Агрегатор KuGou / Musixmatch / NetEase · пословно и LRC",
  },
  lrclib: {
    name: "LRCLIB",
    desc: "Открытая база синхронных LRC-текстов",
  },
  yandex: {
    name: "Яндекс Музыка",
    desc: "Официальные тексты Яндекс Музыки",
  },
};

const TRACK_SYNC_MODE_LABELS: { id: TrackLyricsSyncMode; label: string }[] = [
  { id: "default", label: "По умолч." },
  { id: "word", label: "Пословно" },
  { id: "line", label: "Построчно" },
];

const TRACK_PROVIDER_OPTIONS: { id: LyricsProviderId | null; label: string }[] =
  [
    { id: null, label: "Авто" },
    { id: "better_lyrics", label: "Better Lyrics" },
    { id: "lrcmux", label: "LrcMux" },
    { id: "lrclib", label: "LRCLIB" },
    { id: "yandex", label: "Яндекс" },
  ];

function formatLyricsOffset(sec: number): string {
  const rounded = Math.round(sec * 100) / 100;
  const v = Object.is(rounded, -0) ? 0 : rounded;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}с`;
}

interface SettingsNavItem {
  id: SettingsTabId;
  label: string;
  desktopOnly?: boolean;
  Icon: typeof UserCircle;
}

const NAV_ITEMS: SettingsNavItem[] = [
  {
    id: "all",
    label: "Все",
    Icon: SquaresFour,
  },
  {
    id: "general",
    label: "Основные",
    Icon: UserCircle,
  },
  {
    id: "audio",
    label: "Звук",
    Icon: SpeakerHigh,
  },
  {
    id: "appearance",
    label: "Внешний вид",
    Icon: Palette,
  },
  {
    id: "optimization",
    label: "Оптимизация",
    Icon: Gauge,
  },
  {
    id: "lyrics",
    label: "Тексты песен",
    Icon: MusicNotes,
  },
  {
    id: "hotkeys",
    label: "Горячие клавиши",
    desktopOnly: true,
    Icon: Keyboard,
  },
  {
    id: "system",
    label: "Система",
    desktopOnly: true,
    Icon: Desktop,
  },
];

interface SearchEntry {
  id: string;
  tab: SettingsTabId;
  tabLabel: string;
  title: string;
  description: string;
  keywords: string;
  desktopOnly?: boolean;
  mobileOnly?: boolean;
}

const SETTINGS_SEARCH_INDEX: SearchEntry[] = [
  {
    id: "setting-account",
    tab: "general",
    tabLabel: "Основные",
    title: "Аккаунт Яндекс ID",
    description: "Вход, профиль, статус Плюс и выход из аккаунта",
    keywords: "аккаунт вход выход яндекс id плюс профиль",
  },
  {
    id: "setting-auto-download",
    tab: "general",
    tabLabel: "Основные",
    title: "Автосохранение любимых треков",
    description: "Автоматически скачивать лайкнутые треки в оффлайн-кэш",
    keywords: "оффлайн кэш лайки скачивать автосохранение медиатека",
  },
  {
    id: "setting-ynison-startup",
    tab: "general",
    tabLabel: "Основные",
    title: "Синхронизация при запуске",
    description:
      "Автоматическое подключение к активному устройству или перехват музыки по Ynison",
    keywords:
      "ynison синхронизация запуск устройства пульт переводить автоматически",
  },
  {
    id: "setting-sync-categories",
    tab: "general",
    tabLabel: "Основные",
    title: "Синхронизация между устройствами",
    description:
      "Выбор категорий для обмена по локальной сети: статистика, индивидуальные субтитры и закрепы",
    keywords:
      "синхронизация статистика субтитры текст трека закрепы устройства wifi lan",
  },
  {
    id: "setting-dislikes",
    tab: "general",
    tabLabel: "Основные",
    title: "Не нравится",
    description: "Список скрытых треков с дизлайком",
    keywords: "дизлайки не нравится скрытые треки медиатека",
  },
  {
    id: "setting-diagnostics",
    tab: "general",
    tabLabel: "Основные",
    title: "О приложении и диагностика",
    description: "Версия Genesis, порт прокси, Device ID и папка кэша",
    keywords: "версия диагностика кэш порт device id прокси",
  },
  {
    id: "setting-backup",
    tab: "general",
    tabLabel: "Основные",
    title: "Резервная копия настроек",
    description:
      "Автосохранение в Documents/Genesis и ручное восстановление настроек из JSON",
    keywords:
      "резервная копия бэкап экспорт импорт восстановить настройки удаление android documents",
  },
  {
    id: "setting-auto-update",
    tab: "general",
    tabLabel: "Основные",
    title: "Автоматическое обновление",
    description: "Фоновая проверка при запуске и каждый час, скачивание и установка новых версий с GitHub",
    keywords: "обновление автообновление версия github скачать установить",
  },
  {
    id: "setting-quality",
    tab: "audio",
    tabLabel: "Звук",
    title: "Качество аудиопотока",
    description: "Авто, Lossless (FLAC) или Высокое (AAC / MP3)",
    keywords: "качество flac lossless mp3 aac поток wifi",
  },
  {
    id: "setting-startup",
    tab: "audio",
    tabLabel: "Звук",
    title: "При запуске приложения",
    description: "Восстановить последний трек на паузе, сразу играть или пусто",
    keywords: "запуск старт автовоспроизведение пауза сессия",
  },
  {
    id: "setting-endless",
    tab: "audio",
    tabLabel: "Звук",
    title: "Бесконечный поток",
    description: "Автоматически запускать волну после завершения плейлиста или альбома",
    keywords: "бесконечный поток волна плейлист автопродолжение",
  },
  {
    id: "setting-skip-disliked",
    tab: "audio",
    tabLabel: "Звук",
    title: "Пропускать треки из «Не нравится»",
    description: "Автоматически пропускать дизлайкнутые треки при переключении, в очередях и в «Моей волне»",
    keywords: "дизлайк не нравится пропуск трек скип очередь волна",
  },
  {
    id: "setting-offline-fallback",
    tab: "audio",
    tabLabel: "Звук",
    title: "Офлайн-замена при обрыве связи",
    description: "Если трек не загружается 5 секунд — пробовать следующий, иначе включать случайный скачанный трек с возвратом к очереди",
    keywords: "офлайн интернет сеть задержка таймаут 5 секунд скачанные очередь фолбэк",
  },
  {
    id: "setting-crossfade",
    tab: "audio",
    tabLabel: "Звук",
    title: "Кроссфейд между треками",
    description: "Плавное затухание и нарастание громкости при смене трека",
    keywords: "кроссфейд плавный переход затухание",
    desktopOnly: true,
  },
  {
    id: "setting-fckcensor",
    tab: "audio",
    tabLabel: "Звук",
    title: "FckCensor (обход цензуры)",
    description: "Подмена зацензуренных и недоступных треков оригиналами",
    keywords: "цензура fckcensor обход оригиналы база",
  },
  {
    id: "setting-volume-curve",
    tab: "audio",
    tabLabel: "Звук",
    title: "Логика громкости",
    description: "Психоакустическая (логарифмическая) или линейная шкала громкости",
    keywords: "громкость кривая логарифмическая линейная шкала процент звук",
  },
  {
    id: "setting-equalizer",
    tab: "audio",
    tabLabel: "Звук",
    title: "Графический эквалайзер",
    description: "10-полосный эквалайзер и звуковые пресеты",
    keywords: "эквалайзер eq бас частоты пресеты звук",
    desktopOnly: true,
  },
  {
    id: "setting-accent",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Цвет акцентов",
    description: "Динамически под цвет обложки, строгий белый или свой цвет",
    keywords: "цвет акцент тема палитра обложка",
  },
  {
    id: "setting-backdrop",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Живой фон",
    description: "Шейдер под обложку, градиент, плавающая или статичная обложка",
    keywords: "фон шейдер градиент обложка анимация",
  },
  {
    id: "setting-wave-style",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Стиль «Моей волны»",
    description: "3D-сфера, волны, аудио-кольца или без визуализации",
    keywords: "волна сфера 3d кольца визуализация",
  },
  {
    id: "setting-wave-title-invert",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Инверсия надписи «Моя волна»",
    description: "Попиксельная инверсия заголовка в зависимости от фона и волны",
    keywords: "инверсия надпись моя волна заголовок цвет фон difference exclusion",
  },
  {
    id: "setting-np-focus-delay",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Сейчас играет: время до фокусировки",
    description: "Через сколько секунд бездействия скрывать кнопки и включать фокус",
    keywords: "сейчас играет фокус время задержка бездействие",
  },
  {
    id: "setting-np-focus-gesture",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Сейчас играет: выход из фокуса жестом",
    description: "Выходить ли из фокусировки при встряхивании/движении мыши",
    keywords: "сейчас играет фокус жест мышь выход",
  },
  {
    id: "setting-np-focus-mode",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Сейчас играет: вид фокусировки",
    description: "Стандартный, Чистый текст или Модерн",
    keywords: "сейчас играет фокус стандартный чистый текст модерн прогресс обложка лирики",
  },
  {
    id: "setting-np-cover-effect",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Сейчас играет: эффект обложки",
    description: "Стандартный, Dissolve по краям или Пульс / Аура в такт басам",
    keywords: "сейчас играет обложка эффект dissolve пульс аура ритм",
  },
  {
    id: "setting-np-artist-avatars",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Сейчас играет: аватарки исполнителей",
    description: "Показывать круглые фото исполнителей слева от их имён на экране «Сейчас играет»",
    keywords: "сейчас играет аватарки фото исполнители артисты иконки",
  },
  {
    id: "setting-timeline-wave",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Волна на таймлайне",
    description: "Визуальная волна на полосе прогресса трека",
    keywords: "таймлайн волна прогресс полоса",
  },
  {
    id: "setting-timeline-accent",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Акцентный цвет прогресса трека",
    description: "Окрашивает заполненную часть полосы прогресса в акцентный цвет",
    keywords: "прогресс таймлайн акцент цвет полоса трек",
  },
  {
    id: "setting-hud-layout",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Внешний вид уведомлений",
    description: "По центру горизонтально или с краю экрана вертикально",
    keywords: "уведомления hud отклик вертикально горизонтально край экран громкость",
    desktopOnly: true,
  },
  {
    id: "setting-hud-monitor",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Монитор для уведомлений",
    description: "Выбор экрана, на котором появляются глобальные уведомления",
    keywords: "монитор экран дисплей уведомления hud мультимонитор",
    desktopOnly: true,
  },
  {
    id: "setting-player-style",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Стиль нижнего плеера",
    description: "Классический с полосой-волной или заполняющий всю панель",
    keywords: "плеер панель нижний стиль прогресс",
    desktopOnly: true,
  },
  {
    id: "setting-player-fill-edge",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Облачная дымка у края прогресса",
    description: "Процедурный туман у правого края заполняющего плеера",
    keywords: "эффект край полоса прогресс облачная дымка туман вуаль плеер",
  },
  {
    id: "setting-player-inset",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Плеер справа от боковой панели",
    description: "Переносит нижнюю панель плеера правее боковой панели",
    keywords: "плеер сайдбар боковая панель сместить обложка название правее",
    desktopOnly: true,
  },
  {
    id: "setting-volume-display",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Индикатор громкости",
    description: "Как показывать иконку и процент громкости в плеере",
    keywords: "громкость процент иконка ползунок индикатор",
    desktopOnly: true,
  },
  {
    id: "setting-wide-layout",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Широкий режим",
    description: "Растягивает таблицы треков и карточки на всю ширину окна",
    keywords: "широкий экран ширина таблицы карточки",
    desktopOnly: true,
  },
  {
    id: "setting-quick-access-dock",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Панель быстрого доступа",
    description: "Показывать нижнюю ленту «Быстрый доступ» на главном экране «Моя волна»",
    keywords: "быстрый доступ лента главная панель скрыть док",
  },
  {
    id: "setting-highlight-new-releases",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Выделять новые релизы у исполнителей",
    description: "Показывать блок «Новый релиз» вверху страницы артиста, если релиз вышел недавно",
    keywords: "новый релиз артист исполнитель выделение новинка альбом сингл",
  },
  {
    id: "setting-hide-tabs",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Скрывать названия вкладок",
    description: "Компактные иконки без подписей на нижней панели",
    keywords: "вкладки подписи иконки панель навигация",
    mobileOnly: true,
  },
  {
    id: "setting-ui-scale",
    tab: "appearance",
    tabLabel: "Внешний вид",
    title: "Масштаб интерфейса",
    description: "Общий размер элементов и настройка текста, карточек и плеера",
    keywords: "масштаб размер шрифт интерфейс зум",
  },
  {
    id: "setting-opt-fps",
    tab: "optimization",
    tabLabel: "Оптимизация",
    title: "Частота кадров анимаций",
    description: "Управляет плавностью полосы прогресса, 3D-фонов, «Волны» и визуализаций",
    keywords: "оптимизация fps частота кадров анимация плавность 60 30 15",
  },
  {
    id: "setting-opt-quality",
    tab: "optimization",
    tabLabel: "Оптимизация",
    title: "Качество рендера",
    description: "Масштабирует разрешение WebGL-фонов, «Волны» и эффекта полосы плеера",
    keywords: "оптимизация качество рендер dpr разрешение webgl эконом gpu",
  },
  {
    id: "setting-opt-reduced-motion",
    tab: "optimization",
    tabLabel: "Оптимизация",
    title: "Уменьшение движения",
    description: "Упрощает переходы интерфейса, отключает бегущие строки и фоновые анимации",
    keywords: "оптимизация движение анимация reduced motion бегущая строка производительность",
  },
  {
    id: "setting-word-sync",
    tab: "lyrics",
    tabLabel: "Тексты песен",
    title: "Предпочитать пословную синхронизацию",
    description: "Искать караоке-текст с синхронизацией по словам",
    keywords: "текст караоке пословная синхронизация",
  },
  {
    id: "setting-sim-sync",
    tab: "lyrics",
    tabLabel: "Тексты песен",
    title: "Имитация пословного караоке",
    description: "Приблизительный расчёт времени слов по строчному тексту",
    keywords: "имитация караоке текст строки слова",
  },
  {
    id: "setting-lyrics-offset",
    tab: "lyrics",
    tabLabel: "Тексты песен",
    title: "Глобальный сдвиг субтитров",
    description: "Оффсет времени текста для всех треков (например, под Bluetooth)",
    keywords: "сдвиг оффсет задержка субтитры bluetooth",
  },
  {
    id: "setting-lyrics-providers",
    tab: "lyrics",
    tabLabel: "Тексты песен",
    title: "Приоритет источников текстов",
    description: "Порядок проверки Better Lyrics, LrcMux, LRCLIB и Яндекс Музыки",
    keywords: "источники тексты приоритет better lyrics lrcmux lrclib",
  },
  {
    id: "setting-lyrics-overrides",
    tab: "lyrics",
    tabLabel: "Тексты песен",
    title: "Индивидуальные настройки субтитров",
    description: "Треки со своим сдвигом или источником текста",
    keywords: "индивидуальные субтитры треки сброс оффсет",
  },
  {
    id: "setting-hotkeys",
    tab: "hotkeys",
    tabLabel: "Горячие клавиши",
    title: "Глобальные бинды",
    description: "Сочетания клавиш для громкости, треков и лайков поверх любых окон",
    keywords: "бинды горячие клавиши хоткеи громкость hud",
    desktopOnly: true,
  },
  {
    id: "setting-titlebar-mode",
    tab: "system",
    tabLabel: "Система",
    title: "Заголовок окна (тайтлбар)",
    description: "Переключение между модифицированным заголовком Genesis и стандартной рамкой Windows",
    keywords: "тайтлбар заголовок окно рамка windows стандартный модифицированный",
    desktopOnly: true,
  },
  {
    id: "setting-tray",
    tab: "system",
    tabLabel: "Система",
    title: "Сворачивать в трей при закрытии",
    description: "Закрытие окна прячет его в системный трей",
    keywords: "трей закрытие окно свернуть",
    desktopOnly: true,
  },
  {
    id: "setting-high-priority-bg",
    tab: "system",
    tabLabel: "Система",
    title: "Высокий приоритет в фоне",
    description: "Повышенный приоритет Windows и отключение троттлинга WebView2 на втором мониторе и для уведомлений",
    keywords: "приоритет фон второй монитор лаги фризы уведомления hud smtc webview2 ecoqos",
    desktopOnly: true,
  },
  {
    id: "setting-autostart",
    tab: "system",
    tabLabel: "Система",
    title: "Запускать вместе с Windows",
    description: "Автозапуск и старт свёрнутым в трей",
    keywords: "автозапуск windows старт трей",
    desktopOnly: true,
  },
  {
    id: "setting-discord",
    tab: "system",
    tabLabel: "Система",
    title: "Discord Rich Presence",
    description: "Статус «Слушает» в Discord, кнопка ссылки и Client ID",
    keywords: "discord rich presence статус профиль client id",
    desktopOnly: true,
  },
];

export function SettingsView() {
  const {
    route,
    startupMode,
    ynisonStartupMode,
    qualityMode,
    accentMode,
    customAccentRgb,
    customAccentSourceLabel,
    fckCensorEnabled,
    fckCensorIds,
    hasPlayedTrack,
    currentTrackRaw,
    timelineWaveMode,
    timelineAccentColor,
    playerBarStyle,
    playerFillEdgeEffect,
    playerBarInset,
    animationFps,
    renderQuality,
    reducedMotion,
    volumeDisplayMode,
    volumeCurve,
    npFocusDelaySec,
    npFocusExitByGesture,
    npFocusMode,
    npFocusCoverScale,
    npFocusLyricsScale,
    npModernProgressPos,
    npModernLyricsAlign,
    npCoverEffect,
    npCoverDissolveStrength,
    npCoverDissolveSpeed,
    npCoverDissolveAudioReactive,
    npCoverPulseStrength,
    npShowArtistAvatars,
    hotkeyHudLayout,
    hotkeyHudEdge,
    hotkeyHudMonitor,
    volume,
    backdropStyle,
    backdropScope,
    waveVisualStyle,
    waveTitleInvert,
    waveTitleInvertMode,
    waveTitleInvertStrength,
    wideLayout,
    hideTabLabels,
    endlessStream,
    skipDislikedTracks,
    offlineFallbackEnabled,
    showQuickAccessDock,
    highlightNewReleases,
    crossfadeSec,
    uiScale,
    autoDownloadLiked,
    lyricsProviders,
    preferWordSync,
    simulateWordSync,
    lyricsOffsetSec,
    trackLyricsOverrides,
    bootstrap,
    account,
    dislikedIds,
    syncPreferences,
    updateState,
    setStartupMode,
    setYnisonStartupMode,
    setSyncPreferences,
    checkForUpdates,
    installDownloadedUpdate,
    setAutoUpdateEnabled,
    openWhatsNew,
    setQualityMode,
    setAccentMode,
    setCustomAccentColor,
    setAccentFromTrack,
    setFckCensorEnabled,
    refreshFckCensorIds,
    setTimelineWaveMode,
    setTimelineAccentColor,
    setPlayerBarStyle,
    setPlayerFillEdgeEffect,
    setPlayerBarInset,
    setAnimationFps,
    setRenderQuality,
    setReducedMotion,
    setVolumeDisplayMode,
    setVolumeCurve,
    setNpFocusDelaySec,
    setNpFocusExitByGesture,
    setNpFocusMode,
    setNpFocusCoverScale,
    setNpFocusLyricsScale,
    setNpModernProgressPos,
    setNpModernLyricsAlign,
    setNpCoverEffect,
    setNpCoverDissolveStrength,
    setNpCoverDissolveSpeed,
    setNpCoverDissolveAudioReactive,
    setNpCoverPulseStrength,
    setNpShowArtistAvatars,
    setHotkeyHudLayout,
    setHotkeyHudEdge,
    setHotkeyHudMonitor,
    triggerHotkeyHud,
    setBackdropStyle,
    setBackdropScope,
    setWaveVisualStyle,
    setWaveTitleInvert,
    setWaveTitleInvertMode,
    setWaveTitleInvertStrength,
    setWideLayout,
    setHideTabLabels,
    setEndlessStream,
    setSkipDislikedTracks,
    setOfflineFallbackEnabled,
    setShowQuickAccessDock,
    setHighlightNewReleases,
    setCrossfadeSec,
    setUiScale,
    resetUiScale,
    setAutoDownloadLiked,
    moveLyricsProvider,
    toggleLyricsProvider,
    setPreferWordSync,
    setSimulateWordSync,
    setLyricsOffsetSec,
    setTrackLyricsOverride,
    resetTrackLyricsOverride,
    resetAllTrackLyricsOverrides,
    setAuthModalOpen,
    setAccount,
    setLikedTracks,
    setPlaylists,
    setLikedPlaylists,
    setLibraryIds,
    exportSettingsJson,
    importSettingsJson,
    navigate,
  } = useAppStore(
    useShallow((s) => ({
      route: s.route,
      startupMode: s.startupMode,
      ynisonStartupMode: s.ynisonStartupMode,
      qualityMode: s.qualityMode,
      accentMode: s.accentMode,
      customAccentRgb: s.customAccentRgb,
      customAccentSourceLabel: s.customAccentSourceLabel,
      fckCensorEnabled: s.fckCensorEnabled,
      fckCensorIds: s.fckCensorIds,
      hasPlayedTrack: s.hasPlayedTrack,
      currentTrackRaw: s.currentTrackRaw,
      timelineWaveMode: s.timelineWaveMode,
      timelineAccentColor: s.timelineAccentColor,
      playerBarStyle: s.playerBarStyle,
      playerFillEdgeEffect: s.playerFillEdgeEffect,
      playerBarInset: s.playerBarInset,
      animationFps: s.animationFps,
      renderQuality: s.renderQuality,
      reducedMotion: s.reducedMotion,
      volumeDisplayMode: s.volumeDisplayMode,
      volumeCurve: s.volumeCurve,
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusExitByGesture: s.npFocusExitByGesture,
      npFocusMode: s.npFocusMode,
      npFocusCoverScale: s.npFocusCoverScale,
      npFocusLyricsScale: s.npFocusLyricsScale,
      npModernProgressPos: s.npModernProgressPos,
      npModernLyricsAlign: s.npModernLyricsAlign,
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverDissolveSpeed: s.npCoverDissolveSpeed,
      npCoverDissolveAudioReactive: s.npCoverDissolveAudioReactive,
      npCoverPulseStrength: s.npCoverPulseStrength,
      npShowArtistAvatars: s.npShowArtistAvatars,
      hotkeyHudLayout: s.hotkeyHudLayout,
      hotkeyHudEdge: s.hotkeyHudEdge,
      hotkeyHudMonitor: s.hotkeyHudMonitor,
      volume: s.volume,
      backdropStyle: s.backdropStyle,
      backdropScope: s.backdropScope,
      waveVisualStyle: s.waveVisualStyle,
      waveTitleInvert: s.waveTitleInvert,
      waveTitleInvertMode: s.waveTitleInvertMode,
      waveTitleInvertStrength: s.waveTitleInvertStrength,
      wideLayout: s.wideLayout,
      hideTabLabels: s.hideTabLabels,
      endlessStream: s.endlessStream,
      skipDislikedTracks: s.skipDislikedTracks,
      offlineFallbackEnabled: s.offlineFallbackEnabled,
      showQuickAccessDock: s.showQuickAccessDock,
      highlightNewReleases: s.highlightNewReleases,
      crossfadeSec: s.crossfadeSec,
      uiScale: s.uiScale,
      autoDownloadLiked: s.autoDownloadLiked,
      lyricsProviders: s.lyricsProviders,
      preferWordSync: s.preferWordSync,
      simulateWordSync: s.simulateWordSync,
      lyricsOffsetSec: s.lyricsOffsetSec,
      trackLyricsOverrides: s.trackLyricsOverrides,
      bootstrap: s.bootstrap,
      account: s.account,
      dislikedIds: s.dislikedIds,
      syncPreferences: s.syncPreferences,
      updateState: s.updateState,
      setStartupMode: s.setStartupMode,
      setYnisonStartupMode: s.setYnisonStartupMode,
      setSyncPreferences: s.setSyncPreferences,
      checkForUpdates: s.checkForUpdates,
      installDownloadedUpdate: s.installDownloadedUpdate,
      setAutoUpdateEnabled: s.setAutoUpdateEnabled,
      openWhatsNew: s.openWhatsNew,
      setQualityMode: s.setQualityMode,
      setAccentMode: s.setAccentMode,
      setCustomAccentColor: s.setCustomAccentColor,
      setAccentFromTrack: s.setAccentFromTrack,
      setFckCensorEnabled: s.setFckCensorEnabled,
      refreshFckCensorIds: s.refreshFckCensorIds,
      setTimelineWaveMode: s.setTimelineWaveMode,
      setTimelineAccentColor: s.setTimelineAccentColor,
      setPlayerBarStyle: s.setPlayerBarStyle,
      setPlayerFillEdgeEffect: s.setPlayerFillEdgeEffect,
      setPlayerBarInset: s.setPlayerBarInset,
      setAnimationFps: s.setAnimationFps,
      setRenderQuality: s.setRenderQuality,
      setReducedMotion: s.setReducedMotion,
      setVolumeDisplayMode: s.setVolumeDisplayMode,
      setVolumeCurve: s.setVolumeCurve,
      setNpFocusDelaySec: s.setNpFocusDelaySec,
      setNpFocusExitByGesture: s.setNpFocusExitByGesture,
      setNpFocusMode: s.setNpFocusMode,
      setNpFocusCoverScale: s.setNpFocusCoverScale,
      setNpFocusLyricsScale: s.setNpFocusLyricsScale,
      setNpModernProgressPos: s.setNpModernProgressPos,
      setNpModernLyricsAlign: s.setNpModernLyricsAlign,
      setNpCoverEffect: s.setNpCoverEffect,
      setNpCoverDissolveStrength: s.setNpCoverDissolveStrength,
      setNpCoverDissolveSpeed: s.setNpCoverDissolveSpeed,
      setNpCoverDissolveAudioReactive: s.setNpCoverDissolveAudioReactive,
      setNpCoverPulseStrength: s.setNpCoverPulseStrength,
      setNpShowArtistAvatars: s.setNpShowArtistAvatars,
      setHotkeyHudLayout: s.setHotkeyHudLayout,
      setHotkeyHudEdge: s.setHotkeyHudEdge,
      setHotkeyHudMonitor: s.setHotkeyHudMonitor,
      triggerHotkeyHud: s.triggerHotkeyHud,
      setBackdropStyle: s.setBackdropStyle,
      setBackdropScope: s.setBackdropScope,
      setWaveVisualStyle: s.setWaveVisualStyle,
      setWaveTitleInvert: s.setWaveTitleInvert,
      setWaveTitleInvertMode: s.setWaveTitleInvertMode,
      setWaveTitleInvertStrength: s.setWaveTitleInvertStrength,
      setWideLayout: s.setWideLayout,
      setHideTabLabels: s.setHideTabLabels,
      setEndlessStream: s.setEndlessStream,
      setSkipDislikedTracks: s.setSkipDislikedTracks,
      setOfflineFallbackEnabled: s.setOfflineFallbackEnabled,
      setShowQuickAccessDock: s.setShowQuickAccessDock,
      setHighlightNewReleases: s.setHighlightNewReleases,
      setCrossfadeSec: s.setCrossfadeSec,
      setUiScale: s.setUiScale,
      resetUiScale: s.resetUiScale,
      setAutoDownloadLiked: s.setAutoDownloadLiked,
      moveLyricsProvider: s.moveLyricsProvider,
      toggleLyricsProvider: s.toggleLyricsProvider,
      setPreferWordSync: s.setPreferWordSync,
      setSimulateWordSync: s.setSimulateWordSync,
      setLyricsOffsetSec: s.setLyricsOffsetSec,
      setTrackLyricsOverride: s.setTrackLyricsOverride,
      resetTrackLyricsOverride: s.resetTrackLyricsOverride,
      resetAllTrackLyricsOverrides: s.resetAllTrackLyricsOverrides,
      setAuthModalOpen: s.setAuthModalOpen,
      setAccount: s.setAccount,
      setLikedTracks: s.setLikedTracks,
      setPlaylists: s.setPlaylists,
      setLikedPlaylists: s.setLikedPlaylists,
      setLibraryIds: s.setLibraryIds,
      exportSettingsJson: s.exportSettingsJson,
      importSettingsJson: s.importSettingsJson,
      navigate: s.navigate,
    })),
  );

  const isMobile = useIsMobile();
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(() =>
    route.view === "settings" && route.tab ? route.tab : "all",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const searchInputId = useId();
  const lyricsSearchId = useId();
  const crossfadeSliderId = useId();
  const lastCrossfadeRef = useRef(crossfadeSec > 0 ? crossfadeSec : 4);

  useEffect(() => {
    if (crossfadeSec > 0) {
      lastCrossfadeRef.current = crossfadeSec;
    }
  }, [crossfadeSec]);

  const [diagOpen, setDiagOpen] = useState(false);
  const [trackLyricsOpen, setTrackLyricsOpen] = useState(false);
  const [trackLyricsFilter, setTrackLyricsFilter] = useState("");
  const [confirmResetAllLyrics, setConfirmResetAllLyrics] = useState(false);
  const [fckRefreshing, setFckRefreshing] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const backupNoticeTimerRef = useRef<number | null>(null);

  function refreshMonitors() {
    if (isMobile || !isTauriRuntime()) return;
    void tauriApi
      .listMonitors()
      .then((list) => setMonitors(list))
      .catch(() => {});
  }

  useEffect(() => {
    refreshMonitors();
  }, [isMobile]);

  function showBackupNotice(msg: string) {
    setBackupNotice(msg);
    if (backupNoticeTimerRef.current !== null) {
      window.clearTimeout(backupNoticeTimerRef.current);
    }
    backupNoticeTimerRef.current = window.setTimeout(() => {
      backupNoticeTimerRef.current = null;
      setBackupNotice(null);
    }, 3500);
  }

  useEffect(() => {
    const onRestored = (e: Event) => {
      const ok = Boolean((e as CustomEvent<{ ok?: boolean }>).detail?.ok);
      showBackupNotice(
        ok ? "Настройки восстановлены" : "Неверный файл настроек",
      );
    };
    window.addEventListener("genesis-settings-restored", onRestored);
    return () => {
      window.removeEventListener("genesis-settings-restored", onRestored);
      if (backupNoticeTimerRef.current !== null) {
        window.clearTimeout(backupNoticeTimerRef.current);
      }
    };
  }, []);

  function handleSaveBackup() {
    const json = exportSettingsJson();
    if (window.AndroidSettingsBackup?.saveBackup) {
      const ok = window.AndroidSettingsBackup.saveBackup(json);
      showBackupNotice(
        ok
          ? "Сохранено в Documents/Genesis"
          : "Не удалось сохранить копию",
      );
      return;
    }
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "genesis-settings.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showBackupNotice("Копия настроек скачана");
  }

  function handleOpenRestore() {
    if (window.AndroidSettingsBackup?.openRestorePicker) {
      window.AndroidSettingsBackup.openRestorePicker();
      return;
    }
    backupFileInputRef.current?.click();
  }

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !isMobile || !item.desktopOnly),
    [isMobile],
  );

  useEffect(() => {
    if (route.view === "settings" && route.tab) {
      const allowed = !isMobile || !NAV_ITEMS.find((n) => n.id === route.tab)?.desktopOnly;
      setActiveTab(allowed ? route.tab : "all");
    }
  }, [route, isMobile]);

  useEffect(() => {
    if (isMobile && (activeTab === "hotkeys" || activeTab === "system")) {
      setActiveTab("all");
    }
  }, [isMobile, activeTab]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return SETTINGS_SEARCH_INDEX.filter((item) => {
      if (isMobile && item.desktopOnly) return false;
      if (!isMobile && item.mobileOnly) return false;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.tabLabel.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, isMobile]);

  function jumpToSetting(entry: SearchEntry) {
    setSearchQuery("");
    setActiveTab(entry.tab);
    setHighlightedId(entry.id);
    if (entry.id === "setting-diagnostics") setDiagOpen(true);
    if (entry.id === "setting-lyrics-overrides") setTrackLyricsOpen(true);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        document.getElementById(entry.id)?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 40);
    });
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedId(null);
    }, 1800);
  }

  const overriddenTracks = Object.values(trackLyricsOverrides).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  const normalizedLyricsFilter = trackLyricsFilter.trim().toLowerCase();
  const filteredOverriddenTracks = normalizedLyricsFilter
    ? overriddenTracks.filter((item) => {
        const hay = `${item.title} ${item.artist}`.toLowerCase();
        return hay.includes(normalizedLyricsFilter);
      })
    : overriddenTracks;

  async function handleLogout() {
    if (!isTauriRuntime()) return;
    await tauriApi.authLogout();
    window.AndroidAuth?.clearCookies?.();
    setAccount(null);
    setLikedTracks([]);
    setPlaylists([]);
    setLikedPlaylists([]);
    setLibraryIds({
      dislikedTrackIds: [],
      likedArtistIds: [],
      dislikedArtistIds: [],
    });
  }

  const isSearching = searchQuery.trim().length > 0;

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 pb-20 sm:px-8 sm:py-8 lg:px-10">
      {/* Top Header + Quick Search */}
      <div className="flex flex-col gap-4 border-b border-border/60 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-fg [text-wrap:balance] sm:text-3xl">
            Настройки
          </h1>
          <p className="mt-1 text-xs text-fg/75 [text-wrap:pretty] sm:text-sm">
            Звук, внешний вид, тексты песен, бинды и параметры приложения
          </p>
        </div>

        <search className="w-full sm:w-80">
          <label htmlFor={searchInputId} className="sr-only">
            Поиск по настройкам
          </label>
          <div className="flex min-h-[40px] items-center gap-2 rounded-xl bg-surface/85 px-3.5 py-1.5 ring-1 ring-border-strong/80 transition-colors hover:ring-fg/35 focus-within:bg-bg/80 focus-within:ring-2 focus-within:ring-accent">
            <MagnifyingGlass
              size={16}
              className="shrink-0 text-fg/60"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Найти настройку..."
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              className="w-full bg-transparent text-xs text-fg placeholder:text-fg/50 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Очистить поиск"
                onClick={() => setSearchQuery("")}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-fg/65 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <X size={13} weight="bold" />
              </button>
            )}
          </div>
        </search>
      </div>

      {/* Mobile Horizontal Pill Navigation */}
      <nav
        aria-label="Разделы настроек"
        className="mt-4 flex max-w-full gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:hidden"
      >
        {visibleNavItems.map((item) => {
          const active = !isSearching && activeTab === item.id;
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => {
                setSearchQuery("");
                setActiveTab(item.id);
              }}
              className={`flex min-h-[40px] shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                active
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "bg-surface/75 text-fg/75 ring-1 ring-border/50 hover:bg-surface-2 hover:text-fg"
              }`}
            >
              <span aria-hidden="true">
                <Icon size={17} weight={active ? "fill" : "duotone"} />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main 2-Column Body */}
      <div className="mt-6 md:grid md:grid-cols-[224px_minmax(0,1fr)] md:items-start md:gap-8">
        {/* Desktop Sticky Left Rail */}
        <nav
          aria-label="Разделы настроек"
          className="hidden md:sticky md:top-6 md:block md:space-y-1"
        >
          {visibleNavItems.map((item) => {
            const active = !isSearching && activeTab === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setSearchQuery("");
                  setActiveTab(item.id);
                }}
                className={`relative flex min-h-[42px] w-full items-center gap-3 overflow-hidden rounded-xl px-3.5 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  active
                    ? "bg-accent/12 text-fg ring-1 ring-accent/30 shadow-xs"
                    : "text-fg/70 hover:bg-surface/55 hover:text-fg"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent"
                  />
                )}
                <span
                  aria-hidden="true"
                  className={active ? "text-fg" : "text-fg/55"}
                >
                  <Icon size={19} weight={active ? "fill" : "duotone"} />
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Settings Content / Search Results */}
        <div className="min-w-0 space-y-6">
          {isSearching ? (
            <div className="space-y-4">
              <SettingsSectionHeader
                title="Результаты поиска"
                description={`По запросу «${searchQuery.trim()}» найдено: ${searchResults.length}`}
              />
              {searchResults.length === 0 ? (
                <div className="rounded-2xl bg-surface/55 px-5 py-8 text-center text-xs text-fg/75 ring-1 ring-border/45">
                  Ничего не найдено. Попробуй другое ключевое слово (например:
                  эквалайзер, громкость, фон, бинды).
                </div>
              ) : (
                <SettingsGroup>
                  {searchResults.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => jumpToSetting(entry)}
                      className="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-fg/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-fg group-hover:text-accent">
                            {entry.title}
                          </span>
                          <span className="rounded-md bg-bg/70 px-2 py-0.5 text-[11px] font-medium text-fg/70 ring-1 ring-border/45">
                            {entry.tabLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-fg/75 [text-wrap:pretty]">
                          {entry.description}
                        </p>
                      </div>
                      <CaretRight
                        size={15}
                        weight="bold"
                        className="shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                      />
                    </button>
                  ))}
                </SettingsGroup>
              )}
            </div>
          ) : (
            <div className={activeTab === "all" ? "space-y-12" : ""}>
              {/* 1. GENERAL */}
              {(activeTab === "all" || activeTab === "general") && (
                <div className="space-y-6">
                  <SettingsSectionHeader
                    title="Основные"
                    description="Профиль Яндекс ID, управление медиатекой и диагностика приложения"
                  />

                  <SettingsGroup title="Аккаунт">
                    <div
                      id="setting-account"
                      className={`scroll-mt-6 px-5 py-4 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-account"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      {account ? (
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex min-w-0 items-center gap-3.5">
                            {account.account.avatarUrl && !avatarLoadError ? (
                              <img
                                src={account.account.avatarUrl}
                                alt={
                                  account.account.displayName ||
                                  account.account.login
                                }
                                onError={() => setAvatarLoadError(true)}
                                className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-border/60"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                                <User size={22} weight="duotone" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-bold text-fg">
                                  {account.account.displayName ||
                                    account.account.login}
                                </span>
                                {account.plus.hasPlus && (
                                  <span className="rounded bg-accent/20 px-1.5 py-0.5 font-mono text-xs font-bold text-accent">
                                    PLUS
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted">
                                @{account.account.login}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleLogout()}
                            className="flex min-h-[36px] items-center gap-2 rounded-full bg-surface-2 px-4 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-danger/20 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <SignOut size={15} weight="bold" />
                            Выйти
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                            Войди в Яндекс ID, чтобы загрузить медиатеку, Мою
                            волну и Lossless-потоки.
                          </div>
                          <button
                            type="button"
                            onClick={() => setAuthModalOpen(true)}
                            className="flex min-h-[36px] items-center gap-2 rounded-full bg-accent px-5 py-1.5 text-xs font-bold text-accent-fg transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <SignIn size={15} weight="bold" />
                            Войти в Яндекс ID
                          </button>
                        </div>
                      )}
                    </div>
                  </SettingsGroup>

                  <SettingsGroup title="Медиатека">
                    <SettingsRow
                      id="setting-auto-download"
                      highlighted={highlightedId === "setting-auto-download"}
                      title="Автосохранение любимых треков"
                      description="Автоматически скачивать в оффлайн-кэш лайкнутые треки сразу при включении"
                      control={
                        <SettingsSwitch
                          checked={autoDownloadLiked}
                          label="Автосохранение любимых треков"
                          onChange={setAutoDownloadLiked}
                        />
                      }
                    />

                    <button
                      id="setting-dislikes"
                      type="button"
                      onClick={() => navigate({ view: "dislikes" })}
                      className={`group flex w-full scroll-mt-6 items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors last:rounded-b-2xl hover:bg-fg/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        highlightedId === "setting-dislikes"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger/15 text-danger">
                          <HeartBreak size={18} weight="fill" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-fg group-hover:text-accent">
                            Не нравится
                          </div>
                          <div className="text-xs text-fg/75 [text-wrap:pretty]">
                            Треки с дизлайком — пропускаются при автопереходе,
                            можно снять отметку
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-subtle">
                        {dislikedIds.size > 0 && (
                          <span className="font-mono tabular-nums text-muted">
                            {dislikedIds.size}
                          </span>
                        )}
                        <CaretRight
                          size={15}
                          weight="bold"
                          className="transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                        />
                      </div>
                    </button>
                  </SettingsGroup>

                  <SettingsGroup title="Подключение устройств">
                    <SettingsRow
                      id="setting-ynison-startup"
                      highlighted={highlightedId === "setting-ynison-startup"}
                      title="Синхронизация при запуске"
                      description="Поведение Ynison при открытии приложения, если музыка играет на другом устройстве"
                      control={
                        <SettingsSelect
                          ariaLabel="Синхронизация при запуске"
                          value={ynisonStartupMode}
                          onChange={setYnisonStartupMode}
                          className="w-full sm:w-auto"
                          options={[
                            {
                              id: "off",
                              label: "Не подключаться автоматически",
                            },
                            {
                              id: "follow_remote",
                              label: "Подключаться к активному устройству",
                            },
                            {
                              id: "takeover_local",
                              label: "Переводить музыку на это устройство",
                            },
                          ]}
                        />
                      }
                    />
                  </SettingsGroup>

                  <SettingsGroup title="Синхронизация между устройствами">
                    <SettingsRow
                      id="setting-sync-categories"
                      highlighted={highlightedId === "setting-sync-categories"}
                      title="Статистика прослушиваний"
                      description="Обмен историей прослушиваний с другими вашими устройствами Genesis"
                      control={
                        <SettingsSwitch
                          checked={syncPreferences.syncStats}
                          label="Синхронизировать статистику"
                          onChange={(v) =>
                            void setSyncPreferences({ syncStats: v })
                          }
                        />
                      }
                    />
                    <SettingsRow
                      title="Индивидуальные настройки субтитров"
                      description="Смещение, режим синхронизации и выбранный источник текста для отдельных треков"
                      control={
                        <SettingsSwitch
                          checked={syncPreferences.syncLyrics}
                          label="Синхронизировать настройки субтитров"
                          onChange={(v) =>
                            void setSyncPreferences({ syncLyrics: v })
                          }
                        />
                      }
                    />
                    <SettingsRow
                      title="Закреплённые элементы"
                      description="Плейлисты, исполнители, альбомы и настройки волн вместе с их порядком"
                      control={
                        <SettingsSwitch
                          checked={syncPreferences.syncPins}
                          label="Синхронизировать закреплённые элементы"
                          onChange={(v) =>
                            void setSyncPreferences({ syncPins: v })
                          }
                        />
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs text-muted">
                      <span>
                        Категория передаётся только если она включена на обоих
                        устройствах.
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate({ view: "stats" })}
                        className="rounded-lg bg-fg/[0.06] px-3 py-1.5 font-semibold text-fg transition-colors hover:bg-fg/[0.12]"
                      >
                        Устройства и обмен →
                      </button>
                    </div>
                  </SettingsGroup>

                  <SettingsGroup title="Приложение">
                    <SettingsRow
                      id="setting-auto-update"
                      highlighted={highlightedId === "setting-auto-update"}
                      title="Автоматическое обновление"
                      description="Тихая проверка при запуске и каждый час с загрузкой новых версий в фоне"
                      control={
                        <SettingsSwitch
                          checked={updateState?.autoUpdateEnabled ?? true}
                          label="Автоматическое обновление"
                          onChange={(v) => void setAutoUpdateEnabled(v)}
                        />
                      }
                    />
                    <SettingsRow
                      title="Обновления приложения"
                      description={
                        updateState?.status === "checking"
                          ? "Проверяем наличие новой версии..."
                          : updateState?.status === "downloading"
                            ? `Загрузка обновления v${updateState.latestVersion ?? ""} (${updateState.downloadProgress}%)`
                            : updateState?.status === "ready"
                              ? `Версия v${updateState.latestVersion ?? ""} скачана и готова к установке`
                              : updateState?.status === "available"
                                ? `Доступна новая версия v${updateState.latestVersion ?? ""}`
                                : updateState?.status === "up_to_date"
                                  ? "Установлена актуальная версия"
                                  : updateState?.status === "error"
                                    ? updateState.error ?? "Не удалось проверить обновления"
                                    : "Проверка релизов GitHub вручную или по кнопке"
                      }
                      control={
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void openWhatsNew()}
                            className="rounded-xl bg-bg/60 px-3 py-2 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg"
                          >
                            Что нового
                          </button>
                          {updateState?.status === "ready" ? (
                            <button
                              type="button"
                              onClick={() => void installDownloadedUpdate(true)}
                              className="rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                            >
                              {isMobile ? "Установить" : "Перезапустить и обновить"}
                            </button>
                          ) : updateState?.status === "available" ? (
                            <button
                              type="button"
                              onClick={() => void checkForUpdates(true)}
                              className="rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                            >
                              Скачать
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                updateState?.status === "checking" ||
                                updateState?.status === "downloading"
                              }
                              onClick={() => void checkForUpdates(true)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-fg/[0.08] px-3.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14] disabled:opacity-50"
                            >
                              <ArrowClockwise
                                size={14}
                                weight="bold"
                                className={
                                  updateState?.status === "checking" ||
                                  updateState?.status === "downloading"
                                    ? "animate-spin text-accent"
                                    : ""
                                }
                              />
                              <span>
                                {updateState?.status === "downloading"
                                  ? `${updateState.downloadProgress}%`
                                  : "Проверить"}
                              </span>
                            </button>
                          )}
                        </div>
                      }
                    />
                    <SettingsRow
                      id="setting-backup"
                      highlighted={highlightedId === "setting-backup"}
                      title="Резервная копия настроек"
                      description={
                        backupNotice ??
                        (isMobile
                          ? "Автосохранение в Documents/Genesis/genesis-settings.json и системный бэкап Android при удалении"
                          : "Экспорт и восстановление всех настроек приложения в JSON-файл")
                      }
                      control={
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={backupFileInputRef}
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (!file) return;
                              void file.text().then((txt) => {
                                const ok = importSettingsJson(txt);
                                showBackupNotice(
                                  ok
                                    ? "Настройки восстановлены"
                                    : "Неверный файл настроек",
                                );
                              });
                            }}
                          />
                          <button
                            type="button"
                            onClick={handleSaveBackup}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-fg/[0.08] px-3 py-2 text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
                          >
                            <DownloadSimple size={14} weight="bold" />
                            <span>Сохранить</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenRestore}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-accent/18 px-3 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/28"
                          >
                            <UploadSimple size={14} weight="bold" />
                            <span>Восстановить</span>
                          </button>
                        </div>
                      }
                    />
                    <div
                      id="setting-diagnostics"
                      className={`scroll-mt-6 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-diagnostics"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={diagOpen}
                        onClick={() => setDiagOpen((v) => !v)}
                        className="flex w-full items-center justify-between gap-3 text-left text-sm font-semibold text-fg transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <span>О приложении и диагностика</span>
                        <span className="flex items-center gap-2 font-mono text-xs font-normal text-muted">
                          <span>v{bootstrap?.version ?? "1.10.0-offline-fallback-and-priority"}</span>
                          {diagOpen ? (
                            <CaretDown size={14} weight="bold" />
                          ) : (
                            <CaretRight size={14} weight="bold" />
                          )}
                        </span>
                      </button>

                      {diagOpen && (
                        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border/45 pt-4 text-xs sm:grid-cols-2">
                          <div>
                            <div className="text-subtle">Версия</div>
                            <div className="mt-1 font-mono text-fg">
                              Genesis v{bootstrap?.version ?? "1.10.0-offline-fallback-and-priority"}
                            </div>
                          </div>
                          <div>
                            <div className="text-subtle">Стриминг-прокси</div>
                            <div className="mt-1 font-mono text-fg">
                              127.0.0.1:{bootstrap?.streamProxyPort ?? "—"}
                            </div>
                          </div>
                          <div>
                            <div className="text-subtle">Client Header</div>
                            <div className="mt-1 truncate font-mono text-fg">
                              {bootstrap?.clientHeader ??
                                "YandexMusicAndroid/24023621"}
                            </div>
                          </div>
                          <div>
                            <div className="text-subtle">Device ID</div>
                            <div className="mt-1 truncate font-mono text-fg">
                              {bootstrap?.deviceId ?? "—"}
                            </div>
                          </div>
                          <div className="sm:col-span-2">
                            <div className="text-subtle">Директория кэша</div>
                            <div className="mt-1 break-all font-mono text-fg">
                              {bootstrap?.cacheDir ?? "—"}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </SettingsGroup>
                </div>
              )}

              {/* 2. AUDIO */}
              {(activeTab === "all" || activeTab === "audio") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title="Звук и воспроизведение"
                    description="Качество потока, поведение на старте, плавные переходы и эквалайзер"
                  />

                  <SettingsGroup title="Поток и воспроизведение">
                    <SettingsRow
                      id="setting-quality"
                      highlighted={highlightedId === "setting-quality"}
                      stacked
                      title="Качество аудиопотока"
                      description="В режиме «Авто» по Wi-Fi играет Lossless (FLAC), а по мобильной сети — AAC/MP3 для экономии трафика и батареи."
                      control={
                        <SettingsSegmented
                          ariaLabel="Качество аудиопотока"
                          columns={3}
                          value={qualityMode}
                          onChange={setQualityMode}
                          options={[
                            { id: "auto", label: "Авто · FLAC / AAC" },
                            { id: "lossless", label: "Lossless · FLAC" },
                            { id: "high", label: "Высокое · AAC / MP3" },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-startup"
                      highlighted={highlightedId === "setting-startup"}
                      stacked
                      title="При запуске приложения"
                      description="Запоминает последний игравший трек, секунду и плейлист или «Мою волну»."
                      control={
                        <SettingsSegmented
                          ariaLabel="При запуске приложения"
                          value={startupMode}
                          onChange={setStartupMode}
                          options={[
                            { id: "paused", label: "Восстановить на паузе" },
                            { id: "autoplay", label: "Сразу играть" },
                            { id: "none", label: "Ничего не загружать" },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-endless"
                      highlighted={highlightedId === "setting-endless"}
                      title="Бесконечный поток"
                      description="Когда плейлист, альбом или подборка заканчивается без повтора, автоматически запускать волну по нему"
                      control={
                        <SettingsSwitch
                          checked={endlessStream}
                          label="Бесконечный поток"
                          onChange={setEndlessStream}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-skip-disliked"
                      highlighted={highlightedId === "setting-skip-disliked"}
                      title="Пропускать треки из «Не нравится»"
                      description="Автоматически пропускать дизлайкнутые треки при переключении, в очередях и в «Моей волне»"
                      control={
                        <SettingsSwitch
                          checked={skipDislikedTracks}
                          label="Пропускать треки из «Не нравится»"
                          onChange={setSkipDislikedTracks}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-offline-fallback"
                      highlighted={highlightedId === "setting-offline-fallback"}
                      title="Офлайн-замена при обрыве связи"
                      description="Если трек не загружается 5 секунд — пробовать следующий, иначе включать случайный скачанный трек и пытаться вернуться к очереди после каждого"
                      control={
                        <SettingsSwitch
                          checked={offlineFallbackEnabled}
                          label="Офлайн-замена при обрыве связи"
                          onChange={setOfflineFallbackEnabled}
                        />
                      }
                    />

                    {!isMobile && (
                      <div
                        id="setting-crossfade"
                        className={`scroll-mt-6 space-y-3 px-5 py-3.5 transition-colors last:rounded-b-2xl ${
                          highlightedId === "setting-crossfade"
                            ? "bg-accent/[0.08]"
                            : ""
                        }`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-fg">
                              Кроссфейд между треками
                            </div>
                            <p className="mt-0.5 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                              Плавное сведение окончания текущего трека с началом
                              следующего
                            </p>
                          </div>
                          <SettingsSwitch
                            checked={crossfadeSec > 0}
                            label="Кроссфейд между треками"
                            onChange={(enabled) =>
                              setCrossfadeSec(
                                enabled ? lastCrossfadeRef.current || 4 : 0,
                              )
                            }
                          />
                        </div>

                        {crossfadeSec > 0 && (
                          <div className="space-y-2 rounded-xl bg-bg/55 px-3.5 py-3 ring-1 ring-border/45">
                            <div className="flex items-center justify-between text-xs">
                              <label
                                htmlFor={crossfadeSliderId}
                                className="font-medium text-fg/85"
                              >
                                Длительность перехода
                              </label>
                              <span className="font-mono font-semibold tabular-nums text-accent">
                                {crossfadeSec} с
                              </span>
                            </div>
                            <input
                              id={crossfadeSliderId}
                              type="range"
                              min={1}
                              max={12}
                              step={1}
                              value={crossfadeSec}
                              onChange={(e) =>
                                setCrossfadeSec(Number(e.target.value))
                              }
                              className="genesis-slider w-full"
                            />
                            <div className="flex justify-between font-mono text-[11px] text-fg/55">
                              <span>1 с</span>
                              <span>12 с</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <SettingsRow
                      id="setting-volume-curve"
                      highlighted={highlightedId === "setting-volume-curve"}
                      stacked
                      title="Логика громкости"
                      description="Психоакустическая кривая (50 дБ) делает 1% тихим, а шаги к 100% — ощутимыми. Линейная сохраняет прежнее поведение"
                      control={
                        <SettingsSegmented
                          ariaLabel="Логика громкости"
                          columns={2}
                          value={volumeCurve}
                          onChange={setVolumeCurve}
                          options={[
                            {
                              id: "logarithmic",
                              label: "Психоакустическая (новая)",
                            },
                            { id: "linear", label: "Линейная (старая)" },
                          ]}
                        />
                      }
                    />
                  </SettingsGroup>

                  <SettingsGroup title="Фильтр каталога">
                    <div
                      id="setting-fckcensor"
                      className={`scroll-mt-6 space-y-3 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-fckcensor"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-fg">
                              Обход цензуры
                            </span>
                            <code className="rounded-md bg-bg/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent ring-1 ring-border/50">
                              FckCensor
                            </code>
                            {fckCensorIds.size > 0 && (
                              <span className="rounded-full bg-bg/70 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-fg/75 ring-1 ring-border/45">
                                {fckCensorIds.size} треков
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-fg/75 [text-wrap:pretty]">
                            Подменяет зацензуренные и недоступные треки
                            оригиналами из базы Hazzz895/FckCensorData
                          </p>
                        </div>
                        <SettingsSwitch
                          checked={fckCensorEnabled}
                          label="Обход цензуры FckCensor"
                          onChange={setFckCensorEnabled}
                        />
                      </div>
                      {fckCensorEnabled && isTauriRuntime() && (
                        <button
                          type="button"
                          disabled={fckRefreshing}
                          onClick={() => {
                            setFckRefreshing(true);
                            void refreshFckCensorIds().finally(() =>
                              setFckRefreshing(false),
                            );
                          }}
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-bg/60 px-3.5 py-1 text-xs font-medium text-fg/80 ring-1 ring-border/45 transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                        >
                          <ArrowClockwise
                            size={13}
                            weight="bold"
                            className={fckRefreshing ? "animate-spin" : ""}
                          />
                          Обновить базу
                        </button>
                      )}
                    </div>
                  </SettingsGroup>

                  {!isMobile && (
                    <div
                      id="setting-equalizer"
                      className={`scroll-mt-6 space-y-3 rounded-2xl transition-colors ${
                        highlightedId === "setting-equalizer"
                          ? "bg-accent/[0.06] p-3"
                          : ""
                      }`}
                    >
                      <div>
                        <h3 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-fg/65">
                          Эквалайзер
                        </h3>
                        <p className="mt-1 px-1 text-xs text-fg/75">
                          Потяни точки частот мышью; двойной клик по полосе
                          сбрасывает её в 0 дБ.
                        </p>
                      </div>
                      <GraphicEqualizer />
                    </div>
                  )}
                </div>
              )}

              {/* 3. APPEARANCE */}
              {(activeTab === "all" || activeTab === "appearance") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title="Внешний вид"
                    description="Цветовые акценты, живой фон, визуализация волны, стиль плеера и масштаб"
                  />

                  <SettingsGroup title="Цвета и фон">
                    <SettingsRow
                      id="setting-accent"
                      highlighted={highlightedId === "setting-accent"}
                      stacked
                      title="Цвет акцентов"
                      description="Подстраивает кнопки и ползунки под цвет обложки текущего трека и возвращает строгий белый на паузе."
                      control={
                        <div className="space-y-3">
                          <SettingsSegmented
                            ariaLabel="Цвет акцентов"
                            value={accentMode}
                            onChange={setAccentMode}
                            options={[
                              { id: "dynamic", label: "Под цвет обложки" },
                              { id: "tidal", label: "Строгий белый" },
                              { id: "custom", label: "Свой цвет" },
                            ]}
                          />

                          {accentMode === "custom" && (
                            <div className="space-y-3 rounded-xl bg-bg/55 p-4 ring-1 ring-border/45">
                              <div className="flex flex-wrap items-center gap-3">
                                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 rounded-full bg-surface-2 px-3.5 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-hover">
                                  <input
                                    type="color"
                                    aria-label="Выбрать свой акцентный цвет"
                                    value={rgbStringToHex(customAccentRgb)}
                                    onChange={(e) =>
                                      setCustomAccentColor(
                                        hexToRgbString(e.target.value),
                                        null,
                                      )
                                    }
                                    className="h-5 w-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
                                  />
                                  Палитра (
                                  {rgbStringToHex(customAccentRgb).toUpperCase()}
                                  )
                                </label>

                                {hasPlayedTrack && currentTrackRaw && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void setAccentFromTrack(currentTrackRaw)
                                    }
                                    className="flex min-h-[36px] items-center gap-1.5 rounded-full bg-accent/15 px-3.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                  >
                                    <Palette size={14} weight="duotone" />
                                    Взять с текущего трека
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {ACCENT_PRESETS.map((preset) => {
                                  const selected =
                                    customAccentRgb === preset.rgb;
                                  return (
                                    <button
                                      key={preset.rgb}
                                      type="button"
                                      title={preset.label}
                                      aria-label={preset.label}
                                      aria-pressed={selected}
                                      onClick={() =>
                                        setCustomAccentColor(preset.rgb, null)
                                      }
                                      style={{
                                        backgroundColor: `rgb(${preset.rgb})`,
                                      }}
                                      className={`h-7 w-7 rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                                        selected
                                          ? "ring-2 ring-fg ring-offset-2 ring-offset-bg"
                                          : ""
                                      }`}
                                    />
                                  );
                                })}
                              </div>

                              {customAccentSourceLabel && (
                                <div className="text-xs text-muted">
                                  Источник цвета:{" "}
                                  <span className="font-semibold text-fg">
                                    {customAccentSourceLabel}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      }
                    />

                    <SettingsRow
                      id="setting-backdrop"
                      highlighted={highlightedId === "setting-backdrop"}
                      title="Живой фон"
                      description="Цвета шейдера берутся напрямую из обложки текущего трека, либо используется размытая обложка."
                      control={
                        <SettingsSelect
                          ariaLabel="Живой фон"
                          value={backdropStyle}
                          onChange={setBackdropStyle}
                          className="w-full sm:w-[255px]"
                          options={[
                            { id: "gradient", label: "Лёгкий градиент" },
                            { id: "shader", label: "Шейдер под обложку" },
                            { id: "cover_float", label: "Плавающая обложка" },
                            { id: "cover_static", label: "Статичная обложка" },
                            { id: "off", label: "Выключен" },
                          ]}
                        />
                      }
                    />

                    {backdropStyle !== "off" && (
                      <SettingsRow
                        id="setting-backdrop-scope"
                        highlighted={highlightedId === "setting-backdrop-scope"}
                        title="Где показывать живой фон"
                        control={
                          <SettingsSelect
                            ariaLabel="Где показывать живой фон"
                            value={backdropScope}
                            onChange={setBackdropScope}
                            className="w-full sm:w-[255px]"
                            options={[
                              { id: "everywhere", label: "Везде" },
                              {
                                id: "wave_and_np",
                                label: "Волна и «Сейчас играет»",
                              },
                              { id: "np_only", label: "Только «Сейчас играет»" },
                            ]}
                          />
                        }
                      />
                    )}

                    <SettingsRow
                      id="setting-wave-style"
                      highlighted={highlightedId === "setting-wave-style"}
                      title="Стиль «Моей волны»"
                      description="Визуализация в центре экрана «Моя волна» — цвета подстраиваются под обложку трека."
                      control={
                        <SettingsSelect
                          ariaLabel="Стиль Моей волны"
                          value={waveVisualStyle}
                          onChange={setWaveVisualStyle}
                          className="w-full sm:w-[255px]"
                          options={[
                            { id: "orb", label: "3D-сфера" },
                            { id: "original", label: "Волны" },
                            { id: "rings", label: "Аудио-кольца" },
                            { id: "none", label: "Без визуализации" },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-wave-title-invert"
                      highlighted={highlightedId === "setting-wave-title-invert"}
                      title="Инверсия надписи «Моя волна»"
                      description="Попиксельно инвертирует цвет заголовка «Моя волна» относительно фона и 3D-визуализации"
                      control={
                        <SettingsSwitch
                          checked={waveTitleInvert}
                          label="Инверсия надписи «Моя волна»"
                          onChange={setWaveTitleInvert}
                        />
                      }
                    />

                    {waveTitleInvert && (
                      <>
                        <SettingsRow
                          title="Режим инверсии"
                          description="«Контрастная» даёт чистое вычитание цветов, «Мягкая» — более деликатный переход"
                          control={
                            <SettingsSegmented
                              ariaLabel="Режим инверсии"
                              columns={2}
                              value={waveTitleInvertMode}
                              onChange={setWaveTitleInvertMode}
                              options={[
                                { id: "difference", label: "Контрастная" },
                                { id: "exclusion", label: "Мягкая" },
                              ]}
                            />
                          }
                        />

                        <SettingsSliderRow
                          title="Сила инверсии"
                          description="Яркость и выраженность попиксельного контраста надписи"
                          min={50}
                          max={100}
                          step={5}
                          value={Math.round(waveTitleInvertStrength * 100)}
                          valueLabel={`${Math.round(waveTitleInvertStrength * 100)}%`}
                          onChange={(v) => setWaveTitleInvertStrength(v / 100)}
                        />
                      </>
                    )}
                  </SettingsGroup>

                  <SettingsGroup title="Плеер и компоновка">
                    <SettingsRow
                      id="setting-timeline-wave"
                      highlighted={highlightedId === "setting-timeline-wave"}
                      title="Волна на таймлайне"
                      control={
                        <SettingsSelect
                          ariaLabel="Волна на таймлайне"
                          value={timelineWaveMode}
                          onChange={setTimelineWaveMode}
                          className="w-full sm:w-[255px]"
                          options={[
                            { id: "everywhere", label: "Везде" },
                            {
                              id: "now_playing",
                              label: "Только в «Сейчас играет»",
                            },
                            { id: "off", label: "Выключена" },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-timeline-accent"
                      highlighted={highlightedId === "setting-timeline-accent"}
                      title="Акцентный цвет прогресса трека"
                      description="Если выключено, заполненная часть полосы прогресса остаётся нейтральной"
                      control={
                        <SettingsSwitch
                          checked={timelineAccentColor}
                          label="Акцентный цвет прогресса трека"
                          onChange={setTimelineAccentColor}
                        />
                      }
                    />

                    {!isMobile && (
                      <SettingsRow
                        id="setting-player-style"
                        highlighted={highlightedId === "setting-player-style"}
                        stacked
                        title="Стиль нижнего плеера"
                        description="Классическая полоса прогресса или заполнение всей панели с перемоткой кликом по фону"
                        control={
                          <SettingsSegmented
                            ariaLabel="Стиль нижнего плеера"
                            columns={2}
                            value={playerBarStyle}
                            onChange={setPlayerBarStyle}
                            options={[
                              { id: "classic", label: "Классический" },
                              { id: "fill", label: "Заполняющий" },
                            ]}
                          />
                        }
                      />
                    )}

                    {(isMobile || playerBarStyle === "fill") && (
                      <SettingsRow
                        id="setting-player-fill-edge"
                        highlighted={
                          highlightedId === "setting-player-fill-edge"
                        }
                        title="Облачная дымка у края прогресса"
                        description="Процедурный туман у правого края заполняющего плеера"
                        control={
                          <SettingsSwitch
                            checked={playerFillEdgeEffect === "cloud"}
                            label="Облачная дымка у края прогресса"
                            onChange={(checked) =>
                              setPlayerFillEdgeEffect(checked ? "cloud" : "off")
                            }
                          />
                        }
                      />
                    )}

                    {!isMobile && (
                      <SettingsRow
                        id="setting-player-inset"
                        highlighted={highlightedId === "setting-player-inset"}
                        title="Плеер справа от боковой панели"
                        description="Переносит нижнюю панель плеера правее боковой панели, чтобы сайдбар тянулся до самого низа окна"
                        control={
                          <SettingsSwitch
                            checked={playerBarInset}
                            label="Плеер справа от боковой панели"
                            onChange={setPlayerBarInset}
                          />
                        }
                      />
                    )}

                    {!isMobile && (
                      <SettingsRow
                        id="setting-volume-display"
                        highlighted={highlightedId === "setting-volume-display"}
                        title="Индикатор громкости"
                        description="Как отображать иконку и процент громкости в плеере и на экране «Сейчас играет»"
                        control={
                          <SettingsSelect
                            ariaLabel="Индикатор громкости"
                            value={volumeDisplayMode}
                            onChange={setVolumeDisplayMode}
                            className="w-full sm:w-[255px]"
                            options={[
                              {
                                id: "hover_beside_slider",
                                label: "% справа от полоски при наведении",
                              },
                              {
                                id: "icon_only",
                                label: "Только иконка",
                              },
                              {
                                id: "hover_replace_icon",
                                label: "% вместо иконки при наведении",
                              },
                              {
                                id: "always_replace_icon",
                                label: "Всегда % вместо иконки",
                              },
                              {
                                id: "always_beside_icon",
                                label: "Всегда % справа от иконки",
                              },
                            ]}
                          />
                        }
                      />
                    )}

                    {!isMobile && (
                      <SettingsRow
                        id="setting-wide-layout"
                        highlighted={highlightedId === "setting-wide-layout"}
                        title="Широкий режим"
                        description="Растягивает таблицы треков и карточки исполнителей на всю ширину окна вместо центрирования"
                        control={
                          <SettingsSwitch
                            checked={wideLayout}
                            label="Широкий режим"
                            onChange={setWideLayout}
                          />
                        }
                      />
                    )}

                    <SettingsRow
                      id="setting-quick-access-dock"
                      highlighted={highlightedId === "setting-quick-access-dock"}
                      title="Панель быстрого доступа"
                      description="Показывать нижнюю ленту «Быстрый доступ» на главном экране «Моя волна»"
                      control={
                        <SettingsSwitch
                          checked={showQuickAccessDock}
                          label="Панель быстрого доступа"
                          onChange={setShowQuickAccessDock}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-highlight-new-releases"
                      highlighted={highlightedId === "setting-highlight-new-releases"}
                      title="Выделять новые релизы у исполнителей"
                      description="Показывать блок «Новый релиз» вверху страницы артиста, если релиз вышел недавно"
                      control={
                        <SettingsSwitch
                          checked={highlightNewReleases}
                          label="Выделять новые релизы у исполнителей"
                          onChange={setHighlightNewReleases}
                        />
                      }
                    />

                    {isMobile && (
                      <SettingsRow
                        id="setting-hide-tabs"
                        highlighted={highlightedId === "setting-hide-tabs"}
                        title="Скрывать названия вкладок"
                        description="Оставляет на нижней панели только компактные иконки без подписей"
                        control={
                          <SettingsSwitch
                            checked={hideTabLabels}
                            label="Скрывать названия вкладок"
                            onChange={setHideTabLabels}
                          />
                        }
                      />
                    )}
                  </SettingsGroup>

                  <SettingsGroup title="Сейчас играет">
                    <SettingsSliderRow
                      id="setting-np-focus-delay"
                      highlighted={highlightedId === "setting-np-focus-delay"}
                      title="Время до фокусировки"
                      description="Через сколько секунд бездействия скрывать интерфейс и включать режим фокуса (0 — выключено)"
                      min={0}
                      max={30}
                      step={1}
                      value={Math.min(30, Math.max(0, npFocusDelaySec))}
                      valueLabel={
                        npFocusDelaySec <= 0 ? "Выкл" : `${npFocusDelaySec} сек`
                      }
                      onChange={setNpFocusDelaySec}
                    />

                    {!isMobile && (
                      <SettingsRow
                        id="setting-np-focus-gesture"
                        highlighted={highlightedId === "setting-np-focus-gesture"}
                        title="Выходить из фокуса жестом"
                        description="Выводить кнопки при быстром движении мышью. Если выключено — выход только по клику или клавише"
                        control={
                          <SettingsSwitch
                            checked={npFocusExitByGesture}
                            label="Выходить из фокуса жестом"
                            onChange={setNpFocusExitByGesture}
                          />
                        }
                      />
                    )}

                    <SettingsRow
                      id="setting-np-focus-mode"
                      highlighted={highlightedId === "setting-np-focus-mode"}
                      stacked
                      title="Вид фокусировки"
                      description="Как выглядит экран «Сейчас играет» в режиме фокуса"
                      control={
                        <SettingsSegmented
                          ariaLabel="Вид фокусировки"
                          columns={3}
                          value={npFocusMode}
                          onChange={setNpFocusMode}
                          options={[
                            { id: "standard", label: "Стандартный" },
                            { id: "clean_lyrics", label: "Чистый текст" },
                            { id: "modern", label: "Модерн" },
                          ]}
                        />
                      }
                    />

                    {npFocusMode === "standard" && (
                      <SettingsSliderRow
                        title="Увеличение обложки в фокусе"
                        description="Насколько увеличивается обложка при входе в стандартный фокус"
                        min={100}
                        max={135}
                        step={5}
                        value={Math.round(npFocusCoverScale * 100)}
                        valueLabel={`${Math.round(npFocusCoverScale * 100)}%`}
                        onChange={(v) => setNpFocusCoverScale(v / 100)}
                      />
                    )}

                    {npFocusMode === "modern" && (
                      <>
                        <SettingsRow
                          title="Прогресс в режиме «Модерн»"
                          description="Как отображается полоса прогресса в фокусе"
                          control={
                            <SettingsSegmented
                              ariaLabel="Прогресс в режиме Модерн"
                              columns={3}
                              value={npModernProgressPos}
                              onChange={setNpModernProgressPos}
                              options={[
                                { id: "title_fill", label: "На названии" },
                                { id: "bottom", label: "Снизу" },
                                { id: "top", label: "Сверху" },
                              ]}
                            />
                          }
                        />
                        <SettingsRow
                          title="Позиция текста в фокусе"
                          description="Горизонтальное выравнивание текста песни в режиме «Модерн»"
                          control={
                            <SettingsSegmented
                              ariaLabel="Позиция текста в фокусе"
                              columns={3}
                              value={npModernLyricsAlign}
                              onChange={setNpModernLyricsAlign}
                              options={[
                                { id: "left", label: "Слева" },
                                { id: "center", label: "По центру" },
                                { id: "right", label: "Справа" },
                              ]}
                            />
                          }
                        />
                      </>
                    )}

                    <SettingsSliderRow
                      title="Увеличение текста в фокусе"
                      description="Масштаб текста песен во время фокусировки"
                      min={100}
                      max={160}
                      step={5}
                      value={Math.round(npFocusLyricsScale * 100)}
                      valueLabel={`${Math.round(npFocusLyricsScale * 100)}%`}
                      onChange={(v) => setNpFocusLyricsScale(v / 100)}
                    />

                    <SettingsRow
                      id="setting-np-cover-effect"
                      highlighted={highlightedId === "setting-np-cover-effect"}
                      stacked
                      title="Эффект обложки"
                      description="Визуальное оформление обложки на экране «Сейчас играет»"
                      control={
                        <SettingsSegmented
                          ariaLabel="Эффект обложки"
                          columns={3}
                          value={npCoverEffect}
                          onChange={setNpCoverEffect}
                          options={[
                            { id: "standard", label: "Стандартный" },
                            { id: "dissolve", label: "Dissolve" },
                            { id: "pulse", label: "Пульс / Аура" },
                          ]}
                        />
                      }
                    />

                    {npCoverEffect === "dissolve" && (
                      <>
                        <SettingsSliderRow
                          title="Сила Dissolve"
                          description="Ширина и глубина растворения краёв обложки"
                          min={20}
                          max={100}
                          step={5}
                          value={Math.round(npCoverDissolveStrength * 100)}
                          valueLabel={`${Math.round(npCoverDissolveStrength * 100)}%`}
                          onChange={(v) => setNpCoverDissolveStrength(v / 100)}
                        />
                        <SettingsSliderRow
                          title="Скорость анимации Dissolve"
                          description="Базовая скорость процедурного движения и растворения краёв обложки"
                          min={20}
                          max={300}
                          step={10}
                          value={Math.round(npCoverDissolveSpeed * 100)}
                          valueLabel={`${npCoverDissolveSpeed.toFixed(1)}×`}
                          onChange={(v) => setNpCoverDissolveSpeed(v / 100)}
                        />
                        <SettingsRow
                          title="Подстраивать под ритм"
                          description="Ускоряет процедурную анимацию краёв и усиливает движение в такт басу"
                          control={
                            <SettingsSwitch
                              checked={npCoverDissolveAudioReactive}
                              label="Подстраивать Dissolve под ритм"
                              onChange={setNpCoverDissolveAudioReactive}
                            />
                          }
                        />
                      </>
                    )}

                    {npCoverEffect === "pulse" && (
                      <SettingsSliderRow
                        title="Интенсивность пульсации"
                        description="Яркость свечения-ореола и глубина дыхания обложки в такт музыке"
                        min={30}
                        max={100}
                        step={5}
                        value={Math.round(npCoverPulseStrength * 100)}
                        valueLabel={`${Math.round(npCoverPulseStrength * 100)}%`}
                        onChange={(v) => setNpCoverPulseStrength(v / 100)}
                      />
                    )}

                    <SettingsRow
                      id="setting-np-artist-avatars"
                      highlighted={highlightedId === "setting-np-artist-avatars"}
                      title="Аватарки исполнителей"
                      description="Показывать круглые фото исполнителей слева от их имён"
                      control={
                        <SettingsSwitch
                          checked={npShowArtistAvatars}
                          label="Показывать аватарки исполнителей в «Сейчас играет»"
                          onChange={setNpShowArtistAvatars}
                        />
                      }
                    />
                  </SettingsGroup>

                  {!isMobile && (
                    <SettingsGroup title="Уведомления">
                      <SettingsRow
                        id="setting-hud-layout"
                        highlighted={highlightedId === "setting-hud-layout"}
                        stacked
                        title="Внешний вид уведомлений"
                        description="Как отображаются всплывающие уведомления горячих клавиш и громкости"
                        control={
                          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0 flex-1">
                              <SettingsSegmented
                                ariaLabel="Внешний вид уведомлений"
                                columns={2}
                                value={hotkeyHudLayout}
                                onChange={setHotkeyHudLayout}
                                options={[
                                  {
                                    id: "center_horizontal",
                                    label: "По центру (горизонтально)",
                                  },
                                  {
                                    id: "edge_vertical",
                                    label: "С краю (вертикально)",
                                  },
                                ]}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                triggerHotkeyHud(
                                  {
                                    kind: "volume",
                                    title: "Громкость",
                                    progress: Math.round(volume * 100),
                                    forceShow: true,
                                  },
                                  isTauriRuntime() ? "global" : "app",
                                )
                              }
                              className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-bg/60 px-3.5 py-1.5 text-xs font-semibold text-fg/85 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              Проверить
                            </button>
                          </div>
                        }
                      />

                      <SettingsRow
                        id="setting-hud-monitor"
                        highlighted={highlightedId === "setting-hud-monitor"}
                        title="Монитор для уведомлений"
                        description="На каком экране показывать глобальное уведомление поверх окон и игр"
                        control={
                          <div className="flex items-center gap-2">
                            <select
                              aria-label="Монитор для уведомлений"
                              value={hotkeyHudMonitor}
                              onChange={(e) => setHotkeyHudMonitor(e.target.value)}
                              className="genesis-select max-w-[260px]"
                            >
                              <option value="active">
                                Активный (где фокус / курсор)
                              </option>
                              <option value="primary">Основной монитор</option>
                              {monitors.map((mon) => (
                                <option key={mon.id} value={mon.id}>
                                  {mon.name}
                                </option>
                              ))}
                              {hotkeyHudMonitor !== "active" &&
                                hotkeyHudMonitor !== "primary" &&
                                !monitors.some((m) => m.id === hotkeyHudMonitor) && (
                                  <option value={hotkeyHudMonitor}>
                                    Отключённый монитор (используется основной)
                                  </option>
                                )}
                            </select>
                            <button
                              type="button"
                              onClick={refreshMonitors}
                              title="Обновить список мониторов"
                              aria-label="Обновить список мониторов"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bg/60 text-fg/75 ring-1 ring-border/45 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              <ArrowClockwise size={15} weight="bold" />
                            </button>
                          </div>
                        }
                      />

                      {hotkeyHudLayout === "edge_vertical" && (
                        <SettingsRow
                          id="setting-hud-edge"
                          highlighted={highlightedId === "setting-hud-edge"}
                          title="Край экрана"
                          description="С какой стороны экрана показывать вертикальное уведомление"
                          control={
                            <SettingsSegmented
                              ariaLabel="Край экрана"
                              columns={2}
                              value={hotkeyHudEdge}
                              onChange={setHotkeyHudEdge}
                              options={[
                                { id: "left", label: "Левый край" },
                                { id: "right", label: "Правый край" },
                              ]}
                            />
                          }
                        />
                      )}
                    </SettingsGroup>
                  )}

                  <SettingsGroup title="Масштаб интерфейса">
                    <SettingsSliderRow
                      id="setting-ui-scale"
                      highlighted={highlightedId === "setting-ui-scale"}
                      title="Общий масштаб"
                      description="Общий размер элементов и точная подстройка каждой группы"
                      min={80}
                      max={125}
                      step={5}
                      value={Math.round(uiScale.global * 100)}
                      onChange={(v) => setUiScale({ global: v / 100 })}
                      action={
                        <div className="inline-flex items-center overflow-hidden rounded-full bg-bg/70 ring-1 ring-border-strong/75">
                          <span className="px-3 py-1 font-mono text-xs font-bold tabular-nums text-accent">
                            {Math.round(uiScale.global * 100)}%
                          </span>
                          <span
                            className="h-4 w-px bg-border/60"
                            aria-hidden="true"
                          />
                          <button
                            type="button"
                            onClick={resetUiScale}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-fg/85 transition-colors hover:bg-accent/15 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            <ArrowCounterClockwise
                              size={13}
                              weight="bold"
                              aria-hidden="true"
                            />
                            Сбросить
                          </button>
                        </div>
                      }
                    />

                    <div className="grid grid-cols-1 gap-4 px-5 py-4 sm:grid-cols-2">
                      {(
                        [
                          { key: "text", label: "Текст и заголовки" },
                          { key: "cards", label: "Карточки и обложки" },
                          { key: "tracks", label: "Списки треков" },
                          { key: "chrome", label: "Плеер и навигация" },
                        ] as const
                      ).map(({ key, label }) => {
                        const customVal = uiScale[key];
                        const effectivePct = Math.round(
                          (customVal ?? uiScale.global) * 100,
                        );
                        const sliderId = `ui-scale-${key}`;
                        return (
                          <div key={key} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <label
                                htmlFor={sliderId}
                                className="font-medium text-fg"
                              >
                                {label}
                              </label>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-mono tabular-nums ${
                                    customVal === null
                                      ? "text-fg/70"
                                      : "font-semibold text-fg"
                                  }`}
                                >
                                  {customVal === null
                                    ? `Авто (${effectivePct}%)`
                                    : `${effectivePct}%`}
                                </span>
                                {customVal !== null && (
                                  <button
                                    type="button"
                                    onClick={() => setUiScale({ [key]: null })}
                                    title="Сбросить в Авто"
                                    aria-label={`Сбросить «${label}» в Авто`}
                                    className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-2 text-fg/75 ring-1 ring-border/50 transition-colors hover:bg-accent/15 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                  >
                                    <ArrowCounterClockwise
                                      size={12}
                                      weight="bold"
                                      aria-hidden="true"
                                    />
                                  </button>
                                )}
                              </div>
                            </div>
                            <input
                              id={sliderId}
                              type="range"
                              min={80}
                              max={125}
                              step={5}
                              value={effectivePct}
                              onChange={(e) =>
                                setUiScale({
                                  [key]: Number(e.target.value) / 100,
                                })
                              }
                              className="genesis-slider w-full"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </SettingsGroup>
                </div>
              )}

              {/* 3.5. OPTIMIZATION */}
              {(activeTab === "all" || activeTab === "optimization") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title="Оптимизация"
                    description="Частота кадров, качество рендера визуальных эффектов и экономия ресурсов устройства"
                  />

                  <SettingsGroup title="Производительность и анимации">
                    <SettingsRow
                      id="setting-opt-fps"
                      highlighted={highlightedId === "setting-opt-fps"}
                      stacked
                      title="Частота кадров анимаций"
                      description="Управляет плавностью полосы прогресса, 3D-фонов, «Волны» и визуализаций"
                      control={
                        <SettingsSegmented
                          ariaLabel="Частота кадров анимаций"
                          columns={2}
                          value={animationFps}
                          onChange={setAnimationFps}
                          options={[
                            { id: "max", label: "Макс." },
                            { id: "60", label: "60 fps" },
                            { id: "30", label: "30 fps" },
                            { id: "15", label: "15 fps" },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-opt-quality"
                      highlighted={highlightedId === "setting-opt-quality"}
                      stacked
                      title="Качество рендера"
                      description="Масштабирует разрешение WebGL-фонов, «Волны» и эффекта полосы плеера"
                      control={
                        <SettingsSegmented
                          ariaLabel="Качество рендера"
                          columns={3}
                          value={renderQuality}
                          onChange={setRenderQuality}
                          options={[
                            { id: "high", label: "Высокое" },
                            { id: "medium", label: "Среднее" },
                            { id: "low", label: "Эконом" },
                          ]}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-opt-reduced-motion"
                      highlighted={
                        highlightedId === "setting-opt-reduced-motion"
                      }
                      title="Уменьшение движения"
                      description="Упрощает переходы интерфейса, отключает бегущие строки и фоновые анимации"
                      control={
                        <SettingsSwitch
                          checked={reducedMotion}
                          label="Уменьшение движения"
                          onChange={setReducedMotion}
                        />
                      }
                    />
                  </SettingsGroup>
                </div>
              )}

              {/* 4. LYRICS */}
              {(activeTab === "all" || activeTab === "lyrics") && (
                <div
                  className={`space-y-6 ${
                    activeTab === "all" ? "border-t border-border/45 pt-10" : ""
                  }`}
                >
                  <SettingsSectionHeader
                    title="Тексты песен"
                    description="Режим синхронизации, глобальный оффсет, порядок источников и исключения для отдельных треков"
                  />

                  <SettingsGroup title="Синхронизация и оффсет">
                    <SettingsRow
                      id="setting-word-sync"
                      highlighted={highlightedId === "setting-word-sync"}
                      title="Предпочитать пословную синхронизацию"
                      description="Если первый источник вернул только построчный текст, искать пословный караоке-текст в следующих источниках"
                      control={
                        <SettingsSwitch
                          checked={preferWordSync}
                          label="Предпочитать пословную синхронизацию"
                          onChange={setPreferWordSync}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-sim-sync"
                      highlighted={highlightedId === "setting-sim-sync"}
                      title="Имитация пословного караоке"
                      description="Если текст пришёл только по строкам, приблизительно рассчитывает скорость слов по их длине. Это имитация — анимация может не совпадать с вокалом."
                      control={
                        <SettingsSwitch
                          checked={simulateWordSync}
                          label="Имитация пословного караоке"
                          onChange={setSimulateWordSync}
                        />
                      }
                    />

                    <SettingsRow
                      id="setting-lyrics-offset"
                      highlighted={highlightedId === "setting-lyrics-offset"}
                      stacked
                      title="Глобальный сдвиг субтитров (оффсет)"
                      description="Сдвигает время текста для всех треков (например, при задержке Bluetooth-наушников). Складывается с индивидуальным оффсетом трека."
                      control={
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec - 0.5)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            -0.5с
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec - 0.1)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            -0.1с
                          </button>
                          <span
                            className={`min-w-[66px] rounded-xl px-3 py-1.5 text-center font-mono text-xs font-bold tabular-nums ${
                              lyricsOffsetSec !== 0
                                ? "bg-accent/20 text-accent"
                                : "bg-bg/55 text-fg ring-1 ring-border/45"
                            }`}
                          >
                            {formatLyricsOffset(lyricsOffsetSec)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec + 0.1)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            +0.1с
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLyricsOffsetSec(lyricsOffsetSec + 0.5)
                            }
                            className="min-h-[34px] rounded-xl bg-bg/55 px-2.5 py-1.5 font-mono text-xs font-semibold text-muted ring-1 ring-border/45 transition-colors hover:bg-fg/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          >
                            +0.5с
                          </button>
                          {lyricsOffsetSec !== 0 && (
                            <button
                              type="button"
                              onClick={() => setLyricsOffsetSec(0)}
                              className="min-h-[34px] rounded-xl bg-surface-2 px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              Сброс
                            </button>
                          )}
                        </div>
                      }
                    />
                  </SettingsGroup>

                  <div id="setting-lyrics-providers" className="scroll-mt-6">
                    <SettingsGroup title="Приоритет источников (сверху вниз)">
                      {lyricsProviders.map((prov, idx) => {
                        const meta = PROVIDER_META[prov.id];
                        return (
                          <div
                            key={prov.id}
                            className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                              highlightedId === "setting-lyrics-providers"
                                ? "bg-accent/[0.08]"
                                : ""
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="w-5 shrink-0 text-center font-mono text-xs font-bold tabular-nums text-subtle">
                                {idx + 1}
                              </span>
                              <div className="flex flex-col gap-1">
                                <button
                                  type="button"
                                  aria-label={`Поднять ${meta.name}`}
                                  disabled={idx === 0}
                                  onClick={() =>
                                    moveLyricsProvider(prov.id, -1)
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-25 sm:h-6 sm:w-6"
                                >
                                  <ArrowUp size={13} weight="bold" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Опустить ${meta.name}`}
                                  disabled={idx === lyricsProviders.length - 1}
                                  onClick={() =>
                                    moveLyricsProvider(prov.id, 1)
                                  }
                                  className="flex h-7 w-7 items-center justify-center rounded text-muted transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-25 sm:h-6 sm:w-6"
                                >
                                  <ArrowDown size={13} weight="bold" />
                                </button>
                              </div>
                              <div className="min-w-0">
                                <div
                                  className={`text-sm font-semibold ${
                                    prov.enabled ? "text-fg" : "text-subtle"
                                  }`}
                                >
                                  {meta.name}
                                </div>
                                <div className="text-xs text-fg/75 [text-wrap:pretty]">
                                  {meta.desc}
                                </div>
                              </div>
                            </div>

                            <SettingsSwitch
                              checked={prov.enabled}
                              label={`Включить ${meta.name}`}
                              onChange={() => toggleLyricsProvider(prov.id)}
                            />
                          </div>
                        );
                      })}
                    </SettingsGroup>
                  </div>

                  <SettingsGroup title="Исключения по трекам">
                    <div
                      id="setting-lyrics-overrides"
                      className={`scroll-mt-6 px-5 py-3.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl ${
                        highlightedId === "setting-lyrics-overrides"
                          ? "bg-accent/[0.08]"
                          : ""
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={trackLyricsOpen}
                        onClick={() => {
                          setTrackLyricsOpen((v) => !v);
                          setConfirmResetAllLyrics(false);
                        }}
                        className="flex w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                          {trackLyricsOpen ? (
                            <CaretDown
                              size={15}
                              weight="bold"
                              className="text-muted"
                            />
                          ) : (
                            <CaretRight
                              size={15}
                              weight="bold"
                              className="text-muted"
                            />
                          )}
                          <span>Индивидуальные настройки субтитров</span>
                        </div>
                        <span className="rounded-full bg-bg/65 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-muted ring-1 ring-border/45">
                          {overriddenTracks.length}
                        </span>
                      </button>

                      {trackLyricsOpen && (
                        <div className="mt-4 space-y-3 border-t border-border/45 pt-4">
                          {overriddenTracks.length === 0 ? (
                            <p className="text-xs text-fg/75 [text-wrap:pretty]">
                              Пока нет треков с изменёнными параметрами
                              субтитров. Их можно настроить в панели текста
                              песни или через меню трека.
                            </p>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                {overriddenTracks.length > 1 ? (
                                  <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl bg-bg/55 px-3 py-1.5 ring-1 ring-border/45 focus-within:ring-accent/60">
                                    <label
                                      htmlFor={lyricsSearchId}
                                      className="sr-only"
                                    >
                                      Поиск по треку или исполнителю
                                    </label>
                                    <MagnifyingGlass
                                      size={14}
                                      className="shrink-0 text-subtle"
                                      aria-hidden="true"
                                    />
                                    <input
                                      id={lyricsSearchId}
                                      type="search"
                                      autoCorrect="off"
                                      spellCheck={false}
                                      value={trackLyricsFilter}
                                      onChange={(e) =>
                                        setTrackLyricsFilter(e.target.value)
                                      }
                                      placeholder="Поиск по треку или исполнителю..."
                                      className="w-full bg-transparent text-xs text-fg placeholder:text-subtle focus:outline-none"
                                    />
                                  </div>
                                ) : (
                                  <div className="text-xs text-muted">
                                    Настроено треков: {overriddenTracks.length}
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!confirmResetAllLyrics) {
                                      setConfirmResetAllLyrics(true);
                                      return;
                                    }
                                    resetAllTrackLyricsOverrides();
                                    setConfirmResetAllLyrics(false);
                                    setTrackLyricsFilter("");
                                  }}
                                  className={`flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                                    confirmResetAllLyrics
                                      ? "bg-danger/20 text-danger"
                                      : "bg-bg/55 text-muted ring-1 ring-border/45 hover:bg-danger/15 hover:text-danger"
                                  }`}
                                >
                                  <Trash size={14} weight="bold" />
                                  {confirmResetAllLyrics
                                    ? "Подтвердить сброс всех"
                                    : "Сбросить все"}
                                </button>
                              </div>

                              {filteredOverriddenTracks.length === 0 ? (
                                <div className="py-3 text-center text-xs text-muted">
                                  Ничего не найдено по запросу «
                                  {trackLyricsFilter}»
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  {filteredOverriddenTracks.map((item) => {
                                    const trackMeta = {
                                      id: item.trackId,
                                      title: item.title,
                                      artist: item.artist,
                                      coverUrl: item.coverUrl ?? null,
                                    };
                                    return (
                                      <div
                                        key={item.trackId}
                                        className="space-y-3 rounded-xl bg-bg/50 p-3.5 ring-1 ring-border/45"
                                      >
                                        <div className="flex items-center justify-between gap-3">
                                          <div className="flex min-w-0 items-center gap-3">
                                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                                              {item.coverUrl ? (
                                                <img
                                                  src={item.coverUrl}
                                                  alt={item.title}
                                                  className="h-full w-full object-cover"
                                                  loading="lazy"
                                                />
                                              ) : (
                                                <div className="flex h-full w-full items-center justify-center text-subtle">
                                                  <Disc
                                                    size={18}
                                                    weight="duotone"
                                                  />
                                                </div>
                                              )}
                                            </div>
                                            <div className="min-w-0">
                                              <div className="truncate text-sm font-semibold text-fg">
                                                {item.title}
                                              </div>
                                              <div className="truncate text-xs text-muted">
                                                {item.artist ||
                                                  "Неизвестный исполнитель"}
                                              </div>
                                            </div>
                                          </div>

                                          <button
                                            type="button"
                                            title="Сбросить настройки для трека"
                                            onClick={() =>
                                              resetTrackLyricsOverride(
                                                item.trackId,
                                              )
                                            }
                                            className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:bg-danger/15 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                          >
                                            <ArrowCounterClockwise
                                              size={13}
                                              weight="bold"
                                            />
                                            Сбросить
                                          </button>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2.5">
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="mr-1 text-xs text-muted">
                                              Сдвиг:
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec - 0.5,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              -0.5
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec - 0.1,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              -0.1
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  { offsetSec: 0 },
                                                )
                                              }
                                              title="Сбросить сдвиг трека в 0"
                                              className={`min-w-[54px] rounded-lg px-2 py-1 font-mono text-xs font-bold tabular-nums transition-colors ${
                                                item.offsetSec !== 0
                                                  ? "bg-accent/20 text-accent"
                                                  : "bg-surface-2/60 text-fg/80 hover:bg-hover"
                                              }`}
                                            >
                                              {formatLyricsOffset(
                                                item.offsetSec,
                                              )}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec + 0.1,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              +0.1
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  {
                                                    offsetSec:
                                                      item.offsetSec + 0.5,
                                                  },
                                                )
                                              }
                                              className="rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                                            >
                                              +0.5
                                            </button>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-1">
                                            {TRACK_SYNC_MODE_LABELS.map(
                                              (opt) => (
                                                <button
                                                  key={opt.id}
                                                  type="button"
                                                  onClick={() =>
                                                    setTrackLyricsOverride(
                                                      trackMeta,
                                                      { syncMode: opt.id },
                                                    )
                                                  }
                                                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                                                    item.syncMode === opt.id
                                                      ? "bg-accent/20 text-accent"
                                                      : "bg-surface-2 text-muted hover:bg-hover hover:text-fg"
                                                  }`}
                                                >
                                                  {opt.label}
                                                </button>
                                              ),
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="text-xs text-muted">
                                            Источник:
                                          </span>
                                          {TRACK_PROVIDER_OPTIONS.map((opt) => (
                                            <button
                                              key={opt.id ?? "auto"}
                                              type="button"
                                              onClick={() =>
                                                setTrackLyricsOverride(
                                                  trackMeta,
                                                  { providerId: opt.id },
                                                )
                                              }
                                              className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                                                item.providerId === opt.id
                                                  ? "bg-accent/20 text-accent"
                                                  : "bg-surface-2 text-muted hover:bg-hover hover:text-fg"
                                              }`}
                                            >
                                              {opt.label}
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </SettingsGroup>
                </div>
              )}

              {/* 5. HOTKEYS (Desktop only) */}
              {(activeTab === "all" || activeTab === "hotkeys") &&
                !isMobile && (
                  <div
                    className={
                      activeTab === "all"
                        ? "border-t border-border/45 pt-10"
                        : ""
                    }
                  >
                    <GlobalHotkeysSection />
                  </div>
                )}

              {/* 6. SYSTEM (Desktop only) */}
              {(activeTab === "all" || activeTab === "system") &&
                !isMobile && (
                  <div
                    className={
                      activeTab === "all"
                        ? "border-t border-border/45 pt-10"
                        : ""
                    }
                  >
                    <DesktopSystemSettings highlightedId={highlightedId} />
                  </div>
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
