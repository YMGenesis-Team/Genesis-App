import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Heart,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  ThumbsDown,
  Waveform,
} from "@phosphor-icons/react";
import {
  canPinAndroidWidgets,
  requestPinWidget,
  type AndroidWidgetKind,
} from "../../../utils/androidWidgets";
import { triggerHaptic } from "../../../utils/haptics";
import { SettingsSectionHeader } from "../SettingsPrimitives";

interface WidgetCardSpec {
  kind: AndroidWidgetKind;
  size: string;
  titleKey: string;
  titleFallback: string;
  descKey: string;
  descFallback: string;
}

const WIDGET_CARDS: WidgetCardSpec[] = [
  {
    kind: "player_compact",
    size: "4×1",
    titleKey: "widgets.player_compact_title",
    titleFallback: "Компактный плеер",
    descKey: "widgets.player_compact_desc",
    descFallback: "Крупные кнопки, прозрачность фона и возможность скрыть элементы управления.",
  },
  {
    kind: "player_large",
    size: "4×2",
    titleKey: "widgets.player_large_title",
    titleFallback: "Расширенный плеер",
    descKey: "widgets.player_large_desc",
    descFallback: "Крупная обложка, большие кнопки управления, настройка прозрачности и лайков.",
  },
  {
    kind: "my_wave",
    size: "1×1 – 4×4",
    titleKey: "widgets.my_wave_title",
    titleFallback: "Моя волна",
    descKey: "widgets.my_wave_desc",
    descFallback: "Скейлится от 1×1 (чистая иконка) до 2×2+ с названием и статусом волны.",
  },
  {
    kind: "stats",
    size: "1×2 – 4×2",
    titleKey: "widgets.stats_title",
    titleFallback: "Мини-статистика",
    descKey: "widgets.stats_desc",
    descFallback: "Поддержка размера 1×2, выбор периода и нужных метрик (время, треки, топы, серия).",
  },
  {
    kind: "pinned_item",
    size: "1×1 – 4×4",
    titleKey: "widgets.pinned_title",
    titleFallback: "Трек / Альбом / Исполнитель",
    descKey: "widgets.pinned_desc",
    descFallback: "Обложка на весь виджет, запуск в один тап, текст поверх обложки по желанию.",
  },
];

