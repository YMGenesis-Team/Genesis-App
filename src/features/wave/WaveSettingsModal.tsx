import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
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
import { useTranslation } from "react-i18next";
import { useIsMobile } from "../../utils/isMobile";
import { BottomSheet } from "../../components/BottomSheet";

const LANGUAGES = [
  { id: null, labelKey: "wave.lyuboy" },
  { id: "russian", labelKey: "wave.russkiy" },
  { id: "not-russian", labelKey: "wave.inostrannyy" },
  { id: "without-words", labelKey: "wave.bez_slov" },
] as const;

const MOODS = [
  { id: null, labelKey: "wave.lyuboe" },
  { id: "active", labelKey: "wave.bodroe" },
  { id: "fun", labelKey: "wave.vesyoloe" },
  { id: "calm", labelKey: "wave.spokoynoe" },
  { id: "sad", labelKey: "wave.grustnoe" },
] as const;

const CHARACTERS = [
  { id: null, labelKey: "wave.obychnaya" },
  { id: "favorite", labelKey: "wave.lyubimoe" },
  { id: "discover", labelKey: "wave.neznakomoe" },
  { id: "popular", labelKey: "wave.populyarnoe" },
] as const;

const ACTIVITIES = [
  { id: null, labelKey: "wave.bez_zanyatiya" },
  { id: "wake-up", labelKey: "wave.prosnutsya" },
  { id: "road", labelKey: "wave.v_doroge" },
  { id: "work", labelKey: "wave.rabota" },
  { id: "workout", labelKey: "wave.trenirovka" },
  { id: "sleep", labelKey: "wave.pered_snom" },
] as const;

