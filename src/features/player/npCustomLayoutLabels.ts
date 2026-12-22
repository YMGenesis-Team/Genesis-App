import type {
  AnchorPoint,
  BuiltinNpTemplateId,
  NpButtonLayerId,
  NpFocusBehavior,
  NpLayerBackdrop,
  NpLayerKind,
  NpLayoutLayer,
  NpVisibilityCondition,
} from "./npCustomLayout";

export const NP_BLOCK_LABELS: Record<Exclude<NpLayerKind, "button">, string> = {
  cover: "Обложка",
  title: "Название трека",
  artist: "Исполнитель",
  meta: "Метаданные (название + артист)",
  timeline: "Прогрессбар / таймлайн",
  primary_controls: "Основной транспорт",
  capsule_controls: "Капсула доп. кнопок",
  top_actions: "Верхние действия",
  lyrics_panel: "Панель текста песен",
  queue_panel: "Панель очереди",
  collapse_btn: "Кнопка «Свернуть»",
  source_badge: "Бейдж источника",
};

export const NP_BUTTON_LABELS: Record<NpButtonLayerId, string> = {
  dislike: "Дизлайк",
  prev: "Предыдущий",
  play: "Пауза / Плей",
  next: "Следующий",
  like: "Нравится",
  shuffle: "Перемешать",
  repeat: "Повтор",
  lyrics: "Текст песни",
  queue: "Очередь",
  volume: "Громкость",
  devices: "Устройства",
  translate: "Перевод текста",
  quote: "Цитата",
  focus: "Режим фокуса",
  menu: "Меню трека (•••)",
  settings: "Настройки",
  addons: "Виджеты аддонов",
};

export const ANCHOR_POINT_LABELS: Record<AnchorPoint, string> = {
  "top-left": "Верх-лево",
  "top-center": "Верх-центр",
  "top-right": "Верх-право",
  "center-left": "Центр-лево",
  center: "Центр",
  "center-right": "Центр-право",
  "bottom-left": "Низ-лево",
  "bottom-center": "Низ-центр",
  "bottom-right": "Низ-право",
};

export const VISIBILITY_LABELS: Record<NpVisibilityCondition, string> = {
  always: "Всегда",
  with_lyrics: "Только с текстом",
  without_lyrics: "Только без текста",
  with_queue: "Только с очередью",
};

export const FOCUS_BEHAVIOR_LABELS: Record<NpFocusBehavior, string> = {
  hide: "Скрывать в фокусе",
  keep: "Оставлять на месте",
  custom: "Своя позиция и масштаб",
};

export const BACKDROP_LABELS: Record<NpLayerBackdrop, string> = {
  none: "Нет",
  glass: "Стекло (размытие)",
  solid: "Плотная подложка",
};

export const BUILTIN_TEMPLATE_META: Array<{
  id: BuiltinNpTemplateId;
  name: string;
  description: string;
}> = [
  {
    id: "standard",
    name: "Стандартный",
    description: "Классическая компоновка по центру с панелями справа",
  },
  {
    id: "modern",
    name: "Модерн",
    description: "Компактная обложка снизу-слева и крупный текст по центру",
  },
  {
    id: "minimal",
    name: "Минимализм",
    description: "Большая обложка с плавающими кнопками поверх",
  },
  {
    id: "cinema",
    name: "Кинотеатр",
    description: "Широкоформатный вид с акцентом на текст и фокус",
  },
];

export function getLayerDisplayName(layer: NpLayoutLayer): string {
  if (layer.label && layer.label.trim()) return layer.label;
  if (layer.kind === "button") {
    const btnLabel = layer.buttonId ? NP_BUTTON_LABELS[layer.buttonId] : "Кнопка";
    return `Кнопка: ${btnLabel}`;
  }
  return NP_BLOCK_LABELS[layer.kind];
}
