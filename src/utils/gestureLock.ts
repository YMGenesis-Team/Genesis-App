let activeGestureOwner: string | null = null;
let safetyListenerInstalled = false;

function ensureSafetyListener() {
  if (safetyListenerInstalled || typeof window === "undefined") return;
  safetyListenerInstalled = true;
  const resetIfNoTouches = (e: TouchEvent) => {
    if (e.touches.length === 0 && activeGestureOwner !== null) {
      window.setTimeout(() => {
        activeGestureOwner = null;
      }, 0);
    }
  };
  window.addEventListener("touchend", resetIfNoTouches, { passive: true });
  window.addEventListener("touchcancel", resetIfNoTouches, { passive: true });
}

export function claimGesture(owner: string): boolean {
  ensureSafetyListener();
  if (activeGestureOwner === null || activeGestureOwner === owner) {
    activeGestureOwner = owner;
    return true;
  }
  return false;
}

export function forceClaimGesture(owner: string): void {
  ensureSafetyListener();
  activeGestureOwner = owner;
}

export function releaseGesture(owner?: string): void {
  if (owner === undefined || activeGestureOwner === owner) {
    activeGestureOwner = null;
  }
}

export function releaseGestureDeferred(owner: string): void {
  if (typeof window === "undefined") {
    releaseGesture(owner);
    return;
  }
  window.setTimeout(() => {
    releaseGesture(owner);
  }, 0);
}

export function getActiveGesture(): string | null {
  return activeGestureOwner;
}

export function isGestureBlockedFor(owner: string): boolean {
  return activeGestureOwner !== null && activeGestureOwner !== owner;
}

export function isInteractiveSliderTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('input[type="range"], [role="slider"], [data-no-gesture="true"]'),
  );
}
