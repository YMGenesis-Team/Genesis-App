import type {
  TrackItem,
  YnisonDevice,
  YnisonPlayerState,
  YnisonRepeatMode,
  YnisonSnapshot,
} from "../api/tauriApi.ts";

export type SyncRole =
  | "solo"
  | "main"
  | "passive_connected"
  | "connecting_bootstrap";

export type PlaybackActivity =
  | "idle"
  | "restored_paused"
  | "active_playing"
  | "user_paused";

export type YnisonStartupMode = "off" | "follow_remote" | "takeover_local";
export type RepeatMode = "off" | "all" | "one";
export type MutationSource = "remote_sync" | "local_user";
export type DeviceCategory =
  | "speaker"
  | "mobile"
  | "tv"
  | "web"
  | "cast"
  | "desktop";

export interface PlaybackPositionAnchor {
  anchorProgressMs: number;
  anchorMonotonicMs: number;
  paused: boolean;
  playbackSpeed: number;
  durationMs: number;
}

export interface RemoteAnchorSignature {
  deviceId: string;
  trackId: string;
  progressMs: number;
  paused: boolean;
  statusTimestampMs: number;
  receivedAtMonotonicMs: number;
}

export interface PendingTargetSwitch {
  deviceId: string;
  untilWallMs: number;
  mode?: "takeover_to_self" | "remote_switch";
}

export interface PendingQueuePush {
  deviceId: string;
  trackId: string;
  queueSig: string;
  untilWallMs: number;
}

export interface PendingRepeatSync {
  mode: RepeatMode;
  untilWallMs: number;
}

export interface PendingRemoteVolumeLease {
  volume: number;
  untilMonotonicMs: number;
  setAtWallMs: number;
  baselineRemoteVolumeTs?: number;
}

export interface PendingRemoteEchoGuard {
  trackId: string;
  paused: boolean;
  statusTs: number;
}

export interface SyncCoordinatorState {
  role: SyncRole;
  playbackActivity: PlaybackActivity;
  startupHandled: boolean;
  bootstrapDeadlineMonotonicMs: number;
  lastSnapshotSeq: number;
  knownRosterEverPopulated: boolean;
  lastAppliedRemoteStatusTs: number;
  lastAppliedRemoteQueueTs: number;
  lastRemoteVolumeTs: number;
  localMutationEpoch: number;
  localMutationTs: number;
  activeAudioOrigin: MutationSource;
  pendingRemoteEchoGuard: PendingRemoteEchoGuard | null;
  lastFetchedRemoteTrackId: string | null;
  remoteQueueHydrationSeq: number;
  remoteTrackHydrationSeq: number;
  mainQueueHydrationSeq: number;
  pendingTargetSwitch: PendingTargetSwitch | null;
  pendingQueuePush: PendingQueuePush | null;
  pendingRepeatSync: PendingRepeatSync | null;
  pendingRemoteVolume: Record<string, PendingRemoteVolumeLease>;
  lastRemoteAnchorSig: RemoteAnchorSignature | null;
  positionAnchor: PlaybackPositionAnchor | null;
  lastSnapshotReceivedMonotonicMs: number;
  fullRemoteQueueIds: string[];
  fullRemoteQueueIndex: number;
  trackCache: Map<string, TrackItem>;
  lastDeviceDiscoveryMonotonicMs: number;
}

export function createSyncCoordinatorState(): SyncCoordinatorState {
  return {
    role: "solo",
    playbackActivity: "idle",
    startupHandled: false,
    bootstrapDeadlineMonotonicMs: 0,
    lastSnapshotSeq: 0,
    knownRosterEverPopulated: false,
    lastAppliedRemoteStatusTs: 0,
    lastAppliedRemoteQueueTs: 0,
    lastRemoteVolumeTs: 0,
    localMutationEpoch: 0,
    localMutationTs: 0,
    activeAudioOrigin: "local_user",
    pendingRemoteEchoGuard: null,
    lastFetchedRemoteTrackId: null,
    remoteQueueHydrationSeq: 0,
    remoteTrackHydrationSeq: 0,
    mainQueueHydrationSeq: 0,
    pendingTargetSwitch: null,
    pendingQueuePush: null,
    pendingRepeatSync: null,
    pendingRemoteVolume: {},
    lastRemoteAnchorSig: null,
    positionAnchor: null,
    lastSnapshotReceivedMonotonicMs: 0,
    fullRemoteQueueIds: [],
    fullRemoteQueueIndex: 0,
    trackCache: new Map<string, TrackItem>(),
    lastDeviceDiscoveryMonotonicMs: 0,
  };
}

export function resetSyncCoordinatorState(
  state: SyncCoordinatorState,
  opts?: { preserveDiscoveryCooldown?: boolean },
): void {
  const prevDiscovery = state.lastDeviceDiscoveryMonotonicMs;
  state.role = "solo";
  state.playbackActivity = "idle";
  state.startupHandled = false;
  state.bootstrapDeadlineMonotonicMs = 0;
  state.lastSnapshotSeq = 0;
  state.knownRosterEverPopulated = false;
  state.lastAppliedRemoteStatusTs = 0;
  state.lastAppliedRemoteQueueTs = 0;
  state.lastRemoteVolumeTs = 0;
  state.localMutationEpoch = 0;
  state.localMutationTs = 0;
  state.activeAudioOrigin = "local_user";
  state.pendingRemoteEchoGuard = null;
  state.lastFetchedRemoteTrackId = null;
  state.remoteQueueHydrationSeq += 1;
  state.remoteTrackHydrationSeq += 1;
  state.mainQueueHydrationSeq += 1;
  state.pendingTargetSwitch = null;
  state.pendingQueuePush = null;
  state.pendingRepeatSync = null;
  state.pendingRemoteVolume = {};
  state.lastRemoteAnchorSig = null;
  state.positionAnchor = null;
  state.lastSnapshotReceivedMonotonicMs = 0;
  state.fullRemoteQueueIds = [];
  state.fullRemoteQueueIndex = 0;
  state.trackCache.clear();
  state.lastDeviceDiscoveryMonotonicMs = opts?.preserveDiscoveryCooldown
    ? prevDiscovery
    : 0;
}

