export interface LiquidChromeShaderConfig {
  scale: number;
  warpDepth: number;
  warpBassBoost: number;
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
  ambientTint: number;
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

export interface ProgressWaveConfig {
  baseAmp: number;
  maxEnergyAmp: number;
  bassWeight: number;
  midWeight: number;
  energyGain: number;
  ampSmoothing: number;
  phaseBaseSpeed: number;
  phaseBassBoost: number;
  frequency: number;
  edgeFadePx: number;
  organicMix: number;
  spectrumBassGain: number;
  spectrumMidGain: number;
  spectrumTrebleGain: number;
  spectrumMaxHeight: number;
  spectrumFillOpacity: number;
  spectrumStrokeOpacity: number;
  spectrumFreqSpread: number;
}

export interface CoverPaletteConfig {
  minLightness: number;
  maxLightness: number;
  minSaturation: number;
  quantStep: number;
  satWeight: number;
  targetLightness: number;
  lightnessPenalty: number;
  secondaryMinDist: number;
}

export interface LyricsDevConfig {
  activeColor: string;
  inactiveColor: string;
  wordGlowColor: string;
  activeOpacity: number;
  pastOpacity: number;
  upcomingOpacity: number;
  unsungWordOpacity: number;
  wordGlowOpacity: number;
  wordGlowRadius: number;
  activeScale: number;
  wordLiftPx: number;
  wordGradientSoftness: number;
  inactiveBlurPx: number;
  lineTransitionMs: number;
}

export interface DeveloperConfig {
  liquidChrome: LiquidChromeShaderConfig;
  coverShader: CoverShaderConfig;
  waveOrb: WaveOrbShaderConfig;
  audioReactive: AudioReactiveConfig;
  progressWave: ProgressWaveConfig;
  coverPalette: CoverPaletteConfig;
  lyrics: LyricsDevConfig;
}

export const DEFAULT_DEVELOPER_CONFIG: DeveloperConfig = {
  liquidChrome: {
    scale: 5,
    warpDepth: 1,
    warpBassBoost: 0.2,
    bandWidth: 0.02,
    glowWidth: 0.035,
    coreWhite: 0.02,
    colorMixScale: 2,
    driftSpeedX: 0.1,
    driftSpeedY: 0.1,
    warpDriftAmp: 0.56,
    timeBaseSpeed: 1,
    timeEnergyBoost: 0.2,
    timeBassBoost: 1.8,
    energyWeight: 1,
    bassWeight: 1.2,
    accentMin: 0,
    accentMax: 1,
    ambientTint: 0.17,
    noiseStrength: 0.06,
    maxAlpha: 0.7,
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
    energySmoothing: 0.3,
    bassSmoothing: 0.5,
    colorLerp: 0.2,
    opacityLerp: 0.04,
  },
  progressWave: {
    baseAmp: 0.85,
    maxEnergyAmp: 1.5,
    bassWeight: 0.65,
    midWeight: 0.35,
    energyGain: 2.1,
    ampSmoothing: 0.12,
    phaseBaseSpeed: 2.8,
    phaseBassBoost: 2.4,
    frequency: 0.14,
    edgeFadePx: 14,
    organicMix: 0.65,
    spectrumBassGain: 3.1,
    spectrumMidGain: 3.4,
    spectrumTrebleGain: 3.8,
    spectrumMaxHeight: 9.5,
    spectrumFillOpacity: 0.28,
    spectrumStrokeOpacity: 0.95,
    spectrumFreqSpread: 1.2,
  },
  coverPalette: {
    minLightness: 0.08,
    maxLightness: 0.92,
    minSaturation: 0,
    quantStep: 24,
    satWeight: 1.8,
    targetLightness: 0.48,
    lightnessPenalty: 1.2,
    secondaryMinDist: 75,
  },
  lyrics: {
    activeColor: "",
    inactiveColor: "",
    wordGlowColor: "",
    activeOpacity: 0.98,
    pastOpacity: 0.35,
    upcomingOpacity: 0.5,
    unsungWordOpacity: 0.36,
    wordGlowOpacity: 0.45,
    wordGlowRadius: 10,
    activeScale: 1.02,
    wordLiftPx: 1.5,
    wordGradientSoftness: 4,
    inactiveBlurPx: 0,
    lineTransitionMs: 300,
  },
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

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
    const defVal = (defaults as Record<string, unknown>)[key];
    if (typeof defVal === "string") {
      if (typeof val === "string" && (val === "" || HEX_COLOR_RE.test(val))) {
        out[key] = val;
      }
    } else if (typeof val === "number" && Number.isFinite(val)) {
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
    progressWave: mergeSection(
      DEFAULT_DEVELOPER_CONFIG.progressWave,
      src.progressWave,
    ),
    coverPalette: mergeSection(
      DEFAULT_DEVELOPER_CONFIG.coverPalette,
      src.coverPalette,
    ),
    lyrics: mergeSection(
      DEFAULT_DEVELOPER_CONFIG.lyrics,
      src.lyrics,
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
