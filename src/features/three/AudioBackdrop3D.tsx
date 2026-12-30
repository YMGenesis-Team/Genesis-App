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
  uniform float uTimeScale;
  uniform float uWaveFreqX;
  uniform float uWaveFreqY;
  uniform float uBassWaveAmp;
  uniform float uEnergyGlowBoost;
  uniform float uVignetteInner;
  uniform float uVignetteOuter;
  uniform float uNoiseAmount;
  uniform float uMaxAlpha;

  varying vec2 vUv;

  float filmGrain(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 uv = vUv;
    float t = uTime * uTimeScale;

    float w1 = sin(uv.x * uWaveFreqX + t + sin(uv.y * uWaveFreqY - t * 0.7));
    float w2 = cos(uv.x * (uWaveFreqX * 0.71) - t * 0.8 + cos(uv.y * (uWaveFreqY * 1.33) + t * 0.5));
    float w3 = sin((uv.x + uv.y) * 4.0 + t * 1.15);

    float flow = smoothstep(-0.6, 1.1, (w1 * 0.45 + w2 * 0.35 + w3 * 0.2));
    float waveBand = exp(-pow((uv.y - 0.52 + w1 * (0.14 + uBass * uBassWaveAmp)) * 3.2, 2.0));

    vec3 col = mix(uColorA, uColorB, flow) * 0.95;
    float glow = (flow * 0.32 + waveBand * (0.45 + uEnergy * uEnergyGlowBoost));

    float grain = uNoiseAmount > 0.0 ? (filmGrain(gl_FragCoord.xy) - 0.5) * uNoiseAmount : 0.0;
    col = clamp(col + vec3(grain), 0.0, 1.0);

    float vig = 1.0 - smoothstep(uVignetteInner, uVignetteOuter, distance(uv, vec2(0.54, 0.42)));
    float alpha = glow * vig * uOpacity + (uNoiseAmount > 0.0 ? 0.08 * uOpacity : 0.0);

    gl_FragColor = vec4(col, clamp(alpha, 0.0, uMaxAlpha));
  }