export function monotonicNowMs(): number {
  if (
    typeof performance !== "undefined" &&
    typeof performance.now === "function"
  ) {
    return performance.now();
  }
  return Date.now();
}

export function isCastDeviceId(deviceId?: string | null): boolean {
  return Boolean(
    deviceId?.startsWith("dlna:") || deviceId?.startsWith("chromecast:"),
  );
}

export function isLocalOnlyDeviceId(deviceId?: string | null): boolean {
  return Boolean(
    deviceId &&
      (deviceId.startsWith("dlna:") ||
        deviceId.startsWith("chromecast:") ||
        deviceId.startsWith("glagol:")),
  );
}

export function resolveDeviceCategory(
  deviceType?: string | null,
  rawDeviceType?: string | null,
): DeviceCategory {
  const raw = (rawDeviceType ?? "").trim().toUpperCase();
  const norm = (deviceType ?? "").trim().toLowerCase();

  if (norm === "dlna" || norm === "chromecast" || raw === "CHROMECAST" || raw === "DLNA") {
    return "cast";
  }
  if (
    norm === "speaker" ||
    raw === "SPEAKER" ||
    raw === "YANDEX_STATION" ||
    raw === "STATION"
  ) {
    return "speaker";
  }
  if (
    norm === "mobile" ||
    raw === "ANDROID" ||
    raw === "IOS" ||
    raw === "MOBILE"
  ) {
    return "mobile";
  }
  if (
    norm === "tv" ||
    raw === "SMART_TV" ||
    raw === "APPLE_TV" ||
    raw === "ANDROID_TV" ||
    raw === "TV"
  ) {
    return "tv";
  }
  if (norm === "web" || raw === "WEB" || raw === "WEB_PLAYER") {
    return "web";
  }
  return "desktop";
}

export function normalizeTrackId(id: string | null | undefined): string {
  const trimmed = (id ?? "").trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("local:") ||
    trimmed.startsWith("dlna:") ||
    trimmed.startsWith("chromecast:") ||
    trimmed.startsWith("glagol:")
  ) {
    return trimmed;
  }
  const colonIdx = trimmed.indexOf(":");
  return colonIdx > 0 ? trimmed.slice(0, colonIdx) : trimmed;
}

export function makeCompositeTrackKey(track: {
  id: string;
  albumId?: number | null;
}): string {
  const base = normalizeTrackId(track.id);
  if (track.albumId != null && Number.isFinite(track.albumId) && !base.startsWith("local:")) {
    return `${base}:${track.albumId}`;
  }
  return track.id;
}

export function trackKeyMatches(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const ta = (a ?? "").trim();
  const tb = (b ?? "").trim();
  if (!ta || !tb) return false;
  if (ta === tb) return true;
  const na = normalizeTrackId(ta);
  const nb = normalizeTrackId(tb);
  return Boolean(na && nb && na === nb);
}

export function indexTrackInCache(
  cache: Map<string, TrackItem>,
  track: TrackItem,
  maxEntries = 1200,
): void {
  if (!track.id) return;
  if (cache.size >= maxEntries) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(track.id, track);
  const base = normalizeTrackId(track.id);
  if (base && base !== track.id) {
    cache.set(base, track);
  }
  const comp = makeCompositeTrackKey(track);
  if (comp && comp !== track.id) {
    cache.set(comp, track);
  }
}

export function findTrackInCache(
  cache: Map<string, TrackItem>,
  id: string | null | undefined,
): TrackItem | undefined {
  const trimmed = (id ?? "").trim();
  if (!trimmed) return undefined;
  const exact = cache.get(trimmed);
  if (exact) return exact;
  const base = normalizeTrackId(trimmed);
  return base ? cache.get(base) : undefined;
}

export function toYnisonRepeatMode(r: RepeatMode): YnisonRepeatMode {
  if (r === "one") return "ONE";
  if (r === "all") return "ALL";
  return "NONE";
}

export function fromYnisonRepeatMode(r?: string | null): RepeatMode {
  const up = (r ?? "").trim().toUpperCase();
  if (up === "ONE") return "one";
  if (up === "ALL") return "all";
  return "off";
}

export function computeCycleRepeat(
  current: RepeatMode,
  isRadioTarget: boolean,
): RepeatMode {
  if (isRadioTarget) {
    return current === "one" ? "off" : "one";
  }
  if (current === "off") return "all";
  if (current === "all") return "one";
  return "off";
}

export function createPlaybackAnchor(
  progressMs: number,
  paused: boolean,
  playbackSpeed: number,
  durationMs: number,
  nowMonotonicMs: number,
): PlaybackPositionAnchor {
  return {
    anchorProgressMs: Number.isFinite(progressMs) ? Math.max(0, progressMs) : 0,
    anchorMonotonicMs: Number.isFinite(nowMonotonicMs) ? nowMonotonicMs : 0,
    paused,
    playbackSpeed:
      Number.isFinite(playbackSpeed) && playbackSpeed > 0 ? playbackSpeed : 1,
    durationMs: Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0,
  };
}

