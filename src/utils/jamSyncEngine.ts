import type {
  JamMemberRole,
  JamPlaybackState,
  JamQueueItem,
  JamRepeatMode,
  JamTrack,
} from "./jamClient";

export interface ClockSyncSample {
  offsetMs: number;
  rttMs: number;
  recordedAtMs: number;
}

export interface ClockSyncStats {
  offsetMs: number;
  rttMs: number;
  sampleCount: number;
}

/**
 * NTP-like clock offset estimator:
 * - Keeps a sliding window of recent ping/pong samples.
 * - Discards high-RTT outliers (> 2x best RTT when >= 3 samples).
 * - Uses the median offset of the lowest-RTT samples, blended via EMA
 *   to avoid abrupt clock jumps from single network spikes.
 */
export class ClockSyncEstimator {
  private samples: ClockSyncSample[] = [];
  private offsetMs = 0;
  private bestRttMs = 0;
  private readonly maxSamples: number;

  constructor(maxSamples = 8) {
    this.maxSamples = Math.max(3, maxSamples);
  }

  reset(): void {
    this.samples = [];
    this.offsetMs = 0;
    this.bestRttMs = 0;
  }

  /**
   * Seeds an initial clock offset from `room_state.serverNowMs` before the first ping/pong completes
   * so initial playback position is immediately accurate even on the very first snapshot.
   */
  seedOffset(serverNowMs: number, clientRecvMs: number): void {
    if (this.samples.length > 0) return;
    if (!Number.isFinite(serverNowMs) || !Number.isFinite(clientRecvMs)) return;
    this.offsetMs = serverNowMs - clientRecvMs;
  }

  addSample(clientSentMs: number, serverNowMs: number, clientRecvMs: number): ClockSyncStats {
    const rttMs = Math.max(0, clientRecvMs - clientSentMs);
    const rawOffsetMs = serverNowMs + rttMs / 2 - clientRecvMs;

    this.samples.push({ offsetMs: rawOffsetMs, rttMs, recordedAtMs: clientRecvMs });
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }

    const sortedByRtt = [...this.samples].sort((a, b) => a.rttMs - b.rttMs);
    const minRtt = sortedByRtt[0].rttMs;
    this.bestRttMs = minRtt;

    // Filter out latency spikes when we have enough samples
    const rttCutoff = Math.max(minRtt * 2 + 25, 150);
    const filtered =
      sortedByRtt.length >= 3
        ? sortedByRtt.filter((s) => s.rttMs <= rttCutoff)
        : sortedByRtt;
    const bestSubset = (filtered.length > 0 ? filtered : sortedByRtt).slice(0, 3);

    const offsets = bestSubset.map((s) => s.offsetMs).sort((a, b) => a - b);
    const medianOffset = offsets[Math.floor(offsets.length / 2)];

    if (this.samples.length <= 2) {
      this.offsetMs = medianOffset;
    } else {
      // Smooth EMA blend so playback position never jitters
      const alpha = 0.35;
      this.offsetMs = this.offsetMs * (1 - alpha) + medianOffset * alpha;
    }

    return this.getStats();
  }

  getOffsetMs(): number {
    return this.offsetMs;
  }

  getStats(): ClockSyncStats {
    return {
      offsetMs: Math.round(this.offsetMs),
      rttMs: Math.round(this.bestRttMs),
      sampleCount: this.samples.length,
    };
  }
}

export const JAM_DRIFT_DEAD_ZONE_MS = 80;
export const JAM_DRIFT_HYSTERESIS_MS = 40;
export const JAM_DRIFT_HARD_SEEK_MS = 1500;
export const JAM_DRIFT_FALLBACK_SEEK_MS = 1000;
export const JAM_HARD_SEEK_COOLDOWN_MS = 1500;
export const JAM_PREFETCH_THRESHOLD_SEC = 15;

export interface DriftCorrectionInput {
  localPosSec: number;
  targetPosSec: number;
  isPlaying: boolean;
  isBuffering: boolean;
  supportsPlaybackRate: boolean;
  nowMs: number;
  lastHardSeekAtMs: number;
  currentPlaybackRate: number;
  forceCatchup?: boolean;
}

export interface DriftCorrectionDecision {
  action: "none" | "rate" | "seek";
  playbackRate: number;
  seekToSec?: number;
  driftMs: number;
}

/**
 * Computes drift correction for synchronized Remote Jam playback:
 * - Buffering: never pauses room, holds rate at 1.0 until audio resumes.
 * - Dead zone (|drift| <= 80ms, or <= 40ms when already correcting): rate = 1.0.
 * - Soft zone (80ms < |drift| <= 1500ms): smooth pitch-preserving playbackRate in [0.95, 1.05].
 * - Hard zone (|drift| > 1500ms, or forceCatchup after buffering): immediate seek (rate = 1.0).
 *
 * Sign convention: driftMs = (targetPosSec - localPosSec) * 1000.
 * Positive drift means local player is BEHIND target -> speed up (> 1.0) or seek forward.
 * Negative drift means local player is AHEAD of target -> slow down (< 1.0) or seek backward.
 */
