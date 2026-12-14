import type { TrackItem, WaveBatch } from "../api/tauriApi";

export const DEFAULT_WAVE_HISTORY_WINDOW = 50;
export const MIN_WAVE_HISTORY_WINDOW = 20;
export const MAX_WAVE_HISTORY_WINDOW = 100;

export function clampWaveHistoryWindow(val: unknown): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return DEFAULT_WAVE_HISTORY_WINDOW;
  return Math.min(
    MAX_WAVE_HISTORY_WINDOW,
    Math.max(MIN_WAVE_HISTORY_WINDOW, Math.round(n)),
  );
}

export function isContextWaveStation(stationId: string): boolean {
  return (
    stationId.startsWith("playlist:") ||
    stationId.startsWith("artist:") ||
    stationId.startsWith("album:")
  );
}

export function findLastNonLocalTrackId(
  tracks: readonly TrackItem[],
): string | null {
  for (let i = tracks.length - 1; i >= 0; i -= 1) {
    const id = tracks[i]?.id;
    if (id && id !== "idle" && !id.startsWith("local:")) {
      return id;
    }
  }
  return null;
}

export function findNextPlayableQueueIndex(
  queue: readonly TrackItem[],
  startAfterIndex: number,
  dislikedIds: ReadonlySet<string>,
): number {
  for (let i = Math.max(0, startAfterIndex + 1); i < queue.length; i += 1) {
    const t = queue[i];
    if (t && !dislikedIds.has(t.id)) {
      return i;
    }
  }
  return -1;
}

export function countRemainingPlayableTracks(
  queue: readonly TrackItem[],
  queueIndex: number,
  dislikedIds: ReadonlySet<string>,
): number {
  let count = 0;
  for (let i = Math.max(0, queueIndex + 1); i < queue.length; i += 1) {
    const t = queue[i];
    if (t && !dislikedIds.has(t.id)) {
      count += 1;
    }
  }
  return count;
}

export interface WaveExcludeParams {
  stationId: string;
  queue: readonly TrackItem[];
  queueIndex: number;
  currentTrackId: string | null;
  playHistory: readonly TrackItem[];
  dislikedIds: ReadonlySet<string>;
  sourceTrackIds: ReadonlySet<string>;
  playedInWaveIds: ReadonlySet<string>;
  waveHistoryWindow: number;
  waveNoRepeat: boolean;
}

export interface WaveExcludeSets {
  excludeIds: Set<string>;
  upcomingIds: Set<string>;
  recentOrderIds: string[];
}

export function buildWaveExcludeSets(
  params: WaveExcludeParams,
): WaveExcludeSets {
  const {
    stationId,
    queue,
    queueIndex,
    currentTrackId,
    playHistory,
    dislikedIds,
    sourceTrackIds,
    playedInWaveIds,
    waveHistoryWindow,
    waveNoRepeat,
  } = params;

  const excludeIds = new Set<string>(dislikedIds);
  const upcomingIds = new Set<string>();

  if (currentTrackId && currentTrackId !== "idle") {
    excludeIds.add(currentTrackId);
  }

  for (let i = Math.max(0, queueIndex + 1); i < queue.length; i += 1) {
    const id = queue[i]?.id;
    if (id) {
      excludeIds.add(id);
      upcomingIds.add(id);
    }
  }

  const contextMode =
    isContextWaveStation(stationId) || sourceTrackIds.size > 0;
  if (contextMode) {
    for (const id of sourceTrackIds) {
      excludeIds.add(id);
    }
  }

  const historyLimit = contextMode
    ? DEFAULT_WAVE_HISTORY_WINDOW
    : clampWaveHistoryWindow(waveHistoryWindow);

  const recentOrderIds: string[] = [];
  const seenRecent = new Set<string>();
  const pushRecent = (id: string | undefined) => {
    if (!id || id === "idle" || seenRecent.has(id)) return;
    seenRecent.add(id);
    recentOrderIds.push(id);
  };

  for (const item of playHistory) {
    if (recentOrderIds.length >= historyLimit) break;
    pushRecent(item.id);
  }
  for (let i = Math.min(queue.length - 1, queueIndex); i >= 0; i -= 1) {
    if (recentOrderIds.length >= historyLimit) break;
    pushRecent(queue[i]?.id);
  }

  for (const id of recentOrderIds) {
    excludeIds.add(id);
  }

  if (waveNoRepeat) {
    for (const id of playedInWaveIds) {
      excludeIds.add(id);
    }
  }

  return { excludeIds, upcomingIds, recentOrderIds };
}

