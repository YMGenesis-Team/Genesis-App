import { useEffect, type RefObject } from "react";

interface UseCoverTiltOptions {
  active: boolean;
  maxDeg: number;
  sensitivity: number;
  smoothing: number;
  autoRecenter: boolean;
  invert: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  glareRef: RefObject<HTMLDivElement | null>;
}

function normalizeDelta(raw: number): number {
  let d = raw;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export function useCoverTilt({
  active,
  maxDeg,
  sensitivity,
  smoothing,
  autoRecenter,
  invert,
  containerRef,
  glareRef,
}: UseCoverTiltOptions) {
  useEffect(() => {
    const container = containerRef.current;
    const glare = glareRef.current;

    if (!active || typeof window === "undefined") {
      if (container) {
        container.style.transform = "";
      }
      if (glare) {
        glare.style.opacity = "0";
      }
      return;
    }

    let baseBeta: number | null = null;
    let baseGamma: number | null = null;
    let curBeta: number | null = null;
    let curGamma: number | null = null;
    let rx = 0;
    let ry = 0;
    let rafId = 0;

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      if (baseBeta === null || baseGamma === null) {
        baseBeta = e.beta;
        baseGamma = e.gamma;
      }
      curBeta = e.beta;
      curGamma = e.gamma;
    };

    const tick = () => {
      let targetRx = 0;
      let targetRy = 0;

      if (
        baseBeta !== null &&
        baseGamma !== null &&
        curBeta !== null &&
        curGamma !== null
      ) {
        const dBeta = normalizeDelta(curBeta - baseBeta);
        const dGamma = normalizeDelta(curGamma - baseGamma);

        if (autoRecenter) {
          baseBeta += dBeta * 0.008;
          baseGamma += dGamma * 0.008;
        }

        const sign = invert ? -1 : 1;
        // Soft tanh clamp so angles smoothly saturate at +-maxDeg
        const normX = Math.tanh((dBeta * sensitivity) / 28);
        const normY = Math.tanh((dGamma * sensitivity) / 28);

        targetRx = -normX * maxDeg * sign;
        targetRy = normY * maxDeg * sign;
      }

      rx += (targetRx - rx) * smoothing;
      ry += (targetRy - ry) * smoothing;

      const el = containerRef.current;
      if (el) {
        el.style.transform = `perspective(860px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      }

      const gEl = glareRef.current;
      if (gEl) {
        const safeMax = Math.max(1, maxDeg);
        const nx = ry / safeMax; // -1..1
        const ny = -rx / safeMax; // -1..1
        const mag = Math.min(1, Math.hypot(nx, ny));
        const gx = 50 + nx * 38;
        const gy = 50 + ny * 38;
        gEl.style.background = `radial-gradient(circle at ${gx.toFixed(1)}% ${gy.toFixed(1)}%, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.08) 32%, transparent 66%)`;
        gEl.style.opacity = (mag * 0.72).toFixed(3);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener("deviceorientation", onOrientation, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      window.cancelAnimationFrame(rafId);
      const el = containerRef.current;
      if (el) {
        el.style.transform = "";
      }
      const gEl = glareRef.current;
      if (gEl) {
        gEl.style.opacity = "0";
      }
    };
  }, [active, maxDeg, sensitivity, smoothing, autoRecenter, invert, containerRef, glareRef]);
}
