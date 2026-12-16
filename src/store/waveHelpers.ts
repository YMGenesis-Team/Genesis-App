import type { TrackItem, WaveBatch } from "../api/tauriApi";

export const DEFAULT_WAVE_HISTORY_WINDOW = 50;
export const MIN_WAVE_HISTORY_WINDOW = 20;
export const MAX_WAVE_HISTORY_WINDOW = 100;
export const MAX_PERSISTED_WAVE_HISTORY = 200;
export const WAVE_HISTORY_STORAGE_KEY = "genesis_wave_history_v1";
const HARD_COOLDOWN_CAP = 15;

export interface WaveHistoryEntry {
  id: string;
  key: string;
  artistKey: string;
  playedAt: number;
}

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

function stripVersionSuffixes(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(
      /\s+[-–—]\s+(remaster(ed)?|radio\s+edit|explicit|clean|live|acoustic|instrumental|deluxe|bonus\s+track|feat\.?.*)$/i,
      "",
    )
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function getPrimaryArtistKey(artist: string): string {
  const first = artist
    .toLowerCase()
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0]
    ?.trim();
  return stripVersionSuffixes(first || artist);
}

export function normalizeTrackKey(
  track: Pick<TrackItem, "artist" | "title">,
): string {
  const normArtist = getPrimaryArtistKey(track.artist);
  const normTitle = stripVersionSuffixes(track.title);
  return `${normArtist}::${normTitle}`;
}

export function formatRotorTrackRef(
  track: Pick<TrackItem, "id" | "albumId">,
): string {
  if (track.albumId && !track.id.includes(":")) {
    return `${track.id}:${track.albumId}`;
  }
  return track.id;
}

export function buildRotorQueueRefs(
  tracks: readonly TrackItem[],
  limit = 18,
): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  for (let i = tracks.length - 1; i >= 0; i -= 1) {
    const tr = tracks[i];
    if (!tr || !tr.id || tr.id === "idle" || tr.id.startsWith("local:")) {
      continue;
    }
    const r = formatRotorTrackRef(tr);
    if (!seen.has(r)) {
      seen.add(r);
      refs.push(r);
      if (refs.length >= limit) break;
    }
  }
  return refs.reverse();
}

