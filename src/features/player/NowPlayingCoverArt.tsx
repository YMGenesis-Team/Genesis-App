import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Disc } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { audioEngine } from "../../audio/audioEngine";
import { useAppStore, type NowPlayingCoverEffect } from "../../store/appStore";
import {
  getTargetFrameIntervalMs,
  isEffectiveReducedMotion,
} from "../../utils/animationPerf";
import { useCoverTilt } from "./useCoverTilt";

interface NowPlayingCoverArtProps {
  coverUrl: string | null;
  title: string;
  effect: NowPlayingCoverEffect;
  dissolveStrength?: number;
  dissolveSpeed?: number;
  dissolveAudioReactive?: boolean;
  pulseStrength?: number;
  tiltActive?: boolean;
  isPlaying: boolean;
  className?: string;
  roundedClassName?: string;
  iconSize?: number;
  children?: ReactNode;
}

interface EdgeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  useSecondary: boolean;
}

function readCoverRgb(varName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
  return raw || fallback;
}

function spawnEdgeParticle(
  w: number,
  h: number,
  pad: number,
  strength: number,
): EdgeParticle {
  const innerW = Math.max(16, w - pad * 2);
  const innerH = Math.max(16, h - pad * 2);
  const edge = Math.floor(Math.random() * 4);
  const insetDepth = 4 + Math.random() * (6 + strength * 14);
  const speed = 12 + Math.random() * (18 + strength * 22);
  const drift = (Math.random() - 0.5) * 14;

  let x = pad;
  let y = pad;
  let vx = 0;
  let vy = 0;

  if (edge === 0) {
    // Top edge
    x = pad + Math.random() * innerW;
    y = pad + insetDepth;
    vx = drift;
    vy = -speed;
  } else if (edge === 1) {
    // Right edge
    x = pad + innerW - insetDepth;
    y = pad + Math.random() * innerH;
    vx = speed;
    vy = drift;
  } else if (edge === 2) {
    // Bottom edge
    x = pad + Math.random() * innerW;
    y = pad + innerH - insetDepth;
    vx = drift;
    vy = speed;
  } else {
    // Left edge
    x = pad + insetDepth;
    y = pad + Math.random() * innerH;
    vx = -speed;
    vy = drift;
  }

  return {
    x,
    y,
    vx,
    vy,
    life: 0,
    maxLife: 0.75 + Math.random() * 1.1,
    size: 1.3 + Math.random() * (1.8 + strength * 1.6),
    useSecondary: Math.random() > 0.55,
  };
}

