import { useEffect, useState } from "react";
import {
  ArrowCounterClockwise,
  Check,
  ClockCounterClockwise,
  Compass,
  Globe,
  Heartbeat,
  PushPin,
  Sparkle,
  X,
} from "@phosphor-icons/react";
import type { WaveSettingsInput } from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import {
  DEFAULT_WAVE_HISTORY_WINDOW,
  MAX_WAVE_HISTORY_WINDOW,
  MIN_WAVE_HISTORY_WINDOW,
} from "../../store/waveHelpers";

const LANGUAGES = [
  { id: null, label: "Любой" },
  { id: "russian", label: "Русский" },
  { id: "not-russian", label: "Иностранный" },
  { id: "without-words", label: "Без слов" },
] as const;

const MOODS = [
  { id: null, label: "Любое" },
  { id: "active", label: "Бодрое" },
  { id: "fun", label: "Весёлое" },
  { id: "calm", label: "Спокойное" },
  { id: "sad", label: "Грустное" },
] as const;

const CHARACTERS = [
  { id: null, label: "Обычная" },
  { id: "favorite", label: "Любимое" },
  { id: "discover", label: "Незнакомое" },
  { id: "popular", label: "Популярное" },
] as const;

const ACTIVITIES = [
  { id: null, label: "Без занятия" },
  { id: "wake-up", label: "Проснуться" },
  { id: "road", label: "В дороге" },
  { id: "work", label: "Работа" },
  { id: "workout", label: "Тренировка" },
  { id: "sleep", label: "Перед сном" },
] as const;

