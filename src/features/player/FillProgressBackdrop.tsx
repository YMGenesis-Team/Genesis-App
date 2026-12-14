import { useEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { audioEngine } from "../../audio/audioEngine";
import { useAppStore } from "../../store/appStore";
import {
  getScaledDpr,
  getTargetFrameIntervalMs,
  isEffectiveReducedMotion,
} from "../../utils/animationPerf";

interface FillProgressBackdropProps {
  compact?: boolean;
  overrideRatio?: number | null;
  isRemoteControlling?: boolean;
}

type RgbTuple = [number, number, number];

function parseRgbTriplet(raw: string, fallback: RgbTuple): RgbTuple {
  const parts = raw
    .split(",")
    .map((v) => Number.parseFloat(v.trim()))
    .filter((n) => Number.isFinite(n));
  if (parts.length >= 3) {
    return [
      Math.max(0, Math.min(255, Math.round(parts[0]))),
      Math.max(0, Math.min(255, Math.round(parts[1]))),
      Math.max(0, Math.min(255, Math.round(parts[2]))),
    ];
  }
  return fallback;
}

function resolveCssColorToRgb(
  cssColor: string,
  probeCtx: CanvasRenderingContext2D | null,
  fallback: RgbTuple,
): RgbTuple {
  if (!cssColor || !probeCtx) return fallback;
  try {
    probeCtx.clearRect(0, 0, 1, 1);
    probeCtx.fillStyle = "#000000";
    probeCtx.fillStyle = cssColor;
    probeCtx.fillRect(0, 0, 1, 1);
    const data = probeCtx.getImageData(0, 0, 1, 1).data;
    return [data[0], data[1], data[2]];
  } catch {
    return fallback;
  }
}

function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x: number, y: number): number {
  return valueNoise2D(x, y) * 0.65 + valueNoise2D(x * 2.07 + 13.4, y * 2.07 + 7.1) * 0.35;
}

