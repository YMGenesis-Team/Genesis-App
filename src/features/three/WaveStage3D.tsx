import { useEffect, useRef } from "react";
import * as THREE from "three";
import { audioEngine } from "../../audio/audioEngine";
import { useAppStore } from "../../store/appStore";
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

interface WaveStage3DProps {
  active: boolean;
  coverRgb: string | null;
}

function parseCoverColor(rgb: string | null): THREE.Color {
  const fallback = new THREE.Color().setHSL(0.63, 0.58, 0.62);
  if (!rgb) return fallback;
  const parts = rgb.split(",").map((n) => Math.max(0, Math.min(255, Number(n.trim()))));
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return fallback;
  }
  const col = new THREE.Color(parts[0] / 255, parts[1] / 255, parts[2] / 255);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  // Preserve exact hue and saturation (including gray/silver/white); only lift pitch-black slightly
  const safeLight = Math.max(0.24, Math.min(0.88, hsl.l));
  return new THREE.Color().setHSL(hsl.h, hsl.s, safeLight);
}

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBass;
  uniform float uMid;
  uniform float uBaseAmp;
  uniform float uBassAmp;
  uniform float uMidAmp;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vDisplacement;
  varying vec3 vLocalPos;

  float gyroid(vec3 p) {
    return dot(sin(p), cos(p.yzx));
  }

  float fbmWave(vec3 p, float t) {
    float n = 0.0;
    n += 0.55 * gyroid(p * 1.9 + vec3(t * 0.65, -t * 0.45, t * 0.35));
    n += 0.30 * gyroid(p * 3.4 - vec3(t * 0.9, t * 0.6, -t * 0.5));
    n += 0.15 * gyroid(p * 6.0 + vec3(-t * 1.2, t * 0.8, t * 0.7));
    return n;
  }

  void main() {
    vec3 dir = normalize(position);
    float amp = uBaseAmp + uBass * uBassAmp + uMid * uMidAmp;
    float d = fbmWave(dir, uTime);
    vec3 displaced = position + normal * (d * amp);

    // Analytical finite-difference normal for silky-smooth specular & Fresnel
    float eps = 0.02;
    vec3 tangent = normalize(cross(dir, abs(dir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 bitangent = normalize(cross(dir, tangent));
    vec3 p1 = normalize(dir + tangent * eps);
    vec3 p2 = normalize(dir + bitangent * eps);
    vec3 v1 = p1 * (length(position) + fbmWave(p1, uTime) * amp);
    vec3 v2 = p2 * (length(position) + fbmWave(p2, uTime) * amp);
    vec3 smoothNorm = normalize(cross(v1 - displaced, v2 - displaced));

    vDisplacement = d;
    vLocalPos = dir;
    vNormal = normalize(normalMatrix * smoothNorm);
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vViewPos = -mvPos.xyz;

    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBass;
  uniform float uTreble;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uFresnelPower;
  uniform float uFresnelIntensity;
  uniform float uFresnelBassBoost;
  uniform float uSpecPower;
  uniform float uSpecIntensity;
  uniform float uSpecTrebleBoost;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vDisplacement;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);

    // Rich Fresnel rim glow
    float fresnel = pow(1.0 - ndotv, uFresnelPower);
    float innerRim = pow(1.0 - ndotv, 1.35);

    // Flowing internal plasma ribbons
    float band = 0.5 + 0.5 * sin(vLocalPos.y * 4.2 + vLocalPos.x * 2.8 + vDisplacement * 2.8 + uTime * 0.9);
    vec3 deepCore = vec3(0.05, 0.052, 0.058);
    vec3 silkGlow = mix(uColorA, uColorB, band);

    // Specular highlight from upper-left key light
    vec3 L = normalize(vec3(-0.6, 0.85, 0.9));
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), uSpecPower);

    vec3 color = deepCore;
    color = mix(color, silkGlow * 0.72, innerRim * (0.55 + uBass * 0.35));
    color += silkGlow * fresnel * (uFresnelIntensity + uBass * uFresnelBassBoost);
    color += vec3(1.0) * spec * (uSpecIntensity + uTreble * uSpecTrebleBoost);

    // Soft edge alpha falloff for seamless integration
    float alpha = smoothstep(0.0, 0.12, ndotv + 0.08);
    gl_FragColor = vec4(color, alpha);
  }
