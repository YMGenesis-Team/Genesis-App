import { useEffect, useRef } from "react";
import * as THREE from "three";
import { audioEngine } from "../../audio/audioEngine";
import { useAppStore, type WaveVisualStyle } from "../../store/appStore";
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
import { WaveStage3D } from "./WaveStage3D";

interface WaveVisualStageProps {
  style: WaveVisualStyle;
  isPlaying: boolean;
  coverRgb: string | null;
  secondaryRgb: string | null;
}

function parseRgb(
  rgb: string | null,
  fallback: [number, number, number],
): [number, number, number] {
  if (!rgb) return fallback;
  const parts = rgb
    .split(",")
    .map((n) => Math.max(0, Math.min(255, Number(n.trim()))));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return fallback;
  return [parts[0], parts[1], parts[2]];
}

const YM_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Domain-warped fluid silk/aurora cloud inspired by Yandex Music's "Моя волна"
const YM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uBass;
  uniform float uLevel;
  uniform vec3 uColorA;
  uniform vec3 uColorB;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.02;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    p.x *= 1.35;
    float r = length(p);
    float t = uTime * 0.22;

    // Double domain warp for silky liquid-energy filaments
    vec2 q = vec2(
      fbm(p * 1.4 + vec2(t * 0.7, -t * 0.4)),
      fbm(p * 1.4 + vec2(-t * 0.5, t * 0.6) + 5.2)
    );
    vec2 w = vec2(
      fbm(p * 1.6 + 2.4 * q + vec2(1.7, 9.2) + t * 0.35),
      fbm(p * 1.6 + 2.4 * q + vec2(8.3, 2.8) - t * 0.28)
    );
    float f = fbm(p * 1.3 + 2.2 * w);

    // Organic radial mask that breathes gently with bass
    float radius = 0.88 + uBass * 0.14 + (f - 0.5) * 0.35;
    float mask = smoothstep(radius, 0.08, r);

    // Inner luminous core + swirling color filaments
    float core = exp(-r * r * (2.6 - uLevel * 0.6));
    vec3 col = mix(uColorA, uColorB, smoothstep(0.22, 0.78, f + q.x * 0.25));
    col = mix(col, vec3(1.0), core * (0.16 + uBass * 0.12));

    float alpha = clamp(mask * (0.42 + f * 0.55) + core * 0.22, 0.0, 0.88);
    gl_FragColor = vec4(col, alpha);
  }
