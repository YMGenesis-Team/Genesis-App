import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import {
  Check,
  Faders,
  MoonStars,
  SpeakerHigh,
  Waveform,
} from "../../icons";
import { audioEngine, type AudioOutputDevice } from "../../audio/audioEngine";
import { useAppStore } from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "../../components/BottomSheet";

interface EqPopoverButtonProps {
  direction?: "up" | "down";
}

function formatRemaining(endsAt: number): string {
  const sec = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function EqPopoverButton({ direction = "up" }: EqPopoverButtonProps) {
  const { t } = useTranslation();
  const {
    qualityLabel,
    qualityMode,
    crossfadeSec,
    audioOutputId,
    sleepTimerMode,
    sleepTimerEndsAt,
    eqPopoverOpen,
    setQualityMode,
    setCrossfadeSec,
    setAudioOutputId,
    setSleepTimer,
    setNowPlayingOpen,
    setEqPopoverOpen,
    navigate,
  } = useAppStore(
    useShallow((s) => ({
      qualityLabel: s.currentTrack.qualityLabel,
      qualityMode: s.qualityMode,
      crossfadeSec: s.crossfadeSec,
      audioOutputId: s.audioOutputId,
      sleepTimerMode: s.sleepTimerMode,
      sleepTimerEndsAt: s.sleepTimerEndsAt,
      eqPopoverOpen: s.eqPopoverOpen,
      setQualityMode: s.setQualityMode,
      setCrossfadeSec: s.setCrossfadeSec,
      setAudioOutputId: s.setAudioOutputId,
      setSleepTimer: s.setSleepTimer,
      setNowPlayingOpen: s.setNowPlayingOpen,
      setEqPopoverOpen: s.setEqPopoverOpen,
      navigate: s.navigate,
    })),
  );

  const open = eqPopoverOpen;
  const setOpen = (next: boolean | ((v: boolean) => boolean)) => {
    const val = typeof next === "function" ? next(useAppStore.getState().eqPopoverOpen) : next;
    setEqPopoverOpen(val);
  };
  const [outputs, setOutputs] = useState<AudioOutputDevice[]>([]);
  const [, setTick] = useState(0);
  const isMobile = useIsMobile();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [posStyle, setPosStyle] = useState<{
    top?: number;
    bottom?: number;
    right: number;
    maxHeight: number;
  }>({
    bottom: 84,
    right: 16,
    maxHeight: 520,
  });

  const updatePos = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const openDown = direction === "down" || rect.top < 360;
    if (openDown) {
      setPosStyle({
        top: rect.bottom + 10,
        right: Math.max(8, window.innerWidth - rect.right),
        maxHeight: Math.max(200, window.innerHeight - rect.bottom - 20),
      });
    } else {
      setPosStyle({
        bottom: Math.max(8, window.innerHeight - rect.top + 10),
        right: Math.max(8, window.innerWidth - rect.right),
        maxHeight: Math.max(200, rect.top - 20),
      });
    }
  }, [direction]);

  useEffect(() => {
    if (!open) return;
    if (!isMobile) {
      updatePos();
      void audioEngine.listAudioOutputs().then(setOutputs);
    }
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        popoverRef.current?.contains(target) ||
        containerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updatePos);
    };
  }, [open, isMobile, updatePos]);

  useEffect(() => {
    if (!open || sleepTimerMode !== "countdown") return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [open, sleepTimerMode]);

  function openEqualizerSettings() {
    setOpen(false);
    setNowPlayingOpen(false);
    navigate({ view: "settings", tab: "audio" });
  }

  const timerActive = sleepTimerMode !== "off";

  const panelBody = (
    <>
      <div className="px-2 pb-1.5 pt-0.5 text-xs font-semibold text-subtle">
        {t("player.kachestvo_audiopotoka")}
      </div>

      <button
        onClick={() => {
          setQualityMode("low");
          if (isMobile) setOpen(false);
        }}
        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-hover"
      >
        <div>
          <div className="text-xs font-semibold text-fg">
            {t("settings.ekonomnoe_kachestvo", { defaultValue: "Экономное" })}
          </div>
          <div className="text-xs text-muted">AAC / MP3 · ~64–128 kbps</div>
        </div>
        {qualityMode === "low" && (
          <Check size={15} weight="bold" className="text-accent" />
        )}
      </button>

      <button
        onClick={() => {
          setQualityMode("lossless");
          if (isMobile) setOpen(false);
        }}
        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-hover"
      >
        <div>
          <div className="text-xs font-semibold text-fg">{t("player.vsegda_lossless_flac")}</div>
          <div className="text-xs text-muted">{t("player.bez_szhatiya_do_24_bit")}</div>
        </div>
        {qualityMode === "lossless" && (
          <Check size={15} weight="bold" className="text-accent" />
        )}
      </button>

      <button
        onClick={() => {
          setQualityMode("high");
          if (isMobile) setOpen(false);
        }}
        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-hover"
      >
        <div>
          <div className="text-xs font-semibold text-fg">
            {t("player.vysokoe_aac_mp3")}
          </div>
          <div className="text-xs text-muted">{t("player.do_320_kbit_s_ekonomiya")}</div>
        </div>
        {qualityMode === "high" && (
          <Check size={15} weight="bold" className="text-accent" />
        )}
      </button>

      {/* Crossfade slider */}
      <div className="my-2 border-t border-border pt-2.5">
        <div className="flex items-center justify-between px-2 text-xs">
          <span className="font-semibold text-fg">{t("player.krossfeyd")}</span>
          <span className="font-mono tabular-nums text-muted">
            {crossfadeSec === 0 ? t("player.vykl") : t("player.arg0_s", { arg0: crossfadeSec })}
          </span>
        </div>
        <div className="px-2 pt-1.5">
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={crossfadeSec}
            onChange={(e) => setCrossfadeSec(Number(e.target.value))}
            aria-label={t("player.krossfeyd_mezhdu_trekami")}
            className="genesis-slider w-full"
          />
        </div>
      </div>

      {/* Sleep timer */}
      <div className="my-2 border-t border-border pt-2.5">
        <div className="flex items-center justify-between px-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-fg">
            <MoonStars size={14} weight="duotone" className="text-accent" />
            {t("player.taymer_sna")}
          </span>
          {sleepTimerMode === "countdown" && sleepTimerEndsAt && (
            <span className="font-mono tabular-nums text-accent">
              {formatRemaining(sleepTimerEndsAt)}
            </span>
          )}
          {sleepTimerMode === "end_of_track" && (
            <span className="text-accent">{t("player.konets_treka")}</span>
          )}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5 px-1.5">
          {[15, 30, 45, 60].map((m) => (
            <button
              key={m}
              onClick={() => setSleepTimer("countdown", m)}
              className="rounded-lg bg-fg/8 px-2 py-1.5 text-xs font-semibold text-muted ring-1 ring-border/50 transition-colors hover:bg-hover hover:text-fg"
            >
              {m} {t("player.min")}
            </button>
          ))}
          <button
            onClick={() => setSleepTimer("end_of_track")}
            className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              sleepTimerMode === "end_of_track"
                ? "bg-accent text-accent-fg"
                : "bg-fg/8 text-muted ring-1 ring-border/50 hover:bg-hover hover:text-fg"
            }`}
          >
            {t("player.trek")}
          </button>
          <button
            onClick={() => setSleepTimer("off")}
            className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              sleepTimerMode === "off"
                ? "bg-fg/8 text-subtle ring-1 ring-border/50"
                : "bg-danger/15 text-danger hover:bg-danger/25"
            }`}
          >
            {t("player.vykl")}
          </button>
        </div>
      </div>

      {/* Audio output selector (Desktop) */}
      {!isMobile && outputs.length > 0 && (
        <div className="my-2 border-t border-border pt-2.5">
          <div className="flex items-center gap-1.5 px-2 pb-1.5 text-xs font-semibold text-fg">
            <SpeakerHigh size={14} weight="duotone" className="text-muted" />
            {t("player.audiovykhod")}
          </div>
          <div className="px-1.5">
            <select
              value={audioOutputId || "default"}
              onChange={(e) => setAudioOutputId(e.target.value)}
              aria-label={t("player.ustroystvo_vyvoda_zvuka")}
              className="genesis-select w-full"
            >
              {outputs.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {!isMobile && (
        <>
          <div className="my-1.5 border-t border-border" />
          <button
            onClick={openEqualizerSettings}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <Faders size={15} weight="regular" />
            {t("player.otkryt_ekvalayzer_v_nastroykakh")}
          </button>
        </>
      )}
    </>
  );

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        ref={buttonRef}
        aria-label={t("player.kachestvo_potoka_arg0", { arg0: qualityLabel })}
        title={t("player.zvuk_i_potok_arg0", { arg0: qualityLabel })}
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-fg"
      >
        <Waveform size={18} weight="regular" />
        {timerActive && (
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />
        )}
      </button>

      {isMobile ? (
        <BottomSheet
          open={open}
          onClose={() => setOpen(false)}
          ariaLabel={t("player.zakryt_nastroyki_zvuka")}
          zIndexClass="z-[70]"
          maxHeightClass="max-h-[82dvh]"
          sheetClassName="bg-bg/92 ring-1 ring-border-strong backdrop-blur-xl"
        >
          {panelBody}
        </BottomSheet>
      ) : (
        open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={posStyle}
            className="animate-overlay-enter fixed z-[110] w-72 overflow-y-auto rounded-2xl bg-bg/95 p-2.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
          >
            {panelBody}
          </div>,
          document.body,
        )
      )}
    </div>
  );
}
