interface TokenBucket {
  tokens: number;
  lastRefillMs: number;
}

interface AddonLimiterState {
  general: TokenBucket;
  toast: number[];
  storageWrite: number[];
  netFetch: number[];
  netFetchInFlight: number;
  lastWarnMs: Map<string, number>;
}

const GENERAL_REFILL_PER_SEC = 120;
const GENERAL_BURST = 200;
const TOAST_MAX = 3;
const TOAST_WINDOW_MS = 5000;
const STORAGE_WRITE_MAX = 20;
const STORAGE_WRITE_WINDOW_MS = 1000;
const NET_FETCH_MAX = 15;
const NET_FETCH_WINDOW_MS = 1000;
const NET_FETCH_MAX_IN_FLIGHT = 6;
const WARN_THROTTLE_MS = 5000;

export type RateLimitCheckResult =
  | { allowed: true }
  | { allowed: false; bucket: string; message: string };

export class AddonRateLimiter {
  private states = new Map<string, AddonLimiterState>();

  private getState(addonId: string, now: number): AddonLimiterState {
    let s = this.states.get(addonId);
    if (!s) {
      s = {
        general: { tokens: GENERAL_BURST, lastRefillMs: now },
        toast: [],
        storageWrite: [],
        netFetch: [],
        netFetchInFlight: 0,
        lastWarnMs: new Map(),
      };
      this.states.set(addonId, s);
    }
    return s;
  }

  private pruneWindow(timestamps: number[], windowMs: number, now: number): void {
    const cutoff = now - windowMs;
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }
  }

  checkGeneral(addonId: string, method: string): RateLimitCheckResult {
    if (method === "audio.setVisualizerSubscribed") {
      return { allowed: true };
    }
    const now = Date.now();
    const s = this.getState(addonId, now);
    const elapsedSec = Math.max(0, (now - s.general.lastRefillMs) / 1000);
    if (elapsedSec > 0) {
      s.general.tokens = Math.min(
        GENERAL_BURST,
        s.general.tokens + elapsedSec * GENERAL_REFILL_PER_SEC,
      );
      s.general.lastRefillMs = now;
    }
    if (s.general.tokens < 1) {
      return {
        allowed: false,
        bucket: "general",
        message: "Rate limit exceeded: too many RPC calls",
      };
    }
    s.general.tokens -= 1;
    return { allowed: true };
  }

  checkToast(addonId: string): RateLimitCheckResult {
    const now = Date.now();
    const s = this.getState(addonId, now);
    this.pruneWindow(s.toast, TOAST_WINDOW_MS, now);
    if (s.toast.length >= TOAST_MAX) {
      return {
        allowed: false,
        bucket: "toast",
        message: "Rate limit exceeded: max 3 toasts per 5 seconds",
      };
    }
    s.toast.push(now);
    return { allowed: true };
  }

  checkStorageWrite(addonId: string): RateLimitCheckResult {
    const now = Date.now();
    const s = this.getState(addonId, now);
    this.pruneWindow(s.storageWrite, STORAGE_WRITE_WINDOW_MS, now);
    if (s.storageWrite.length >= STORAGE_WRITE_MAX) {
      return {
        allowed: false,
        bucket: "storageWrite",
        message: "Rate limit exceeded: max 20 storage/settings writes per second",
      };
    }
    s.storageWrite.push(now);
    return { allowed: true };
  }

  acquireNetFetch(addonId: string): RateLimitCheckResult {
    const now = Date.now();
    const s = this.getState(addonId, now);
    if (s.netFetchInFlight >= NET_FETCH_MAX_IN_FLIGHT) {
      return {
        allowed: false,
        bucket: "netFetch",
        message: `Rate limit exceeded: max ${NET_FETCH_MAX_IN_FLIGHT} concurrent net.fetch requests`,
      };
    }
    this.pruneWindow(s.netFetch, NET_FETCH_WINDOW_MS, now);
    if (s.netFetch.length >= NET_FETCH_MAX) {
      return {
        allowed: false,
        bucket: "netFetch",
        message: `Rate limit exceeded: max ${NET_FETCH_MAX} net.fetch requests per second`,
      };
    }
    s.netFetch.push(now);
    s.netFetchInFlight += 1;
    return { allowed: true };
  }

  releaseNetFetch(addonId: string): void {
    const s = this.states.get(addonId);
    if (!s) return;
    s.netFetchInFlight = Math.max(0, s.netFetchInFlight - 1);
  }

  shouldLogWarning(addonId: string, bucket: string): boolean {
    const now = Date.now();
    const s = this.getState(addonId, now);
    const prev = s.lastWarnMs.get(bucket) ?? 0;
    if (now - prev < WARN_THROTTLE_MS) {
      return false;
    }
    s.lastWarnMs.set(bucket, now);
    return true;
  }

  reset(addonId: string): void {
    this.states.delete(addonId);
  }
}
