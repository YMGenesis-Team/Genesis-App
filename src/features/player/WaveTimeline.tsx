import { useEffect, useRef, useState } from "react";
import { audioEngine } from "../../audio/audioEngine";
import { useAppStore } from "../../store/appStore";
import { computePlaybackPositionSec } from "../../utils/deviceSync";
import {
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
  const progressWave = useAppStore((s) => s.developerConfig.progressWave);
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
  const svgRef = useRef<SVGSVGElement>(null);
  const unplayedPathRef = useRef<SVGPathElement>(null);
  const playedPathRef = useRef<SVGPathElement>(null);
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
    progressWave,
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
    progressWave,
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
    const svg = svgRef.current;
    const unplayedPath = unplayedPathRef.current;
    const playedPath = playedPathRef.current;
    if (!wrap || !svg || !unplayedPath || !playedPath) return;

    let width = Math.max(1, wrap.clientWidth || 300);
    let height = Math.max(1, wrap.clientHeight || 24);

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
        progressWave: pw,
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
          ? pw.baseAmp +
            Math.min(
              pw.maxEnergyAmp,
              (energy.bass * pw.bassWeight + energy.mid * pw.midWeight) * pw.energyGain,
            )
          : 0;
      smoothAmp += (targetAmp - smoothAmp) * pw.ampSmoothing;

      if (waveOn && playing) {
        phase += dt * (pw.phaseBaseSpeed + energy.bass * pw.phaseBassBoost);
      }

      const cy = height / 2;
      const padX = 6;
      const usableW = Math.max(1, width - padX * 2);
      const splitX = padX + usableW * r;

      const progressColor = useAccent
        ? colorsRef.current.accent
        : colorsRef.current.fg;
      const trackColor = colorsRef.current.track;

      // 1. Unplayed straight track
      unplayedPath.setAttribute("stroke", trackColor);
      if (splitX < width - padX) {
        unplayedPath.setAttribute(
          "d",
          `M${splitX.toFixed(2)},${cy.toFixed(2)}L${(width - padX).toFixed(2)},${cy.toFixed(2)}`,
        );
      } else {
        unplayedPath.setAttribute("d", "");
      }

      // 2. Played portion: crisp vector audio-reactive wave (or straight line when off/paused)
      playedPath.setAttribute("stroke", progressColor);
      if (splitX > padX + 0.5) {
        if (smoothAmp < 0.08) {
          playedPath.setAttribute(
            "d",
            `M${padX.toFixed(2)},${cy.toFixed(2)}L${splitX.toFixed(2)},${cy.toFixed(2)}`,
          );
        } else {
          const playedLen = splitX - padX;
          const step = 2;
          const freq = pw.frequency;
          const fadePx = Math.max(1, pw.edgeFadePx);
          let d = "";
          for (let dx = 0; dx <= playedLen; dx += step) {
            const x = padX + dx;
            const edgeFade = Math.min(1, dx / fadePx, (playedLen - dx) / fadePx);
            const y =
              cy + Math.sin(x * freq - phase) * smoothAmp * Math.max(0, edgeFade);
            d +=
              dx === 0
                ? `M${x.toFixed(2)},${y.toFixed(2)}`
                : `L${x.toFixed(2)},${y.toFixed(2)}`;
          }
          d += `L${splitX.toFixed(2)},${cy.toFixed(2)}`;
          playedPath.setAttribute("d", d);
        }
      } else {
        playedPath.setAttribute("d", "");
      }
    };

    drawFrameRef.current = draw;

    const resize = () => {
      width = Math.max(1, wrap.clientWidth);
      height = Math.max(1, wrap.clientHeight);
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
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
      <svg
        ref={svgRef}
        aria-hidden="true"
        shapeRendering="geometricPrecision"
        className="block h-full w-full overflow-visible"
      >
        <path
          ref={unplayedPathRef}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          ref={playedPathRef}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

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