export function NowPlayingCoverArt({
  coverUrl,
  title,
  effect,
  dissolveStrength = 0.65,
  dissolveSpeed = 1,
  dissolveAudioReactive = true,
  pulseStrength = 0.7,
  tiltActive = false,
  isPlaying,
  className = "",
  roundedClassName = "rounded-2xl",
  iconSize = 80,
  children,
}: NowPlayingCoverArtProps) {
  const {
    animationFps,
    reducedMotion,
    appInBackground,
    npCoverTiltEnabled,
    npCoverTiltMaxDeg,
    npCoverTiltSensitivity,
    npCoverTiltSmoothing,
    npCoverTiltGlare,
    npCoverTiltAutoRecenter,
    npCoverTiltInvert,
  } = useAppStore(
    useShallow((s) => ({
      animationFps: s.animationFps,
      reducedMotion: s.reducedMotion,
      appInBackground: s.appInBackground,
      npCoverTiltEnabled: s.npCoverTiltEnabled,
      npCoverTiltMaxDeg: s.npCoverTiltMaxDeg,
      npCoverTiltSensitivity: s.npCoverTiltSensitivity,
      npCoverTiltSmoothing: s.npCoverTiltSmoothing,
      npCoverTiltGlare: s.npCoverTiltGlare,
      npCoverTiltAutoRecenter: s.npCoverTiltAutoRecenter,
      npCoverTiltInvert: s.npCoverTiltInvert,
    })),
  );

  const filterId = useId().replace(/:/g, "_");
  const containerRef = useRef<HTMLDivElement>(null);
  const auraRef = useRef<HTMLDivElement>(null);
  const artLayerRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);
  const noiseOffsetRef = useRef<SVGFEOffsetElement>(null);
  const noiseColorRef = useRef<SVGFEColorMatrixElement>(null);
  const dispMapRef = useRef<SVGFEDisplacementMapElement>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number } | null>(null);

  const effectiveReduced = isEffectiveReducedMotion(reducedMotion);
  const isDissolve = effect === "dissolve";
  const isPulse = effect === "pulse";
  const gyroTiltRunning = Boolean(
    tiltActive && npCoverTiltEnabled && !effectiveReduced && !appInBackground,
  );

  useCoverTilt({
    active: gyroTiltRunning,
    maxDeg: npCoverTiltMaxDeg,
    sensitivity: npCoverTiltSensitivity,
    smoothing: npCoverTiltSmoothing,
    autoRecenter: npCoverTiltAutoRecenter,
    invert: npCoverTiltInvert,
    containerRef,
    glareRef,
  });

  // Edge-only mask geometry in 200x200 SVG viewBox coordinates
  const edgeInset = Math.round(7 + dissolveStrength * 9); // 9 .. 16
  const coreInset = Math.round(edgeInset + 8 + dissolveStrength * 11); // 19 .. 35
  const baseDispScale = Math.round(10 + dissolveStrength * 22); // 14 .. 32

  // Procedural Dissolve is always animated (unless reduced motion or backgrounded);
  // Pulse animates when audio is playing.
  const shouldRunLoop =
    !effectiveReduced &&
    !appInBackground &&
    (isDissolve || (isPulse && isPlaying));

  useEffect(() => {
    const artEl = artLayerRef.current;
    const auraEl = auraRef.current;
    const canvas = particleCanvasRef.current;

    if (!shouldRunLoop) {
      if (artEl) artEl.style.transform = "";
      if (auraEl) {
        auraEl.style.transform = "";
        auraEl.style.opacity = "";
      }
      if (canvas) {
        const ctx = canvas.getContext("2d");
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    let rafId = 0;
    let lastDraw = 0;
    let lastStep = performance.now();
    let phase = Math.random() * 100;
    let smoothBass = 0;
    let smoothEnergy = 0;
    let spawnCarry = 0;
    const particles: EdgeParticle[] = [];
    const frameInterval = getTargetFrameIntervalMs(animationFps);

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (frameInterval > 0 && now - lastDraw < frameInterval) return;
      lastDraw = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastStep) / 1000));
      lastStep = now;

      if (isPlaying && ((isDissolve && dissolveAudioReactive) || isPulse)) {
        const audioEnergy = audioEngine.getAudioEnergy();
        smoothBass += (audioEnergy.bass - smoothBass) * 0.24;
        smoothEnergy += (audioEnergy.level - smoothEnergy) * 0.2;
      } else {
        smoothBass *= 0.88;
        smoothEnergy *= 0.88;
      }

      if (isPulse) {
        const s = 1 + smoothBass * 0.045 * pulseStrength;
        if (artEl) {
          artEl.style.transform = `scale(${s.toFixed(4)})`;
        }
        if (auraEl) {
          const auraScale = 1.04 + smoothBass * 0.16 * pulseStrength;
          const auraOpacity = Math.min(
            0.95,
            0.38 + smoothBass * 0.55 * pulseStrength,
          );
          auraEl.style.transform = `scale(${auraScale.toFixed(4)})`;
          auraEl.style.opacity = auraOpacity.toFixed(3);
        }
        return;
      }

      if (isDissolve) {
        // Audio-reactive rhythm modulates the procedural animation speed on top of base dissolveSpeed
        const beatSpeedMult =
          dissolveAudioReactive && isPlaying
            ? 1 + smoothBass * 2.6 + smoothEnergy * 0.85
            : 1;
        const effectiveSpeed = Math.max(0.15, dissolveSpeed * beatSpeedMult);
        phase += dt * effectiveSpeed;

        const dx = Math.sin(phase * 0.85) * 20 + Math.cos(phase * 0.37) * 8;
        const dy = Math.cos(phase * 0.67) * 20 + Math.sin(phase * 0.29) * 8;
        const hueDeg = (phase * 58) % 360;
        const dynDisp =
          baseDispScale *
          (1 +
            0.12 * Math.sin(phase * 1.4) +
            (dissolveAudioReactive ? smoothBass * 0.48 : 0));

        if (noiseOffsetRef.current) {
          noiseOffsetRef.current.setAttribute("dx", dx.toFixed(2));
          noiseOffsetRef.current.setAttribute("dy", dy.toFixed(2));
        }
        if (noiseColorRef.current) {
          noiseColorRef.current.setAttribute("values", hueDeg.toFixed(1));
        }
        if (dispMapRef.current) {
          dispMapRef.current.setAttribute("scale", dynDisp.toFixed(2));
        }

        if (auraEl) {
          const auraOpacity = Math.min(
            0.82,
            0.22 * dissolveStrength +
              0.05 * Math.sin(phase * 1.1) +
              (dissolveAudioReactive ? smoothBass * 0.38 * dissolveStrength : 0),
          );
          auraEl.style.opacity = auraOpacity.toFixed(3);
        }

        // Procedural perimeter particles drifting outward only from cover edges
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const targetW = Math.max(64, Math.round(rect.width));
          const targetH = Math.max(64, Math.round(rect.height));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const pad = Math.min(18, Math.round(canvas.width * 0.06));
            const spawnRate = (14 + dissolveStrength * 22) * effectiveSpeed;
            spawnCarry += dt * spawnRate;
            const maxParticles = Math.round(28 + dissolveStrength * 44);
            while (spawnCarry >= 1) {
              spawnCarry -= 1;
              if (particles.length < maxParticles) {
                particles.push(
                  spawnEdgeParticle(
                    canvas.width,
                    canvas.height,
                    pad,
                    dissolveStrength,
                  ),
                );
              }
            }

            const rgb1 = readCoverRgb("--cover-rgb", "124, 92, 255");
            const rgb2 = readCoverRgb("--cover-rgb-2", rgb1);

            for (let i = particles.length - 1; i >= 0; i -= 1) {
              const p = particles[i];
              p.life += dt * Math.max(0.55, effectiveSpeed * 0.85);
              if (p.life >= p.maxLife) {
                particles.splice(i, 1);
                continue;
              }
              p.x += p.vx * dt * effectiveSpeed;
              p.y += p.vy * dt * effectiveSpeed;
              const t = p.life / p.maxLife;
              const alpha = (1 - t) * (1 - t) * (0.45 + dissolveStrength * 0.4);
              const r = Math.max(0.4, p.size * (1 - t * 0.45));
              ctx.fillStyle = `rgba(${p.useSecondary ? rgb2 : rgb1}, ${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    shouldRunLoop,
    isDissolve,
    isPulse,
    isPlaying,
    pulseStrength,
    dissolveStrength,
    dissolveSpeed,
    dissolveAudioReactive,
    baseDispScale,
    animationFps,
  ]);

  return (
    <div
      ref={containerRef}
      onMouseMove={
        isPulse && !effectiveReduced && !gyroTiltRunning
          ? (e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              const nx = (e.clientX - rect.left) / rect.width - 0.5;
              const ny = (e.clientY - rect.top) / rect.height - 0.5;
              setTilt({ rx: -ny * 9, ry: nx * 9 });
            }
          : undefined
      }
      onMouseLeave={isPulse && !gyroTiltRunning ? () => setTilt(null) : undefined}
      style={
        gyroTiltRunning
          ? { willChange: "transform" }
          : isPulse && tilt
            ? {
                transform: `perspective(820px) rotateX(${tilt.rx.toFixed(
                  2,
                )}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
              }
            : undefined
      }
      className={`relative aspect-square w-full ${
        gyroTiltRunning ? "" : "transition-transform duration-300 ease-out"
      } ${className}`}
    >
      {/* Ambient glow / pulse aura behind artwork */}
      {(isPulse || isDissolve) && (
        <div
          ref={auraRef}
          aria-hidden="true"
          style={{
            background:
              "radial-gradient(circle at center, rgba(var(--cover-rgb), 0.58) 0%, rgba(var(--cover-rgb-2), 0.28) 52%, transparent 74%)",
            opacity: isPulse
              ? 0.45 * pulseStrength + 0.15
              : 0.26 * dissolveStrength,
          }}
          className="pointer-events-none -inset-7 absolute -z-10 rounded-full blur-2xl transition-opacity duration-500"
        />
      )}

      {/* Edge-only procedural particle canvas for Dissolve */}
      {isDissolve && (
        <canvas
          ref={particleCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute -inset-4 z-10 h-[calc(100%+32px)] w-[calc(100%+32px)]"
        />
      )}

      {/* Main Artwork Frame */}
      <div
        ref={artLayerRef}
        className={`relative h-full w-full ${
          isDissolve
            ? "overflow-visible"
            : `overflow-hidden ${roundedClassName} bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.65)]`
        }`}
      >
        {isDissolve ? (
          coverUrl ? (
            <svg
              viewBox="0 0 200 200"
              aria-label={title}
              className="h-full w-full overflow-visible"
            >
              <defs>
                <filter
                  id={`dissolve-edge-${filterId}`}
                  x="-35%"
                  y="-35%"
                  width="170%"
                  height="170%"
                  colorInterpolationFilters="sRGB"
                >
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.065"
                    numOctaves="3"
                    seed="7"
                    result="noise"
                  />
                  <feOffset
                    ref={noiseOffsetRef}
                    in="noise"
                    dx="0"
                    dy="0"
                    result="shiftedNoise"
                  />
                  <feColorMatrix
                    ref={noiseColorRef}
                    in="shiftedNoise"
                    type="hueRotate"
                    values="0"
                    result="morphNoise"
                  />
                  <feDisplacementMap
                    ref={dispMapRef}
                    in="SourceGraphic"
                    in2="morphNoise"
                    scale={baseDispScale}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="warped"
                  />
                  <feGaussianBlur in="warped" stdDeviation="1.4" />
                </filter>

                {/* Unfiltered inner solid core keeps artwork crisp; only the outer perimeter dissolves */}
                <mask
                  id={`dissolve-mask-${filterId}`}
                  maskUnits="userSpaceOnUse"
                  x="-40"
                  y="-40"
                  width="280"
                  height="280"
                >
                  <rect
                    x={edgeInset}
                    y={edgeInset}
                    width={200 - edgeInset * 2}
                    height={200 - edgeInset * 2}
                    rx={18}
                    fill="white"
                    filter={`url(#dissolve-edge-${filterId})`}
                  />
                  <rect
                    x={coreInset}
                    y={coreInset}
                    width={200 - coreInset * 2}
                    height={200 - coreInset * 2}
                    rx={12}
                    fill="white"
                  />
                </mask>
              </defs>

              <image
                href={coverUrl}
                x="0"
                y="0"
                width="200"
                height="200"
                preserveAspectRatio="xMidYMid slice"
                mask={`url(#dissolve-mask-${filterId})`}
              />
            </svg>
          ) : (
            <div className="flex h-full w-full items-center justify-center rounded-2xl bg-surface text-subtle">
              <Disc size={iconSize} weight="duotone" />
            </div>
          )
        ) : coverUrl ? (
          <img
            src={coverUrl}
            alt={title}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-surface text-subtle">
            <Disc size={iconSize} weight="duotone" />
          </div>
        )}
        {gyroTiltRunning && npCoverTiltGlare && !isDissolve && (
          <div
            ref={glareRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] mix-blend-screen"
          />
        )}
        {children}
      </div>
    </div>
  );
}
