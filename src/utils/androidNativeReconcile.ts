import type { TrackItem } from "../api/tauriApi.ts";
import type {
  NativeQueueSnapshot,
  NativeQueueSnapshotItem,
} from "../audio/audioEngine.ts";

export interface PlaybackSnapshotForReconcile {
  hasMedia: boolean;
  trackId?: string;
  queueIndex?: number;
  positionMs?: number;
  durationMs?: number;
  isPlaying?: boolean;
}

export interface SavedSessionForReconcile {
  track?: TrackItem | null;
  queue?: TrackItem[] | null;
  waveActive?: boolean;
  waveStationId?: string;
}

export interface RestoredAndroidPlaybackState {
  queue: TrackItem[];
  queueIndex: number;
  currentTrackRaw: TrackItem;
  durationSec: number;
  positionSec: number;
  isPlaying: boolean;
  streamUrl: string | null;
  repeat: "off" | "all" | "one" | null;
  isLiked: boolean | null;
  isDisliked: boolean | null;
  waveActive: boolean;
  waveStationId: string | null;
}

function normalizeRepeat(raw: string | undefined): "off" | "all" | "one" | null {
  if (raw === "one" || raw === "all" || raw === "off") return raw;
  return null;
}

function nativeItemToTrackItem(
  item: NativeQueueSnapshotItem,
  savedById: Map<string, TrackItem>,
): TrackItem {
  const saved = item.trackId ? savedById.get(item.trackId) : undefined;
  const durationMs =
    item.durationMs > 0 ? item.durationMs : (saved?.durationMs ?? 0);
  const coverUrl = item.coverUrl ? item.coverUrl : (saved?.coverUrl ?? null);
  return {
    id: item.trackId || saved?.id || "",
    albumId: saved?.albumId ?? null,
    title: item.title || saved?.title || item.trackId || "",
    artist: item.artist || saved?.artist || "",
    artists: saved?.artists,
    album: item.album || saved?.album || "",
    durationMs,
    coverUrl,
    available: saved?.available ?? true,
    explicit: saved?.explicit,
    accentColor: saved?.accentColor ?? null,
  };
}

export function buildRestoredAndroidPlaybackState(params: {
  playbackSnap: PlaybackSnapshotForReconcile;
  nativeQueueSnap: NativeQueueSnapshot | null;
  savedSession: SavedSessionForReconcile | null;
}): RestoredAndroidPlaybackState | null {
  const { playbackSnap, nativeQueueSnap, savedSession } = params;
  if (!playbackSnap.hasMedia) return null;

  const savedById = new Map<string, TrackItem>();
  if (Array.isArray(savedSession?.queue)) {
    for (const tr of savedSession.queue) {
      if (tr && tr.id) savedById.set(tr.id, tr);
    }
  }
  if (savedSession?.track?.id) {
    savedById.set(savedSession.track.id, savedSession.track);
  }

  const targetTrackId =
    playbackSnap.trackId ||
    nativeQueueSnap?.trackId ||
    nativeQueueSnap?.current?.trackId ||
    "";

  const nativeQueueItems = Array.isArray(nativeQueueSnap?.queue)
    ? nativeQueueSnap.queue.filter((it) => Boolean(it && (it.trackId || it.streamUrl)))
    : [];

  let queue: TrackItem[] = [];
  if (nativeQueueItems.length > 0) {
    queue = nativeQueueItems.map((it) => nativeItemToTrackItem(it, savedById));
  } else if (
    Array.isArray(savedSession?.queue) &&
    targetTrackId &&
    savedSession.queue.some((tr) => tr?.id === targetTrackId)
  ) {
    queue = savedSession.queue.slice();
  } else if (nativeQueueSnap?.current && (nativeQueueSnap.current.trackId || nativeQueueSnap.current.streamUrl)) {
    queue = [nativeItemToTrackItem(nativeQueueSnap.current, savedById)];
  } else if (
    savedSession?.track &&
    targetTrackId &&
    savedSession.track.id === targetTrackId
  ) {
    queue = [savedSession.track];
  }

  if (queue.length === 0) return null;

  let queueIndex = -1;
  if (targetTrackId) {
    queueIndex = queue.findIndex((tr) => tr.id === targetTrackId);
  }
  if (
    queueIndex < 0 &&
    typeof playbackSnap.queueIndex === "number" &&
    playbackSnap.queueIndex >= 0 &&
    playbackSnap.queueIndex < queue.length
  ) {
    queueIndex = playbackSnap.queueIndex;
  }
  if (
    queueIndex < 0 &&
    typeof nativeQueueSnap?.queueIndex === "number" &&
    nativeQueueSnap.queueIndex >= 0 &&
    nativeQueueSnap.queueIndex < queue.length
  ) {
    queueIndex = nativeQueueSnap.queueIndex;
  }
  if (queueIndex < 0) {
    queueIndex = 0;
  }

  const currentNative = nativeQueueSnap?.current;
  if (
    currentNative?.trackId &&
    queue[queueIndex]?.id !== currentNative.trackId
  ) {
    const existingIdx = queue.findIndex((tr) => tr.id === currentNative.trackId);
    if (existingIdx >= 0) {
      queueIndex = existingIdx;
    } else {
      const synthesized = nativeItemToTrackItem(currentNative, savedById);
      queue.splice(queueIndex, 0, synthesized);
    }
  }

  const currentTrackRaw = queue[queueIndex];
  if (!currentTrackRaw || !currentTrackRaw.id) return null;

  const durationSec =
    playbackSnap.durationMs && playbackSnap.durationMs > 0
      ? playbackSnap.durationMs / 1000
      : Math.max(0, (currentTrackRaw.durationMs || 0) / 1000);
  const positionSec = Math.max(0, (playbackSnap.positionMs ?? 0) / 1000);
  const isPlaying = Boolean(playbackSnap.isPlaying);

  const matchedNativeItem =
    nativeQueueItems.find((it) => it.trackId === currentTrackRaw.id) ??
    (currentNative?.trackId === currentTrackRaw.id ? currentNative : undefined);

  const streamUrl =
    matchedNativeItem?.streamUrl || currentNative?.streamUrl || null;
  const isLiked =
    typeof matchedNativeItem?.isLiked === "boolean"
      ? matchedNativeItem.isLiked
      : null;
  const isDisliked =
    typeof matchedNativeItem?.isDisliked === "boolean"
      ? matchedNativeItem.isDisliked
      : null;

  const belongsToSavedSession = savedById.has(currentTrackRaw.id);
  const waveActive = Boolean(savedSession?.waveActive && belongsToSavedSession);
  const waveStationId =
    waveActive && savedSession?.waveStationId
      ? savedSession.waveStationId
      : null;

  return {
    queue,
    queueIndex,
    currentTrackRaw,
    durationSec,
    positionSec,
    isPlaying,
    streamUrl,
    repeat: normalizeRepeat(nativeQueueSnap?.repeatMode),
    isLiked,
    isDisliked,
    waveActive,
    waveStationId,
  };
}