export function computePlaybackPositionMs(
  anchor: PlaybackPositionAnchor | null,
  nowMonotonicMs: number,
): number {
  if (!anchor) return 0;
  const base = Number.isFinite(anchor.anchorProgressMs)
    ? Math.max(0, anchor.anchorProgressMs)
    : 0;
  const speed =
    Number.isFinite(anchor.playbackSpeed) && anchor.playbackSpeed > 0
      ? anchor.playbackSpeed
      : 1;
  const elapsed =
    !anchor.paused &&
    Number.isFinite(nowMonotonicMs) &&
    Number.isFinite(anchor.anchorMonotonicMs)
      ? Math.max(0, nowMonotonicMs - anchor.anchorMonotonicMs) * speed
      : 0;
  const raw = base + elapsed;
  if (Number.isFinite(anchor.durationMs) && anchor.durationMs > 0) {
    return Math.max(0, Math.min(anchor.durationMs, raw));
  }
  return Math.max(0, raw);
}

export function computePlaybackPositionSec(
  anchor: PlaybackPositionAnchor | null,
  nowMonotonicMs: number,
): number {
  return computePlaybackPositionMs(anchor, nowMonotonicMs) / 1000;
}

export function resolveRemotePlaybackAnchor(
  sync: SyncCoordinatorState,
  targetDeviceId: string,
  ps: YnisonPlayerState,
  receivedAtMonotonicMs: number,
  nowMonotonicMs: number,
  fallbackDurationMs: number,
): {
  anchor: PlaybackPositionAnchor;
  isDuplicate: boolean;
  isOlderOutOfOrder: boolean;
} {
  const statusTs =
    (ps.statusTimestampMs ?? 0) > 0
      ? (ps.statusTimestampMs as number)
      : ps.timestampMs;
  const trackId = ps.trackId ?? "";
  const prevSig = sync.lastRemoteAnchorSig;
  const durationMs =
    ps.durationMs > 0
      ? ps.durationMs
      : fallbackDurationMs > 0
        ? fallbackDurationMs
        : 0;

  const isDuplicate = Boolean(
    prevSig &&
      prevSig.deviceId === targetDeviceId &&
      trackKeyMatches(prevSig.trackId, trackId) &&
      prevSig.progressMs === ps.progressMs &&
      prevSig.paused === ps.paused &&
      prevSig.statusTimestampMs === statusTs &&
      prevSig.receivedAtMonotonicMs === receivedAtMonotonicMs,
  );

  const isOlderOutOfOrder = Boolean(
    prevSig &&
      prevSig.deviceId === targetDeviceId &&
      trackKeyMatches(prevSig.trackId, trackId) &&
      !prevSig.paused &&
      !ps.paused &&
      statusTs > 0 &&
      prevSig.statusTimestampMs > 0 &&
      statusTs < prevSig.statusTimestampMs,
  );

  if (isOlderOutOfOrder && sync.positionAnchor) {
    return {
      anchor: {
        ...sync.positionAnchor,
        durationMs: durationMs > 0 ? durationMs : sync.positionAnchor.durationMs,
      },
      isDuplicate: false,
      isOlderOutOfOrder: true,
    };
  }

  if (isDuplicate && sync.positionAnchor) {
    const updated: PlaybackPositionAnchor = {
      ...sync.positionAnchor,
      durationMs: durationMs > 0 ? durationMs : sync.positionAnchor.durationMs,
    };
    sync.positionAnchor = updated;
    return {
      anchor: updated,
      isDuplicate: true,
      isOlderOutOfOrder: false,
    };
  }

  const nextAnchor = createPlaybackAnchor(
    ps.progressMs,
    ps.paused,
    ps.playbackSpeed,
    durationMs,
    nowMonotonicMs,
  );
  sync.positionAnchor = nextAnchor;
  sync.lastRemoteAnchorSig = {
    deviceId: targetDeviceId,
    trackId,
    progressMs: ps.progressMs,
    paused: ps.paused,
    statusTimestampMs: statusTs,
    receivedAtMonotonicMs,
  };
  return {
    anchor: nextAnchor,
    isDuplicate: false,
    isOlderOutOfOrder: false,
  };
}

export function shouldAcceptSnapshotSeq(
  lastSnapshotSeq: number,
  incomingSeq: number | undefined,
): boolean {
  if (typeof incomingSeq !== "number" || !Number.isFinite(incomingSeq) || incomingSeq <= 0) {
    return true;
  }
  if (lastSnapshotSeq > 0 && incomingSeq <= lastSnapshotSeq) {
    return false;
  }
  return true;
}

export function buildRemoteQueueSlice(
  queueIds: readonly string[],
  queueIndex: number,
  currentTrackId: string,
  allowLocal: boolean,
  maxTotal = 500,
): { trackIds: string[]; currentIndex: number } {
  const filtered: string[] = [];
  let mappedIdx = -1;
  for (let i = 0; i < queueIds.length; i++) {
    const id = queueIds[i];
    if (!id || id === "idle") continue;
    if (!allowLocal && id.startsWith("local:")) continue;
    if (i === queueIndex) {
      mappedIdx = filtered.length;
    }
    filtered.push(id);
  }
  if (filtered.length === 0) {
    if (!currentTrackId || currentTrackId === "idle") {
      return { trackIds: [], currentIndex: 0 };
    }
    if (!allowLocal && currentTrackId.startsWith("local:")) {
      return { trackIds: [], currentIndex: 0 };
    }
    return { trackIds: [currentTrackId], currentIndex: 0 };
  }
  if (mappedIdx < 0) {
    const fallbackIdx = filtered.findIndex((id) =>
      trackKeyMatches(id, currentTrackId),
    );
    mappedIdx = fallbackIdx >= 0 ? fallbackIdx : 0;
  }
  if (filtered.length <= maxTotal) {
    return { trackIds: filtered, currentIndex: mappedIdx };
  }
  const maxBack = Math.min(100, Math.floor(maxTotal * 0.25));
  const start = Math.max(
    0,
    Math.min(mappedIdx - maxBack, filtered.length - maxTotal),
  );
  const end = Math.min(filtered.length, start + maxTotal);
  return {
    trackIds: filtered.slice(start, end),
    currentIndex: mappedIdx - start,
  };
}

