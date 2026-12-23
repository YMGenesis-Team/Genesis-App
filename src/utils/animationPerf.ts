import { isMobilePlatform } from "./isMobile";

export type AnimationFpsMode = "max" | "60" | "30" | "15";
export type RenderQuality = "high" | "medium" | "low";

export function getTargetFrameIntervalMs(fps: AnimationFpsMode): number {
  switch (fps) {
    case "60":
      return 1000 / 60;
    case "30":
      return 1000 / 30;
    case "15":
      return 1000 / 15;
    case "max":
    default:
      return 0;
  }
}

export function getScaledDpr(
  quality: RenderQuality,
  maxDesktop = 2,
  maxMobile = 1.0,
  mediumDesktop = 1.25,
  mediumMobile = 1.0,
): number {
  const mobile = isMobilePlatform();
  const deviceDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  switch (quality) {
    case "low":
      return mobile ? 0.5 : 0.85;
    case "medium":
      return Math.min(deviceDpr, mobile ? mediumMobile : mediumDesktop);
    case "high":
    default:
      return Math.min(deviceDpr, mobile ? maxMobile : maxDesktop);
  }
}

export function isEffectiveReducedMotion(setting: boolean): boolean {
  if (setting) return true;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