export function WaveSettingsModal() {
  const {
    waveSettingsOpen,
    waveSettings,
    waveStationId,
    waveStationLabel,
    waveHistoryWindow,
    waveNoRepeat,
    pinnedItems,
    setWaveSettingsOpen,
    applyWaveSettings,
    setWaveHistoryWindow,
    setWaveNoRepeat,
    togglePinItem,
  } = useAppStore();

  const [draft, setDraft] = useState<WaveSettingsInput>(waveSettings);
  const [draftHistoryWindow, setDraftHistoryWindow] =
    useState<number>(waveHistoryWindow);
  const [draftNoRepeat, setDraftNoRepeat] = useState<boolean>(waveNoRepeat);
  const [pinPromptOpen, setPinPromptOpen] = useState(false);
  const [pinTitle, setPinTitle] = useState("");
  const [pinSavedNotice, setPinSavedNotice] = useState(false);

  const isCustomStation = Boolean(
    waveStationId &&
      waveStationId !== "user:onyourwave" &&
      !waveStationId.startsWith("activity:"),
  );
  const effectiveStationId = isCustomStation
    ? waveStationId
    : draft.activity
      ? `activity:${draft.activity}`
      : "user:onyourwave";
  const filterKey = [
    draft.activity ?? "none",
    draft.moodEnergy ?? "none",
    draft.diversity ?? "none",
    draft.language ?? "none",
  ].join(":");
  const wavePinId = `wave:${effectiveStationId}:${filterKey}`;
  const isAlreadyPinned = pinnedItems.some((p) => p.id === wavePinId);

  function buildDefaultWavePinTitle(): string {
    const labelMap: Record<string, string> = {};
    for (const item of [...ACTIVITIES, ...MOODS, ...CHARACTERS, ...LANGUAGES]) {
      if (item.id) labelMap[item.id] = item.label;
    }
    const chosen = [
      draft.activity ? labelMap[draft.activity] : null,
      draft.moodEnergy ? labelMap[draft.moodEnergy] : null,
      draft.diversity ? labelMap[draft.diversity] : null,
      draft.language ? labelMap[draft.language] : null,
    ].filter(Boolean) as string[];
    const prefix = isCustomStation && waveStationLabel ? waveStationLabel : "Волна";
    if (chosen.length === 0) return prefix;
    return `${prefix} · ${chosen.slice(0, 3).join(" · ")}`;
  }

  useEffect(() => {
    if (waveSettingsOpen) {
      setDraft(waveSettings);
      setDraftHistoryWindow(waveHistoryWindow);
      setDraftNoRepeat(waveNoRepeat);
      setPinPromptOpen(false);
      setPinSavedNotice(false);
    }
  }, [waveSettingsOpen, waveSettings, waveHistoryWindow, waveNoRepeat]);

  useEffect(() => {
    if (!waveSettingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setWaveSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [waveSettingsOpen, setWaveSettingsOpen]);

  if (!waveSettingsOpen) return null;

  const hasCustom = Boolean(
    draft.language ||
      draft.moodEnergy ||
      draft.diversity ||
      draft.activity ||
      draftHistoryWindow !== DEFAULT_WAVE_HISTORY_WINDOW ||
      draftNoRepeat,
  );

  function resetAll() {
    setDraft({
      language: null,
      moodEnergy: null,
      diversity: null,
      activity: null,
    });
    setDraftHistoryWindow(DEFAULT_WAVE_HISTORY_WINDOW);
    setDraftNoRepeat(false);
  }

  async function handleApply() {
    setWaveHistoryWindow(draftHistoryWindow);
    setWaveNoRepeat(draftNoRepeat);
    const stationChanged =
      draft.language !== waveSettings.language ||
      draft.moodEnergy !== waveSettings.moodEnergy ||
      draft.diversity !== waveSettings.diversity ||
      draft.activity !== waveSettings.activity;
    if (stationChanged) {
      await applyWaveSettings(draft);
    } else {
      setWaveSettingsOpen(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Закрыть настройку волны"
        onClick={() => setWaveSettingsOpen(false)}
        className="absolute inset-0 bg-bg/45 backdrop-blur-xs"
      />
      <div
        role="dialog"
        aria-label="Настройка волны"
        className="animate-slide-right relative z-10 flex h-full w-full max-w-sm flex-col border-l border-border/50 bg-bg/80 p-6 shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-fg">
              Настройка волны
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Собери настроение для бесконечного потока
            </p>
          </div>
          <button
            aria-label="Закрыть"
            onClick={() => setWaveSettingsOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        <div className="mt-7 flex-1 space-y-6 overflow-y-auto pr-1">
          <Section
            icon={<Heartbeat size={15} weight="duotone" />}
            title="Настроение"
            options={MOODS}
            value={draft.moodEnergy}
            onChange={(moodEnergy) => setDraft((d) => ({ ...d, moodEnergy }))}
          />
          <Section
            icon={<Compass size={15} weight="duotone" />}
            title="Под занятие"
            options={ACTIVITIES}
            value={draft.activity}
            onChange={(activity) => setDraft((d) => ({ ...d, activity }))}
          />
          <Section
            icon={<Sparkle size={15} weight="duotone" />}
            title="По характеру"
            options={CHARACTERS}
            value={draft.diversity}
            onChange={(diversity) => setDraft((d) => ({ ...d, diversity }))}
          />
          <Section
            icon={<Globe size={15} weight="duotone" />}
            title="Язык"
            options={LANGUAGES}
            value={draft.language}
            onChange={(language) => setDraft((d) => ({ ...d, language }))}
          />

          <div className="space-y-4 border-t border-border/60 pt-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-muted">
                  <span className="text-accent">
                    <ClockCounterClockwise size={15} weight="duotone" />
                  </span>
                  Память истории волны
                </div>
                <span className="font-mono tabular-nums font-semibold text-accent">
                  {draftHistoryWindow} треков
                </span>
              </div>
              <input
                type="range"
                aria-label="Память истории волны"
                min={MIN_WAVE_HISTORY_WINDOW}
                max={MAX_WAVE_HISTORY_WINDOW}
                step={1}
                value={draftHistoryWindow}
                onChange={(e) => setDraftHistoryWindow(Number(e.target.value))}
                className="genesis-slider w-full"
              />
              <p className="text-[11px] leading-relaxed text-muted">
                Сколько последних треков учитывать, чтобы они не повторялись в
                потоке (для плейлистов и артистов — ~50 треков и весь исходный
                список).
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl bg-fg/[0.04] px-3.5 py-3 ring-1 ring-border/45">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-fg">
                  Не повторять треки
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-muted">
                  Пропускать треки, которые уже звучали в текущей волне
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftNoRepeat}
                aria-label="Не повторять треки"
                onClick={() => setDraftNoRepeat((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  draftNoRepeat ? "bg-accent" : "bg-surface-2"
                }`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full transition-transform duration-150 ${
                    draftNoRepeat
                      ? "translate-x-5 bg-accent-fg"
                      : "translate-x-0 bg-muted"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {pinPromptOpen && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl bg-fg/[0.04] p-2.5 ring-1 ring-accent/35">
            <input
              type="text"
              value={pinTitle}
              onChange={(e) => setPinTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const finalTitle =
                    pinTitle.trim() || buildDefaultWavePinTitle();
                  togglePinItem({
                    kind: "wave",
                    id: wavePinId,
                    title: finalTitle,
                    stationId: effectiveStationId,
                    waveSettings: { ...draft },
                  });
                  setPinPromptOpen(false);
                  setPinSavedNotice(true);
                } else if (e.key === "Escape") {
                  setPinPromptOpen(false);
                }
              }}
              placeholder="Название закреплённой волны..."
              className="min-w-0 flex-1 rounded-xl bg-bg/60 px-3 py-1.5 text-xs text-fg outline-none ring-1 ring-border focus:ring-accent"
              autoFocus
            />
            <button
              type="button"
              onClick={() => {
                const finalTitle =
                  pinTitle.trim() || buildDefaultWavePinTitle();
                togglePinItem({
                  kind: "wave",
                  id: wavePinId,
                  title: finalTitle,
                  stationId: effectiveStationId,
                  waveSettings: { ...draft },
                });
                setPinPromptOpen(false);
                setPinSavedNotice(true);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-accent px-3.5 py-1.5 text-xs font-bold text-accent-fg"
            >
              <Check size={13} weight="bold" />
              Сохранить
            </button>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <div className="flex items-center gap-1.5">
            <button
              disabled={!hasCustom}
              onClick={resetAll}
              className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-35"
            >
              <ArrowCounterClockwise size={14} weight="bold" />
              Сбросить
            </button>
            <button
              type="button"
              onClick={() => {
                if (isAlreadyPinned) {
                  togglePinItem({
                    kind: "wave",
                    id: wavePinId,
                    title: buildDefaultWavePinTitle(),
                    stationId: effectiveStationId,
                    waveSettings: { ...draft },
                  });
                  setPinPromptOpen(false);
                  setPinSavedNotice(false);
                } else {
                  setPinTitle(buildDefaultWavePinTitle());
                  setPinPromptOpen((v) => !v);
                  setPinSavedNotice(false);
                }
              }}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
                isAlreadyPinned || pinSavedNotice
                  ? "bg-accent/18 text-accent"
                  : "bg-fg/[0.06] text-fg/80 hover:bg-fg/[0.12]"
              }`}
            >
              <PushPin
                size={14}
                weight={isAlreadyPinned || pinSavedNotice ? "fill" : "regular"}
              />
              {isAlreadyPinned ? "Открепить" : "Закрепить"}
            </button>
          </div>
          <button
            onClick={() => void handleApply()}
            className="rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            Применить
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({
  icon,
  title,
  options,
  value,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  options: readonly { id: string | null; label: string }[];
  value: string | null;
  onChange: (val: string | null) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted">
        <span className="text-accent">{icon}</span>
        {title}
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.label}
              onClick={() => onChange(opt.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-accent text-accent-fg shadow-sm"
                  : "bg-fg/[0.06] text-muted ring-1 ring-border/50 hover:bg-hover hover:text-fg"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