export function planTrackHydrationBatches(
  remoteIds: readonly string[],
  currentIndex: number,
  cache: Map<string, TrackItem>,
  queueById?: Map<string, TrackItem>,
  windowSize = 60,
): { windowMissingIds: string[]; backgroundMissingIds: string[] } {
  if (remoteIds.length === 0) {
    return { windowMissingIds: [], backgroundMissingIds: [] };
  }
  const safeCenter = Math.max(0, Math.min(remoteIds.length - 1, currentIndex));
  const halfBack = Math.floor(windowSize * 0.25);
  const winStart = Math.max(0, safeCenter - halfBack);
  const winEnd = Math.min(remoteIds.length, winStart + windowSize);

  const seenMissing = new Set<string>();
  const windowMissingIds: string[] = [];
  const backgroundMissingIds: string[] = [];

  const isKnown = (id: string): boolean => {
    if (!id || id === "idle") return true;
    if (findTrackInCache(cache, id)) return true;
    if (queueById) {
      if (queueById.has(id)) return true;
      const base = normalizeTrackId(id);
      if (base && queueById.has(base)) return true;
    }
    return false;
  };

  for (let i = winStart; i < winEnd; i++) {
    const id = remoteIds[i];
    if (!isKnown(id) && !seenMissing.has(id)) {
      seenMissing.add(id);
      windowMissingIds.push(id);
    }
  }
  for (let i = 0; i < remoteIds.length; i++) {
    if (i >= winStart && i < winEnd) continue;
    const id = remoteIds[i];
    if (!isKnown(id) && !seenMissing.has(id)) {
      seenMissing.add(id);
      backgroundMissingIds.push(id);
    }
  }

  return { windowMissingIds, backgroundMissingIds };
}

export function assembleQueueFromIds(
  remoteIds: readonly string[],
  cache: Map<string, TrackItem>,
  queueById?: Map<string, TrackItem>,
): TrackItem[] {
  const result: TrackItem[] = [];
  for (const id of remoteIds) {
    let found = findTrackInCache(cache, id);
    if (!found && queueById) {
      found = queueById.get(id) ?? queueById.get(normalizeTrackId(id));
    }
    if (found) {
      result.push(found);
    }
  }
  return result;
}

export function resolveAssembledQueueIndex(
  remoteIds: readonly string[],
  assembled: readonly TrackItem[],
  targetRemoteIndex: number,
  activeTrackId: string | null | undefined,
): number {
  if (assembled.length === 0) return 0;
  if (targetRemoteIndex >= 0 && targetRemoteIndex < remoteIds.length) {
    const expectedId = remoteIds[targetRemoteIndex];
    if (!activeTrackId || trackKeyMatches(expectedId, activeTrackId)) {
      if (
        assembled.length === remoteIds.length &&
        trackKeyMatches(assembled[targetRemoteIndex]?.id, expectedId)
      ) {
        return targetRemoteIndex;
      }
      let aIdx = 0;
      for (
        let rIdx = 0;
        rIdx < remoteIds.length && aIdx < assembled.length;
        rIdx++
      ) {
        if (trackKeyMatches(assembled[aIdx]?.id, remoteIds[rIdx])) {
          if (rIdx === targetRemoteIndex) {
            return aIdx;
          }
          aIdx += 1;
        }
      }
    }
  }
  if (activeTrackId) {
    const fallback = assembled.findIndex((t) =>
      trackKeyMatches(t.id, activeTrackId),
    );
    if (fallback >= 0) return fallback;
  }
  return 0;
}

export interface DeviceSelectionInput {
  targetDeviceId: string;
  ourDeviceId: string | null | undefined;
  activeDeviceId: string | null | undefined;
  currentControlTargetId: string | null | undefined;
  playbackActivity: PlaybackActivity;
  hasPlayableTrack: boolean;
  currentTrackId: string;
  forceTransfer?: boolean;
  forceAttach?: boolean;
}

export interface DeviceSelectionPlan {
  action: "takeover_local" | "attach_passive" | "transfer_playback";
  shouldPushQueue: boolean;
  shouldSendSetActiveDevice: boolean;
  nextRole: SyncRole;
  nextTargetId: string;
}

