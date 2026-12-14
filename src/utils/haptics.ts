export type HapticKind =
  | "threshold_activate"
  | "threshold_deactivate"
  | "confirm"
  | "light"
  | "long_press";

declare global {
  interface Window {
    AndroidHaptics?: {
      trigger: (kind: string) => void;
    };
    AndroidNetwork?: {
      isWifi: () => boolean;
    };
  }
}

export function triggerHaptic(kind: HapticKind): void {
  if (typeof window === "undefined") return;
  try {
    if (window.AndroidHaptics?.trigger) {
      window.AndroidHaptics.trigger(kind);
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      const ms =
        kind === "threshold_activate"
          ? 14
          : kind === "threshold_deactivate"
            ? 8
            : kind === "long_press"
              ? 22
              : kind === "confirm"
                ? 12
                : 6;
      navigator.vibrate(ms);
    }
  } catch {
    // ignore haptic failures
  }
}

/**
 * Fires distinct tactile feedback when a gesture crosses into an action threshold
 * (`threshold_activate`) and again when the user pulls back out (`threshold_deactivate`).
 */
export function createThresholdHaptic() {
  let active = false;
  return {
    update(isActive: boolean) {
      if (isActive === active) return;
      active = isActive;
      triggerHaptic(isActive ? "threshold_activate" : "threshold_deactivate");
    },
    isActive() {
      return active;
    },
    reset() {
      active = false;
    },
  };
}