export function evaluateDriftCorrection(
  input: DriftCorrectionInput,
): DriftCorrectionDecision {
  const localPos = Number.isFinite(input.localPosSec) ? Math.max(0, input.localPosSec) : 0;
  const targetPos = Number.isFinite(input.targetPosSec) ? Math.max(0, input.targetPosSec) : 0;
  const driftMs = (targetPos - localPos) * 1000;
  const absDriftMs = Math.abs(driftMs);

  if (!input.isPlaying || input.isBuffering) {
    return { action: "none", playbackRate: 1.0, driftMs };
  }

  // Immediate catch-up after local buffering finished
  if (input.forceCatchup && absDriftMs > JAM_DRIFT_DEAD_ZONE_MS) {
    return {
      action: "seek",
      playbackRate: 1.0,
      seekToSec: targetPos,
      driftMs,
    };
  }

  const seekThreshold = input.supportsPlaybackRate
    ? JAM_DRIFT_HARD_SEEK_MS
    : JAM_DRIFT_FALLBACK_SEEK_MS;

  if (absDriftMs > seekThreshold) {
    const cooldownElapsed = input.nowMs - input.lastHardSeekAtMs >= JAM_HARD_SEEK_COOLDOWN_MS;
    if (cooldownElapsed) {
      return {
        action: "seek",
        playbackRate: 1.0,
        seekToSec: targetPos,
        driftMs,
      };
    }
    return { action: "none", playbackRate: 1.0, driftMs };
  }

  if (!input.supportsPlaybackRate) {
    return { action: "none", playbackRate: 1.0, driftMs };
  }

  const isCurrentlyAdjusting = Math.abs(input.currentPlaybackRate - 1.0) > 0.001;
  const deadZone = isCurrentlyAdjusting ? JAM_DRIFT_HYSTERESIS_MS : JAM_DRIFT_DEAD_ZONE_MS;

  if (absDriftMs <= deadZone) {
    return {
      action: isCurrentlyAdjusting ? "rate" : "none",
      playbackRate: 1.0,
      driftMs,
    };
  }

  // Proportional rate adjustment clamped to [0.95, 1.05] (inaudible with preservesPitch)
  const driftSec = driftMs / 1000;
  const delta = Math.max(-0.05, Math.min(0.05, driftSec * 0.08));
  const nextRate = Math.round((1.0 + delta) * 1000) / 1000;
  return {
    action: "rate",
    playbackRate: nextRate,
    driftMs,
  };
}

export function computeTargetPositionFromState(
  playback: JamPlaybackState,
  nowMs: number,
  serverClockOffsetMs: number,
): number {
  const base = Number.isFinite(playback.positionSec) ? Math.max(0, playback.positionSec) : 0;
  if (!playback.isPlaying) return base;

  const anchorMs = playback.stateUpdatedAtMs || playback.updatedAtMs;
  const estimatedServerNow = nowMs + serverClockOffsetMs;
  const elapsedSec = Math.max(0, (estimatedServerNow - anchorMs) / 1000);
  const rawPos = base + elapsedSec;
  const duration = playback.track?.durationSec ?? 0;
  return duration > 0 ? Math.min(duration, rawPos) : rawPos;
}

export function getNextJamTrack(
  queue: JamQueueItem[],
  contextQueue: JamTrack[],
): JamTrack | null {
  if (queue.length > 0 && queue[0]?.track) return queue[0].track;
  if (contextQueue.length > 0 && contextQueue[0]) return contextQueue[0];
  return null;
}

export function shouldPrefetchNextJamTrack(params: {
  currentPosSec: number;
  durationSec: number;
  isPlaying: boolean;
  role: JamMemberRole | null;
  queue: JamQueueItem[];
  contextQueue: JamTrack[];
  prefetchedTrackId: string | null;
  repeatMode?: JamRepeatMode;
}): JamTrack | null {
  if (!params.isPlaying) return null;
  if (params.repeatMode === "one") return null;

  const nextTrack = getNextJamTrack(params.queue, params.contextQueue);
  if (!nextTrack || nextTrack.id === params.prefetchedTrackId) return null;

  const remaining = params.durationSec > 0 ? params.durationSec - params.currentPosSec : Infinity;
  if (remaining <= JAM_PREFETCH_THRESHOLD_SEC) {
    return nextTrack;
  }
  return null;
}