export function resolveDeviceSelectionPlan(
  input: DeviceSelectionInput,
): DeviceSelectionPlan {
  const {
    targetDeviceId,
    ourDeviceId,
    activeDeviceId,
    currentControlTargetId,
    playbackActivity,
    hasPlayableTrack,
    currentTrackId,
    forceTransfer = false,
    forceAttach = false,
  } = input;

  if (ourDeviceId && targetDeviceId === ourDeviceId) {
    const wasRemote = Boolean(
      currentControlTargetId && currentControlTargetId !== ourDeviceId,
    );
    const hasActiveLocal =
      hasPlayableTrack &&
      currentTrackId !== "idle" &&
      (playbackActivity === "active_playing" ||
        playbackActivity === "user_paused");
    return {
      action: "takeover_local",
      shouldPushQueue: false,
      shouldSendSetActiveDevice: true,
      nextRole: hasActiveLocal || wasRemote ? "main" : "solo",
      nextTargetId: ourDeviceId,
    };
  }

  const allowLocal = isCastDeviceId(targetDeviceId);
  const trackIsPushable =
    hasPlayableTrack &&
    currentTrackId !== "idle" &&
    (allowLocal || !currentTrackId.startsWith("local:"));

  if (forceAttach) {
    return {
      action: "attach_passive",
      shouldPushQueue: false,
      shouldSendSetActiveDevice:
        isLocalOnlyDeviceId(targetDeviceId) ||
        targetDeviceId !== activeDeviceId,
      nextRole: "passive_connected",
      nextTargetId: targetDeviceId,
    };
  }

  if (forceTransfer) {
    return {
      action: "transfer_playback",
      shouldPushQueue: trackIsPushable,
      shouldSendSetActiveDevice: true,
      nextRole: "passive_connected",
      nextTargetId: targetDeviceId,
    };
  }

  // Never push local queue when clicking an already-active device (BUG-01),
  // clicking the already-selected device, or when local session is idle/restored_paused.
  const targetAlreadyActive = Boolean(
    activeDeviceId && targetDeviceId === activeDeviceId,
  );
  const targetAlreadySelected = Boolean(
    currentControlTargetId && targetDeviceId === currentControlTargetId,
  );
  const localIntentionallyActive =
    playbackActivity === "active_playing" ||
    playbackActivity === "user_paused";

  const shouldPushQueue = Boolean(
    !targetAlreadyActive &&
      !targetAlreadySelected &&
      localIntentionallyActive &&
      trackIsPushable,
  );

  return {
    action: shouldPushQueue ? "transfer_playback" : "attach_passive",
    shouldPushQueue,
    shouldSendSetActiveDevice:
      shouldPushQueue ||
      isLocalOnlyDeviceId(targetDeviceId) ||
      targetDeviceId !== activeDeviceId,
    nextRole: "passive_connected",
    nextTargetId: targetDeviceId,
  };
}

export interface ReportLocalStateGuardInput {
  accountPresent: boolean;
  connectionState: string | undefined;
  role: SyncRole;
  playbackActivity: PlaybackActivity;
  hasPlayedTrack: boolean;
  currentTrackId: string;
  activeAudioOrigin: MutationSource;
  activeDeviceId: string | null | undefined;
  controlTargetId: string | null | undefined;
  ourDeviceId: string | null | undefined;
}

export function shouldEmitReportLocalState(
  input: ReportLocalStateGuardInput,
): boolean {
  if (!input.accountPresent) return false;
  if (input.connectionState !== "connected") return false;
  if (input.role !== "main") return false;
  if (
    input.playbackActivity !== "active_playing" &&
    input.playbackActivity !== "user_paused"
  ) {
    return false;
  }
  if (
    !input.hasPlayedTrack ||
    !input.currentTrackId ||
    input.currentTrackId === "idle" ||
    input.currentTrackId.startsWith("local:")
  ) {
    return false;
  }
  if (input.activeAudioOrigin === "remote_sync") return false;
  if (
    input.ourDeviceId &&
    input.activeDeviceId &&
    input.activeDeviceId !== input.ourDeviceId &&
    input.controlTargetId !== input.ourDeviceId
  ) {
    return false;
  }
  return true;
}

export function applyOptimisticVolumeToDevices(
  devices: YnisonDevice[],
  pendingRemoteVolume: Record<string, PendingRemoteVolumeLease>,
  nowMonotonicMs: number,
): YnisonDevice[] {
  const keys = Object.keys(pendingRemoteVolume);
  if (keys.length === 0) return devices;

  return devices.map((dev) => {
    const lease = pendingRemoteVolume[dev.deviceId];
    if (!lease) return dev;
    if (!Number.isFinite(lease.volume) || nowMonotonicMs >= lease.untilMonotonicMs) {
      delete pendingRemoteVolume[dev.deviceId];
      return dev;
    }
    if (Math.abs(dev.volume - lease.volume) <= 0.015) {
      delete pendingRemoteVolume[dev.deviceId];
      return dev;
    }
    return {
      ...dev,
      volume: lease.volume,
    };
  });
}

export interface VolumeCoalescer {
  schedule: (deviceId: string, volume: number) => void;
  flush: (deviceId?: string) => void;
  cancelAll: () => void;
}