`;

const FRAG_LIQUID_CHROME = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uBass;
  uniform float uOpacity;
  uniform vec2 uResolution;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uScale;
  uniform float uWarpDepth;
  uniform float uWarpBassBoost;
  uniform float uBandCenter;
  uniform float uBandWidth;
  uniform float uGlowWidth;
  uniform float uCoreWhite;
  uniform float uColorMixScale;
  uniform vec2 uDriftSpeed;
  uniform float uWarpDriftAmp;
  uniform float uEnergyWeight;
  uniform float uBassWeight;
  uniform float uAccentMin;
  uniform float uAccentMax;
  uniform float uInnerFill;
  uniform float uEdgeGlow;
  uniform float uAmbientTint;
  uniform float uNoiseAmount;
  uniform float uMaxAlpha;

  varying vec2 vUv;

  vec2 hash22(vec2 p) {
    p = vec2(
      dot(p, vec2(127.1, 311.7)),
      dot(p, vec2(269.5, 183.3))
    );
    return normalize(-1.0 + 2.0 * fract(sin(p) * 43758.5453123));
  }

  float perlin(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

    float a = dot(hash22(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
    float b = dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float c = dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float d = dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.5 + 0.5;
  }

  float filmGrain(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    float rx = vUv.x * 1000.0 * aspect;
    float ry = vUv.y * 1000.0;

    float s = uScale;
    float d = uWarpDepth + uBass * uWarpBassBoost;
    float nx = rx * s / 1000.0;
    float ny = ry * s / 1000.0;

    vec2 drift = vec2(uTime * uDriftSpeed.x, uTime * uDriftSpeed.y);
    vec2 warpDrift = vec2(sin(uTime * 0.16) * uWarpDriftAmp, cos(uTime * 0.13) * uWarpDriftAmp);

    float wx = perlin(vec2(nx, ny) + drift) * d;
    float wy = perlin(vec2(nx + 5.2, ny + 1.3) - drift * 0.7 + warpDrift) * d;
    float n = perlin(vec2(nx + wx, ny + wy) + drift * 0.45);

    float signedDist = n - uBandCenter;
    float dist = signedDist > 0.0 ? signedDist * (1.0 - uInnerFill) : -signedDist;
    float edgeDist = abs(signedDist);
    float glow = exp(-pow(dist / max(uGlowWidth, 0.001), 2.0));
    float coreVis = exp(-pow(edgeDist / max(uBandWidth, 0.001), 2.0)) * uEdgeGlow;

    float colorT = clamp(0.5 + (wy / max(d, 0.001) - 0.5) * uColorMixScale, 0.0, 1.0);
    vec3 accentCol = mix(uColorA, uColorB, colorT);

    float power = clamp(uEnergy * uEnergyWeight + uBass * uBassWeight, 0.0, 1.0);
    float accentStrength = clamp(mix(uAccentMin, uAccentMax, power), 0.0, 1.0);

    vec3 bandCol =
      accentCol * glow * (0.55 + uInnerFill * 0.2 + accentStrength * 0.95) +
      mix(accentCol, vec3(1.0), uCoreWhite) * coreVis * (0.65 + accentStrength * 0.75);

    vec3 baseTint = mix(uColorA, uColorB, 0.35) * uAmbientTint;

    float grain = uNoiseAmount > 0.0 ? (filmGrain(gl_FragCoord.xy) - 0.5) * uNoiseAmount : 0.0;
    vec3 finalCol = clamp(baseTint + bandCol + vec3(grain), 0.0, 1.0);

    float bandAlpha = max(glow * (0.85 + uInnerFill * 0.1), coreVis) * uOpacity;
    float baseDarkAlpha = 0.78 * uOpacity;
    float noiseAlpha = uNoiseAmount > 0.0 ? 0.14 * uOpacity : 0.0;
    float alpha = clamp(max(baseDarkAlpha, bandAlpha) + noiseAlpha, 0.0, uMaxAlpha);

    gl_FragColor = vec4(finalCol, alpha);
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
  const backdropNoise = useAppStore((s) => s.backdropNoise);
  const backdropChromeFill = useAppStore((s) => s.backdropChromeFill);
  const backdropChromeSize = useAppStore((s) => s.backdropChromeSize);
  const backdropChromeEdgeGlow = useAppStore((s) => s.backdropChromeEdgeGlow);
  const developerConfig = useAppStore((s) => s.developerConfig);
  const reducedMotion = isEffectiveReducedMotion(reducedMotionSetting);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(isPlaying);
  const dimOnPauseRef = useRef(backdropDimOnPause);
  const noiseEnabledRef = useRef(backdropNoise);
  const chromeFillRef = useRef(backdropChromeFill);
  const chromeSizeRef = useRef(backdropChromeSize);
  const chromeEdgeGlowRef = useRef(backdropChromeEdgeGlow);
  const devConfigRef = useRef(developerConfig);
  const pausedRef = useRef(paused || appInBackground);
  const fpsRef = useRef(animationFps);
  const targetColorARef = useRef(parseColor(coverRgb, 0.7));
  const targetColorBRef = useRef(parseColor(secondaryRgb ?? coverRgb, 0.82));
  const intensityRef = useRef(intensity);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);

  fpsRef.current = animationFps;

  useEffect(() => {
    noiseEnabledRef.current = backdropNoise;
    renderOnceRef.current?.();
    syncLoopRef.current?.();
  }, [backdropNoise]);

  useEffect(() => {
    chromeFillRef.current = backdropChromeFill;
    renderOnceRef.current?.();
    syncLoopRef.current?.();
  }, [backdropChromeFill]);

  useEffect(() => {
    chromeSizeRef.current = backdropChromeSize;
    renderOnceRef.current?.();
    syncLoopRef.current?.();
  }, [backdropChromeSize]);

  useEffect(() => {
    chromeEdgeGlowRef.current = backdropChromeEdgeGlow;
    renderOnceRef.current?.();
    syncLoopRef.current?.();
  }, [backdropChromeEdgeGlow]);

  useEffect(() => {
    devConfigRef.current = developerConfig;
    renderOnceRef.current?.();
    syncLoopRef.current?.();
  }, [developerConfig]);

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

  const isWebGlStyle = style === "shader" || style === "liquid_chrome";

  useEffect(() => {
    if (!isWebGlStyle || reducedMotion) return;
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
    const lc = devConfigRef.current.liquidChrome;
    const cs = devConfigRef.current.coverShader;
    const uniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uBass: { value: 0 },
      uOpacity: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uColorA: { value: targetColorARef.current.clone() },
      uColorB: { value: targetColorBRef.current.clone() },
      // Cover shader uniforms
      uTimeScale: { value: cs.timeScale },
      uWaveFreqX: { value: cs.waveFreqX },
      uWaveFreqY: { value: cs.waveFreqY },
      uBassWaveAmp: { value: cs.bassWaveAmp },
      uEnergyGlowBoost: { value: cs.energyGlowBoost },
      uVignetteInner: { value: cs.vignetteInner },
      uVignetteOuter: { value: cs.vignetteOuter },
      uMaxAlpha: { value: style === "liquid_chrome" ? lc.maxAlpha : cs.maxAlpha },
      // Liquid chrome uniforms
      uScale: { value: lc.scale },
      uWarpDepth: { value: lc.warpDepth },
      uWarpBassBoost: { value: lc.warpBassBoost },
      uBandCenter: { value: 0.7 - chromeSizeRef.current * 0.2 },
      uBandWidth: { value: lc.bandWidth },
      uGlowWidth: { value: lc.glowWidth },
      uCoreWhite: { value: lc.coreWhite },
      uColorMixScale: { value: lc.colorMixScale },
      uDriftSpeed: { value: new THREE.Vector2(lc.driftSpeedX, lc.driftSpeedY) },
      uWarpDriftAmp: { value: lc.warpDriftAmp },
      uEnergyWeight: { value: lc.energyWeight },
      uBassWeight: { value: lc.bassWeight },
      uAccentMin: { value: lc.accentMin },
      uAccentMax: { value: lc.accentMax },
      uInnerFill: { value: chromeFillRef.current },
      uEdgeGlow: { value: chromeEdgeGlowRef.current },
      uAmbientTint: { value: lc.ambientTint },
      uNoiseAmount: { value: noiseEnabledRef.current ? lc.noiseStrength : 0 },
    };

    const syncShaderUniforms = () => {
      const cfg = devConfigRef.current;
      const curLc = cfg.liquidChrome;
      const curCs = cfg.coverShader;
      uniforms.uTimeScale.value = curCs.timeScale;
      uniforms.uWaveFreqX.value = curCs.waveFreqX;
      uniforms.uWaveFreqY.value = curCs.waveFreqY;
      uniforms.uBassWaveAmp.value = curCs.bassWaveAmp;
      uniforms.uEnergyGlowBoost.value = curCs.energyGlowBoost;
      uniforms.uVignetteInner.value = curCs.vignetteInner;
      uniforms.uVignetteOuter.value = curCs.vignetteOuter;
      uniforms.uMaxAlpha.value =
        style === "liquid_chrome" ? curLc.maxAlpha : curCs.maxAlpha;
      uniforms.uScale.value = curLc.scale;
      uniforms.uWarpDepth.value = curLc.warpDepth;
      uniforms.uWarpBassBoost.value = curLc.warpBassBoost;
      uniforms.uBandCenter.value = 0.7 - chromeSizeRef.current * 0.2;
      uniforms.uBandWidth.value = curLc.bandWidth;
      uniforms.uGlowWidth.value = curLc.glowWidth;
      uniforms.uCoreWhite.value = curLc.coreWhite;
      uniforms.uColorMixScale.value = curLc.colorMixScale;
      uniforms.uDriftSpeed.value.set(curLc.driftSpeedX, curLc.driftSpeedY);
      uniforms.uWarpDriftAmp.value = curLc.warpDriftAmp;
      uniforms.uEnergyWeight.value = curLc.energyWeight;
      uniforms.uBassWeight.value = curLc.bassWeight;
      uniforms.uAccentMin.value = curLc.accentMin;
      uniforms.uAccentMax.value = curLc.accentMax;
      uniforms.uInnerFill.value = chromeFillRef.current;
      uniforms.uEdgeGlow.value = chromeEdgeGlowRef.current;
      uniforms.uAmbientTint.value = curLc.ambientTint;
      uniforms.uNoiseAmount.value = noiseEnabledRef.current
        ? curLc.noiseStrength
        : 0;
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: style === "liquid_chrome" ? FRAG_LIQUID_CHROME : FRAG,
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
      uniforms.uResolution.value.set(w, h);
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

      const cfg = devConfigRef.current;
      const ar = cfg.audioReactive;
      syncShaderUniforms();

      uniforms.uOpacity.value += (targetOp - uniforms.uOpacity.value) * ar.opacityLerp;
      uniforms.uEnergy.value += (energy.level - uniforms.uEnergy.value) * ar.energySmoothing;
      uniforms.uBass.value += (energy.bass - uniforms.uBass.value) * ar.bassSmoothing;

      uniforms.uColorA.value.lerp(targetColorARef.current, ar.colorLerp);
      uniforms.uColorB.value.lerp(targetColorBRef.current, ar.colorLerp);

      if (isActivelyPlaying) {
        uniforms.uTime.value +=
          style === "liquid_chrome"
            ? dt *
              (cfg.liquidChrome.timeBaseSpeed +
                energy.level * cfg.liquidChrome.timeEnergyBoost +
                energy.bass * cfg.liquidChrome.timeBassBoost)
            : dt * (1.0 + energy.bass * cfg.coverShader.timeBassBoost);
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
    renderOnceRef.current = () => {
      if (contextLost) return;
      syncShaderUniforms();
      renderer.render(scene, camera);
    };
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
      renderOnceRef.current = null;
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

  if (style === "gradient" || (isWebGlStyle && reducedMotion)) {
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