export function loadPersistedWaveHistory(): WaveHistoryEntry[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(WAVE_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: WaveHistoryEntry[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === "string" ? obj.id : "";
      const key = typeof obj.key === "string" ? obj.key : "";
      const artistKey = typeof obj.artistKey === "string" ? obj.artistKey : "";
      const playedAt =
        typeof obj.playedAt === "number" && Number.isFinite(obj.playedAt)
          ? obj.playedAt
          : 0;
      if (!id || !key || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, key, artistKey, playedAt });
      if (out.length >= MAX_PERSISTED_WAVE_HISTORY) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function savePersistedWaveHistory(
  entries: readonly WaveHistoryEntry[],
): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      WAVE_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_PERSISTED_WAVE_HISTORY)),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function recordWaveHistoryTrack(
  entries: readonly WaveHistoryEntry[],
  track: Pick<TrackItem, "id" | "artist" | "title">,
): WaveHistoryEntry[] {
  if (!track.id || track.id === "idle" || track.id.startsWith("local:")) {
    return [...entries];
  }
  const key = normalizeTrackKey(track);
  const artistKey = getPrimaryArtistKey(track.artist);
  const nextEntry: WaveHistoryEntry = {
    id: track.id,
    key,
    artistKey,
    playedAt: Date.now(),
  };
  const filtered = entries.filter((e) => e.id !== track.id && e.key !== key);
  return [nextEntry, ...filtered].slice(0, MAX_PERSISTED_WAVE_HISTORY);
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

export function isDislikedId(
  dislikedIds: ReadonlySet<string>,
  id: string | null | undefined,
): boolean {
  if (!id) return false;
  if (dislikedIds.has(id)) return true;
  const colonIdx = id.indexOf(":");
  return colonIdx > 0 && dislikedIds.has(id.slice(0, colonIdx));
}

export function findNextPlayableQueueIndex(
  queue: readonly TrackItem[],
  startAfterIndex: number,
  dislikedIds: ReadonlySet<string>,
): number {
  for (let i = Math.max(0, startAfterIndex + 1); i < queue.length; i += 1) {
    const t = queue[i];
    if (t && !isDislikedId(dislikedIds, t.id)) {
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
    if (t && !isDislikedId(dislikedIds, t.id)) {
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
  currentTrackKey?: string | null;
  playHistory: readonly TrackItem[];
  persistedWaveHistory?: readonly WaveHistoryEntry[];
  dislikedIds: ReadonlySet<string>;
  sourceTrackIds: ReadonlySet<string>;
  playedInWaveIds: ReadonlySet<string>;
  playedInWaveKeys?: ReadonlySet<string>;
  waveHistoryWindow: number;
  waveNoRepeat: boolean;
}

export interface WaveExcludeSets {
  excludeIds: Set<string>;
  excludeKeys: Set<string>;
  upcomingIds: Set<string>;
  upcomingKeys: Set<string>;
  recentOrderIds: string[];
  recentOrderKeys: string[];
}

export function buildWaveExcludeSets(
  params: WaveExcludeParams,
): WaveExcludeSets {
  const {
    stationId,
    queue,
    queueIndex,
    currentTrackId,
    currentTrackKey,
    playHistory,
    persistedWaveHistory = [],
    dislikedIds,
    sourceTrackIds,
    playedInWaveIds,
    playedInWaveKeys,
    waveHistoryWindow,
    waveNoRepeat,
  } = params;

  const excludeIds = new Set<string>(dislikedIds);
  const excludeKeys = new Set<string>();
  const upcomingIds = new Set<string>();
  const upcomingKeys = new Set<string>();

  if (currentTrackId && currentTrackId !== "idle") {
    excludeIds.add(currentTrackId);
  }
  if (currentTrackKey) {
    excludeKeys.add(currentTrackKey);
  }

  for (let i = Math.max(0, queueIndex + 1); i < queue.length; i += 1) {
    const tr = queue[i];
    if (tr?.id) {
      excludeIds.add(tr.id);
      upcomingIds.add(tr.id);
      const k = normalizeTrackKey(tr);
      excludeKeys.add(k);
      upcomingKeys.add(k);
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
  const recentOrderKeys: string[] = [];
  const seenRecentIds = new Set<string>();
  const seenRecentKeys = new Set<string>();

  const pushRecent = (id: string | undefined, key: string | undefined) => {
    if (id && id !== "idle" && !seenRecentIds.has(id)) {
      seenRecentIds.add(id);
      recentOrderIds.push(id);
    }
    if (key && !seenRecentKeys.has(key)) {
      seenRecentKeys.add(key);
      recentOrderKeys.push(key);
    }
  };

  for (const item of playHistory) {
    if (recentOrderIds.length >= historyLimit) break;
    pushRecent(item.id, normalizeTrackKey(item));
  }
  for (const entry of persistedWaveHistory) {
    if (recentOrderIds.length >= historyLimit) break;
    pushRecent(entry.id, entry.key);
  }
  for (let i = Math.min(queue.length - 1, queueIndex); i >= 0; i -= 1) {
    if (recentOrderIds.length >= historyLimit) break;
    const item = queue[i];
    if (item) {
      pushRecent(item.id, normalizeTrackKey(item));
    }
  }

  for (const id of recentOrderIds) {
    excludeIds.add(id);
  }
  for (const key of recentOrderKeys) {
    excludeKeys.add(key);
  }

  if (waveNoRepeat) {
    for (const id of playedInWaveIds) {
      excludeIds.add(id);
    }
    if (playedInWaveKeys) {
      for (const key of playedInWaveKeys) {
        excludeKeys.add(key);
      }
    }
    for (const entry of persistedWaveHistory) {
      excludeIds.add(entry.id);
      excludeKeys.add(entry.key);
    }
  }

  return {
    excludeIds,
    excludeKeys,
    upcomingIds,
    upcomingKeys,
    recentOrderIds,
    recentOrderKeys,
  };
}

export function spreadSameArtistTracks(
  tracks: readonly TrackItem[],
  lastArtistKey: string | null,
): TrackItem[] {
  if (tracks.length <= 1) return [...tracks];
  const remaining = [...tracks];
  const result: TrackItem[] = [];
  let prevArtist = lastArtistKey;

  while (remaining.length > 0) {
    let pickIdx = 0;
    if (prevArtist) {
      const diffIdx = remaining.findIndex(
        (t) => getPrimaryArtistKey(t.artist) !== prevArtist,
      );
      if (diffIdx >= 0) {
        pickIdx = diffIdx;
      }
    }
    const [picked] = remaining.splice(pickIdx, 1);
    result.push(picked);
    prevArtist = getPrimaryArtistKey(picked.artist);
  }

  return result;
}

export function buildRelaxedFallbackTracks(params: {
  rawPool: readonly TrackItem[];
  dislikedIds: ReadonlySet<string>;
  currentTrackId: string | null;
  upcomingIds: ReadonlySet<string>;
  upcomingKeys?: ReadonlySet<string>;
  recentOrderIds: readonly string[];
  recentOrderKeys?: readonly string[];
}): TrackItem[] {
  const {
    rawPool,
    dislikedIds,
    currentTrackId,
    upcomingIds,
    upcomingKeys = new Set<string>(),
    recentOrderIds,
    recentOrderKeys = [],
  } = params;

  const recencyRankId = new Map<string, number>();
  recentOrderIds.forEach((id, idx) => {
    recencyRankId.set(id, idx);
  });
  const recencyRankKey = new Map<string, number>();
  recentOrderKeys.forEach((key, idx) => {
    recencyRankKey.set(key, idx);
  });

  const nonDisliked = rawPool.filter((t) => !isDislikedId(dislikedIds, t.id));
  if (nonDisliked.length === 0) return [];

  const notUpcoming = nonDisliked.filter(
    (t) =>
      !upcomingIds.has(t.id) &&
      !upcomingKeys.has(normalizeTrackKey(t)) &&
      t.id !== currentTrackId,
  );
  const candidates =
    notUpcoming.length > 0
      ? notUpcoming
      : nonDisliked.filter((t) => t.id !== currentTrackId);
  const basePool = candidates.length > 0 ? candidates : nonDisliked;

  // Enforce a hard cooldown on the most recent tracks so tracks never repeat back-to-back
  const cooldownCount = Math.min(HARD_COOLDOWN_CAP, recentOrderIds.length);
  const hotIds = new Set(recentOrderIds.slice(0, cooldownCount));
  const hotKeys = new Set(
    recentOrderKeys.slice(0, Math.min(HARD_COOLDOWN_CAP, recentOrderKeys.length)),
  );
  const outsideCooldown = basePool.filter(
    (t) => !hotIds.has(t.id) && !hotKeys.has(normalizeTrackKey(t)),
  );
  const finalPool = outsideCooldown.length > 0 ? outsideCooldown : basePool;

  // Prefer tracks not in recent history first, then least-recently played (highest index)
  return [...finalPool].sort((a, b) => {
    const rankA = Math.min(
      recencyRankId.get(a.id) ?? Number.MAX_SAFE_INTEGER,
      recencyRankKey.get(normalizeTrackKey(a)) ?? Number.MAX_SAFE_INTEGER,
    );
    const rankB = Math.min(
      recencyRankId.get(b.id) ?? Number.MAX_SAFE_INTEGER,
      recencyRankKey.get(normalizeTrackKey(b)) ?? Number.MAX_SAFE_INTEGER,
    );
    return rankB - rankA;
  });
}

export function pruneWaveTailForNoRepeat(
  queue: readonly TrackItem[],
  queueIndex: number,
  userQueueCount: number,
  playedIds: ReadonlySet<string>,
  playedKeys?: ReadonlySet<string>,
): TrackItem[] {
  const protectedEnd = Math.min(
    queue.length,
    Math.max(0, queueIndex + 1 + userQueueCount),
  );
  const head = queue.slice(0, protectedEnd);
  const tail = queue
    .slice(protectedEnd)
    .filter(
      (t) =>
        !playedIds.has(t.id) &&
        !(playedKeys && playedKeys.has(normalizeTrackKey(t))),
    );
  return [...head, ...tail];
}

export async function fetchWaveBatchWithFallback(params: {
  fetchPage: (
    stationId: string,
    seedId: string | null,
    queueRefs: string[],
    sessionId: string | null,
  ) => Promise<WaveBatch>;
  recreateSession?: (stationId: string) => Promise<WaveBatch>;
  stationId: string;
  sessionId?: string | null;
  initialSeedId: string | null;
  initialQueueRefs?: readonly string[];
  excludeIds: ReadonlySet<string>;
  excludeKeys?: ReadonlySet<string>;
  dislikedIds: ReadonlySet<string>;
  currentTrackId: string | null;
  upcomingIds: ReadonlySet<string>;
  upcomingKeys?: ReadonlySet<string>;
  recentOrderIds: readonly string[];
  recentOrderKeys?: readonly string[];
  lastArtistKey?: string | null;
  maxPages?: number;
  allowMyWaveFallback?: boolean;
}): Promise<{
  tracks: TrackItem[];
  batchId: string | null;
  radioSessionId: string | null;
  stationId: string;
  exhausted: boolean;
  trackBatchIds: Record<string, string>;
}> {
  const {
    fetchPage,
    recreateSession,
    stationId,
    sessionId: initialSessionId = null,
    initialSeedId,
    initialQueueRefs = [],
    excludeIds,
    excludeKeys = new Set<string>(),
    dislikedIds,
    currentTrackId,
    upcomingIds,
    upcomingKeys = new Set<string>(),
    recentOrderIds,
    recentOrderKeys = [],
    lastArtistKey = null,
    maxPages = 4,
    allowMyWaveFallback = true,
  } = params;

  const collected: TrackItem[] = [];
  const collectedIds = new Set<string>();
  const collectedKeys = new Set<string>();
  const rawPool: TrackItem[] = [];
  const rawPoolIds = new Set<string>();
  const trackBatchIds: Record<string, string> = {};

  let lastBatchId: string | null = null;
  let activeSessionId: string | null = initialSessionId;
  let resolvedStationId = stationId;

  const absorbBatch = (batch: WaveBatch): boolean => {
    if (batch.batchId) lastBatchId = batch.batchId;
    if (batch.radioSessionId) activeSessionId = batch.radioSessionId;
    let added = false;

    for (const tr of batch.tracks) {
      if (batch.batchId) {
        trackBatchIds[tr.id] = batch.batchId;
      }
      if (!isDislikedId(dislikedIds, tr.id) && !rawPoolIds.has(tr.id)) {
        rawPoolIds.add(tr.id);
        rawPool.push(tr);
      }
      const key = normalizeTrackKey(tr);
      if (
        !excludeIds.has(tr.id) &&
        !excludeKeys.has(key) &&
        !isDislikedId(dislikedIds, tr.id) &&
        !collectedIds.has(tr.id) &&
        !collectedKeys.has(key)
      ) {
        collectedIds.add(tr.id);
        collectedKeys.add(key);
        collected.push(tr);
        added = true;
      }
    }
    return added;
  };

  const collectFromStation = async (
    targetStation: string,
    startSeed: string | null,
    startRefs: readonly string[],
    startSessionId: string | null,
    pages: number,
  ): Promise<boolean> => {
    let seed = startSeed;
    const rollingRefs = [...startRefs];
    let sess = startSessionId;
    let gotAny = false;

    for (let page = 0; page < pages; page += 1) {
      const batch = await fetchPage(targetStation, seed, rollingRefs, sess);
      if (batch.radioSessionId) sess = batch.radioSessionId;
      if (absorbBatch(batch)) {
        gotAny = true;
      }
      if (batch.tracks.length === 0) break;
      if (collected.length >= 4) break;

      for (const tr of batch.tracks) {
        if (!tr.id.startsWith("local:")) {
          const refStr = formatRotorTrackRef(tr);
          if (!rollingRefs.includes(refStr)) {
            rollingRefs.push(refStr);
          }
        }
      }
      if (rollingRefs.length > 20) {
        rollingRefs.splice(0, rollingRefs.length - 20);
      }

      const tailId = findLastNonLocalTrackId(batch.tracks);
      if (!tailId || (tailId === seed && !sess)) break;
      seed = tailId;
    }
    return gotAny;
  };

  await collectFromStation(
    stationId,
    initialSeedId,
    initialQueueRefs,
    activeSessionId,
    maxPages,
  );

  // If current session/seed returned only duplicates, recreate a fresh Rotor session
  if (collected.length === 0 && recreateSession) {
    try {
      const freshBatch = await recreateSession(stationId);
      if (freshBatch.radioSessionId) {
        activeSessionId = freshBatch.radioSessionId;
      }
      absorbBatch(freshBatch);
      if (collected.length < 4 && freshBatch.tracks.length > 0) {
        const tailSeed = findLastNonLocalTrackId(freshBatch.tracks);
        const freshRefs = buildRotorQueueRefs(freshBatch.tracks, 18);
        await collectFromStation(
          stationId,
          tailSeed,
          freshRefs,
          activeSessionId,
          2,
        );
      }
    } catch {
      // Keep fallback chain moving
    }
  }

  if (
    collected.length === 0 &&
    allowMyWaveFallback &&
    stationId !== "user:onyourwave"
  ) {
    try {
      let gotMyWave = false;
      if (recreateSession) {
        const myWaveBatch = await recreateSession("user:onyourwave");
        if (myWaveBatch.radioSessionId) {
          activeSessionId = myWaveBatch.radioSessionId;
        }
        gotMyWave = absorbBatch(myWaveBatch);
        if (collected.length < 4 && myWaveBatch.tracks.length > 0) {
          const tailSeed = findLastNonLocalTrackId(myWaveBatch.tracks);
          const freshRefs = buildRotorQueueRefs(myWaveBatch.tracks, 18);
          const more = await collectFromStation(
            "user:onyourwave",
            tailSeed,
            freshRefs,
            activeSessionId,
            2,
          );
          gotMyWave = gotMyWave || more;
        }
      } else {
        gotMyWave = await collectFromStation(
          "user:onyourwave",
          initialSeedId,
          initialQueueRefs,
          null,
          2,
        );
      }
      if (gotMyWave) {
        resolvedStationId = "user:onyourwave";
      }
    } catch {
      // Keep rawPool fallback if general My Wave request fails
    }
  }

  if (collected.length > 0) {
    return {
      tracks: spreadSameArtistTracks(collected, lastArtistKey),
      batchId: lastBatchId,
      radioSessionId: activeSessionId,
      stationId: resolvedStationId,
      exhausted: false,
      trackBatchIds,
    };
  }

  const relaxed = buildRelaxedFallbackTracks({
    rawPool,
    dislikedIds,
    currentTrackId,
    upcomingIds,
    upcomingKeys,
    recentOrderIds,
    recentOrderKeys,
  });

  return {
    tracks: spreadSameArtistTracks(relaxed, lastArtistKey),
    batchId: lastBatchId,
    radioSessionId: activeSessionId,
    stationId: resolvedStationId,
    exhausted: relaxed.length > 0,
    trackBatchIds,
  };
}