export function createVolumeCoalescer(
  sendFn: (deviceId: string, volume: number) => void,
  windowMs = 90,
): VolumeCoalescer {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const buffered = new Map<string, number>();

  const scheduleCooldown = (deviceId: string) => {
    const timer = globalThis.setTimeout(() => {
      timers.delete(deviceId);
      const pending = buffered.get(deviceId);
      if (pending !== undefined) {
        buffered.delete(deviceId);
        sendFn(deviceId, pending);
        scheduleCooldown(deviceId);
      }
    }, windowMs);
    timers.set(deviceId, timer);
  };

  return {
    schedule(deviceId: string, volume: number) {
      if (!deviceId || !Number.isFinite(volume)) return;
      const clamped = Math.max(0, Math.min(1, volume));
      if (!timers.has(deviceId)) {
        sendFn(deviceId, clamped);
        scheduleCooldown(deviceId);
      } else {
        buffered.set(deviceId, clamped);
      }
    },
    flush(deviceId?: string) {
      if (deviceId !== undefined) {
        const t = timers.get(deviceId);
        if (t !== undefined) {
          globalThis.clearTimeout(t);
          timers.delete(deviceId);
        }
        const pending = buffered.get(deviceId);
        if (pending !== undefined) {
          buffered.delete(deviceId);
          sendFn(deviceId, pending);
        }
        return;
      }
      for (const [id, t] of timers.entries()) {
        globalThis.clearTimeout(t);
        timers.delete(id);
        const pending = buffered.get(id);
        if (pending !== undefined) {
          buffered.delete(id);
          sendFn(id, pending);
        }
      }
    },
    cancelAll() {
      for (const t of timers.values()) {
        globalThis.clearTimeout(t);
      }
      timers.clear();
      buffered.clear();
    },
  };
}

export interface SnapshotEvaluationAppInput {
  ourDeviceId: string | null | undefined;
  ynisonStartupMode: YnisonStartupMode;
  currentControlTargetId: string | null | undefined;
  hasPlayedTrack: boolean;
  isPlaying: boolean;
  currentTrackId: string;
  positionSec: number;
  currentDurationSec: number;
  repeat: RepeatMode;
  waveActive: boolean;
  queueTrackIds: readonly string[];
  queueIndex: number;
}

export interface MainRemoteUpdateEffect {
  shouldUpdateRepeat: RepeatMode | null;
  shouldUpdateQueueIds: string[] | null;
  shouldUpdateQueueIndex: number | null;
  shouldLoadTrackId: string | null;
  shouldSeekSec: number | null;
  shouldSetPaused: boolean | null;
  preserveWave: boolean;
}

export interface SnapshotEvaluationResult {
  accepted: boolean;
  nextRole: SyncRole;
  nextTargetId: string | null;
  controllingRemote: boolean;
  targetVanished: boolean;
  shouldPauseLocalAudio: boolean;
  shouldClaimActiveDeviceOnStartup: boolean;
  shouldPullRemoteOnStartup: boolean;
  shouldClearRemoteUi: boolean;
  mainEffect: MainRemoteUpdateEffect | null;
}