`;

function YmOriginalWaveGL({
  isPlaying,
  coverRgb,
  secondaryRgb,
}: {
  isPlaying: boolean;
  coverRgb: string | null;
  secondaryRgb: string | null;
}) {
  const paused = useAppStore(
    (s) => s.appInBackground || s.nowPlayingOpen || s.carModeOpen || s.route.view !== "wave",
  );
  const rawAnimationFps = useAppStore((s) => s.animationFps);
  const rawRenderQuality = useAppStore((s) => s.renderQuality);
  const effectivePowerSaving = useAppStore((s) => s.effectivePowerSaving);
  const animationFps = getEffectiveAnimationFps(rawAnimationFps, effectivePowerSaving);
  const renderQuality = getEffectiveRenderQuality(rawRenderQuality, effectivePowerSaving);
  const reducedMotionSetting = useAppStore((s) => s.reducedMotion);
  const reducedMotion = isEffectiveReducedMotion(reducedMotionSetting);
  const pausedRef = useRef(paused);
  const fpsRef = useRef(animationFps);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(isPlaying);
  const targetA = useRef(new THREE.Color(0.44, 0.53, 0.84));
  const targetB = useRef(new THREE.Color(0.3, 0.37, 0.66));
  const syncLoopRef = useRef<(() => void) | null>(null);

  fpsRef.current = animationFps;

  useEffect(() => {
    pausedRef.current = paused;
    syncLoopRef.current?.();
  }, [paused]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const a = parseRgb(coverRgb, [112, 134, 214]);
    const b = parseRgb(secondaryRgb ?? coverRgb, [76, 94, 168]);
    targetA.current.setRGB(a[0] / 255, a[1] / 255, a[2] / 255);
    targetB.current.setRGB(b[0] / 255, b[1] / 255, b[2] / 255);
  }, [coverRgb, secondaryRgb]);

  useEffect(() => {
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
      uBass: { value: 0 },
      uLevel: { value: 0 },
      uColorA: { value: targetA.current.clone() },
      uColorB: { value: targetB.current.clone() },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: YM_VERT,
      fragmentShader: YM_FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
    });
    scene.add(new THREE.Mesh(geo, mat));

    let contextLost = false;
    const updateSize = () => {
      if (contextLost) return;
      renderer.setSize(
        Math.max(1, container.clientWidth),
        Math.max(1, container.clientHeight),
        false,
      );
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    const clock = new THREE.Clock();
    let lastDrawMs = 0;
    let loopRunning = false;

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
      const energy = playingRef.current
        ? audioEngine.getAudioEnergy()
        : { bass: 0, mid: 0, level: 0 };

      uniforms.uTime.value += dt * (playingRef.current ? 1.0 + energy.bass * 1.1 : 0.35);
      uniforms.uBass.value += (energy.bass - uniforms.uBass.value) * 0.08;
      uniforms.uLevel.value += (energy.level - uniforms.uLevel.value) * 0.08;
      uniforms.uColorA.value.lerp(targetA.current, 0.04);
      uniforms.uColorB.value.lerp(targetB.current, 0.04);

      renderer.render(scene, camera);
    };

    const syncLoop = () => {
      const shouldRun =
        !reducedMotion && !document.hidden && !pausedRef.current && !contextLost;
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
      if (reducedMotion || pausedRef.current) {
        renderer.render(scene, camera);
      }
      syncLoop();
    };
    document.addEventListener("visibilitychange", onVis);
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    if (reducedMotion) {
      renderer.render(scene, camera);
    } else {
      syncLoop();
    }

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
  }, [renderQuality, reducedMotion]);

  return (
    <div ref={containerRef} className="h-full w-full">
      <canvas
        key={`${renderQuality}-${reducedMotion}`}
        ref={canvasRef}
        className="block h-full w-full"
      />
    </div>
  );
}

export function WaveVisualStage({
  style,
  isPlaying,
  coverRgb,
  secondaryRgb,
}: WaveVisualStageProps) {
  const paused = useAppStore(
    (s) => s.appInBackground || s.nowPlayingOpen || s.carModeOpen || s.route.view !== "wave",
  );
  const rawAnimationFps = useAppStore((s) => s.animationFps);
  const rawRenderQuality = useAppStore((s) => s.renderQuality);
  const effectivePowerSaving = useAppStore((s) => s.effectivePowerSaving);
  const animationFps = getEffectiveAnimationFps(rawAnimationFps, effectivePowerSaving);
  const renderQuality = getEffectiveRenderQuality(rawRenderQuality, effectivePowerSaving);
  const reducedMotionSetting = useAppStore((s) => s.reducedMotion);
  const reducedMotion = isEffectiveReducedMotion(reducedMotionSetting);
  const pausedRef = useRef(paused);
  const fpsRef = useRef(animationFps);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(isPlaying);
  const primaryRef = useRef(parseRgb(coverRgb, [112, 134, 214]));
  const secondaryRef = useRef(parseRgb(secondaryRgb ?? coverRgb, [76, 94, 168]));
  const syncRingsLoopRef = useRef<(() => void) | null>(null);

  fpsRef.current = animationFps;

  useEffect(() => {
    pausedRef.current = paused;
    syncRingsLoopRef.current?.();
  }, [paused]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    primaryRef.current = parseRgb(coverRgb, [112, 134, 214]);
    secondaryRef.current = parseRgb(secondaryRgb ?? coverRgb, [76, 94, 168]);
  }, [coverRgb, secondaryRgb]);

  useEffect(() => {
    if (style !== "rings") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = getScaledDpr(renderQuality, 2, 1.25);
    const resize = () => {
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 420;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let raf = 0;
    let time = 0;
    let lastDrawMs = 0;
    let smoothBass = 0;
    let smoothLevel = 0;
    const curA = [...primaryRef.current];
    const curB = [...secondaryRef.current];

    const drawRings = () => {
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 420;
      const cx = w / 2;
      const cy = h / 2;

      const energy =
        playingRef.current && !reducedMotion
          ? audioEngine.getAudioEnergy()
          : { bass: 0, mid: 0, level: 0 };
      smoothBass += (energy.bass - smoothBass) * 0.07;
      smoothLevel += (energy.level - smoothLevel) * 0.07;
      // Calm, slow, hypnotic drift
      if (!reducedMotion) {
        time += 0.0045 * (playingRef.current ? 1 + smoothBass * 0.65 : 0.35);
      }

      for (let i = 0; i < 3; i++) {
        curA[i] += (primaryRef.current[i] - curA[i]) * (reducedMotion ? 1 : 0.03);
        curB[i] += (secondaryRef.current[i] - curB[i]) * (reducedMotion ? 1 : 0.03);
      }
      const rA = Math.round(curA[0]);
      const gA = Math.round(curA[1]);
      const bA = Math.round(curA[2]);
      const rB = Math.round(curB[0]);
      const gB = Math.round(curB[1]);
      const bB = Math.round(curB[2]);

      ctx.clearRect(0, 0, w, h);

      const ringCount = 5;
      for (let i = 0; i < ringCount; i++) {
        const progress = (time * 0.28 + i / ringCount) % 1;
        const radius = 64 + progress * (170 + smoothBass * 28);
        const fadeIn = Math.min(1, progress * 4);
        const alpha = fadeIn * (1 - progress) * (0.36 + smoothLevel * 0.24);
        const mix = i % 2 === 0 ? `${rA}, ${gA}, ${bA}` : `${rB}, ${gB}, ${bB}`;
        ctx.strokeStyle = `rgba(${mix}, ${alpha})`;
        ctx.lineWidth = 1.4 + (1 - progress) * 1.4 + smoothBass * 1.1;
        ctx.beginPath();
        const pts = 72;
        for (let p = 0; p <= pts; p++) {
          const ang = (p / pts) * Math.PI * 2;
          const wobble =
            Math.sin(ang * 3 + time * 1.4 + i) * (2.5 + smoothBass * 6.5);
          const rr = radius + wobble;
          const px = cx + Math.cos(ang) * rr;
          const py = cy + Math.sin(ang) * rr;
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    };

    if (reducedMotion) {
      drawRings();
      return () => {
        ro.disconnect();
      };
    }

    const render = (now: number) => {
      if (document.hidden || pausedRef.current) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(render);
      const minInterval = getTargetFrameIntervalMs(fpsRef.current);
      if (minInterval > 0 && lastDrawMs > 0 && now - lastDrawMs < minInterval * 0.9) {
        return;
      }
      lastDrawMs = now;
      drawRings();
    };

    const syncRingsLoop = () => {
      const shouldRun = !document.hidden && !pausedRef.current;
      if (shouldRun && raf === 0) {
        raf = requestAnimationFrame(render);
      } else if (!shouldRun && raf !== 0) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    syncRingsLoopRef.current = syncRingsLoop;
    const onVis = () => {
      syncRingsLoop();
    };
    document.addEventListener("visibilitychange", onVis);
    syncRingsLoop();

    return () => {
      syncRingsLoopRef.current = null;
      if (raf !== 0) cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [style, renderQuality, reducedMotion]);

  if (style === "none") return null;

  if (style === "orb") {
    return <WaveStage3D active={isPlaying} coverRgb={coverRgb} />;
  }

  if (style === "original") {
    return (
      <YmOriginalWaveGL
        isPlaying={isPlaying}
        coverRgb={coverRgb}
        secondaryRgb={secondaryRgb}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none block h-full w-full"
    />
  );
}
