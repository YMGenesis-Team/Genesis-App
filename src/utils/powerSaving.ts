import type { AnimationFpsMode, RenderQuality } from "./animationPerf";

export type PowerSavingMode = "off" | "auto" | "on";

export type PowerSavingReason =
  | "manual_on"
  | "manual_off"
  | "charging"
  | "cellular"
  | "battery"
  | "performance";

export interface PowerDeviceState {
  batteryLevel: number | null;
  isCharging: boolean;
  isCellular: boolean;
  isWifi: boolean;
  isSystemPowerSave: boolean;
}

export interface PowerSavingConfig {
  mode: PowerSavingMode;
  onCellular: boolean;
  batteryThreshold: number;
  disableOnCharge: boolean;
}

export const DEFAULT_POWER_DEVICE_STATE: PowerDeviceState = {
  batteryLevel: null,
  isCharging: false,
  isCellular: false,
  isWifi: true,
  isSystemPowerSave: false,
};

export function normalizePowerSavingMode(val: unknown): PowerSavingMode {
  return val === "auto" || val === "on" || val === "off" ? val : "off";
}

export function normalizePowerSavingBatteryThreshold(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 30;
  const allowed = [0, 15, 20, 30, 50, 80];
  if (allowed.includes(num)) return num;
  if (num <= 0) return 0;
  return Math.max(5, Math.min(95, Math.round(num)));
}

export function computeEffectivePowerSaving(
  config: PowerSavingConfig,
  device: PowerDeviceState,
): { active: boolean; reason: PowerSavingReason } {
  if (config.mode === "on") {
    return { active: true, reason: "manual_on" };
  }
  if (config.mode === "off") {
    return { active: false, reason: "manual_off" };
  }
  if (config.disableOnCharge && device.isCharging) {
    return { active: false, reason: "charging" };
  }
  if (config.onCellular && device.isCellular) {
    return { active: true, reason: "cellular" };
  }
  if (
    config.batteryThreshold > 0 &&
    device.batteryLevel !== null &&
    device.batteryLevel <= config.batteryThreshold
  ) {
    return { active: true, reason: "battery" };
  }
  return { active: false, reason: "performance" };
}

export function getEffectiveAnimationFps(
  fps: AnimationFpsMode,
  powerSaving: boolean,
): AnimationFpsMode {
  if (!powerSaving) return fps;
  return fps === "15" ? "15" : "30";
}

export function getEffectiveRenderQuality(
  quality: RenderQuality,
  powerSaving: boolean,
): RenderQuality {
  return powerSaving ? "low" : quality;
}

export function parseAndroidPowerStateJson(raw: string): Partial<PowerDeviceState> | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const levelRaw = parsed.batteryLevel;
    const batteryLevel =
      typeof levelRaw === "number" && Number.isFinite(levelRaw) && levelRaw >= 0 && levelRaw <= 100
        ? Math.round(levelRaw)
        : null;
    const isWifi = typeof parsed.isWifi === "boolean" ? parsed.isWifi : true;
    const isCellular = typeof parsed.isCellular === "boolean" ? parsed.isCellular : false;
    return {
      batteryLevel,
      isCharging: Boolean(parsed.isCharging),
      isCellular,
      isWifi,
      isSystemPowerSave: Boolean(parsed.isSystemPowerSave),
    };
  } catch {
    return null;
  }
}

export function readDevicePowerState(): PowerDeviceState {
  if (typeof window === "undefined") {
    return { ...DEFAULT_POWER_DEVICE_STATE };
  }
  const win = window as Window & {
    AndroidPower?: { getPowerStateJson?: () => string };
    AndroidNetwork?: { isWifi?: () => boolean };
  };
  try {
    const raw = win.AndroidPower?.getPowerStateJson?.();
    if (raw) {
      const parsed = parseAndroidPowerStateJson(raw);
      if (parsed) {
        return {
          ...DEFAULT_POWER_DEVICE_STATE,
          ...parsed,
        };
      }
    }
  } catch {
    // ignore native bridge error
  }
  try {
    if (typeof win.AndroidNetwork?.isWifi === "function") {
      const isWifi = Boolean(win.AndroidNetwork.isWifi());
      return {
        ...DEFAULT_POWER_DEVICE_STATE,
        isWifi,
        isCellular: !isWifi,
      };
    }
  } catch {
    // ignore native bridge error
  }
  return { ...DEFAULT_POWER_DEVICE_STATE };
}
