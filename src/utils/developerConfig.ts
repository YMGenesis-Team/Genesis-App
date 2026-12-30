export interface LiquidChromeShaderConfig {
  scale: number;
  warpDepth: number;
  warpBassBoost: number;
  bandCenter: number;
  bandWidth: number;
  glowWidth: number;
  coreWhite: number;
  colorMixScale: number;
  driftSpeedX: number;
  driftSpeedY: number;
  warpDriftAmp: number;
  timeBaseSpeed: number;
  timeEnergyBoost: number;
  timeBassBoost: number;
  energyWeight: number;
  bassWeight: number;
  accentMin: number;
  accentMax: number;
  noiseStrength: number;
  maxAlpha: number;
}

export interface CoverShaderConfig {
  timeScale: number;
  timeBassBoost: number;
  waveFreqX: number;
  waveFreqY: number;
  bassWaveAmp: number;
  energyGlowBoost: number;
  vignetteInner: number;
  vignetteOuter: number;
  maxAlpha: number;
}

export interface WaveOrbShaderConfig {
  baseAmp: number;
  bassAmp: number;
  midAmp: number;
  fresnelPower: number;
  fresnelIntensity: number;
  fresnelBassBoost: number;
  specPower: number;
  specIntensity: number;
  specTrebleBoost: number;
}

export interface AudioReactiveConfig {
  energySmoothing: number;
  bassSmoothing: number;
  colorLerp: number;
  opacityLerp: number;
}

export interface DeveloperConfig {
  liquidChrome: LiquidChromeShaderConfig;
  coverShader: CoverShaderConfig;
  waveOrb: WaveOrbShaderConfig;
  audioReactive: AudioReactiveConfig;
}

export const DEFAULT_DEVELOPER_CONFIG: DeveloperConfig = {
  liquidChrome: {
    scale: 3.2,
    warpDepth: 1.8,
    warpBassBoost: 0.4,
    bandCenter: 0.6,
    bandWidth: 0.018,
    glowWidth: 0.075,
    coreWhite: 0.72,
    colorMixScale: 0.5,
    driftSpeedX: 0.09,
    driftSpeedY: 0.06,
    warpDriftAmp: 0.25,
    timeBaseSpeed: 0.32,
    timeEnergyBoost: 0.85,
    timeBassBoost: 1.1,
    energyWeight: 0.75,
    bassWeight: 0.55,
    accentMin: 0.28,
    accentMax: 1.0,
    noiseStrength: 0.075,
    maxAlpha: 0.92,
  },
  coverShader: {
    timeScale: 0.28,
    timeBassBoost: 1.4,
    waveFreqX: 3.1,
    waveFreqY: 2.4,
    bassWaveAmp: 0.1,
    energyGlowBoost: 0.42,
    vignetteInner: 0.18,
    vignetteOuter: 0.94,
    maxAlpha: 0.44,
  },
  waveOrb: {
    baseAmp: 0.09,
    bassAmp: 0.22,
    midAmp: 0.08,
    fresnelPower: 2.6,
    fresnelIntensity: 1.15,
    fresnelBassBoost: 0.65,
    specPower: 42.0,
    specIntensity: 0.38,
    specTrebleBoost: 0.45,
  },
  audioReactive: {
    energySmoothing: 0.1,
    bassSmoothing: 0.1,
    colorLerp: 0.04,
    opacityLerp: 0.04,
  },
};

function mergeSection<T extends object>(
  defaults: T,
  raw: unknown,
): T {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...defaults };
  }
  const src = raw as Record<string, unknown>;
  const out = { ...defaults } as Record<string, unknown>;
  for (const key of Object.keys(defaults)) {
    const val = src[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      out[key] = val;
    }
  }
  return out as T;
}

export function normalizeDeveloperConfig(raw: unknown): DeveloperConfig {
  const src =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  return {
    liquidChrome: mergeSection(
      DEFAULT_DEVELOPER_CONFIG.liquidChrome,
      src.liquidChrome,
    ),
    coverShader: mergeSection(
      DEFAULT_DEVELOPER_CONFIG.coverShader,
      src.coverShader,
    ),
    waveOrb: mergeSection(DEFAULT_DEVELOPER_CONFIG.waveOrb, src.waveOrb),
    audioReactive: mergeSection(
      DEFAULT_DEVELOPER_CONFIG.audioReactive,
      src.audioReactive,
    ),
  };
}

export function serializeDeveloperConfig(config: DeveloperConfig): string {
  return JSON.stringify(config, null, 2);
}

export function parseDeveloperConfig(
  json: string,
): { ok: true; config: DeveloperConfig } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "JSON должен быть объектом конфигурации" };
    }
    return { ok: true, config: normalizeDeveloperConfig(parsed) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Некорректный JSON",
    };
  }
}