function WidgetMiniPreview({ kind }: { kind: AndroidWidgetKind }) {
  if (kind === "player_compact") {
    return (
      <div className="flex w-full items-center gap-2.5 rounded-2xl bg-gradient-to-br from-[#3a2548] to-[#131118] px-2.5 py-2 ring-1 ring-white/15">
        <div className="h-10 w-10 shrink-0 rounded-xl bg-gradient-to-br from-[#7b5cff] via-[#c44598] to-[#ff9e3d]" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[11px] font-bold text-white">Midnight Drive</div>
          <div className="truncate text-[9px] text-white/70">Genesis Mix</div>
        </div>
        <div className="flex items-center gap-1.5 text-white/85">
          <Heart size={13} weight="fill" className="text-accent" />
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-fg">
            <Play size={12} weight="fill" />
          </div>
          <SkipForward size={14} weight="fill" />
        </div>
      </div>
    );
  }

  if (kind === "player_large") {
    return (
      <div className="w-full rounded-2xl bg-gradient-to-br from-[#3a2548] to-[#131118] p-3 ring-1 ring-white/15">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 shrink-0 rounded-xl bg-gradient-to-br from-[#7b5cff] via-[#c44598] to-[#ff9e3d]" />
          <div className="min-w-0 flex-1">
            <div className="text-[8px] font-bold uppercase tracking-wider text-white/60">Genesis</div>
            <div className="truncate text-xs font-bold text-white">Midnight Drive</div>
            <div className="truncate text-[10px] text-white/70">Genesis Mix</div>
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-around text-white/85">
          <ThumbsDown size={13} />
          <SkipBack size={15} weight="fill" />
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg">
            <Play size={14} weight="fill" />
          </div>
          <SkipForward size={15} weight="fill" />
          <Heart size={13} weight="fill" className="text-accent" />
        </div>
      </div>
    );
  }

  if (kind === "my_wave") {
    return (
      <div className="flex w-full items-center justify-center gap-3 py-1">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#232232] to-[#101016] ring-1 ring-white/15">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg">
            <Waveform size={16} weight="bold" />
          </div>
        </div>
        <div className="flex h-20 w-20 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#232232] to-[#101016] ring-1 ring-white/15">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg">
            <Waveform size={16} weight="bold" />
          </div>
          <span className="mt-1.5 text-[9px] font-bold text-white">Моя волна</span>
        </div>
      </div>
    );
  }

  if (kind === "stats") {
    return (
      <div className="flex w-full items-center gap-2.5">
        <div className="flex h-20 w-16 shrink-0 flex-col justify-center rounded-2xl bg-gradient-to-br from-[#232232] to-[#101016] px-2 ring-1 ring-white/15">
          <span className="text-[7px] font-bold uppercase text-accent">7д</span>
          <span className="text-xs font-bold leading-tight text-white">14ч</span>
          <span className="text-[8px] text-white/70">218 тр.</span>
          <span className="text-[8px] font-semibold text-accent">7 дн.</span>
        </div>
        <div className="flex h-20 flex-1 items-center justify-between rounded-2xl bg-gradient-to-br from-[#232232] to-[#101016] px-3 ring-1 ring-white/15">
          <div>
            <div className="text-base font-bold leading-tight text-white">14ч 20м</div>
            <div className="text-[9px] text-white/70">218 треков</div>
          </div>
          <div className="text-right">
            <div className="text-[7px] uppercase text-white/50">Топ-артист</div>
            <div className="text-[10px] font-bold text-white">Daft Punk</div>
            <div className="mt-0.5 text-[8px] font-semibold text-accent">7 дней серия</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full items-center justify-center gap-3 py-1">
      <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#7b5cff] via-[#c44598] to-[#ff9e3d] ring-1 ring-white/20" />
      <div className="relative h-20 w-20 overflow-hidden rounded-2xl bg-gradient-to-br from-[#7b5cff] via-[#c44598] to-[#ff9e3d] ring-1 ring-white/20">
        <div className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-fg">
          <Play size={9} weight="fill" />
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-4">
          <div className="text-[7px] font-bold uppercase text-white/70">Альбом</div>
          <div className="truncate text-[9px] font-bold text-white">Random Access</div>
        </div>
      </div>
    </div>
  );
}

export function WidgetsSection() {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<string | null>(null);
  const canPin = canPinAndroidWidgets();

  const handleAdd = (kind: AndroidWidgetKind) => {
    triggerHaptic("light");
    const ok = requestPinWidget(kind);
    if (ok) {
      setNotice(
        t("widgets.pin_requested", {
          defaultValue: "Подтвердите добавление виджета на рабочем столе.",
        }),
      );
    } else {
      setNotice(
        t("widgets.pin_manual_hint", {
          defaultValue:
            "Ваш лаунчер не поддерживает быстрое добавление. Удерживайте палец на рабочем столе → «Виджеты» → Genesis.",
        }),
      );
    }
  };

  return (
    <div className="space-y-4">
      <SettingsSectionHeader
        title={t("widgets.section_title", { defaultValue: "Виджеты на рабочий стол" })}
        description={t("widgets.section_desc", {
          defaultValue:
            "Все виджеты поддерживают настройку фона, прозрачности и размеров. Удерживайте виджет на рабочем столе, чтобы открыть его настройки.",
        })}
      />

      {notice && (
        <div className="rounded-2xl bg-accent/12 px-4 py-3 text-xs leading-relaxed text-fg ring-1 ring-accent/25">
          {notice}
        </div>
      )}

      <div className="space-y-3">
        {WIDGET_CARDS.map(({ kind, size, titleKey, titleFallback, descKey, descFallback }) => (
          <div
            key={kind}
            className="overflow-hidden rounded-2xl bg-surface/80 ring-1 ring-border/60"
          >
            <div className="bg-gradient-to-br from-[#232b44] via-[#2c223f] to-[#1a2232] p-3.5">
              <WidgetMiniPreview kind={kind} />
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-fg">
                    {t(titleKey, { defaultValue: titleFallback })}
                  </span>
                  <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold text-muted">
                    {size}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-snug text-muted">
                  {t(descKey, { defaultValue: descFallback })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleAdd(kind)}
                disabled={!canPin}
                className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-3.5 py-2 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                <Plus size={13} weight="bold" />
                {t("widgets.add_button", { defaultValue: "Добавить" })}
              </button>
            </div>
          </div>
        ))}
      </div>

      {!canPin && (
        <p className="px-1 text-xs text-muted">
          {t("widgets.pin_manual_hint", {
            defaultValue:
              "Ваш лаунчер не поддерживает быстрое добавление. Удерживайте палец на рабочем столе → «Виджеты» → Genesis.",
          })}
        </p>
      )}
    </div>
  );
}
