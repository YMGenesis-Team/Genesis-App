import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ChartBar,
  MusicNotes,
  PlayCircle,
  Plus,
  PushPin,
  Waveform,
} from "@phosphor-icons/react";
import {
  canPinAndroidWidgets,
  requestPinWidget,
  type AndroidWidgetKind,
} from "../../../utils/androidWidgets";
import { triggerHaptic } from "../../../utils/haptics";
import { SettingsGroup, SettingsSectionHeader } from "../SettingsPrimitives";

interface WidgetCardSpec {
  kind: AndroidWidgetKind;
  size: string;
  titleKey: string;
  titleFallback: string;
  descKey: string;
  descFallback: string;
  Icon: typeof PlayCircle;
}

const WIDGET_CARDS: WidgetCardSpec[] = [
  {
    kind: "player_compact",
    size: "4×1",
    titleKey: "widgets.player_compact_title",
    titleFallback: "Компактный плеер",
    descKey: "widgets.player_compact_desc",
    descFallback: "Обложка, название трека, Play/Pause, Next и лайк.",
    Icon: PlayCircle,
  },
  {
    kind: "player_large",
    size: "4×2",
    titleKey: "widgets.player_large_title",
    titleFallback: "Расширенный плеер",
    descKey: "widgets.player_large_desc",
    descFallback: "Крупная обложка, метаданные и полное управление треком.",
    Icon: MusicNotes,
  },
  {
    kind: "my_wave",
    size: "2×2",
    titleKey: "widgets.my_wave_title",
    titleFallback: "Моя волна",
    descKey: "widgets.my_wave_desc",
    descFallback: "Минималистичная кнопка запуска волны и текущий статус.",
    Icon: Waveform,
  },
  {
    kind: "stats",
    size: "4×2",
    titleKey: "widgets.stats_title",
    titleFallback: "Мини-статистика",
    descKey: "widgets.stats_desc",
    descFallback: "Время прослушивания, число треков и топ-артист/трек. Период выбирается в настройках виджета.",
    Icon: ChartBar,
  },
  {
    kind: "pinned_item",
    size: "2×2",
    titleKey: "widgets.pinned_title",
    titleFallback: "Трек / Альбом / Исполнитель",
    descKey: "widgets.pinned_desc",
    descFallback: "Быстрый запуск в один тап. Также можно закрепить любой трек, альбом или артиста из его меню.",
    Icon: PushPin,
  },
];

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
            "Добавляйте виджеты плеера, Моей волны, статистики и любимых треков прямо на главный экран телефона.",
        })}
      />

      {notice && (
        <div className="rounded-2xl bg-accent/12 px-4 py-3 text-xs leading-relaxed text-fg ring-1 ring-accent/25">
          {notice}
        </div>
      )}

      <SettingsGroup>
        <div className="divide-y divide-border/50">
          {WIDGET_CARDS.map(({ kind, size, titleKey, titleFallback, descKey, descFallback, Icon }) => (
            <div
              key={kind}
              className="flex items-center gap-3.5 px-4 py-3.5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                <Icon size={20} weight="duotone" />
              </div>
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
                className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                <Plus size={13} weight="bold" />
                {t("widgets.add_button", { defaultValue: "Добавить" })}
              </button>
            </div>
          ))}
        </div>
      </SettingsGroup>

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