export function evaluateSnapshotRoleAndTransitions(
  sync: SyncCoordinatorState,
  snapshot: YnisonSnapshot,
  app: SnapshotEvaluationAppInput,
  nowWallMs: number,
  nowMonotonicMs: number,
): SnapshotEvaluationResult {
  if (!shouldAcceptSnapshotSeq(sync.lastSnapshotSeq, snapshot.snapshotSeq)) {
    return {
      accepted: false,
      nextRole: sync.role,
      nextTargetId: app.currentControlTargetId ?? null,
      controllingRemote: Boolean(
        app.currentControlTargetId &&
          app.ourDeviceId &&
          app.currentControlTargetId !== app.ourDeviceId,
      ),
      targetVanished: false,
      shouldPauseLocalAudio: false,
      shouldClaimActiveDeviceOnStartup: false,
      shouldPullRemoteOnStartup: false,
      shouldClearRemoteUi: false,
      mainEffect: null,
    };
  }

  if (typeof snapshot.snapshotSeq === "number" && snapshot.snapshotSeq > 0) {
    sync.lastSnapshotSeq = snapshot.snapshotSeq;
  }
  sync.lastSnapshotReceivedMonotonicMs = nowMonotonicMs;

  if (snapshot.devices.length > 0) {
    sync.knownRosterEverPopulated = true;
  }

  const ourId = app.ourDeviceId ?? (snapshot.selfDeviceId || null);
  const wasControllingRemote = Boolean(
    sync.role === "passive_connected" ||
      (app.currentControlTargetId &&
        ourId &&
        app.currentControlTargetId !== ourId),
  );

  let nextTarget: string | null = app.currentControlTargetId ?? null;
  let nextRole: SyncRole = sync.role;
  let shouldClaimActiveDeviceOnStartup = false;
  let shouldPullRemoteOnStartup = false;
  let targetVanished = false;
  let shouldClearRemoteUi = false;
  let yieldedMainToInvalidTarget = false;

  const hasIntentionalLocalPlayback =
    sync.playbackActivity === "active_playing" ||
    sync.playbackActivity === "user_paused";

  const isInitialConnect =
    snapshot.connectionState === "connected" &&
    Boolean(ourId) &&
    !sync.startupHandled;

  if (isInitialConnect && ourId) {
    sync.startupHandled = true;
    sync.pendingTargetSwitch = null;

    if (hasIntentionalLocalPlayback) {
      // User already initiated playback locally before Ynison connected.
      nextRole = "main";
      nextTarget = ourId;
      if (snapshot.activeDeviceId && snapshot.activeDeviceId !== ourId) {
        sync.pendingTargetSwitch = {
          deviceId: ourId,
          untilWallMs: nowWallMs + 3000,
          mode: "takeover_to_self",
        };
        shouldClaimActiveDeviceOnStartup = true;
      }
    } else if (app.ynisonStartupMode === "off") {
      // Default "off": do NOT auto-attach to remote and do NOT claim active ownership while idle/restored_paused (BUG-02).
      nextRole = "solo";
      nextTarget = null;
    } else if (app.ynisonStartupMode === "follow_remote") {
      if (snapshot.activeDeviceId && snapshot.activeDeviceId !== ourId) {
        nextRole = "passive_connected";
        nextTarget = snapshot.activeDeviceId;
      } else {
        nextRole = "solo";
        nextTarget = null;
      }
    } else {
      // takeover_local
      nextRole = "main";
      nextTarget = ourId;
      if (snapshot.activeDeviceId && snapshot.activeDeviceId !== ourId) {
        sync.pendingTargetSwitch = {
          deviceId: ourId,
          untilWallMs: nowWallMs + 3000,
          mode: "takeover_to_self",
        };
        shouldClaimActiveDeviceOnStartup = true;
        shouldPullRemoteOnStartup = Boolean(snapshot.playerState?.trackId);
      }
    }
  } else if (sync.pendingTargetSwitch) {
    const pendingSwitch = sync.pendingTargetSwitch;
    if (
      snapshot.activeDeviceId === pendingSwitch.deviceId ||
      nowWallMs >= pendingSwitch.untilWallMs
    ) {
      const resolvedTarget =
        snapshot.activeDeviceId ?? app.currentControlTargetId ?? null;
      sync.pendingTargetSwitch = null;
      if (resolvedTarget && ourId && resolvedTarget !== ourId) {
        nextRole = "passive_connected";
        nextTarget = resolvedTarget;
      } else if (
        ourId &&
        (hasIntentionalLocalPlayback ||
          (pendingSwitch.mode === "takeover_to_self" &&
            (snapshot.activeDeviceId === ourId || sync.role === "main")))
      ) {
        nextRole = "main";
        nextTarget = ourId;
      } else {
        nextRole = "solo";
        nextTarget = null;
      }
    } else {
      nextTarget = pendingSwitch.deviceId;
      nextRole =
        ourId && nextTarget === ourId
          ? hasIntentionalLocalPlayback ||
            pendingSwitch.mode === "takeover_to_self" ||
            sync.role === "main"
            ? "main"
            : "solo"
          : "passive_connected";
    }
  } else if (
    wasControllingRemote &&
    app.currentControlTargetId &&
    ourId &&
    app.currentControlTargetId !== ourId
  ) {
    const prevTargetId = app.currentControlTargetId;
    const isCastOrGlagol = isLocalOnlyDeviceId(prevTargetId);
    const targetPresentInRoster = snapshot.devices.some(
      (d) => d.deviceId === prevTargetId && !d.isOffline,
    );
    const rosterSuggestsVanished =
      !isCastOrGlagol &&
      ((sync.knownRosterEverPopulated &&
        snapshot.devices.length > 0 &&
        !snapshot.devices.some((d) => d.deviceId === prevTargetId)) ||
        snapshot.connectionState === "disconnected");

    if (rosterSuggestsVanished) {
      // BUG-14: Remote target vanished or connection dropped -> clean transition to solo & clear phantom UI
      targetVanished = true;
      shouldClearRemoteUi = true;
      nextRole = "solo";
      nextTarget = null;
    } else if (snapshot.activeDeviceId === ourId) {
      // External takeover transferred playback to us!
      nextRole = "main";
      nextTarget = ourId;
    } else if (
      snapshot.activeDeviceId &&
      snapshot.activeDeviceId !== prevTargetId &&
      !isCastOrGlagol
    ) {
      nextRole = "passive_connected";
      nextTarget = snapshot.activeDeviceId;
    } else if (targetPresentInRoster || isCastOrGlagol || snapshot.devices.length === 0) {
      nextRole = "passive_connected";
      nextTarget = prevTargetId;
    } else {
      targetVanished = true;
      shouldClearRemoteUi = true;
      nextRole = "solo";
      nextTarget = null;
    }
  } else if (snapshot.activeDeviceId === ourId && ourId) {
    if (
      hasIntentionalLocalPlayback ||
      (sync.role === "main" && Boolean(snapshot.playerState?.trackId)) ||
      (app.ynisonStartupMode === "takeover_local" && Boolean(snapshot.playerState?.trackId))
    ) {
      nextRole = "main";
      nextTarget = ourId;
    } else {
      nextRole = "solo";
      nextTarget = null;
    }
  } else if (hasIntentionalLocalPlayback && ourId) {
    if (
      !snapshot.activeDeviceId ||
      snapshot.activeDeviceId === ourId ||
      snapshot.connectionState === "disconnected"
    ) {
      nextRole = "main";
      nextTarget = ourId;
    } else {
      const targetDev = snapshot.devices.find(
        (d) => d.deviceId === snapshot.activeDeviceId,
      );
      const isValidExternalTarget =
        Boolean(snapshot.activeDeviceId.trim()) &&
        (!targetDev || !targetDev.isOffline);
      sync.playbackActivity = "idle";
      if (isValidExternalTarget) {
        nextRole = "passive_connected";
        nextTarget = snapshot.activeDeviceId;
      } else {
        nextRole = "solo";
        nextTarget = null;
        yieldedMainToInvalidTarget = sync.role === "main";
      }
    }
  } else if (
    app.ynisonStartupMode === "follow_remote" &&
    snapshot.activeDeviceId &&
    ourId &&
    snapshot.activeDeviceId !== ourId
  ) {
    nextRole = "passive_connected";
    nextTarget = snapshot.activeDeviceId;
  } else {
    nextRole =
      snapshot.connectionState === "connecting" && !sync.startupHandled
        ? "connecting_bootstrap"
        : "solo";
    nextTarget = null;
  }

  sync.role = nextRole;

  const controllingRemote = Boolean(
    nextRole === "passive_connected" && nextTarget && ourId && nextTarget !== ourId,
  );
  const shouldPauseLocalAudio = Boolean(
    ((!wasControllingRemote && controllingRemote) || yieldedMainToInvalidTarget) &&
      app.isPlaying,
  );

  // If entering passive remote mode and remote playerState has no trackId, clear UI
  if (controllingRemote && snapshot.playerState && !snapshot.playerState.trackId) {
    shouldClearRemoteUi = true;
  }

  // Evaluate incoming remote commands when this client is Main (e.g. PC-MAIN + PHONE-CONNECTED)
  let mainEffect: MainRemoteUpdateEffect | null = null;
  const ps = snapshot.playerState;
  if (!controllingRemote && nextRole === "main" && ps && ourId) {
    const statusTs =
      (ps.statusTimestampMs ?? 0) > 0
        ? (ps.statusTimestampMs as number)
        : ps.timestampMs;
    const queueTs =
      (ps.queueTimestampMs ?? 0) > 0
        ? (ps.queueTimestampMs as number)
        : ps.timestampMs;

    const statusFromOther = Boolean(
      (ps.statusDeviceId && ps.statusDeviceId !== ourId) ||
        (!ps.statusDeviceId && ps.fromDeviceId && ps.fromDeviceId !== ourId),
    );
    const queueFromOther = Boolean(
      (ps.queueDeviceId && ps.queueDeviceId !== ourId) ||
        (!ps.queueDeviceId && ps.fromDeviceId && ps.fromDeviceId !== ourId),
    );

    const transferredToUs =
      wasControllingRemote && snapshot.activeDeviceId === ourId;

    const isTargetRadio = ps.entityType === "RADIO" || app.waveActive;
    const incomingStatusNewer =
      transferredToUs ||
      (snapshot.activeDeviceId === ourId &&
        statusFromOther &&
        statusTs > sync.lastAppliedRemoteStatusTs &&
        statusTs > sync.localMutationTs);
    const incomingQueueNewer =
      transferredToUs ||
      (snapshot.activeDeviceId === ourId &&
        queueFromOther &&
        queueTs > sync.lastAppliedRemoteQueueTs &&
        queueTs > sync.localMutationTs);

    if (incomingStatusNewer || incomingQueueNewer) {
      if (incomingStatusNewer) {
        sync.lastAppliedRemoteStatusTs = Math.max(
          sync.lastAppliedRemoteStatusTs,
          statusTs,
        );
      }
      if (incomingQueueNewer) {
        sync.lastAppliedRemoteQueueTs = Math.max(
          sync.lastAppliedRemoteQueueTs,
          queueTs,
        );
      }

      const incomingIds = ps.trackIds ?? [];
      const queueIdsChanged =
        incomingIds.length > 0 &&
        (incomingIds.length !== app.queueTrackIds.length ||
          incomingIds.some(
            (id, i) => !trackKeyMatches(id, app.queueTrackIds[i]),
          ));
      const queueIdxChanged =
        incomingIds.length > 0 &&
        ps.currentIndex >= 0 &&
        ps.currentIndex !== app.queueIndex;

      let shouldUpdateRepeat: RepeatMode | null = null;
      if (ps.repeatMode && incomingQueueNewer) {
        const mapped = fromYnisonRepeatMode(ps.repeatMode);
        const clamped = isTargetRadio && mapped === "all" ? "off" : mapped;
        if (clamped !== app.repeat) {
          shouldUpdateRepeat = clamped;
        }
      }

      const sameTrack = Boolean(
        ps.trackId &&
          app.hasPlayedTrack &&
          trackKeyMatches(ps.trackId, app.currentTrackId),
      );
      const shouldLoadTrackId =
        ps.trackId && (transferredToUs || !sameTrack || !app.hasPlayedTrack)
          ? ps.trackId
          : null;

      let shouldSeekSec: number | null = null;
      if (!shouldLoadTrackId && incomingStatusNewer) {
        const targetSec = Math.max(0, ps.progressMs / 1000);
        if (
          Math.abs(targetSec - app.positionSec) > 0.5 ||
          (ps.progressMs === 0 && app.positionSec > 0.3)
        ) {
          shouldSeekSec = targetSec;
        }
      }

      let shouldSetPaused: boolean | null = null;
      if (transferredToUs && ps.trackId) {
        shouldSetPaused = ps.paused;
      } else if (!shouldLoadTrackId && incomingStatusNewer) {
        if (ps.paused && app.isPlaying) {
          shouldSetPaused = true;
        } else if (!ps.paused && !app.isPlaying && app.hasPlayedTrack) {
          shouldSetPaused = false;
        }
      }

      if (
        shouldUpdateRepeat !== null ||
        queueIdsChanged ||
        queueIdxChanged ||
        shouldLoadTrackId !== null ||
        shouldSeekSec !== null ||
        shouldSetPaused !== null
      ) {
        mainEffect = {
          shouldUpdateRepeat,
          shouldUpdateQueueIds:
            queueIdsChanged || queueIdxChanged ? [...incomingIds] : null,
          shouldUpdateQueueIndex:
            queueIdsChanged || queueIdxChanged ? ps.currentIndex : null,
          shouldLoadTrackId,
          shouldSeekSec,
          shouldSetPaused,
          preserveWave: Boolean(app.waveActive && (ps.entityType === "RADIO" || !ps.entityType)),
        };
      }
    }
  }

  return {
    accepted: true,
    nextRole,
    nextTargetId: nextTarget,
    controllingRemote,
    targetVanished,
    shouldPauseLocalAudio,
    shouldClaimActiveDeviceOnStartup,
    shouldPullRemoteOnStartup,
    shouldClearRemoteUi,
    mainEffect,
  };
}