export function FillProgressBackdrop({
  compact = false,
  overrideRatio = null,
  isRemoteControlling = false,
}: FillProgressBackdropProps) {
  const {
    hasPlayedTrack,
    isPlaying,
    positionSec,
    durationSec,
    timelineAccentColor,
    playerFillEdgeEffect,
    animationFps,
    renderQuality,
    reducedMotion,
    appInBackground,
  } = useAppStore(
    useShallow((s) => ({
      hasPlayedTrack: s.hasPlayedTrack,
      isPlaying: s.isPlaying,
      positionSec: s.positionSec,
      durationSec: s.currentTrack.durationSec,
      timelineAccentColor: s.timelineAccentColor,
      playerFillEdgeEffect: s.playerFillEdgeEffect,
      animationFps: s.animationFps,
      renderQuality: s.renderQuality,
      reducedMotion: s.reducedMotion,
      appInBackground: s.appInBackground,
    })),
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cloudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cloudImgRef = useRef<ImageData | null>(null);
  const remoteSyncRef = useRef<{ sec: number; stamp: number }>({
    sec: positionSec,
    stamp: typeof performance !== "undefined" ? performance.now() : 0,
  });

  useEffect(() => {
    remoteSyncRef.current = {
      sec: positionSec,
      stamp: performance.now(),
    };
  }, [positionSec]);

  const stateRef = useRef({
    compact,
    overrideRatio,
    isRemoteControlling,
    hasPlayedTrack,
    isPlaying,
    positionSec,
    durationSec,
    timelineAccentColor,
    playerFillEdgeEffect,
    animationFps,
    renderQuality,
    reducedMotion,
    appInBackground,
  });
  stateRef.current = {
    compact,
    overrideRatio,
    isRemoteControlling,
    hasPlayedTrack,
    isPlaying,
    positionSec,
    durationSec,
    timelineAccentColor,
    playerFillEdgeEffect,
    animationFps,
    renderQuality,
    reducedMotion,
    appInBackground,
  };

  const colorsRef = useRef<{
    primary: RgbTuple;
    secondary: RgbTuple;
    fg: RgbTuple;
  }>({
    primary: [112, 134, 214],
    secondary: [76, 94, 168],
    fg: [244, 244, 246],
  });

  const drawRef = useRef<((now: number) => void) | null>(null);

  useEffect(() => {
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    const probeCtx = probe.getContext("2d", { willReadFrequently: true });

    const readColors = () => {
      const rootStyle = getComputedStyle(document.documentElement);
      const primary = parseRgbTriplet(
        rootStyle.getPropertyValue("--cover-rgb").trim(),
        [112, 134, 214],
      );
      const secondary = parseRgbTriplet(
        rootStyle.getPropertyValue("--cover-rgb-2").trim(),
        primary,
      );
      const fg = resolveCssColorToRgb(
        rootStyle.getPropertyValue("--fg").trim(),
        probeCtx,
        [244, 244, 246],
      );
      colorsRef.current = { primary, secondary, fg };
    };

    readColors();
    const mo = new MutationObserver(() => {
      readColors();
      drawRef.current?.(performance.now());
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-theme", "class"],
    });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = canvas.clientWidth || 320;
    let height = canvas.clientHeight || (compact ? 60 : 80);
    let animPhase = 0;
    let lastTimeMs = performance.now();
    let smoothEnergy = 0;

    const getCloudBuffer = (cw: number, ch: number) => {
      let off = cloudCanvasRef.current;
      if (!off) {
        off = document.createElement("canvas");
        cloudCanvasRef.current = off;
      }
      if (off.width !== cw || off.height !== ch || !cloudImgRef.current) {
        off.width = cw;
        off.height = ch;
        const offCtx = off.getContext("2d");
        if (!offCtx) return null;
        cloudImgRef.current = offCtx.createImageData(cw, ch);
      }
      const offCtx = off.getContext("2d");
      return offCtx ? { off, offCtx, img: cloudImgRef.current } : null;
    };

    const draw = (now: number) => {
      const s = stateRef.current;
      const dt = Math.min(0.05, Math.max(0, (now - lastTimeMs) / 1000));
      lastTimeMs = now;

      ctx.clearRect(0, 0, width, height);
      if (!s.hasPlayedTrack || s.durationSec <= 0) return;

      let ratio = 0;
      if (s.overrideRatio !== null) {
        ratio = Math.max(0, Math.min(1, s.overrideRatio));
      } else if (s.isPlaying && !s.isRemoteControlling) {
        ratio = Math.max(0, Math.min(1, audioEngine.currentTime() / s.durationSec));
      } else if (s.isPlaying && s.isRemoteControlling) {
        const elapsed = Math.max(0, (now - remoteSyncRef.current.stamp) / 1000);
        ratio = Math.max(
          0,
          Math.min(1, (remoteSyncRef.current.sec + elapsed) / s.durationSec),
        );
      } else {
        ratio = Math.max(0, Math.min(1, s.positionSec / s.durationSec));
      }

      if (ratio <= 0.0005) return;

      const reduced = isEffectiveReducedMotion(s.reducedMotion);
      const energy =
        s.isPlaying && !reduced
          ? audioEngine.getAudioEnergy()
          : { bass: 0, mid: 0, treble: 0, level: 0 };
      smoothEnergy += (energy.level - smoothEnergy) * 0.14;

      if (s.isPlaying && !reduced) {
        animPhase += dt * (0.9 + energy.bass * 1.15);
      }

      const { primary, secondary, fg } = colorsRef.current;
      const rgb = s.timelineAccentColor ? primary : fg;
      const rgb2 = s.timelineAccentColor ? secondary : fg;
      const rgba = (c: RgbTuple, a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

      const startAlpha = s.timelineAccentColor ? (s.compact ? 0.16 : 0.14) : 0.075;
      const endAlpha = s.timelineAccentColor ? (s.compact ? 0.36 : 0.28) : 0.16;
      const edgeX = width * ratio;
      const effect = s.playerFillEdgeEffect;

      if (effect === "off") {
        const fillGrad = ctx.createLinearGradient(0, 0, edgeX, 0);
        fillGrad.addColorStop(0, rgba(rgb, startAlpha));
        fillGrad.addColorStop(1, rgba(rgb, endAlpha));
        ctx.fillStyle = fillGrad;
        ctx.fillRect(0, 0, edgeX, height);

        const lineAlpha = s.timelineAccentColor ? 0.75 : 0.55;
        ctx.fillStyle = rgba(rgb, lineAlpha);
        const lineX = Math.max(0, Math.min(width - 2, edgeX - 1));
        ctx.fillRect(lineX, 0, 2, height);
        return;
      }

      if (effect === "cloud") {
        const bandLeft = Math.min(edgeX, s.compact ? 18 : 28);
        const bandRight = s.compact ? 30 : 48;
        const solidEndX = Math.max(0, edgeX - bandLeft);

        if (solidEndX > 0.5) {
          const fillGrad = ctx.createLinearGradient(0, 0, solidEndX, 0);
          fillGrad.addColorStop(0, rgba(rgb, startAlpha));
          fillGrad.addColorStop(1, rgba(rgb, endAlpha));
          ctx.fillStyle = fillGrad;
          ctx.fillRect(0, 0, solidEndX, height);
        }

        const cw = s.renderQuality === "low" ? 28 : s.compact ? 36 : 48;
        const ch = s.renderQuality === "low" ? 12 : s.compact ? 16 : 22;
        const buf = getCloudBuffer(cw, ch);
        if (buf) {
          const { off, offCtx, img } = buf;
          const data = img.data;
          const tShiftX = animPhase * 0.42;
          const tShiftY = animPhase * 0.19;
          const energyBoost = 1 + smoothEnergy * 0.25;

          for (let py = 0; py < ch; py++) {
            const v = py / Math.max(1, ch - 1);
            for (let px = 0; px < cw; px++) {
              const u = px / Math.max(1, cw - 1);
              const n = fbm2(u * 3.8 - tShiftX, v * 3.1 + tShiftY);
              const n2 = fbm2(u * 2.2 + tShiftX * 0.6 + 5.2, v * 4.4 - tShiftY * 0.8);
              const cloud = n * 0.65 + n2 * 0.35;

              const leftBlend = smoothstep(0.0, 0.28, u);
              const rightFade = 1 - smoothstep(0.68, 1.0, u);
              const baseFalloff = 1 - smoothstep(0.06, 0.94, u);
              const displaced = baseFalloff + (cloud - 0.46) * 0.95 * leftBlend * energyBoost;
              const density = Math.max(0, Math.min(1, displaced)) * rightFade;
              const finalDensity = density * leftBlend + baseFalloff * (1 - leftBlend);

              const mixColor = Math.max(0, Math.min(1, u * 0.75 + (cloud - 0.5) * 0.5));
              const r = Math.round(rgb[0] + (rgb2[0] - rgb[0]) * mixColor);
              const g = Math.round(rgb[1] + (rgb2[1] - rgb[1]) * mixColor);
              const b = Math.round(rgb[2] + (rgb2[2] - rgb[2]) * mixColor);
              const alpha = Math.round(
                Math.max(0, Math.min(1, finalDensity * (endAlpha + 0.04 * smoothEnergy))) * 255,
              );

              const idx = (py * cw + px) * 4;
              data[idx] = r;
              data[idx + 1] = g;
              data[idx + 2] = b;
              data[idx + 3] = alpha;
            }
          }

          offCtx.putImageData(img, 0, 0);
          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = s.renderQuality === "low" ? "low" : "high";
          ctx.drawImage(off, solidEndX, 0, bandLeft + bandRight, height);
          ctx.restore();
        }
        return;
      }

      // effect === "billow" ("Мягкое пламя")
      const bandLeft = Math.min(edgeX, s.compact ? 16 : 26);
      const solidEndX = Math.max(0, edgeX - bandLeft);

      const baseGrad = ctx.createLinearGradient(0, 0, edgeX + 4, 0);
      baseGrad.addColorStop(0, rgba(rgb, startAlpha));
      baseGrad.addColorStop(Math.max(0, (solidEndX - 1) / Math.max(1, edgeX + 4)), rgba(rgb, endAlpha));
      baseGrad.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, edgeX + 4, height);

      const layers = s.renderQuality === "low" ? 2 : 3;
      const steps = s.compact ? 16 : 24;
      const useBlur = s.renderQuality !== "low" && typeof ctx.filter === "string";

      ctx.save();
      if (useBlur) {
        ctx.filter = s.compact ? "blur(4px)" : "blur(6px)";
      }

      for (let layer = 0; layer < layers; layer++) {
        const reach = (s.compact ? 14 : 22) + layer * (s.compact ? 6 : 9) + smoothEnergy * 8;
        const layerAlpha =
          (s.timelineAccentColor ? (s.compact ? 0.24 : 0.20) : 0.13) *
          (1 - layer * 0.24);
        const layerColor = layer === 1 ? rgb2 : rgb;

        const lg = ctx.createLinearGradient(solidEndX, 0, edgeX + reach, 0);
        lg.addColorStop(0, rgba(layerColor, layerAlpha * 0.9));
        lg.addColorStop(0.45, rgba(layerColor, layerAlpha));
        lg.addColorStop(1, rgba(layerColor, 0));
        ctx.fillStyle = lg;

        ctx.beginPath();
        ctx.moveTo(solidEndX, -14);
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const y = -14 + frac * (height + 28);
          const wave =
            0.5 +
            0.26 * Math.sin(frac * 6.2 - animPhase * (1.7 + layer * 0.45) + layer * 2.1) +
            0.16 * Math.sin(frac * 11.4 + animPhase * (1.25 - layer * 0.2) + layer * 0.9) +
            0.08 * Math.cos(frac * 3.7 - animPhase * 0.9 + layer);
          const tipX = edgeX + reach * (0.25 + 0.75 * wave);
          ctx.lineTo(tipX, y);
        }
        ctx.lineTo(solidEndX, height + 14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };

    drawRef.current = draw;

    const resize = () => {
      const dpr = getScaledDpr(stateRef.current.renderQuality, 2, 1.25);
      width = Math.max(1, canvas.clientWidth);
      height = Math.max(1, canvas.clientHeight);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    return () => {
      drawRef.current = null;
      ro.disconnect();
    };
  }, [compact, renderQuality]);

  useEffect(() => {
    const shouldAnimate =
      hasPlayedTrack && !appInBackground && (isPlaying || overrideRatio !== null);
    if (!shouldAnimate) {
      drawRef.current?.(performance.now());
      return;
    }

    let rafId = 0;
    let lastDrawMs = 0;
    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      if (document.hidden || stateRef.current.appInBackground) return;
      const minInterval = getTargetFrameIntervalMs(stateRef.current.animationFps);
      if (minInterval > 0 && lastDrawMs > 0 && now - lastDrawMs < minInterval * 0.9) {
        return;
      }
      lastDrawMs = now;
      drawRef.current?.(now);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasPlayedTrack, isPlaying, overrideRatio, appInBackground, animationFps]);

  useEffect(() => {
    drawRef.current?.(performance.now());
  }, [
    positionSec,
    durationSec,
    hasPlayedTrack,
    overrideRatio,
    timelineAccentColor,
    playerFillEdgeEffect,
    renderQuality,
    reducedMotion,
    isRemoteControlling,
  ]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 h-full w-full"
    />
  );
}
