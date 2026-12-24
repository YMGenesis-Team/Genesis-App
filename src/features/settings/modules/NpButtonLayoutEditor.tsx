import { useMemo, useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  CornersOut,
  DotsSixVertical,
  DotsThree,
  EyeSlash,
  GearSix,
  Heart,
  HeartBreak,
  LockSimple,
  Pause,
  PuzzlePiece,
  Queue,
  Quotes,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  Translate,
} from "../../../icons";
import { LyricsIcon } from "../../../components/GenesisIcons";
import {
  useAppStore,
  type NowPlayingButtonId,
  type NowPlayingButtonLayout,
  type NowPlayingButtonZone,
} from "../../../store/appStore";

interface ButtonMeta {
  label: string;
  note?: string;
  lockedVisible?: boolean;
  Icon: ComponentType<{ size?: number; weight?: "regular" | "fill" | "duotone" | "bold"; className?: string }>;
}

const ZONE_ORDER: NowPlayingButtonZone[] = ["top", "primary", "capsule", "hidden"];

export function NpButtonLayoutEditor({
  inModal = false,
}: {
  inModal?: boolean;
}) {
  const { t } = useTranslation();
  const { npButtonLayout, setNpButtonLayout, resetNpButtonLayout } = useAppStore(
    useShallow((s) => ({
      npButtonLayout: s.npButtonLayout,
      setNpButtonLayout: s.setNpButtonLayout,
      resetNpButtonLayout: s.resetNpButtonLayout,
    })),
  );

  const [dragState, setDragState] = useState<{
    id: NowPlayingButtonId;
    fromZone: NowPlayingButtonZone;
  } | null>(null);
  const [dropZoneHover, setDropZoneHover] = useState<NowPlayingButtonZone | null>(null);

  const BUTTON_META = useMemo<Record<NowPlayingButtonId, ButtonMeta>>(
    () => ({
      dislike: {
        label: t("player.ne_nravitsya", { defaultValue: "Не нравится" }),
        Icon: HeartBreak,
      },
      prev: {
        label: t("player.predydushchiy_trek", { defaultValue: "Предыдущий трек" }),
        Icon: SkipBack,
      },
      play: {
        label: t("player.vosproizvesti_pauza", { defaultValue: "Пауза / Воспроизведение" }),
        note: t("settings.obyazatelnaya_knopka", { defaultValue: "Нельзя скрыть" }),
        lockedVisible: true,
        Icon: Pause,
      },
      next: {
        label: t("player.sleduyushchiy_trek", { defaultValue: "Следующий трек" }),
        Icon: SkipForward,
      },
      like: {
        label: t("player.mne_nravitsya", { defaultValue: "Нравится" }),
        Icon: Heart,
      },
      shuffle: {
        label: t("player.peremeshat", { defaultValue: "Перемешать" }),
        Icon: Shuffle,
      },
      lyrics: {
        label: t("player.tekst_pesni", { defaultValue: "Текст песни" }),
        Icon: LyricsIcon,
      },
      queue: {
        label: t("player.ochered", { defaultValue: "Очередь" }),
        Icon: Queue,
      },
      addons: {
        label: t("addons.widgets", { defaultValue: "Виджеты аддонов" }),
        note: t("settings.tolko_pri_nalichii", { defaultValue: "Если есть виджеты" }),
        Icon: PuzzlePiece,
      },
      repeat: {
        label: t("player.povtor", { defaultValue: "Повтор" }),
        Icon: Repeat,
      },
      volume: {
        label: t("settings.gromkost", { defaultValue: "Громкость" }),
        note: t("settings.tolko_desktop", { defaultValue: "Только десктоп" }),
        Icon: SpeakerHigh,
      },
      devices: {
        label: t("player.ustroystva_ynison", { defaultValue: "Устройства" }),
        Icon: SpeakerHigh,
      },
      translate: {
        label: t("lyrics.perevod", { defaultValue: "Перевод текста" }),
        note: t("settings.tolko_v_tekste", { defaultValue: "Когда открыт текст" }),
        Icon: Translate,
      },
      quote: {
        label: t("lyrics.tsitata", { defaultValue: "Цитата из текста" }),
        note: t("settings.tolko_v_tekste", { defaultValue: "Когда открыт текст" }),
        Icon: Quotes,
      },
      focus: {
        label: t("player.vkhod_v_fokus", { defaultValue: "Режим фокуса" }),
        Icon: CornersOut,
      },
      menu: {
        label: t("player.deystviya_s_trekom", { defaultValue: "Меню (3 точки)" }),
        Icon: DotsThree,
      },
      settings: {
        label: t("settings.nastroit_seychas_igraet", { defaultValue: "Настроить «Сейчас играет»" }),
        Icon: GearSix,
      },
    }),
    [t],
  );

  const ZONE_META = useMemo<
    Record<NowPlayingButtonZone, { title: string; description: string }>
  >(
    () => ({
      top: {
        title: t("settings.np_zone_top", { defaultValue: "Верхняя панель" }),
        description: t("settings.np_zone_top_desc", {
          defaultValue: "Правый верхний угол экрана «Сейчас играет»",
        }),
      },
      primary: {
        title: t("settings.np_zone_primary", { defaultValue: "Основной ряд (или обложка)" }),
        description: t("settings.np_zone_primary_desc", {
          defaultValue: "Главные кнопки управления. В Стандартном виде могут переноситься на обложку",
        }),
      },
      capsule: {
        title: t("settings.np_zone_capsule", { defaultValue: "Нижняя капсула" }),
        description: t("settings.np_zone_capsule_desc", {
          defaultValue: "Вторая строка дополнительных кнопок",
        }),
      },
      hidden: {
        title: t("settings.np_zone_hidden", { defaultValue: "Скрыто" }),
        description: t("settings.np_zone_hidden_desc", {
          defaultValue: "Не отображаются в «Сейчас играет»",
        }),
      },
    }),
    [t],
  );

  function cloneLayout(layout: NowPlayingButtonLayout): NowPlayingButtonLayout {
    return {
      top: [...layout.top],
      primary: [...layout.primary],
      capsule: [...layout.capsule],
      hidden: [...layout.hidden],
    };
  }

  function moveButton(
    id: NowPlayingButtonId,
    toZone: NowPlayingButtonZone,
    targetIndex?: number,
  ) {
    if (id === "play" && toZone === "hidden") return;
    const next = cloneLayout(npButtonLayout);
    let fromZone: NowPlayingButtonZone | null = null;
    let fromIdx = -1;
    for (const z of ZONE_ORDER) {
      const idx = next[z].indexOf(id);
      if (idx !== -1) {
        fromZone = z;
        fromIdx = idx;
        break;
      }
    }
    if (fromZone === null || fromIdx === -1) return;
    next[fromZone].splice(fromIdx, 1);
    const dest = next[toZone];
    if (targetIndex === undefined) {
      dest.push(id);
    } else {
      let adjusted = targetIndex;
      if (fromZone === toZone && fromIdx < targetIndex) {
        adjusted = Math.max(0, targetIndex - 1);
      }
      adjusted = Math.max(0, Math.min(dest.length, adjusted));
      dest.splice(adjusted, 0, id);
    }
    setNpButtonLayout(next);
  }

  function reorderInZone(zone: NowPlayingButtonZone, idx: number, delta: number) {
    const nextIdx = idx + delta;
    const arr = npButtonLayout[zone];
    if (nextIdx < 0 || nextIdx >= arr.length) return;
    const next = cloneLayout(npButtonLayout);
    const [item] = next[zone].splice(idx, 1);
    next[zone].splice(nextIdx, 0, item);
    setNpButtonLayout(next);
  }

  return (
    <div id={inModal ? undefined : "setting-np-button-layout"} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs leading-relaxed text-fg/68 [text-wrap:pretty]">
          {t("settings.np_buttons_constructor_hint", {
            defaultValue:
              "Перетаскивайте кнопки между зонами или используйте стрелки и список для перемещения.",
          })}
        </p>
        <button
          type="button"
          onClick={resetNpButtonLayout}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg/85 ring-1 ring-border/50 transition-colors hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ArrowCounterClockwise size={13} weight="bold" aria-hidden="true" />
          <span>{t("settings.sbrosit_po_umolchaniyu", { defaultValue: "Сбросить" })}</span>
        </button>
      </div>

      <div className="space-y-4">
        {ZONE_ORDER.map((zone) => {
          const items = npButtonLayout[zone];
          const meta = ZONE_META[zone];
          const isHover = dropZoneHover === zone;

          return (
            <div
              key={zone}
              onDragOver={(e) => {
                if (!dragState) return;
                if (dragState.id === "play" && zone === "hidden") return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dropZoneHover !== zone) setDropZoneHover(zone);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                if (dropZoneHover === zone) setDropZoneHover(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDropZoneHover(null);
                if (!dragState) return;
                moveButton(dragState.id, zone);
                setDragState(null);
              }}
              className={`rounded-2xl bg-surface/55 p-3 ring-1 transition-colors sm:p-3.5 ${
                isHover
                  ? "bg-accent/[0.08] ring-accent/60"
                  : "ring-border/45"
              }`}
            >
              <div className="mb-2.5 flex items-baseline justify-between gap-2 px-1">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-fg/80">
                    {meta.title}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-fg/55">{meta.description}</p>
                </div>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-fg/55">
                  {items.length}
                </span>
              </div>

              {items.length === 0 ? (
                <div className="flex min-h-[44px] items-center justify-center rounded-xl border border-dashed border-border/55 px-3 py-2 text-xs text-fg/45">
                  {t("settings.np_zone_empty", { defaultValue: "Перетащите кнопку сюда" })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {items.map((id, idx) => {
                    const btn = BUTTON_META[id];
                    const Icon = btn.Icon;
                    const isDragging = dragState?.id === id;

                    return (
                      <div
                        key={id}
                        draggable
                        onDragStart={(e) => {
                          setDragState({ id, fromZone: zone });
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", id);
                        }}
                        onDragEnd={() => {
                          setDragState(null);
                          setDropZoneHover(null);
                        }}
                        onDragOver={(e) => {
                          if (!dragState || dragState.id === id) return;
                          if (dragState.id === "play" && zone === "hidden") return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (dropZoneHover !== zone) setDropZoneHover(zone);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDropZoneHover(null);
                          if (!dragState || dragState.id === id) return;
                          moveButton(dragState.id, zone, idx);
                          setDragState(null);
                        }}
                        className={`flex items-center gap-2 rounded-xl bg-bg/55 px-2.5 py-2 ring-1 ring-border/40 transition-all ${
                          isDragging ? "opacity-40" : "hover:bg-surface-2/80"
                        }`}
                      >
                        <span
                          className="flex h-6 w-5 shrink-0 cursor-grab items-center justify-center text-fg/40 active:cursor-grabbing"
                          aria-hidden="true"
                        >
                          <DotsSixVertical size={15} weight="bold" />
                        </span>

                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg/85">
                          <Icon size={15} weight="regular" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-fg">
                              {btn.label}
                            </span>
                            {btn.lockedVisible && (
                              <LockSimple
                                size={12}
                                weight="fill"
                                className="shrink-0 text-accent/80"
                              />
                            )}
                          </div>
                          {btn.note && (
                            <div className="truncate text-[10px] text-fg/55">
                              {btn.note}
                            </div>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            aria-label={t("settings.podnyat_arg0", { arg0: btn.label })}
                            onClick={() => reorderInZone(zone, idx, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-fg/65 transition-colors hover:bg-hover hover:text-fg disabled:opacity-25"
                          >
                            <ArrowUp size={13} weight="bold" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === items.length - 1}
                            aria-label={t("settings.opustit_arg0", { arg0: btn.label })}
                            onClick={() => reorderInZone(zone, idx, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-fg/65 transition-colors hover:bg-hover hover:text-fg disabled:opacity-25"
                          >
                            <ArrowDown size={13} weight="bold" />
                          </button>
                          <select
                            aria-label={t("settings.peremestit_v_zonu", {
                              defaultValue: "Переместить кнопку",
                            })}
                            value={zone}
                            onChange={(e) =>
                              moveButton(id, e.target.value as NowPlayingButtonZone)
                            }
                            className="h-7 rounded-lg bg-surface-2 px-1.5 text-[11px] font-medium text-fg/85 ring-1 ring-border/45 focus-visible:outline-2 focus-visible:outline-accent"
                          >
                            <option value="top">
                              {t("settings.np_zone_top_short", { defaultValue: "Верх" })}
                            </option>
                            <option value="primary">
                              {t("settings.np_zone_primary_short", { defaultValue: "Основной" })}
                            </option>
                            <option value="capsule">
                              {t("settings.np_zone_capsule_short", { defaultValue: "Капсула" })}
                            </option>
                            {!btn.lockedVisible && (
                              <option value="hidden">
                                {t("settings.np_zone_hidden_short", { defaultValue: "Скрыто" })}
                              </option>
                            )}
                          </select>
                          {zone !== "hidden" && !btn.lockedVisible && (
                            <button
                              type="button"
                              title={t("settings.skryt_knopku", { defaultValue: "Скрыть" })}
                              aria-label={t("settings.skryt_knopku", { defaultValue: "Скрыть" })}
                              onClick={() => moveButton(id, "hidden")}
                              className="hidden h-7 w-7 items-center justify-center rounded-lg text-fg/55 transition-colors hover:bg-hover hover:text-danger sm:flex"
                            >
                              <EyeSlash size={14} weight="regular" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
