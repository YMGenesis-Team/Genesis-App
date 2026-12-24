import { useEffect, useRef } from "react";
import * as THREE from "three";
import { audioEngine } from "../../audio/audioEngine";
import { useAppStore, type BackdropStyle } from "../../store/appStore";
import {
  getScaledDpr,
  getTargetFrameIntervalMs,
  isEffectiveReducedMotion,
} from "../../utils/animationPerf";
import {
  getEffectiveAnimationFps,
  getEffectiveRenderQuality,
} from "../../utils/powerSaving";
import { isMobilePlatform } from "../../utils/isMobile";

interface AudioBackdrop3DProps {
  isPlaying: boolean;
  coverRgb: string | null;
  secondaryRgb?: string | null;
  coverUrl?: string | null;
  style?: BackdropStyle;
  intensity?: number;
  paused?: boolean;
}

function parseColor(rgb: string | null, fallbackHue = 0.7): THREE.Color {
  const fallback = new THREE.Color().setHSL(fallbackHue, 0.55, 0.42);
  if (!rgb) return fallback;
  const parts = rgb
    .split(",")
    .map((n) => Math.max(0, Math.min(255, Number(n.trim()))));
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return fallback;
  }
  const col = new THREE.Color(parts[0] / 255, parts[1] / 255, parts[2] / 255);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  // Keep exact hue and saturation (including gray/silver/white); lift pitch-black slightly.
  const safeSat = hsl.s < 0.08 ? hsl.s : Math.min(0.92, hsl.s * 1.08);
  const safeLight = Math.max(0.24, Math.min(0.72, hsl.l));
  return new THREE.Color().setHSL(hsl.h, safeSat, safeLight);
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uBass;
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;

  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    float t = uTime * 0.28;

    float w1 = sin(uv.x * 3.1 + t + sin(uv.y * 2.4 - t * 0.7));
    float w2 = cos(uv.x * 2.2 - t * 0.8 + cos(uv.y * 3.2 + t * 0.5));
    float w3 = sin((uv.x + uv.y) * 4.0 + t * 1.15);

    float flow = smoothstep(-0.6, 1.1, (w1 * 0.45 + w2 * 0.35 + w3 * 0.2));
    float waveBand = exp(-pow((uv.y - 0.52 + w1 * (0.14 + uBass * 0.1)) * 3.2, 2.0));

    vec3 col = mix(uColorA, uColorB, flow);
    float glow = (flow * 0.32 + waveBand * (0.45 + uEnergy * 0.42));

    float vig = 1.0 - smoothstep(0.18, 0.94, distance(uv, vec2(0.54, 0.42)));
    float alpha = glow * vig * uOpacity;

    gl_FragColor = vec4(col * 0.95, clamp(alpha, 0.0, 0.44));
  }