`;

export function WaveStage3D({ active, coverRgb }: WaveStage3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paused = useAppStore(
    (s) => s.appInBackground || s.nowPlayingOpen || s.carModeOpen || s.route.view !== "wave",
  );
  const rawAnimationFps = useAppStore((s) => s.animationFps);
  const rawRenderQuality = useAppStore((s) => s.renderQuality);
  const effectivePowerSaving = useAppStore((s) => s.effectivePowerSaving);
  const animationFps = getEffectiveAnimationFps(rawAnimationFps, effectivePowerSaving);
  const renderQuality = getEffectiveRenderQuality(rawRenderQuality, effectivePowerSaving);
  const reducedMotionSetting = useAppStore((s) => s.reducedMotion);
  const waveOrbConfig = useAppStore((s) => s.developerConfig.waveOrb);
  const reducedMotion = isEffectiveReducedMotion(reducedMotionSetting);
  const pausedRef = useRef(paused);
  const fpsRef = useRef(animationFps);
  const activeRef = useRef(active);
  const waveOrbConfigRef = useRef(waveOrbConfig);
  const targetColorARef = useRef(parseCoverColor(coverRgb));
  const syncLoopRef = useRef<(() => void) | null>(null);

  fpsRef.current = animationFps;

  useEffect(() => {
    waveOrbConfigRef.current = waveOrbConfig;
  }, [waveOrbConfig]);

  useEffect(() => {
    pausedRef.current = paused;
    syncLoopRef.current?.();
  }, [paused]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    targetColorARef.current = parseCoverColor(coverRgb);
  }, [coverRgb]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const mobile = isMobilePlatform();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !mobile && renderQuality === "high",
        alpha: true,
        preserveDrawingBuffer: !mobile,
        powerPreference: mobile || effectivePowerSaving ? "low-power" : "high-performance",
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(getScaledDpr(renderQuality, 2, 1.0));
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
    camera.position.set(0, 0, 6.0);

    // Compact radius (0.98) so displaced peaks never clip top/bottom of hero
    const segs = renderQuality === "low" || mobile ? 64 : 128;
    const orbGeo = new THREE.SphereGeometry(0.98, segs, segs);
    const colorA = targetColorARef.current.clone();
    const colorB = new THREE.Color(0.38, 0.62, 1.0);

    const orbCfg = waveOrbConfigRef.current;
    const uniforms = {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uTreble: { value: 0 },
      uColorA: { value: colorA },
      uColorB: { value: colorB },
      uBaseAmp: { value: orbCfg.baseAmp },
      uBassAmp: { value: orbCfg.bassAmp },
      uMidAmp: { value: orbCfg.midAmp },
      uFresnelPower: { value: orbCfg.fresnelPower },
      uFresnelIntensity: { value: orbCfg.fresnelIntensity },
      uFresnelBassBoost: { value: orbCfg.fresnelBassBoost },
      uSpecPower: { value: orbCfg.specPower },
      uSpecIntensity: { value: orbCfg.specIntensity },
      uSpecTrebleBoost: { value: orbCfg.specTrebleBoost },
    };

    const orbMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      transparent: true,
    });

    const orbMesh = new THREE.Mesh(orbGeo, orbMat);
    scene.add(orbMesh);

    let contextLost = false;
    const updateSize = () => {
      if (contextLost) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const narrow = camera.aspect < 1.25;
      camera.position.z = narrow ? 6.6 : 5.6;
      orbMesh.position.set(0, 0.28, 0);
      camera.updateProjectionMatrix();
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let targetRotX = 0;
    let targetRotY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      targetRotY = nx * 0.3;
      targetRotX = ny * 0.2;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    const clock = new THREE.Clock();
    let lastDrawMs = 0;
    let loopRunning = false;

    const tick = () => {
      if (document.hidden || pausedRef.current || contextLost) {
        syncLoop();
        return;
      }
      const curOrb = waveOrbConfigRef.current;
      uniforms.uBaseAmp.value = curOrb.baseAmp;
      uniforms.uBassAmp.value = curOrb.bassAmp;
      uniforms.uMidAmp.value = curOrb.midAmp;
      uniforms.uFresnelPower.value = curOrb.fresnelPower;
      uniforms.uFresnelIntensity.value = curOrb.fresnelIntensity;
      uniforms.uFresnelBassBoost.value = curOrb.fresnelBassBoost;
      uniforms.uSpecPower.value = curOrb.specPower;
      uniforms.uSpecIntensity.value = curOrb.specIntensity;
      uniforms.uSpecTrebleBoost.value = curOrb.specTrebleBoost;
      const now = performance.now();
      const minInterval = getTargetFrameIntervalMs(fpsRef.current);
      if (minInterval > 0 && lastDrawMs > 0 && now - lastDrawMs < minInterval * 0.9) {
        return;
      }
      lastDrawMs = now;
      const dt = Math.min(clock.getDelta(), 0.05);
      const energy = audioEngine.getAudioEnergy();
      const live = activeRef.current;

      const tBass = live ? Math.max(0.16, energy.bass) : 0.05;
      const tMid = live ? Math.max(0.1, energy.mid) : 0.04;
      const tTreble = live ? energy.treble : 0.03;

      smoothBass += (tBass - smoothBass) * 0.1;
      smoothMid += (tMid - smoothMid) * 0.1;
      smoothTreble += (tTreble - smoothTreble) * 0.1;

      uniforms.uTime.value += dt * (live ? 1.35 + smoothBass * 0.8 : 0.55);
      uniforms.uBass.value = smoothBass;
      uniforms.uMid.value = smoothMid;
      uniforms.uTreble.value = smoothTreble;

      // Smoothly transition orb color toward target color, keeping grays/whites achromatic
      uniforms.uColorA.value.lerp(targetColorARef.current, 0.04);
      const hsl = { h: 0, s: 0, l: 0 };
      uniforms.uColorA.value.getHSL(hsl);
      if (hsl.s < 0.08) {
        const lightB =
          hsl.l > 0.55
            ? Math.max(0.32, hsl.l - 0.2)
            : Math.min(0.82, hsl.l + 0.22);
        uniforms.uColorB.value.setHSL(hsl.h, hsl.s, lightB);
      } else {
        uniforms.uColorB.value.setHSL(
          (hsl.h + 0.1) % 1,
          Math.min(0.95, hsl.s * 1.05),
          Math.max(0.3, Math.min(0.75, hsl.l + 0.08)),
        );
      }

      orbMesh.rotation.y += (targetRotY - orbMesh.rotation.y) * 0.05 + dt * 0.12;
      orbMesh.rotation.x += (targetRotX - orbMesh.rotation.x) * 0.05;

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
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      orbGeo.dispose();
      orbMat.dispose();
      renderer.dispose();
    };
  }, [renderQuality, reducedMotion]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <canvas
        key={`${renderQuality}-${reducedMotion}`}
        ref={canvasRef}
        className="block h-full w-full"
      />
    </div>
  );
}
