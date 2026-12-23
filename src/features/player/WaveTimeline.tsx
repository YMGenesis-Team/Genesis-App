import { useEffect, useRef, useState } from "react";
import { audioEngine } from "../../audio/audioEngine";
import { useAppStore } from "../../store/appStore";
import { computePlaybackPositionSec } from "../../utils/deviceSync";
import {
  getScaledDpr,
  getTargetFrameIntervalMs,
  isEffectiveReducedMotion,
} from "../../utils/animationPerf";
import {
  getEffectiveAnimationFps,
  getEffectiveRenderQuality,
} from "../../utils/powerSaving";
import { useTranslation } from "react-i18next";

interface WaveTimelineProps {
  currentSec: number;
  durationSec: number;
  isPlaying: boolean;
  waveEnabled: boolean;
  paused?: boolean;
  onSeek: (sec: number) => void;
}

export function WaveTimeline({
  currentSec,
  durationSec,
  isPlaying,
  waveEnabled,
  paused = false,
  onSeek,
}: WaveTimelineProps) {
  const { t } = useTranslation();
  const appInBackground = useAppStore((s) => s.appInBackground);
  const timelineAccentColor = useAppStore((s) => s.timelineAccentColor);
  const rawAnimationFps = useAppStore((s) => s.animationFps);
  const rawRenderQuality = useAppStore((s) => s.renderQuality);
  const effectivePowerSaving = useAppStore((s) => s.effectivePowerSaving);
  const animationFps = getEffectiveAnimationFps(rawAnimationFps, effectivePowerSaving);
  const renderQuality = getEffectiveRenderQuality(rawRenderQuality, effectivePowerSaving);
  const reducedMotionSetting = useAppStore((s) => s.reducedMotion);
  const playbackAnchor = useAppStore((s) => s.playbackAnchor);
  const isRemoteControlling = useAppStore((s) =>
    Boolean(
      s.ynisonControlTargetId &&
        s.bootstrap?.deviceId &&
        s.ynisonControlTargetId !== s.bootstrap.deviceId,
    ),
  );
  const reducedMotion = isEffectiveReducedMotion(reducedMotionSetting);
  const effectiveWaveEnabled = waveEnabled && !reducedMotion;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragging, setDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);

  const safeDur = Math.max(1, durationSec);
  const liveRatio = Math.max(0, Math.min(1, currentSec / safeDur));
  const ratio = dragRatio !== null ? dragRatio : liveRatio;

  const effectivePaused = paused || appInBackground;
  const stateRef = useRef({
    ratio,
    dragRatio,
    safeDur,
    isPlaying,
    isRemoteControlling,
    playbackAnchor,
    waveEnabled: effectiveWaveEnabled,
    appInBackground: effectivePaused,
    timelineAccentColor,
    animationFps,
    renderQuality,
  });
  stateRef.current = {
    ratio,
    dragRatio,
    safeDur,
    isPlaying,
    isRemoteControlling,
    playbackAnchor,
    waveEnabled: effectiveWaveEnabled,
    appInBackground: effectivePaused,
    timelineAccentColor,
    animationFps,
    renderQuality,
  };

  const colorsRef = useRef({
    accent: "rgb(244, 244, 246)",
    fg: "rgb(244, 244, 246)",
    track: "rgba(255, 255, 255, 0.18)",
  });
  const drawFrameRef = useRef<((now: number) => void) | null>(null);

  useEffect(() => {
    const readColors = () => {
      const rootStyle = getComputedStyle(document.documentElement);
      colorsRef.current.accent =
        rootStyle.getPropertyValue("--accent").trim() || "rgb(244, 244, 246)";
      colorsRef.current.fg =
        rootStyle.getPropertyValue("--fg").trim() || "rgb(244, 244, 246)";
      colorsRef.current.track =
        rootStyle.getPropertyValue("--border-strong").trim() ||
        "rgba(255, 255, 255, 0.18)";
    };
    readColors();

    const mo = new MutationObserver(() => {
      readColors();
      drawFrameRef.current?.(performance.now());
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-theme", "class"],
    });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = wrap.clientWidth || 300;
    let height = wrap.clientHeight || 24;

    let phase = 0;
    let smoothAmp = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const {
        ratio: staticRatio,
        dragRatio: activeDragRatio,
        safeDur: dur,
        isPlaying: playing,
        isRemoteControlling: remote,
        playbackAnchor: anchor,
        waveEnabled: waveOn,
        timelineAccentColor: useAccent,
      } = stateRef.current;
      const r =
        activeDragRatio !== null
          ? activeDragRatio
          : playing && remote && anchor
            ? Math.max(0, Math.min(1, computePlaybackPositionSec(anchor, now) / dur))
            : staticRatio;
      const energy = playing && waveOn ? audioEngine.getAudioEnergy() : { bass: 0, mid: 0, treble: 0, level: 0 };
      const targetAmp =
        waveOn && playing
          ? 0.85 + Math.min(1.5, (energy.bass * 0.65 + energy.mid * 0.35) * 2.1)
          : 0;
      smoothAmp += (targetAmp - smoothAmp) * 0.12;

      if (waveOn && playing) {
        phase += dt * (2.8 + energy.bass * 2.4);
      }

      ctx.clearRect(0, 0, width, height);

      const cy = height / 2;
      const padX = 6;
      const usableW = Math.max(1, width - padX * 2);
      const splitX = padX + usableW * r;

      const progressColor = useAccent
        ? colorsRef.current.accent
        : colorsRef.current.fg;
      const trackColor = colorsRef.current.track;

      // 1. Unplayed straight track
      if (splitX < width - padX) {
        ctx.beginPath();
        ctx.strokeStyle = trackColor;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.moveTo(splitX, cy);
        ctx.lineTo(width - padX, cy);
        ctx.stroke();
      }

      // 2. Played portion: smooth animated 2D audio-reactive wave (or crisp line when off/paused)
      if (splitX > padX + 0.5) {
        ctx.beginPath();
        ctx.strokeStyle = progressColor;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        if (smoothAmp < 0.08) {
          ctx.moveTo(padX, cy);
          ctx.lineTo(splitX, cy);
        } else {
          const playedLen = splitX - padX;
          const q = stateRef.current.renderQuality;
          const step = q === "high" ? 1 : q === "medium" ? 1.5 : 2;
          const freq = 0.14;
          for (let dx = 0; dx <= playedLen; dx += step) {
            const x = padX + dx;
            const edgeFade = Math.min(1, dx / 14, (playedLen - dx) / 14);
            const y =
              cy + Math.sin(x * freq - phase) * smoothAmp * Math.max(0, edgeFade);
            if (dx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.lineTo(splitX, cy);
        }
        ctx.stroke();
      }
    };

    drawFrameRef.current = draw;

    const resize = () => {
      const dpr = getScaledDpr(stateRef.current.renderQuality, 3, 3, 2, 2);
      width = Math.max(1, wrap.clientWidth);
      height = Math.max(1, wrap.clientHeight);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    return () => {
      drawFrameRef.current = null;
      ro.disconnect();
    };
  }, [renderQuality]);

  // Only run rAF loop when wave animation or smooth remote playback is active and visible; otherwise draw static updates
  useEffect(() => {
    if (!isPlaying || (!effectiveWaveEnabled && !isRemoteControlling) || effectivePaused) {
      drawFrameRef.current?.(performance.now());
      return;
    }

    let rafId = 0;
    let lastDrawMs = 0;
    const loop = (now: number) => {
      if (document.hidden || stateRef.current.appInBackground) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(loop);
      const minInterval = getTargetFrameIntervalMs(stateRef.current.animationFps);
      if (minInterval > 0 && lastDrawMs > 0 && now - lastDrawMs < minInterval * 0.9) {
        return;
      }
      lastDrawMs = now;
      drawFrameRef.current?.(now);
    };
    const syncLoop = () => {
      if (document.hidden || stateRef.current.appInBackground) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        return;
      }
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", syncLoop);
    syncLoop();
    return () => {
      document.removeEventListener("visibilitychange", syncLoop);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, effectiveWaveEnabled, isRemoteControlling, effectivePaused, animationFps]);

  // Redraw static progress bar when ratio changes while paused/wave off
  useEffect(() => {
    if (!isPlaying || (!effectiveWaveEnabled && !isRemoteControlling)) {
      drawFrameRef.current?.(performance.now());
    }
  }, [ratio, isPlaying, effectiveWaveEnabled, isRemoteControlling, timelineAccentColor, playbackAnchor]);

  function calcRatio(clientX: number): number {
    const el = wrapRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const padX = 6;
    const raw =
      (clientX - rect.left - padX) / Math.max(1, rect.width - padX * 2);
    return Math.max(0, Math.min(1, raw));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = calcRatio(e.clientX);
    setDragging(true);
    setDragRatio(next);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setDragRatio(calcRatio(e.clientX));
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const finalRatio = calcRatio(e.clientX);
    setDragging(false);
    setDragRatio(null);
    onSeek(finalRatio * safeDur);
  }

  return (
    <div
      ref={wrapRef}
      role="slider"
      tabIndex={0}
      aria-label={t("player.peremotka_treka")}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeDur)}
      aria-valuenow={Math.round(ratio * safeDur)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        setDragging(false);
        setDragRatio(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onSeek(Math.min(safeDur, currentSec + 5));
        if (e.key === "ArrowLeft") onSeek(Math.max(0, currentSec - 5));
      }}
      className="group relative flex h-6 flex-1 cursor-pointer items-center select-none touch-none"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Thumb appears smoothly ONLY on hover or drag */}
      <span
        aria-hidden="true"
        style={{ left: `calc(6px + (100% - 12px) * ${ratio})` }}
        className={`pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-md transition-[opacity,transform] duration-150 ${
          timelineAccentColor ? "bg-accent" : "bg-fg"
        } ${
          dragging
            ? "scale-110 opacity-100"
            : "scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100"
        }`}
      />
    </div>
  );
}