`;

export function AudioBackdrop3D({
  isPlaying,
  coverRgb,
  secondaryRgb = null,
  coverUrl = null,
  style = "shader",
  intensity = 0.42,
  paused = false,
}: AudioBackdrop3DProps) {
  const appInBackground = useAppStore((s) => s.appInBackground);
  const rawAnimationFps = useAppStore((s) => s.animationFps);
  const rawRenderQuality = useAppStore((s) => s.renderQuality);
  const effectivePowerSaving = useAppStore((s) => s.effectivePowerSaving);
  const animationFps = getEffectiveAnimationFps(rawAnimationFps, effectivePowerSaving);
  const renderQuality = getEffectiveRenderQuality(rawRenderQuality, effectivePowerSaving);
  const reducedMotionSetting = useAppStore((s) => s.reducedMotion);
  const backdropDimOnPause = useAppStore((s) => s.backdropDimOnPause);
  const reducedMotion = isEffectiveReducedMotion(reducedMotionSetting);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(isPlaying);
  const dimOnPauseRef = useRef(backdropDimOnPause);
  const pausedRef = useRef(paused || appInBackground);
  const fpsRef = useRef(animationFps);
  const targetColorARef = useRef(parseColor(coverRgb, 0.7));
  const targetColorBRef = useRef(parseColor(secondaryRgb ?? coverRgb, 0.82));
  const intensityRef = useRef(intensity);
  const syncLoopRef = useRef<(() => void) | null>(null);

  fpsRef.current = animationFps;

  useEffect(() => {
    playingRef.current = isPlaying;
    syncLoopRef.current?.();
  }, [isPlaying]);

  useEffect(() => {
    dimOnPauseRef.current = backdropDimOnPause;
    syncLoopRef.current?.();
  }, [backdropDimOnPause]);

  useEffect(() => {
    pausedRef.current = paused || appInBackground;
    syncLoopRef.current?.();
  }, [paused, appInBackground]);

  useEffect(() => {
    targetColorARef.current = parseColor(coverRgb, 0.7);
    syncLoopRef.current?.();
  }, [coverRgb]);

  useEffect(() => {
    targetColorBRef.current = parseColor(secondaryRgb ?? coverRgb, 0.82);
    syncLoopRef.current?.();
  }, [secondaryRgb, coverRgb]);

  useEffect(() => {
    intensityRef.current = intensity;
    syncLoopRef.current?.();
  }, [intensity]);

  useEffect(() => {
    if (style !== "shader" || reducedMotion) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const mobile = isMobilePlatform();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: true,
        powerPreference: mobile || effectivePowerSaving ? "low-power" : "high-performance",
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(getScaledDpr(renderQuality, 1.5, 1.0));
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const geo = new THREE.PlaneGeometry(2, 2);
    const uniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uBass: { value: 0 },
      uOpacity: { value: 0 },
      uColorA: { value: targetColorARef.current.clone() },
      uColorB: { value: targetColorBRef.current.clone() },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
    });

    scene.add(new THREE.Mesh(geo, mat));

    let contextLost = false;
    const updateSize = () => {
      if (contextLost) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      if (!playingRef.current && !dimOnPauseRef.current) {
        renderer.render(scene, camera);
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    const clock = new THREE.Clock();
    let lastDrawMs = 0;
    let loopRunning = false;

    const getColorDelta = () =>
      Math.abs(uniforms.uColorA.value.r - targetColorARef.current.r) +
      Math.abs(uniforms.uColorA.value.g - targetColorARef.current.g) +
      Math.abs(uniforms.uColorA.value.b - targetColorARef.current.b) +
      Math.abs(uniforms.uColorB.value.r - targetColorBRef.current.r) +
      Math.abs(uniforms.uColorB.value.g - targetColorBRef.current.g) +
      Math.abs(uniforms.uColorB.value.b - targetColorBRef.current.b);

    const needsStaticSettle = () => {
      if (dimOnPauseRef.current) return false;
      const targetOp = intensityRef.current;
      return (
        Math.abs(uniforms.uOpacity.value - targetOp) >= 0.002 ||
        uniforms.uEnergy.value >= 0.005 ||
        uniforms.uBass.value >= 0.005 ||
        getColorDelta() >= 0.002
      );
    };

    const tick = () => {
      if (document.hidden || pausedRef.current || contextLost) {
        syncLoop();
        return;
      }
      const now = performance.now();
      const minInterval = getTargetFrameIntervalMs(fpsRef.current);
      if (minInterval > 0 && lastDrawMs > 0 && now - lastDrawMs < minInterval * 0.9) {
        return;
      }
      lastDrawMs = now;
      const dt = Math.min(clock.getDelta(), 0.05);
      const isActivelyPlaying = playingRef.current;
      const energy = isActivelyPlaying
        ? audioEngine.getAudioEnergy()
        : { level: 0, bass: 0 };
      const targetOp =
        isActivelyPlaying || !dimOnPauseRef.current ? intensityRef.current : 0.0;

      uniforms.uOpacity.value += (targetOp - uniforms.uOpacity.value) * 0.04;
      uniforms.uEnergy.value += (energy.level - uniforms.uEnergy.value) * 0.1;
      uniforms.uBass.value += (energy.bass - uniforms.uBass.value) * 0.1;

      uniforms.uColorA.value.lerp(targetColorARef.current, 0.04);
      uniforms.uColorB.value.lerp(targetColorBRef.current, 0.04);

      if (isActivelyPlaying) {
        uniforms.uTime.value += dt * (1.0 + energy.bass * 1.4);
      } else if (dimOnPauseRef.current) {
        if (uniforms.uOpacity.value < 0.002) {
          uniforms.uOpacity.value = 0;
          renderer.clear();
          syncLoop();
          return;
        }
      } else if (!needsStaticSettle()) {
        uniforms.uOpacity.value = targetOp;
        uniforms.uEnergy.value = 0;
        uniforms.uBass.value = 0;
        uniforms.uColorA.value.copy(targetColorARef.current);
        uniforms.uColorB.value.copy(targetColorBRef.current);
        renderer.render(scene, camera);
        loopRunning = false;
        renderer.setAnimationLoop(null);
        return;
      }

      renderer.render(scene, camera);
    };

    const syncLoop = () => {
      const shouldRun =
        !document.hidden &&
        !pausedRef.current &&
        !contextLost &&
        (playingRef.current ||
          (dimOnPauseRef.current && uniforms.uOpacity.value >= 0.002) ||
          needsStaticSettle());
      if (shouldRun && !loopRunning) {
        loopRunning = true;
        clock.getDelta();
        renderer.setAnimationLoop(tick);
      } else if (!shouldRun && loopRunning) {
        loopRunning = false;
        renderer.setAnimationLoop(null);
      }
    };

    syncLoopRef.current = syncLoop;
    const onVis = () => {
      syncLoop();
    };
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      syncLoop();
    };
    const onContextRestored = () => {
      contextLost = false;
      updateSize();
      if (pausedRef.current || (!playingRef.current && !dimOnPauseRef.current)) {
        renderer.render(scene, camera);
      }
      syncLoop();
    };
    document.addEventListener("visibilitychange", onVis);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);
    syncLoop();

    return () => {
      syncLoopRef.current = null;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      geo.dispose();
      mat.dispose();
      renderer.dispose();
    };
  }, [style, renderQuality, reducedMotion]);

  if (style === "off") return null;

  const bright = isPlaying || !backdropDimOnPause;

  if (style === "gradient" || (style === "shader" && reducedMotion)) {
    const rgbA = coverRgb || "112, 134, 214";
    const rgbB = secondaryRgb || rgbA;
    const alphaA = bright ? Math.min(0.42, intensity * 0.95) : 0.14;
    const alphaB = bright ? Math.min(0.28, intensity * 0.65) : 0.08;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden transition-opacity duration-700"
        style={{
          background: `radial-gradient(120% 85% at 25% 18%, rgba(${rgbA}, ${alphaA}) 0%, transparent 62%), radial-gradient(110% 80% at 80% 72%, rgba(${rgbB}, ${alphaB}) 0%, transparent 66%)`,
        }}
      />
    );
  }

  if (style === "cover_float" || style === "cover_static") {
    if (!coverUrl) return null;
    const opacity = Math.min(0.65, intensity * 1.15);
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <img
          src={coverUrl}
          alt=""
          style={{ opacity: bright ? opacity : opacity * 0.45 }}
          className={`h-full w-full object-cover blur-3xl saturate-150 transition-opacity duration-700 ${
            style === "cover_float" && isPlaying && !reducedMotion
              ? "animate-cover-float"
              : "scale-125"
          }`}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 42%, transparent 10%, rgba(10,11,15,0.72) 100%)",
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      <canvas
        key={`${style}-${renderQuality}-${reducedMotion}`}
        ref={canvasRef}
        className="block h-full w-full"
      />
    </div>
  );
}