export function buildRelaxedFallbackTracks(params: {
  rawPool: readonly TrackItem[];
  dislikedIds: ReadonlySet<string>;
  currentTrackId: string | null;
  upcomingIds: ReadonlySet<string>;
  recentOrderIds: readonly string[];
}): TrackItem[] {
  const { rawPool, dislikedIds, currentTrackId, upcomingIds, recentOrderIds } =
    params;

  const recencyRank = new Map<string, number>();
  recentOrderIds.forEach((id, idx) => {
    recencyRank.set(id, idx);
  });

  const nonDisliked = rawPool.filter((t) => !dislikedIds.has(t.id));
  if (nonDisliked.length === 0) return [];

  const notUpcoming = nonDisliked.filter(
    (t) => !upcomingIds.has(t.id) && t.id !== currentTrackId,
  );
  const candidates =
    notUpcoming.length > 0
      ? notUpcoming
      : nonDisliked.filter((t) => t.id !== currentTrackId);
  const finalPool = candidates.length > 0 ? candidates : nonDisliked;

  // Prefer tracks not in recent history first, then least-recently played (highest index)
  return [...finalPool].sort((a, b) => {
    const ra = recencyRank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const rb = recencyRank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return rb - ra;
  });
}

export function pruneWaveTailForNoRepeat(
  queue: readonly TrackItem[],
  queueIndex: number,
  userQueueCount: number,
  playedIds: ReadonlySet<string>,
): TrackItem[] {
  const protectedEnd = Math.min(
    queue.length,
    Math.max(0, queueIndex + 1 + userQueueCount),
  );
  const head = queue.slice(0, protectedEnd);
  const tail = queue.slice(protectedEnd).filter((t) => !playedIds.has(t.id));
  return [...head, ...tail];
}

export async function fetchWaveBatchWithFallback(params: {
  fetchPage: (stationId: string, seedId: string | null) => Promise<WaveBatch>;
  stationId: string;
  initialSeedId: string | null;
  excludeIds: ReadonlySet<string>;
  dislikedIds: ReadonlySet<string>;
  currentTrackId: string | null;
  upcomingIds: ReadonlySet<string>;
  recentOrderIds: readonly string[];
  maxPages?: number;
  allowMyWaveFallback?: boolean;
}): Promise<{ tracks: TrackItem[]; batchId: string | null; stationId: string }> {
  const {
    fetchPage,
    stationId,
    initialSeedId,
    excludeIds,
    dislikedIds,
    currentTrackId,
    upcomingIds,
    recentOrderIds,
    maxPages = 4,
    allowMyWaveFallback = true,
  } = params;

  const collected: TrackItem[] = [];
  const collectedIds = new Set<string>();
  const rawPool: TrackItem[] = [];
  const rawPoolIds = new Set<string>();

  let lastBatchId: string | null = null;
  let resolvedStationId = stationId;

  const collectFromStation = async (
    targetStation: string,
    startSeed: string | null,
    pages: number,
  ): Promise<boolean> => {
    let seed = startSeed;
    let gotAny = false;
    for (let page = 0; page < pages; page += 1) {
      const batch = await fetchPage(targetStation, seed);
      if (batch.batchId) lastBatchId = batch.batchId;
      if (batch.tracks.length === 0) break;

      for (const tr of batch.tracks) {
        if (!dislikedIds.has(tr.id) && !rawPoolIds.has(tr.id)) {
          rawPoolIds.add(tr.id);
          rawPool.push(tr);
        }
        if (
          !excludeIds.has(tr.id) &&
          !dislikedIds.has(tr.id) &&
          !collectedIds.has(tr.id)
        ) {
          collectedIds.add(tr.id);
          collected.push(tr);
          gotAny = true;
        }
      }

      if (collected.length >= 4) break;
      const tailId = findLastNonLocalTrackId(batch.tracks);
      if (!tailId || tailId === seed) break;
      seed = tailId;
    }
    return gotAny;
  };

  await collectFromStation(stationId, initialSeedId, maxPages);

  if (
    collected.length === 0 &&
    allowMyWaveFallback &&
    stationId !== "user:onyourwave"
  ) {
    try {
      const gotMyWave = await collectFromStation(
        "user:onyourwave",
        initialSeedId,
        2,
      );
      if (gotMyWave) {
        resolvedStationId = "user:onyourwave";
      }
    } catch {
      // Keep rawPool fallback if general My Wave request fails
    }
  }

  if (collected.length > 0) {
    return {
      tracks: collected,
      batchId: lastBatchId,
      stationId: resolvedStationId,
    };
  }

  const relaxed = buildRelaxedFallbackTracks({
    rawPool,
    dislikedIds,
    currentTrackId,
    upcomingIds,
    recentOrderIds,
  });

  return {
    tracks: relaxed,
    batchId: lastBatchId,
    stationId: resolvedStationId,
  };
}