export function WaveSettingsModal() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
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
  } = useAppStore(
    useShallow((s) => ({
      waveSettingsOpen: s.waveSettingsOpen,
      waveSettings: s.waveSettings,
      waveStationId: s.waveStationId,
      waveStationLabel: s.waveStationLabel,
      waveHistoryWindow: s.waveHistoryWindow,
      waveNoRepeat: s.waveNoRepeat,
      pinnedItems: s.pinnedItems,
      setWaveSettingsOpen: s.setWaveSettingsOpen,
      applyWaveSettings: s.applyWaveSettings,
      setWaveHistoryWindow: s.setWaveHistoryWindow,
      setWaveNoRepeat: s.setWaveNoRepeat,
      togglePinItem: s.togglePinItem,
    })),
  );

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
      if (item.id) labelMap[item.id] = t(item.labelKey);
    }
    const chosen = [
      draft.activity ? labelMap[draft.activity] : null,
      draft.moodEnergy ? labelMap[draft.moodEnergy] : null,
      draft.diversity ? labelMap[draft.diversity] : null,
      draft.language ? labelMap[draft.language] : null,
    ].filter(Boolean) as string[];
    const prefix = isCustomStation && waveStationLabel ? waveStationLabel : t("wave.volna");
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
    if (isMobile) {
      setMounted(false);
      setVisible(false);
      return;
    }
    if (waveSettingsOpen) {
      setMounted(true);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setVisible(true));
      });
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") setWaveSettingsOpen(false);
      };
      window.addEventListener("keydown", onKey);
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
        window.removeEventListener("keydown", onKey);
      };
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(timer);
  }, [waveSettingsOpen, setWaveSettingsOpen, isMobile]);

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

  const headerBlock = (
    <div className="mb-3 flex items-center justify-between">
      <div>
        <h2 className="font-display text-lg font-bold text-fg">
          {t("wave.nastroyka_volny")}
        </h2>
        <p className="mt-0.5 text-xs text-muted">
          {t("wave.soberi_nastroenie_dlya_beskonechnogo_potok")}
        </p>
      </div>
      <button
        aria-label={t("wave.zakryt")}
        onClick={() => setWaveSettingsOpen(false)}
        className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg"
      >
        <X size={18} weight="bold" />
      </button>
    </div>
  );

  const bodyBlock = (
    <div className="space-y-6 pb-2">
      <Section
        icon={<Heartbeat size={15} weight="duotone" />}
        title={t("wave.nastroenie")}
        options={MOODS}
        value={draft.moodEnergy}
        onChange={(moodEnergy) => setDraft((d) => ({ ...d, moodEnergy }))}
      />
      <Section
        icon={<Compass size={15} weight="duotone" />}
        title={t("wave.pod_zanyatie")}
            options={ACTIVITIES}
            value={draft.activity}
            onChange={(activity) => setDraft((d) => ({ ...d, activity }))}
          />
          <Section
            icon={<Sparkle size={15} weight="duotone" />}
            title={t("wave.po_kharakteru")}
            options={CHARACTERS}
            value={draft.diversity}
            onChange={(diversity) => setDraft((d) => ({ ...d, diversity }))}
          />
          <Section
            icon={<Globe size={15} weight="duotone" />}
            title={t("wave.yazyk")}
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
                  {t("wave.pamyat_istorii_volny")}
                </div>
                <span className="font-mono tabular-nums font-semibold text-accent">
                  {draftHistoryWindow} {t("wave.trekov")}
                </span>
              </div>
              <input
                type="range"
                aria-label={t("wave.pamyat_istorii_volny")}
                min={MIN_WAVE_HISTORY_WINDOW}
                max={MAX_WAVE_HISTORY_WINDOW}
                step={1}
                value={draftHistoryWindow}
                onChange={(e) => setDraftHistoryWindow(Number(e.target.value))}
                className="genesis-slider w-full"
              />
              <p className="text-[11px] leading-relaxed text-muted">
                {t("wave.skolko_poslednikh_trekov_uchityvat_chtoby")}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl bg-fg/[0.04] px-3.5 py-3 ring-1 ring-border/45">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-fg">
                  {t("wave.ne_povtoryat_treki")}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-muted">
                  {t("wave.propuskat_treki_kotorye_uzhe_zvuchali")}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftNoRepeat}
                aria-label={t("wave.ne_povtoryat_treki")}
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
                  e.stopPropagation();
                  setPinPromptOpen(false);
                }
              }}
              placeholder={t("wave.nazvanie_zakreplyonnoy_volny")}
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
              {t("wave.sokhranit")}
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
              {t("wave.sbrosit")}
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
              {isAlreadyPinned ? t("wave.otkrepit") : t("wave.zakrepit")}
            </button>
          </div>
          <button
            onClick={() => void handleApply()}
            className="rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
              {t("wave.primenit")}
            </button>
          </div>
    </div>
  );

  if (isMobile) {
    return (
      <BottomSheet
        open={waveSettingsOpen}
        onClose={() => setWaveSettingsOpen(false)}
        ariaLabel={t("wave.nastroyka_volny")}
        zIndexClass="z-50"
        maxHeightClass="max-h-[88dvh]"
        sheetClassName="bg-bg/92 ring-1 ring-border-strong backdrop-blur-xl"
        contentClassName="px-5 pt-1"
        header={headerBlock}
      >
        {bodyBlock}
      </BottomSheet>
    );
  }

  if (!mounted) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end ${
        visible ? "" : "pointer-events-none"
      }`}
    >
      <button
        type="button"
        aria-label={t("wave.zakryt_nastroyku_volny")}
        onClick={() => setWaveSettingsOpen(false)}
        style={{
          opacity: visible ? 1 : 0,
          transition: "opacity 220ms ease-out",
        }}
        className="absolute inset-0 bg-bg/45 backdrop-blur-xs"
      />
      <div
        role="dialog"
        aria-label={t("wave.nastroyka_volny")}
        style={{
          transform: visible ? "translate3d(0, 0, 0)" : "translate3d(100%, 0, 0)",
          transition: "transform 240ms cubic-bezier(0.32, 0.72, 0, 1)",
          willChange: "transform",
        }}
        className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-border/50 bg-bg/80 p-6 shadow-2xl backdrop-blur-xl"
      >
        {headerBlock}
        <div className="mt-4 flex-1 overflow-y-auto pr-1">{bodyBlock}</div>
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
  options: readonly { id: string | null; labelKey: string }[];
  value: string | null;
  onChange: (val: string | null) => void;
}) {
  const { t } = useTranslation();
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
              key={opt.labelKey}
              onClick={() => onChange(opt.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-accent text-accent-fg shadow-sm"
                  : "bg-fg/[0.06] text-muted ring-1 ring-border/50 hover:bg-hover hover:text-fg"
              }`}
            >
              {t(opt.labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
