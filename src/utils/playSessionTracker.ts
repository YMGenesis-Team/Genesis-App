export interface ConsumedPlaySession {
  trackId: string;
  elapsedSec: number;
}

interface PlaySessionState {
  trackId: string;
  durationSec: number;
  accumulatedMs: number;
  playingSinceMs: number | null;
  recorded: boolean;
}

const FALLBACK_MAX_DURATION_SEC = 3600;

function safeDeltaMs(nowMs: number, sinceMs: number): number {
  const delta = nowMs - sinceMs;
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  return delta;
}

function capElapsedSec(rawSec: number, durationSec: number): number {
  if (!Number.isFinite(rawSec) || rawSec <= 0) return 0;
  const maxSec =
    Number.isFinite(durationSec) && durationSec > 0
      ? durationSec
      : FALLBACK_MAX_DURATION_SEC;
  return Math.min(rawSec, maxSec);
}

/**
 * Tracks actual elapsed playback time for the currently loaded track and
 * guarantees strictly at most one recorded stat entry per play session.
 *
 * Seeking does not affect elapsed time. Clock jumps or runaway timers are
 * capped at the track's own duration.
 */
export class PlaySessionTracker {
  private session: PlaySessionState | null = null;

  startSession(
    trackId: string,
    durationSec: number,
    isPlaying: boolean,
    nowMs = Date.now(),
  ): void {
    if (!trackId || trackId === "idle") {
      this.session = null;
      return;
    }
    this.session = {
      trackId,
      durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0,
      accumulatedMs: 0,
      playingSinceMs: isPlaying ? nowMs : null,
      recorded: false,
    };
  }

  updateDuration(durationSec: number): void {
    if (!this.session) return;
    if (Number.isFinite(durationSec) && durationSec > 0) {
      this.session.durationSec = durationSec;
    }
  }

  setPlaying(isPlaying: boolean, nowMs = Date.now()): void {
    const s = this.session;
    if (!s || s.recorded) return;
    if (isPlaying) {
      if (s.playingSinceMs === null) {
        s.playingSinceMs = nowMs;
      }
    } else if (s.playingSinceMs !== null) {
      s.accumulatedMs += safeDeltaMs(nowMs, s.playingSinceMs);
      s.playingSinceMs = null;
    }
  }

  getElapsedSec(nowMs = Date.now()): number {
    const s = this.session;
    if (!s) return 0;
    const totalMs =
      s.accumulatedMs +
      (s.playingSinceMs !== null ? safeDeltaMs(nowMs, s.playingSinceMs) : 0);
    return capElapsedSec(totalMs / 1000, s.durationSec);
  }

  getCurrentTrackId(): string | null {
    return this.session?.trackId ?? null;
  }

  isRecorded(): boolean {
    return this.session?.recorded ?? true;
  }

  /**
   * Finalizes the current session and marks it recorded.
   * Subsequent calls for the same session always return null.
   */
  consume(nowMs = Date.now()): ConsumedPlaySession | null {
    const s = this.session;
    if (!s || s.recorded) return null;
    if (s.playingSinceMs !== null) {
      s.accumulatedMs += safeDeltaMs(nowMs, s.playingSinceMs);
      s.playingSinceMs = null;
    }
    s.recorded = true;
    const elapsedSec = capElapsedSec(s.accumulatedMs / 1000, s.durationSec);
    return {
      trackId: s.trackId,
      elapsedSec,
    };
  }

  /**
   * Syncs tracker with an externally-changed track (e.g. Android background queue
   * reconciliation). Discards the previous session without recording it (native
   * service reports completed background plays separately).
   */
  syncTrack(
    trackId: string,
    durationSec: number,
    isPlaying: boolean,
    nowMs = Date.now(),
  ): void {
    if (!trackId || trackId === "idle") {
      this.session = null;
      return;
    }
    if (!this.session || this.session.trackId !== trackId) {
      this.startSession(trackId, durationSec, isPlaying, nowMs);
      return;
    }
    this.updateDuration(durationSec);
    this.setPlaying(isPlaying, nowMs);
  }

  reset(): void {
    this.session = null;
  }
}
