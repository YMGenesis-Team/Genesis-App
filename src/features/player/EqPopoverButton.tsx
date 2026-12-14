import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Check,
  Faders,
  MoonStars,
  SpeakerHigh,
  Waveform,
} from "@phosphor-icons/react";
import { audioEngine, type AudioOutputDevice } from "../../audio/audioEngine";
import { useAppStore } from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";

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

  useEffect(() => {
    if (!open) return;
    if (!isMobile) {
      void audioEngine.listAudioOutputs().then(setOutputs);
    }
    const onDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open, isMobile]);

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
        Качество аудиопотока
      </div>

      <button
        onClick={() => {
          setQualityMode("auto");
          if (isMobile) setOpen(false);
        }}
        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-hover"
      >
        <div>
          <div className="text-xs font-semibold text-fg">Авто · Wi-Fi Lossless</div>
          <div className="text-xs text-muted">FLAC по Wi-Fi, AAC в мобильной сети</div>
        </div>
        {qualityMode === "auto" && (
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
          <div className="text-xs font-semibold text-fg">Всегда Lossless · FLAC</div>
          <div className="text-xs text-muted">Без сжатия, до 24-бит</div>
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
            Высокое · AAC / MP3
          </div>
          <div className="text-xs text-muted">До 320 кбит/с, экономия</div>
        </div>
        {qualityMode === "high" && (
          <Check size={15} weight="bold" className="text-accent" />
        )}
      </button>

      {/* Crossfade slider */}
      <div className="my-2 border-t border-border pt-2.5">
        <div className="flex items-center justify-between px-2 text-xs">
          <span className="font-semibold text-fg">Кроссфейд</span>
          <span className="font-mono tabular-nums text-muted">
            {crossfadeSec === 0 ? "Выкл" : `${crossfadeSec} с`}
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
            aria-label="Кроссфейд между треками"
            className="genesis-slider w-full"
          />
        </div>
      </div>

      {/* Sleep timer */}
      <div className="my-2 border-t border-border pt-2.5">
        <div className="flex items-center justify-between px-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-fg">
            <MoonStars size={14} weight="duotone" className="text-accent" />
            Таймер сна
          </span>
          {sleepTimerMode === "countdown" && sleepTimerEndsAt && (
            <span className="font-mono tabular-nums text-accent">
              {formatRemaining(sleepTimerEndsAt)}
            </span>
          )}
          {sleepTimerMode === "end_of_track" && (
            <span className="text-accent">Конец трека</span>
          )}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1.5 px-1.5">
          {[15, 30, 45, 60].map((m) => (
            <button
              key={m}
              onClick={() => setSleepTimer("countdown", m)}
              className="rounded-lg bg-fg/8 px-2 py-1.5 text-xs font-semibold text-muted ring-1 ring-border/50 transition-colors hover:bg-hover hover:text-fg"
            >
              {m} мин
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
            Трек
          </button>
          <button
            onClick={() => setSleepTimer("off")}
            className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              sleepTimerMode === "off"
                ? "bg-fg/8 text-subtle ring-1 ring-border/50"
                : "bg-danger/15 text-danger hover:bg-danger/25"
            }`}
          >
            Выкл
          </button>
        </div>
      </div>

      {/* Audio output selector (Desktop) */}
      {!isMobile && outputs.length > 0 && (
        <div className="my-2 border-t border-border pt-2.5">
          <div className="flex items-center gap-1.5 px-2 pb-1.5 text-xs font-semibold text-fg">
            <SpeakerHigh size={14} weight="duotone" className="text-muted" />
            Аудиовыход
          </div>
          <div className="px-1.5">
            <select
              value={audioOutputId || "default"}
              onChange={(e) => setAudioOutputId(e.target.value)}
              aria-label="Устройство вывода звука"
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
            Открыть эквалайзер в настройках
          </button>
        </>
      )}
    </>
  );

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        aria-label={`Качество потока: ${qualityLabel}`}
        title={`Звук и поток: ${qualityLabel}`}
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-fg"
      >
        <Waveform size={18} weight="regular" />
        {timerActive && (
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent" />
        )}
      </button>

      {open &&
        (isMobile ? (
          <div className="fixed inset-0 z-[70] flex flex-col justify-end">
            <button
              type="button"
              aria-label="Закрыть настройки звука"
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-bg/65 backdrop-blur-xs"
            />
            <div
              style={{
                paddingBottom: "max(18px, env(safe-area-inset-bottom))",
              }}
              className="animate-overlay-enter relative z-10 max-h-[82vh] overflow-y-auto rounded-t-3xl bg-bg/92 px-4 pt-3 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" />
              {panelBody}
            </div>
          </div>
        ) : (
          <div
            className={`absolute right-0 z-50 w-72 rounded-2xl bg-bg/92 p-2.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl ${
              direction === "up" ? "bottom-10" : "top-10"
            }`}
          >
            {panelBody}
          </div>
        ))}
    </div>
  );
}
