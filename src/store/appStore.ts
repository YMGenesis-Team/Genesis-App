import { create } from "zustand";
import {
  audioEngine,
  EQ_FREQUENCIES,
  type ActiveAudioOutput,
  type VolumeCurveMode,
} from "../audio/audioEngine";
import {
  DEFAULT_GENESIS_RELAY_URL,
  computeJamTargetPositionSec,
  createLavaProCheckout,
  createProJamRoom,
  fetchFriends,
  fetchProProfile,
  fetchPublicJamRooms,
  jamClient,
  normalizeJamQueueItem,
  parseJamInviteInput,
  redeemProKey,
  removeFriend as removeJamFriendApi,
  respondFriendRequest,
  sendFriendRequest,
  type GenesisProUser,
  type JamConnectionStatus,
  type JamContextSourceKind,
  type JamFriend,
  type JamMember,
  type JamMemberRole,
  type JamPartyPoolSummary,
  type JamPlaybackState,
  type JamPublicRoom,
  type JamQueueItem,
  type JamRepeatMode,
  type JamRoomSettings,
  type JamRoomSettingsInput,
  type JamRoomState,
  type JamTrack,
} from "../utils/jamClient";
import {
  evaluateDriftCorrection,
  shouldPrefetchNextJamTrack,
} from "../utils/jamSyncEngine";
import {
  clearCoverPaletteCache,
  extractCoverPalette,
} from "../utils/coverPalette";
import { isMobilePlatform } from "../utils/isMobile";
import { reportAccountLogin } from "../utils/loginStats";
import { PlaySessionTracker } from "../utils/playSessionTracker";
import {
  cloneLayoutConfig,
  getDefaultNpCustomLayout,
  normalizeNpCustomLayout,
  normalizeNpCustomPresets,
  type NpCustomLayoutConfig,
  type NpCustomLayoutPreset,
} from "../features/player/npCustomLayout";
import type { AnimationFpsMode, RenderQuality } from "../utils/animationPerf";
import {
  DEFAULT_DEVELOPER_CONFIG,
  normalizeDeveloperConfig,
  type DeveloperConfig,
} from "../utils/developerConfig";

const CACHED_ACCOUNT_KEY = "genesis_cached_account_v1";

function loadCachedAccount(): AccountStatus | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHED_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AccountStatus;
    if (
      parsed &&
      parsed.account &&
      typeof parsed.account.uid === "number"
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveCachedAccount(account: AccountStatus | null): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (account) {
      localStorage.setItem(CACHED_ACCOUNT_KEY, JSON.stringify(account));
    } else {
      localStorage.removeItem(CACHED_ACCOUNT_KEY);
    }
  } catch {
    // ignore quota / storage errors
  }
}
import {
  buildRestoredAndroidPlaybackState,
} from "../utils/androidNativeReconcile";
import {
  DEFAULT_POWER_DEVICE_STATE,
  computeEffectivePowerSaving,
  normalizePowerSavingBatteryThreshold,
  normalizePowerSavingMode,
  type PowerDeviceState,
  type PowerSavingMode,
  type PowerSavingReason,
} from "../utils/powerSaving";
import i18n, { buildSystemLabels, changeAppLanguage } from "../i18n";
import {
  DEFAULT_WAVE_HISTORY_WINDOW,
  buildRotorQueueRefs,
  buildWaveExcludeSets,
  clampWaveHistoryWindow,
  countRemainingPlayableTracks,
  fetchWaveBatchWithFallback,
  findLastNonLocalTrackId,
  findNextPlayableQueueIndex,
  isDislikedId,
  loadPersistedWaveHistory,
  normalizeTrackKey,
  pruneWaveTailForNoRepeat,
  recordWaveHistoryTrack,
  savePersistedWaveHistory,
  type WaveHistoryEntry,
} from "./waveHelpers";
import {
  applyOptimisticVolumeToDevices,
  assembleQueueFromIds,
  buildRemoteQueueSlice,
  computeCycleRepeat,
  computePlaybackPositionMs,
  computePlaybackPositionSec,
  createPlaybackAnchor,
  createSyncCoordinatorState,
  createVolumeCoalescer,
  evaluateSnapshotRoleAndTransitions,
  findTrackInCache,
  fromYnisonRepeatMode,
  indexTrackInCache,
  isCastDeviceId,
  monotonicNowMs,
  normalizeTrackId,
  planTrackHydrationBatches,
  resetSyncCoordinatorState,
  resolveAssembledQueueIndex,
  resolveDeviceSelectionPlan,
  resolveRemotePlaybackAnchor,
  shouldEmitReportLocalState,
  toYnisonRepeatMode,
  trackKeyMatches,
  type MutationSource,
  type PlaybackPositionAnchor,
  type SyncRole,
} from "../utils/deviceSync";
import {
  DEFAULT_LYRICS_PROVIDERS,
  VALID_LYRICS_PROVIDERS,
  normalizeLyricsProviders,
  type LyricsProviderConfig,
  type LyricsProviderId,
} from "../utils/lyricsProviders";
export {
  DEFAULT_LYRICS_PROVIDERS,
  normalizeLyricsProviders,
  type LyricsProviderConfig,
  type LyricsProviderId,
};
import {
  isTauriRuntime,
  tauriApi,
  type AccountStatus,
  type AlbumSummary,
  type BootstrapInfo,
  type ForYouFeed,
  type GlobalHotkeyAction,
  type GlobalHotkeyBinding,
  type HotkeyDisplayMode,
  type HotkeyHudEdge,
  type HotkeyHudLayout,
  type HotkeyHudPayload,
  type LibraryIds,
  type PlaylistItem,
  type SearchResult,
  type StatsSyncStatus,
  type SyncedLyricsEntry,
  type SyncPreferences,
  type AudioQuality,
  type TrackItem,
  type TranslateProviderId,
  type UpdateChannel,
  type UpdateState,
  type WaveSettingsInput,
  type YnisonPlayerState,
  type YnisonSnapshot,
} from "../api/tauriApi";

const VALID_TRANSLATE_PROVIDERS = new Set<TranslateProviderId>([
  "yandex",
  "google",
  "bing",
]);

function normalizeTranslateProvider(raw: unknown): TranslateProviderId {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase() as TranslateProviderId;
    if (VALID_TRANSLATE_PROVIDERS.has(lower)) return lower;
  }
  return "yandex";
}

const VALID_TRANSLATE_LANGS = new Set<string>([
  "auto",
  "ru",
  "en",
  "uk",
  "kk",
  "de",
  "fr",
  "es",
  "ja",
  "ko",
]);

function normalizeTranslateTargetLang(raw: unknown): string {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (VALID_TRANSLATE_LANGS.has(lower)) return lower;
  }
  return "auto";
}

export type AppRoute =
  | { view: "wave" }
  | { view: "foryou" }
  | { view: "collection" }
  | { view: "likes" }
  | { view: "favorites" }
  | { view: "playlist"; playlist: PlaylistItem }
  | { view: "album"; albumId: number; highlightTrackId?: string }
  | { view: "artist"; artistId: string }
  | { view: "search"; query?: string }
  | { view: "playlists" }
  | { view: "collectionPlaylists" }
  | { view: "likedAlbums" }
  | { view: "offline" }
  | { view: "dislikes" }
  | { view: "artistTracks"; artistId: string; artistName: string }
  | {
      view: "artistAlbums";
      artistId: string;
      artistName: string;
      kind: "albums" | "singles";
    }
  | { view: "similarArtists"; artistId: string; artistName: string }
  | { view: "foryouSection"; section: ForYouSectionId }
  | { view: "inStyle"; artistId: string; artistName: string }
  | { view: "local" }
  | { view: "stats" }
  | { view: "settings"; tab?: SettingsTabId }
  | { view: "addon"; addonId: string; pageId: string };

export type SettingsTabId =
  | "playback"
  | "appearance"
  | "player"
  | "lyrics"
  | "data"
  | "addons"
  | "hotkeys"
  | "system"
  | "app"
  | "developer"
  | "all"
  | "general"
  | "audio"
  | "optimization";

export interface GenesisTrackSummary {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  qualityLabel: string;
}

export type TrackLyricsSyncMode = "default" | "word" | "line";

export interface TrackLyricsOverride {
  trackId: string;
  title: string;
  artist: string;
  coverUrl?: string | null;
  offsetSec: number;
  syncMode: TrackLyricsSyncMode;
  providerId: LyricsProviderId | null;
  updatedAt: number;
}

export type TrackContextMenuSource = "default" | "now_playing" | "player_bar";

export type SettingsModalContext = "now_playing" | "player_bar" | "wave" | "lyrics";

export type NowPlayingButtonId =
  | "dislike"
  | "prev"
  | "play"
  | "next"
  | "like"
  | "shuffle"
  | "lyrics"
  | "queue"
  | "addons"
  | "repeat"
  | "volume"
  | "devices"
  | "translate"
  | "quote"
  | "focus"
  | "menu"
  | "settings";

export type NowPlayingButtonZone = "top" | "primary" | "capsule" | "hidden";

export type NowPlayingButtonLayout = Record<NowPlayingButtonZone, NowPlayingButtonId[]>;

export const ALL_NP_BUTTON_IDS: NowPlayingButtonId[] = [
  "dislike",
  "prev",
  "play",
  "next",
  "like",
  "shuffle",
  "lyrics",
  "queue",
  "addons",
  "repeat",
  "volume",
  "devices",
  "translate",
  "quote",
  "focus",
  "menu",
  "settings",
];

export const DEFAULT_NP_BUTTON_LAYOUT: NowPlayingButtonLayout = {
  top: ["devices", "translate", "quote", "focus", "menu"],
  primary: ["dislike", "prev", "play", "next", "like"],
  capsule: ["shuffle", "lyrics", "queue", "addons", "repeat", "volume"],
  hidden: ["settings"],
};

export function normalizeNpButtonLayout(val: unknown): NowPlayingButtonLayout {
  const validSet = new Set<string>(ALL_NP_BUTTON_IDS);
  const seen = new Set<NowPlayingButtonId>();
  const result: NowPlayingButtonLayout = {
    top: [],
    primary: [],
    capsule: [],
    hidden: [],
  };
  const zones: NowPlayingButtonZone[] = ["top", "primary", "capsule", "hidden"];

  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    for (const zone of zones) {
      const arr = obj[zone];
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (typeof item !== "string" || !validSet.has(item)) continue;
        const id = item as NowPlayingButtonId;
        if (seen.has(id)) continue;
        seen.add(id);
        result[zone].push(id);
      }
    }
  }

  for (const zone of zones) {
    for (const id of DEFAULT_NP_BUTTON_LAYOUT[zone]) {
      if (!seen.has(id)) {
        seen.add(id);
        result[zone].push(id);
      }
    }
  }

  // Guard: Play/Pause cannot be hidden.
  const hiddenPlayIdx = result.hidden.indexOf("play");
  if (hiddenPlayIdx !== -1) {
    result.hidden.splice(hiddenPlayIdx, 1);
    const insertIdx = Math.min(2, result.primary.length);
    result.primary.splice(insertIdx, 0, "play");
  }

  return result;
}

export interface TrackContextMenuState {
  track: TrackItem;
  x: number;
  y: number;
  contextTracks?: TrackItem[];
  playbackSource?: PlaybackSource;
  source?: TrackContextMenuSource;
}

export type RightDrawerTab = "closed" | "queue" | "lyrics" | "jam";
export type ResizableDrawerTab = Exclude<RightDrawerTab, "closed">;
export type DrawerWidths = Record<ResizableDrawerTab, number>;
export const DEFAULT_DRAWER_WIDTHS: DrawerWidths = {
  queue: 304,
  lyrics: 304,
  jam: 352,
};
export const MIN_DRAWER_WIDTHS: DrawerWidths = {
  queue: 240,
  lyrics: 240,
  jam: 280,
};
export const MAX_DRAWER_WIDTH = 720;

function normalizeDrawerWidths(raw: unknown): DrawerWidths {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const clampTab = (tab: ResizableDrawerTab): number => {
    const val = src[tab];
    if (typeof val !== "number" || !Number.isFinite(val)) {
      return DEFAULT_DRAWER_WIDTHS[tab];
    }
    return Math.min(MAX_DRAWER_WIDTH, Math.max(MIN_DRAWER_WIDTHS[tab], Math.round(val)));
  };
  return {
    queue: clampTab("queue"),
    lyrics: clampTab("lyrics"),
    jam: clampTab("jam"),
  };
}

export type NowPlayingSideMode = "none" | "queue" | "lyrics";
export type ForYouSectionId =
  | "personal"
  | "newReleases"
  | "chart"
  | "stations"
  | "editorial";
export interface UiScaleSettings {
  global: number;
  text: number | null;
  cards: number | null;
  tracks: number | null;
  chrome: number | null;
}

export const DEFAULT_UI_SCALE: UiScaleSettings = {
  global: 1,
  text: null,
  cards: null,
  tracks: null,
  chrome: null,
};

export interface PlaybackSource {
  kind:
    | "track"
    | "album"
    | "playlist"
    | "artist"
    | "likes"
    | "offline"
    | "local"
    | "wave";
  id?: string;
  title?: string;
}
export type AccentMode = "dynamic" | "tidal" | "custom";
export type AccentColorSource = "cover" | "yandex";
export type WaveTitleInvertMode = "difference" | "exclusion";
export type CollectionSectionId =
  | "likes"
  | "playlists"
  | "offline"
  | "local"
  | "stats"
  | "favorites"
  | "dislikes";
export type RepeatMode = "off" | "all" | "one";
export type TimelineWaveMode = "everywhere" | "now_playing" | "off";
export type TimelineStyle = "line" | "wave" | "spectrum";
export type PlayerBarStyle = "classic" | "fill";
export type PlayerFillEdgeEffect = "off" | "cloud";
export type NowPlayingFocusMode = "standard" | "modern" | "custom";
export type NowPlayingModernNoLyricsPos = "center" | "bottom_left";
export type NowPlayingModernProgressPos = "bottom" | "top" | "title_fill";
export type NowPlayingLyricsAlign = "left" | "center" | "right";
export type NowPlayingCoverEffect = "standard" | "dissolve" | "pulse";
export type SmartPauseRestoreVolumeMode = "one_percent" | "previous";
export type { VolumeCurveMode };
export type { AnimationFpsMode, RenderQuality };
export type { HotkeyHudLayout, HotkeyHudEdge };

export const TIDAL_PRIMARY_RGB = "228, 232, 240";
export const TIDAL_SECONDARY_RGB = "148, 154, 166";

export function resolveEffectiveVisualColors(
  accentMode: AccentMode,
  activeCoverRgb: string | null,
  activeSecondaryRgb: string | null,
  customAccentRgb: string,
): { primaryRgb: string | null; secondaryRgb: string | null } {
  if (accentMode === "custom") {
    return {
      primaryRgb: customAccentRgb,
      secondaryRgb: customAccentRgb,
    };
  }
  if (accentMode === "tidal") {
    return {
      primaryRgb: TIDAL_PRIMARY_RGB,
      secondaryRgb: TIDAL_SECONDARY_RGB,
    };
  }
  return {
    primaryRgb: activeCoverRgb,
    secondaryRgb: activeSecondaryRgb ?? activeCoverRgb,
  };
}
export type VolumeDisplayMode =
  | "icon_only"
  | "hover_beside_slider"
  | "hover_replace_icon"
  | "always_replace_icon"
  | "always_beside_icon";
export type StartupMode = "paused" | "autoplay" | "none";
export type YnisonStartupMode = "off" | "follow_remote" | "takeover_local";
export type BackdropStyle =
  | "shader"
  | "liquid_chrome"
  | "gradient"
  | "cover_float"
  | "cover_static"
  | "off";
export type BackdropScope = "everywhere" | "wave_and_np" | "np_only";
export type WaveVisualStyle = "orb" | "original" | "rings" | "none";
export type QualityMode = AudioQuality;
export type AutoDownloadQuality = "same" | AudioQuality;

const AUTO_DL_META_KEY = "genesis_auto_dl_meta_v1";

interface AutoDownloadedTrackMeta {
  downloadedAtMs: number;
  lastPlayedAtMs: number;
}

function loadAutoDlMeta(): Record<string, AutoDownloadedTrackMeta> {
  try {
    const raw = localStorage.getItem(AUTO_DL_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveAutoDlMeta(meta: Record<string, AutoDownloadedTrackMeta>): void {
  try {
    localStorage.setItem(AUTO_DL_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

function normalizeAudioQuality(raw: unknown, fallback: AudioQuality = "lossless"): AudioQuality {
  if (raw === "low" || raw === "high" || raw === "lossless") return raw;
  return fallback;
}

function normalizeAutoDownloadQuality(raw: unknown): AutoDownloadQuality {
  if (raw === "same" || raw === "low" || raw === "high" || raw === "lossless") return raw;
  return "same";
}
export type SleepTimerMode = "off" | "end_of_track" | "countdown";

export type QuickAccessItem =
  | {
      kind: "playlist";
      id: string;
      title: string;
      coverUrl: string | null;
      playlist: PlaylistItem;
    }
  | {
      kind: "album";
      id: string;
      title: string;
      subtitle: string;
      coverUrl: string | null;
      albumId: number;
    }
  | {
      kind: "artist";
      id: string;
      title: string;
      coverUrl: string | null;
      artistId: string;
    }
  | {
      kind: "wave";
      id: string;
      title: string;
      stationId: string;
      waveSettings?: WaveSettingsInput;
    }
  | {
      kind: "section";
      id: string;
      title: string;
      section: CollectionSectionId;
    };

export const COLLECTION_SECTION_KEYS: Record<CollectionSectionId, string> = {
  likes: "store.mne_nravitsya",
  playlists: "store.moi_pleylisty",
  offline: "store.skachannye",
  local: "store.lokalnye",
  stats: "store.statistika",
  favorites: "store.lyubimye_treki",
  dislikes: "store.ne_nravitsya",
};

export function getCollectionSectionTitle(section: CollectionSectionId): string {
  return i18n.t(COLLECTION_SECTION_KEYS[section]);
}

export function sectionToQuickAccess(section: CollectionSectionId): QuickAccessItem {
  return {
    kind: "section",
    id: `sec:${section}`,
    title: getCollectionSectionTitle(section),
    section,
  };
}

export const DEFAULT_LIKED_PIN: QuickAccessItem = sectionToQuickAccess("likes");

export const DEFAULT_SIDEBAR_SECTION_ORDER: CollectionSectionId[] = [
  "likes",
  "playlists",
  "favorites",
  "offline",
  "local",
  "stats",
  "dislikes",
];

const SETTINGS_KEY = "genesis_settings_v1";
const SESSION_KEY = "genesis_session_v1";
const PINS_KEY = "genesis_pinned_playlists_v1";
const PINS_V2_KEY = "genesis_pinned_items_v2";
const DEFAULT_LIKES_PIN_MIGRATED_KEY = "genesis_default_likes_pin_v1";
const RECENTS_KEY = "genesis_recent_quick_access_v1";

const DEFAULT_SYNC_PREFERENCES: SyncPreferences = {
  syncStats: true,
  syncLyrics: false,
  syncPins: false,
};

let lyricsSyncCache: Record<string, SyncedLyricsEntry> = {};
let pinnedItemsUpdatedAtMs = 0;

function loadRecents(): QuickAccessItem[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuickAccessItem[]) : [];
  } catch {
    return [];
  }
}

function saveRecents(items: QuickAccessItem[]): void {
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // ignore quota errors
  }
}

export function playlistKey(pl: Pick<PlaylistItem, "uid" | "kind">): string {
  return `${pl.uid}:${pl.kind}`;
}

export function playlistToQuickAccess(pl: PlaylistItem): QuickAccessItem {
  return {
    kind: "playlist",
    id: `pl:${playlistKey(pl)}`,
    title: pl.title,
    coverUrl: pl.coverUrl,
    playlist: pl,
  };
}

function sanitizeQuickAccessItems(raw: unknown): QuickAccessItem[] {
  if (!Array.isArray(raw)) return [];
  const out: QuickAccessItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const kind = obj.kind;
    const id = typeof obj.id === "string" ? obj.id : "";
    const title = typeof obj.title === "string" ? obj.title : "";
    if (!id || !title || seen.has(id)) continue;
    if (
      kind === "playlist" &&
      obj.playlist &&
      typeof obj.playlist === "object"
    ) {
      seen.add(id);
      out.push(item as QuickAccessItem);
    } else if (kind === "album" && typeof obj.albumId === "number") {
      seen.add(id);
      out.push(item as QuickAccessItem);
    } else if (kind === "artist" && typeof obj.artistId === "string") {
      seen.add(id);
      out.push(item as QuickAccessItem);
    } else if (kind === "wave" && typeof obj.stationId === "string") {
      seen.add(id);
      out.push(item as QuickAccessItem);
    } else if (
      kind === "section" &&
      typeof obj.section === "string" &&
      obj.section in COLLECTION_SECTION_KEYS
    ) {
      seen.add(id);
      out.push({
        kind: "section",
        id: `sec:${obj.section}`,
        title: getCollectionSectionTitle(obj.section as CollectionSectionId),
        section: obj.section as CollectionSectionId,
      });
    }
  }
  return out;
}

function ensureDefaultLikedPin(
  items: QuickAccessItem[],
  updatedAtMs: number,
  isFirstRun: boolean,
): { items: QuickAccessItem[]; updatedAtMs: number } {
  try {
    const alreadyMigrated = localStorage.getItem(DEFAULT_LIKES_PIN_MIGRATED_KEY) === "1";
    if (!alreadyMigrated) {
      localStorage.setItem(DEFAULT_LIKES_PIN_MIGRATED_KEY, "1");
      if (!items.some((p) => p.id === DEFAULT_LIKED_PIN.id)) {
        const nextItems = [DEFAULT_LIKED_PIN, ...items];
        const nextTs = isFirstRun
          ? updatedAtMs > 0
            ? updatedAtMs
            : 1
          : Math.max(updatedAtMs + 1, Date.now());
        localStorage.setItem(
          PINS_V2_KEY,
          JSON.stringify({ items: nextItems, updatedAtMs: nextTs }),
        );
        return { items: nextItems, updatedAtMs: nextTs };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { items, updatedAtMs };
}

function loadPinnedItemsState(): { items: QuickAccessItem[]; updatedAtMs: number } {
  try {
    const rawV2 = localStorage.getItem(PINS_V2_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as {
        items?: unknown;
        updatedAtMs?: unknown;
      };
      if (parsed && Array.isArray(parsed.items)) {
        const items = sanitizeQuickAccessItems(parsed.items);
        const updatedAtMs =
          typeof parsed.updatedAtMs === "number" &&
          Number.isFinite(parsed.updatedAtMs)
            ? parsed.updatedAtMs
            : 1;
        return ensureDefaultLikedPin(items, updatedAtMs, false);
      }
    }
    const rawLegacy = localStorage.getItem(PINS_KEY);
    if (rawLegacy) {
      const parsed = JSON.parse(rawLegacy);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const items = (parsed as PlaylistItem[]).map(playlistToQuickAccess);
        const migrated = ensureDefaultLikedPin(items, 1, false);
        localStorage.setItem(PINS_V2_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    // ignore storage errors
  }
  return ensureDefaultLikedPin([], 0, true);
}

function savePinnedItemsLocal(items: QuickAccessItem[], updatedAtMs: number): void {
  pinnedItemsUpdatedAtMs = updatedAtMs;
  try {
    localStorage.setItem(
      PINS_V2_KEY,
      JSON.stringify({ items, updatedAtMs }),
    );
  } catch {
    // ignore quota errors
  }
}

function syncPinnedItemsToDb(items: QuickAccessItem[], updatedAtMs: number): void {
  savePinnedItemsLocal(items, updatedAtMs);
  if (isTauriRuntime()) {
    void tauriApi
      .savePinnedItemsSync({ items, updatedAtMs })
      .catch(() => {});
  }
}

function syncLyricsEntriesToDb(): void {
  if (isTauriRuntime()) {
    void tauriApi
      .saveLyricsOverridesSync({ entries: lyricsSyncCache })
      .catch(() => {});
  }
}

function sanitizeTrackLyricsOverrideEntry(
  trackId: string,
  raw: unknown,
): TrackLyricsOverride | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const offsetSec = roundLyricsOffset(Number(o.offsetSec ?? 0));
  const syncMode: TrackLyricsSyncMode =
    o.syncMode === "word" || o.syncMode === "line" ? o.syncMode : "default";
  const providerId: LyricsProviderId | null =
    typeof o.providerId === "string" &&
    VALID_LYRICS_PROVIDERS.has(o.providerId as LyricsProviderId)
      ? (o.providerId as LyricsProviderId)
      : null;
  if (offsetSec === 0 && syncMode === "default" && providerId === null) {
    return null;
  }
  return {
    trackId,
    title: typeof o.title === "string" ? o.title : i18n.t("store.bez_nazvaniya"),
    artist: typeof o.artist === "string" ? o.artist : "",
    coverUrl: typeof o.coverUrl === "string" ? o.coverUrl : null,
    offsetSec,
    syncMode,
    providerId,
    updatedAt: typeof o.updatedAt === "number" ? o.updatedAt : Date.now(),
  };
}

interface PersistedSettings {
  language: string;
  accentMode: AccentMode;
  accentColorSource: AccentColorSource;
  customAccentRgb: string;
  customAccentSourceLabel: string | null;
  fckCensorEnabled: boolean;
  timelineWaveMode: TimelineWaveMode;
  playerBarTimelineStyle?: TimelineStyle;
  nowPlayingTimelineStyle?: TimelineStyle;
  timelineAccentColor: boolean;
  playerBarStyle: PlayerBarStyle;
  playerFillEdgeEffect: PlayerFillEdgeEffect;
  playerBarInset: boolean;
  animationFps: AnimationFpsMode;
  renderQuality: RenderQuality;
  reducedMotion: boolean;
  powerSavingMode: PowerSavingMode;
  powerSavingOnCellular: boolean;
  powerSavingBatteryThreshold: number;
  powerSavingDisableOnCharge: boolean;
  volumeDisplayMode: VolumeDisplayMode;
  volumeCurve: VolumeCurveMode;
  npFocusDelaySec: number;
  npFocusExitByGesture: boolean;
  npFocusExitByButtonOnly: boolean;
  npFocusMode: NowPlayingFocusMode;
  npStandardCleanLyrics: boolean;
  npStandardControlsOnCover: boolean;
  npButtonLayout: NowPlayingButtonLayout;
  npCustomLayout: NpCustomLayoutConfig;
  npCustomPresets: NpCustomLayoutPreset[];
  npActivePresetId: string | null;
  npFocusCoverScale: number;
  npFocusLyricsScale: number;
  npModernProgressPos: NowPlayingModernProgressPos;
  npModernLyricsAlign: NowPlayingLyricsAlign;
  npModernNoLyricsPosition: NowPlayingModernNoLyricsPos;
  npCoverEffect: NowPlayingCoverEffect;
  npCoverDissolveStrength: number;
  npCoverDissolveSpeed: number;
  npCoverDissolveAudioReactive: boolean;
  npCoverPulseStrength: number;
  npCoverTiltEnabled: boolean;
  npCoverTiltMaxDeg: number;
  npCoverTiltSensitivity: number;
  npCoverTiltSmoothing: number;
  npCoverTiltGlare: boolean;
  npCoverTiltAutoRecenter: boolean;
  npCoverTiltInvert: boolean;
  npShowArtistAvatars: boolean;
  hotkeyHudLayout: HotkeyHudLayout;
  hotkeyHudEdge: HotkeyHudEdge;
  hotkeyHudMonitor: string;
  lastSeenVersion: string | null;
  previousVersion: string | null;
  backdropEnabled: boolean;
  backdropStyle: BackdropStyle;
  backdropScope: BackdropScope;
  backdropDimOnPause: boolean;
  backdropNoise: boolean;
  backdropChromeFill: number;
  backdropChromeSize: number;
  backdropChromeEdgeGlow: number;
  developerMode: boolean;
  developerConfig: DeveloperConfig;
  waveVisualStyle: WaveVisualStyle;
  waveTitleInvert: boolean;
  waveTitleInvertMode: WaveTitleInvertMode;
  waveTitleInvertStrength: number;
  wideLayout: boolean;
  drawerWidths: DrawerWidths;
  hideTabLabels: boolean;
  endlessStream: boolean;
  skipDislikedTracks: boolean;
  offlineFallbackEnabled: boolean;
  smartPauseEnabled: boolean;
  smartPauseOnZeroVolume: boolean;
  smartPauseResumeFromZeroVolume: boolean;
  smartPauseRestoreVolumeOnPlay: boolean;
  smartPauseRestoreVolumeMode: SmartPauseRestoreVolumeMode;
  smartPauseResumeOnSeek: boolean;
  smartPausePreZeroVolume: number;
  sidebarSectionOrder: CollectionSectionId[];
  showQuickAccessDock: boolean;
  highlightNewReleases: boolean;
  useNativeTitlebar: boolean;
  titlebarShowPlaybackInfo: boolean;
  titlebarShowVersion: boolean;
  rememberWindowState: boolean;
  lockWindowInFullscreen: boolean;
  windowDragLocked?: boolean;
  waveHistoryWindow: number;
  waveNoRepeat: boolean;
  uiScale: UiScaleSettings;
  autoDownloadLiked: boolean;
  autoDownloadMaxSizeMb: number;
  autoDownloadMaxTracks: number;
  autoDownloadMaxDurationMin: number;
  autoDownloadStaleDays: number;
  autoDownloadQuality: AutoDownloadQuality;
  winTaskbarCoverPreview: boolean;
  lyricsProviders: LyricsProviderConfig[];
  preferWordSync: boolean;
  simulateWordSync: boolean;
  lyricsOffsetSec: number;
  lyricsTranslateEnabled: boolean;
  lyricsTranslateProvider: TranslateProviderId;
  lyricsTranslateTargetLang: string;
  trackLyricsOverrides: Record<string, TrackLyricsOverride>;
  nowPlayingLyricsOpen: boolean;
  globalHotkeys: GlobalHotkeyBinding[];
  closeToTray: boolean;
  highPriorityBackground: boolean;
  discordRpcEnabled: boolean;
  discordClientId: string;
  discordShowButton: boolean;
  crossfadeSec: number;
  audioOutputId: string;
  startupMode: StartupMode;
  ynisonStartupMode: YnisonStartupMode;
  hiddenYnisonDeviceIds: string[];
  qualityMode: QualityMode;
  mobileQualityMode: AudioQuality;
  preferLossless: boolean;
  volume: number;
  eqEnabled: boolean;
  eqBands: number[];
  deviceAutoProfilesEnabled: boolean;
  deviceAudioProfiles: Record<string, AudioDeviceProfile>;
  carModeAutoEnabled: boolean;
  carModeBluetoothDevices: { id: string; name: string }[];
  jamRelayUrl: string;
  genesisProToken: string | null;
  genesisProUser: GenesisProUser | null;
}

export interface AudioDeviceProfile {
  id: string;
  name: string;
  kind: string;
  eqEnabled: boolean;
  eqBands: number[];
  volume: number;
}

interface PersistedSession {
  track: TrackItem;
  queue: TrackItem[];
  queueIndex: number;
  positionSec: number;
  waveActive: boolean;
  waveStationId: string;
  route: AppRoute;
}

function mergeUiScale(raw?: Partial<UiScaleSettings> | null): UiScaleSettings {
  const clamp = (v: unknown, fallback: number | null): number | null => {
    if (v === null || v === undefined) return fallback;
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.max(0.8, Math.min(1.25, n)) * 100) / 100;
  };
  return {
    global: clamp(raw?.global, 1) ?? 1,
    text: clamp(raw?.text, null),
    cards: clamp(raw?.cards, null),
    tracks: clamp(raw?.tracks, null),
    chrome: clamp(raw?.chrome, null),
  };
}

function applyUiScaleCss(scale: UiScaleSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  root.setProperty("--scale-global", String(scale.global));
  root.setProperty("--scale-text", String(scale.text ?? scale.global));
  root.setProperty("--scale-cards", String(scale.cards ?? scale.global));
  root.setProperty("--scale-tracks", String(scale.tracks ?? scale.global));
  root.setProperty("--scale-chrome", String(scale.chrome ?? scale.global));
}

function roundLyricsOffset(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const rounded = Math.round(val * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

const EMPTY_ID_SET: ReadonlySet<string> = new Set<string>();

function resolveSkipDislikedSet(
  skipDislikedTracks: boolean,
  dislikedIds: ReadonlySet<string>,
): ReadonlySet<string> {
  return skipDislikedTracks ? dislikedIds : EMPTY_ID_SET;
}

function sanitizeTrackLyricsOverrides(
  raw: unknown,
): Record<string, TrackLyricsOverride> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, TrackLyricsOverride> = {};
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || !entry || typeof entry !== "object") continue;
    const e = entry as Partial<TrackLyricsOverride>;
    const offsetSec = roundLyricsOffset(Number(e.offsetSec ?? 0));
    const syncMode: TrackLyricsSyncMode =
      e.syncMode === "word" || e.syncMode === "line" ? e.syncMode : "default";
    const providerId: LyricsProviderId | null =
      typeof e.providerId === "string" &&
      VALID_LYRICS_PROVIDERS.has(e.providerId as LyricsProviderId)
        ? (e.providerId as LyricsProviderId)
        : null;
    if (offsetSec === 0 && syncMode === "default" && providerId === null) {
      continue;
    }
    out[id] = {
      trackId: typeof e.trackId === "string" && e.trackId ? e.trackId : id,
      title: typeof e.title === "string" && e.title ? e.title : i18n.t("store.bez_nazvaniya"),
      artist: typeof e.artist === "string" ? e.artist : "",
      coverUrl: typeof e.coverUrl === "string" ? e.coverUrl : null,
      offsetSec,
      syncMode,
      providerId,
      updatedAt:
        typeof e.updatedAt === "number" && Number.isFinite(e.updatedAt)
          ? e.updatedAt
          : Date.now(),
    };
  }
  return out;
}

function normalizeVolumeDisplayMode(val: unknown): VolumeDisplayMode {
  if (
    val === "icon_only" ||
    val === "hover_beside_slider" ||
    val === "hover_replace_icon" ||
    val === "always_replace_icon" ||
    val === "always_beside_icon"
  ) {
    return val;
  }
  return "hover_beside_slider";
}

function normalizeHotkeyHudLayout(val: unknown): HotkeyHudLayout {
  return val === "edge_vertical" ? "edge_vertical" : "center_horizontal";
}

function normalizeHotkeyHudEdge(val: unknown): HotkeyHudEdge {
  return val === "left" ? "left" : "right";
}

function normalizePlayerFillEdgeEffect(val: unknown): PlayerFillEdgeEffect {
  return val === "cloud" ? "cloud" : "off";
}

function normalizeVolumeCurve(val: unknown): VolumeCurveMode {
  return val === "linear" ? "linear" : "logarithmic";
}

function normalizeSmartPauseRestoreVolumeMode(
  val: unknown,
): SmartPauseRestoreVolumeMode {
  return val === "one_percent" ? "one_percent" : "previous";
}

function isZeroVolume(v: number): boolean {
  return Math.round(v * 100) === 0;
}

function clampPreZeroVolume(val: unknown): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return 0.78;
  const clamped = Math.max(0.01, Math.min(1, val));
  return isZeroVolume(clamped) ? 0.78 : clamped;
}

function normalizeNpFocusDelay(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 5;
  return Math.max(0, Math.min(60, Math.round(n)));
}

function normalizeNpFocusMode(val: unknown): NowPlayingFocusMode {
  if (val === "modern") return "modern";
  if (val === "custom") return "custom";
  return "standard";
}

function normalizeNpModernNoLyricsPos(val: unknown): NowPlayingModernNoLyricsPos {
  if (val === "bottom_left") return "bottom_left";
  return "center";
}

function normalizeNpModernProgressPos(val: unknown): NowPlayingModernProgressPos {
  if (val === "bottom" || val === "top") return val;
  return "title_fill";
}

function normalizeNpLyricsAlign(val: unknown): NowPlayingLyricsAlign {
  if (val === "left" || val === "right") return val;
  return "center";
}

function normalizeNpCoverEffect(val: unknown): NowPlayingCoverEffect {
  if (val === "dissolve" || val === "pulse") return val;
  return "standard";
}

function clampRange(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
}

function normalizeWaveTitleInvertMode(val: unknown): WaveTitleInvertMode {
  return val === "exclusion" ? "exclusion" : "difference";
}

function normalizeAccentColorSource(val: unknown): AccentColorSource {
  return val === "yandex" ? "yandex" : "cover";
}

function clampWaveTitleInvertStrength(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.max(0.5, Math.min(1, n)) * 100) / 100;
}

function normalizeAnimationFps(
  val: unknown,
  fallback: AnimationFpsMode = "max",
): AnimationFpsMode {
  if (val === "max" || val === "60" || val === "30" || val === "15") return val;
  return fallback;
}

function normalizeRenderQuality(
  val: unknown,
  fallback: RenderQuality = "high",
): RenderQuality {
  if (val === "high" || val === "medium" || val === "low") return val;
  return fallback;
}

function normalizeYnisonStartupMode(val: unknown): YnisonStartupMode {
  if (val === "follow_remote" || val === "takeover_local") {
    return val;
  }
  return "off";
}

function normalizeHiddenDeviceIds(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return Array.from(
    new Set(val.filter((v): v is string => typeof v === "string" && v.length > 0)),
  );
}

function normalizeSidebarSectionOrder(val: unknown): CollectionSectionId[] {
  const out: CollectionSectionId[] = [];
  const seen = new Set<CollectionSectionId>();
  if (Array.isArray(val)) {
    for (const v of val) {
      if (
        typeof v === "string" &&
        v in COLLECTION_SECTION_KEYS &&
        !seen.has(v as CollectionSectionId)
      ) {
        const sec = v as CollectionSectionId;
        seen.add(sec);
        out.push(sec);
      }
    }
  }
  for (const sec of DEFAULT_SIDEBAR_SECTION_ORDER) {
    if (!seen.has(sec)) {
      seen.add(sec);
      out.push(sec);
    }
  }
  return out;
}

declare global {
  interface Window {
    AndroidSettingsBackup?: {
      saveBackup?: (json: string) => boolean;
      openRestorePicker?: () => void;
    };
    __genesisSettingsBackupRestored?: (rawJson: string) => void;
  }
}

let androidBackupTimer: number | null = null;

function scheduleAndroidSettingsBackup(s: PersistedSettings): void {
  if (typeof window === "undefined") return;
  const bridge = window.AndroidSettingsBackup;
  if (!bridge?.saveBackup) return;
  if (androidBackupTimer !== null) {
    window.clearTimeout(androidBackupTimer);
  }
  androidBackupTimer = window.setTimeout(() => {
    androidBackupTimer = null;
    try {
      window.AndroidSettingsBackup?.saveBackup?.(JSON.stringify(s, null, 2));
    } catch {
      // ignore native backup errors
    }
  }, 400);
}

function loadSettings(): PersistedSettings {
  const mobile = isMobilePlatform();
  const defaults: PersistedSettings = {
    language: "auto",
    accentMode: "dynamic",
    accentColorSource: "cover",
    customAccentRgb: "124, 92, 255",
    customAccentSourceLabel: null,
    fckCensorEnabled: true,
    timelineWaveMode: mobile ? "now_playing" : "everywhere",
    playerBarTimelineStyle: mobile ? "line" : "wave",
    nowPlayingTimelineStyle: "wave",
    timelineAccentColor: true,
    playerBarStyle: "classic",
    playerFillEdgeEffect: "off",
    playerBarInset: false,
    animationFps: mobile ? "60" : "max",
    renderQuality: mobile ? "medium" : "high",
    reducedMotion: false,
    powerSavingMode: "off",
    powerSavingOnCellular: true,
    powerSavingBatteryThreshold: 30,
    powerSavingDisableOnCharge: true,
    volumeDisplayMode: "hover_beside_slider",
    volumeCurve: "logarithmic",
    npFocusDelaySec: 5,
    npFocusExitByGesture: true,
    npFocusExitByButtonOnly: false,
    npFocusMode: "standard",
    npStandardCleanLyrics: false,
    npStandardControlsOnCover: false,
    npButtonLayout: {
      top: [...DEFAULT_NP_BUTTON_LAYOUT.top],
      primary: [...DEFAULT_NP_BUTTON_LAYOUT.primary],
      capsule: [...DEFAULT_NP_BUTTON_LAYOUT.capsule],
      hidden: [...DEFAULT_NP_BUTTON_LAYOUT.hidden],
    },
    npCustomLayout: getDefaultNpCustomLayout(),
    npCustomPresets: [],
    npActivePresetId: null,
    npFocusCoverScale: 1.15,
    npFocusLyricsScale: 1.25,
    npModernProgressPos: "title_fill",
    npModernLyricsAlign: "center",
    npModernNoLyricsPosition: "center",
    npCoverEffect: "standard",
    npCoverDissolveStrength: 0.65,
    npCoverDissolveSpeed: 1,
    npCoverDissolveAudioReactive: true,
    npCoverPulseStrength: 0.7,
    npCoverTiltEnabled: false,
    npCoverTiltMaxDeg: 14,
    npCoverTiltSensitivity: 1.0,
    npCoverTiltSmoothing: 0.14,
    npCoverTiltGlare: true,
    npCoverTiltAutoRecenter: false,
    npCoverTiltInvert: false,
    npShowArtistAvatars: true,
    hotkeyHudLayout: "center_horizontal",
    hotkeyHudEdge: "right",
    hotkeyHudMonitor: "active",
    lastSeenVersion: null,
    previousVersion: null,
    backdropEnabled: true,
    backdropStyle: mobile ? "gradient" : "shader",
    backdropScope: mobile ? "np_only" : "everywhere",
    backdropDimOnPause: true,
    backdropNoise: false,
    backdropChromeFill: 0,
    backdropChromeSize: 0.5,
    backdropChromeEdgeGlow: 1,
    developerMode: false,
    developerConfig: normalizeDeveloperConfig(DEFAULT_DEVELOPER_CONFIG),
    waveVisualStyle: mobile ? "rings" : "orb",
    waveTitleInvert: true,
    waveTitleInvertMode: "difference",
    waveTitleInvertStrength: 1,
    wideLayout: false,
    drawerWidths: { ...DEFAULT_DRAWER_WIDTHS },
    hideTabLabels: false,
    endlessStream: true,
    skipDislikedTracks: true,
    offlineFallbackEnabled: false,
    smartPauseEnabled: true,
    smartPauseOnZeroVolume: true,
    smartPauseResumeFromZeroVolume: false,
    smartPauseRestoreVolumeOnPlay: false,
    smartPauseRestoreVolumeMode: "previous",
    smartPauseResumeOnSeek: true,
    smartPausePreZeroVolume: 0.78,
    sidebarSectionOrder: [...DEFAULT_SIDEBAR_SECTION_ORDER],
    showQuickAccessDock: true,
    highlightNewReleases: true,
    useNativeTitlebar: false,
    titlebarShowPlaybackInfo: true,
    titlebarShowVersion: true,
    rememberWindowState: true,
    lockWindowInFullscreen: false,
    waveHistoryWindow: DEFAULT_WAVE_HISTORY_WINDOW,
    waveNoRepeat: false,
    uiScale: DEFAULT_UI_SCALE,
    autoDownloadLiked: false,
    autoDownloadMaxSizeMb: 0,
    autoDownloadMaxTracks: 0,
    autoDownloadMaxDurationMin: 0,
    autoDownloadStaleDays: 0,
    autoDownloadQuality: "same",
    winTaskbarCoverPreview: false,
    lyricsProviders: normalizeLyricsProviders(undefined),
    preferWordSync: true,
    simulateWordSync: false,
    lyricsOffsetSec: 0,
    lyricsTranslateEnabled: false,
    lyricsTranslateProvider: "yandex",
    lyricsTranslateTargetLang: "auto",
    trackLyricsOverrides: {},
    nowPlayingLyricsOpen: false,
    globalHotkeys: [],
    closeToTray: true,
    highPriorityBackground: false,
    discordRpcEnabled: true,
    discordClientId: "",
    discordShowButton: true,
    crossfadeSec: 0,
    audioOutputId: "",
    startupMode: "paused",
    ynisonStartupMode: "off",
    hiddenYnisonDeviceIds: [],
    qualityMode: "lossless",
    mobileQualityMode: "high",
    preferLossless: true,
    volume: 0.78,
    eqEnabled: true,
    eqBands: Array(EQ_FREQUENCIES.length).fill(0),
    deviceAutoProfilesEnabled: true,
    deviceAudioProfiles: {},
    carModeAutoEnabled: false,
    carModeBluetoothDevices: [],
    jamRelayUrl: "",
    genesisProToken: null,
    genesisProUser: null,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    const qualityMode: QualityMode =
      parsed.qualityMode === "low" ||
      parsed.qualityMode === "high" ||
      parsed.qualityMode === "lossless"
        ? parsed.qualityMode
        : parsed.qualityMode === "auto"
          ? "lossless"
          : parsed.preferLossless === false
            ? "high"
            : defaults.qualityMode;
    const mobileQualityMode: AudioQuality = normalizeAudioQuality(
      parsed.mobileQualityMode,
      defaults.mobileQualityMode,
    );
    return {
      ...defaults,
      ...parsed,
      language:
        typeof parsed.language === "string" && parsed.language.trim()
          ? parsed.language.trim()
          : defaults.language,
      qualityMode,
      mobileQualityMode,
      accentColorSource: normalizeAccentColorSource(parsed.accentColorSource),
      timelineAccentColor:
        parsed.timelineAccentColor !== undefined
          ? Boolean(parsed.timelineAccentColor)
          : defaults.timelineAccentColor,
      playerBarInset: Boolean(parsed.playerBarInset),
      drawerWidths: normalizeDrawerWidths(parsed.drawerWidths),
      playerFillEdgeEffect: normalizePlayerFillEdgeEffect(
        parsed.playerFillEdgeEffect,
      ),
      animationFps: normalizeAnimationFps(parsed.animationFps, defaults.animationFps),
      renderQuality: normalizeRenderQuality(parsed.renderQuality, defaults.renderQuality),
      reducedMotion: Boolean(parsed.reducedMotion),
      powerSavingMode: normalizePowerSavingMode(parsed.powerSavingMode),
      powerSavingOnCellular:
        parsed.powerSavingOnCellular !== undefined
          ? Boolean(parsed.powerSavingOnCellular)
          : defaults.powerSavingOnCellular,
      powerSavingBatteryThreshold: normalizePowerSavingBatteryThreshold(
        parsed.powerSavingBatteryThreshold,
      ),
      powerSavingDisableOnCharge:
        parsed.powerSavingDisableOnCharge !== undefined
          ? Boolean(parsed.powerSavingDisableOnCharge)
          : defaults.powerSavingDisableOnCharge,
      skipDislikedTracks:
        parsed.skipDislikedTracks !== undefined
          ? Boolean(parsed.skipDislikedTracks)
          : defaults.skipDislikedTracks,
      offlineFallbackEnabled: Boolean(parsed.offlineFallbackEnabled),
      smartPauseEnabled:
        parsed.smartPauseEnabled !== undefined
          ? Boolean(parsed.smartPauseEnabled)
          : defaults.smartPauseEnabled,
      smartPauseOnZeroVolume:
        parsed.smartPauseOnZeroVolume !== undefined
          ? Boolean(parsed.smartPauseOnZeroVolume)
          : defaults.smartPauseOnZeroVolume,
      smartPauseResumeFromZeroVolume: Boolean(
        parsed.smartPauseResumeFromZeroVolume,
      ),
      smartPauseRestoreVolumeOnPlay: Boolean(parsed.smartPauseRestoreVolumeOnPlay),
      smartPauseRestoreVolumeMode: normalizeSmartPauseRestoreVolumeMode(
        parsed.smartPauseRestoreVolumeMode,
      ),
      smartPauseResumeOnSeek:
        parsed.smartPauseResumeOnSeek !== undefined
          ? Boolean(parsed.smartPauseResumeOnSeek)
          : defaults.smartPauseResumeOnSeek,
      smartPausePreZeroVolume: clampPreZeroVolume(parsed.smartPausePreZeroVolume),
      sidebarSectionOrder: normalizeSidebarSectionOrder(parsed.sidebarSectionOrder),
      showQuickAccessDock:
        parsed.showQuickAccessDock !== undefined
          ? Boolean(parsed.showQuickAccessDock)
          : defaults.showQuickAccessDock,
      highlightNewReleases:
        parsed.highlightNewReleases !== undefined
          ? Boolean(parsed.highlightNewReleases)
          : defaults.highlightNewReleases,
      useNativeTitlebar:
        parsed.useNativeTitlebar !== undefined
          ? Boolean(parsed.useNativeTitlebar)
          : defaults.useNativeTitlebar,
      titlebarShowPlaybackInfo:
        parsed.titlebarShowPlaybackInfo !== undefined
          ? Boolean(parsed.titlebarShowPlaybackInfo)
          : defaults.titlebarShowPlaybackInfo,
      titlebarShowVersion:
        parsed.titlebarShowVersion !== undefined
          ? Boolean(parsed.titlebarShowVersion)
          : defaults.titlebarShowVersion,
      rememberWindowState:
        parsed.rememberWindowState !== undefined
          ? Boolean(parsed.rememberWindowState)
          : defaults.rememberWindowState,
      lockWindowInFullscreen:
        parsed.lockWindowInFullscreen !== undefined
          ? Boolean(parsed.lockWindowInFullscreen)
          : defaults.lockWindowInFullscreen,
      volumeDisplayMode: normalizeVolumeDisplayMode(parsed.volumeDisplayMode),
      volumeCurve: normalizeVolumeCurve(parsed.volumeCurve),
      npFocusDelaySec: normalizeNpFocusDelay(parsed.npFocusDelaySec),
      npFocusExitByButtonOnly:
        parsed.npFocusExitByButtonOnly !== undefined
          ? Boolean(parsed.npFocusExitByButtonOnly)
          : defaults.npFocusExitByButtonOnly,
      npFocusExitByGesture:
        parsed.npFocusExitByButtonOnly === true
          ? false
          : parsed.npFocusExitByGesture !== undefined
            ? Boolean(parsed.npFocusExitByGesture)
            : defaults.npFocusExitByGesture,
      npFocusMode: normalizeNpFocusMode(parsed.npFocusMode),
      npStandardCleanLyrics:
        parsed.npStandardCleanLyrics !== undefined
          ? Boolean(parsed.npStandardCleanLyrics)
          : (parsed.npFocusMode as string | undefined) === "clean_lyrics"
            ? true
            : defaults.npStandardCleanLyrics,
      npStandardControlsOnCover:
        parsed.npStandardControlsOnCover !== undefined
          ? Boolean(parsed.npStandardControlsOnCover)
          : defaults.npStandardControlsOnCover,
      npButtonLayout: normalizeNpButtonLayout(parsed.npButtonLayout),
      npCustomLayout: normalizeNpCustomLayout(parsed.npCustomLayout),
      npCustomPresets: normalizeNpCustomPresets(parsed.npCustomPresets),
      npActivePresetId:
        typeof parsed.npActivePresetId === "string" && parsed.npActivePresetId.trim()
          ? parsed.npActivePresetId
          : null,
      npFocusCoverScale: clampRange(parsed.npFocusCoverScale, 1, 1.35, 1.15),
      npFocusLyricsScale: clampRange(parsed.npFocusLyricsScale, 1, 1.6, 1.25),
      npModernProgressPos: normalizeNpModernProgressPos(parsed.npModernProgressPos),
      npModernLyricsAlign: normalizeNpLyricsAlign(parsed.npModernLyricsAlign),
      npModernNoLyricsPosition: normalizeNpModernNoLyricsPos(parsed.npModernNoLyricsPosition),
      npCoverEffect: normalizeNpCoverEffect(parsed.npCoverEffect),
      npCoverDissolveStrength: clampRange(parsed.npCoverDissolveStrength, 0.2, 1, 0.65),
      npCoverDissolveSpeed: clampRange(parsed.npCoverDissolveSpeed, 0.2, 3, 1),
      npCoverDissolveAudioReactive:
        parsed.npCoverDissolveAudioReactive !== undefined
          ? Boolean(parsed.npCoverDissolveAudioReactive)
          : defaults.npCoverDissolveAudioReactive,
      npCoverPulseStrength: clampRange(parsed.npCoverPulseStrength, 0.3, 1, 0.7),
      npCoverTiltEnabled:
        parsed.npCoverTiltEnabled !== undefined
          ? Boolean(parsed.npCoverTiltEnabled)
          : defaults.npCoverTiltEnabled,
      npCoverTiltMaxDeg: clampRange(parsed.npCoverTiltMaxDeg, 5, 30, 14),
      npCoverTiltSensitivity: clampRange(parsed.npCoverTiltSensitivity, 0.4, 2.0, 1.0),
      npCoverTiltSmoothing: clampRange(parsed.npCoverTiltSmoothing, 0.05, 0.35, 0.14),
      npCoverTiltGlare:
        parsed.npCoverTiltGlare !== undefined
          ? Boolean(parsed.npCoverTiltGlare)
          : defaults.npCoverTiltGlare,
      npCoverTiltAutoRecenter:
        parsed.npCoverTiltAutoRecenter !== undefined
          ? Boolean(parsed.npCoverTiltAutoRecenter)
          : defaults.npCoverTiltAutoRecenter,
      npCoverTiltInvert:
        parsed.npCoverTiltInvert !== undefined
          ? Boolean(parsed.npCoverTiltInvert)
          : defaults.npCoverTiltInvert,
      npShowArtistAvatars:
        parsed.npShowArtistAvatars !== undefined
          ? Boolean(parsed.npShowArtistAvatars)
          : defaults.npShowArtistAvatars,
      hotkeyHudLayout: normalizeHotkeyHudLayout(parsed.hotkeyHudLayout),
      hotkeyHudEdge: normalizeHotkeyHudEdge(parsed.hotkeyHudEdge),
      hotkeyHudMonitor:
        typeof parsed.hotkeyHudMonitor === "string" && parsed.hotkeyHudMonitor.trim()
          ? parsed.hotkeyHudMonitor.trim()
          : defaults.hotkeyHudMonitor,
      lastSeenVersion:
        typeof parsed.lastSeenVersion === "string" && parsed.lastSeenVersion.trim()
          ? parsed.lastSeenVersion.trim()
          : null,
      previousVersion:
        typeof parsed.previousVersion === "string" && parsed.previousVersion.trim()
          ? parsed.previousVersion.trim()
          : null,
      waveHistoryWindow: clampWaveHistoryWindow(parsed.waveHistoryWindow),
      waveNoRepeat: Boolean(parsed.waveNoRepeat),
      waveTitleInvert:
        parsed.waveTitleInvert !== undefined
          ? Boolean(parsed.waveTitleInvert)
          : defaults.waveTitleInvert,
      waveTitleInvertMode: normalizeWaveTitleInvertMode(parsed.waveTitleInvertMode),
      waveTitleInvertStrength: clampWaveTitleInvertStrength(
        parsed.waveTitleInvertStrength,
      ),
      lyricsProviders: normalizeLyricsProviders(parsed.lyricsProviders),
      lyricsOffsetSec: roundLyricsOffset(Number(parsed.lyricsOffsetSec ?? 0)),
      lyricsTranslateEnabled: Boolean(parsed.lyricsTranslateEnabled),
      lyricsTranslateProvider: normalizeTranslateProvider(parsed.lyricsTranslateProvider),
      lyricsTranslateTargetLang: normalizeTranslateTargetLang(parsed.lyricsTranslateTargetLang),
      trackLyricsOverrides: sanitizeTrackLyricsOverrides(
        parsed.trackLyricsOverrides,
      ),
      nowPlayingLyricsOpen: Boolean(parsed.nowPlayingLyricsOpen),
      uiScale: mergeUiScale(parsed.uiScale),
      ynisonStartupMode: normalizeYnisonStartupMode(parsed.ynisonStartupMode),
      hiddenYnisonDeviceIds: normalizeHiddenDeviceIds(
        parsed.hiddenYnisonDeviceIds,
      ),
      globalHotkeys: Array.isArray(parsed.globalHotkeys)
        ? parsed.globalHotkeys
        : defaults.globalHotkeys,
      eqBands:
        Array.isArray(parsed.eqBands) &&
        parsed.eqBands.length === EQ_FREQUENCIES.length
          ? parsed.eqBands
          : defaults.eqBands,
      deviceAutoProfilesEnabled:
        typeof parsed.deviceAutoProfilesEnabled === "boolean"
          ? parsed.deviceAutoProfilesEnabled
          : true,
      deviceAudioProfiles:
        parsed.deviceAudioProfiles && typeof parsed.deviceAudioProfiles === "object"
          ? (parsed.deviceAudioProfiles as Record<string, AudioDeviceProfile>)
          : {},
      carModeAutoEnabled: Boolean(parsed.carModeAutoEnabled),
      carModeBluetoothDevices: Array.isArray(parsed.carModeBluetoothDevices)
        ? parsed.carModeBluetoothDevices
            .filter(
              (d): d is { id: string; name: string } =>
                Boolean(d && typeof d.id === "string" && typeof d.name === "string"),
            )
            .slice(0, 20)
        : [],
      jamRelayUrl: typeof parsed.jamRelayUrl === "string" ? parsed.jamRelayUrl : "",
      genesisProToken:
        typeof parsed.genesisProToken === "string" && parsed.genesisProToken.trim()
          ? parsed.genesisProToken.trim()
          : null,
      genesisProUser:
        parsed.genesisProUser &&
        typeof parsed.genesisProUser === "object" &&
        typeof (parsed.genesisProUser as GenesisProUser).id === "string"
          ? (parsed.genesisProUser as GenesisProUser)
          : null,
    };
  } catch {
    return defaults;
  }
}

function saveSettings(s: PersistedSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore quota errors
  }
  if (isTauriRuntime()) {
    void tauriApi.saveAppSettings(s).catch(() => {});
  }
  scheduleAndroidSettingsBackup(s);
}

function saveSession(
  track: TrackItem | null,
  queue: TrackItem[],
  queueIndex: number,
  positionSec: number,
  waveActive: boolean,
  waveStationId: string,
  route: AppRoute,
): void {
  if (!track) return;
  try {
    // Keep up to 120 tracks around current index so storage stays compact even on 2000+ track queues
    const half = 60;
    const start = Math.max(0, queueIndex - half);
    const end = Math.min(queue.length, start + 120);
    const windowed = queue.slice(start, end);
    const adjustedIndex = Math.max(0, queueIndex - start);
    const payload: PersistedSession = {
      track,
      queue: windowed.length > 0 ? windowed : [track],
      queueIndex: windowed.length > 0 ? adjustedIndex : 0,
      positionSec,
      waveActive,
      waveStationId,
      route:
        route.view === "playlist" ||
        route.view === "likes" ||
        route.view === "album" ||
        route.view === "artist" ||
        route.view === "foryou" ||
        route.view === "playlists" ||
        route.view === "dislikes"
          ? route
          : { view: "wave" },
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

function loadSession(): PersistedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedSession;
  } catch {
    return null;
  }
}

interface AppStore {
  // Navigation & layout
  route: AppRoute;
  history: AppRoute[];
  historyIndex: number;
  sidebarCollapsed: boolean;
  drawer: RightDrawerTab;
  drawerWidths: DrawerWidths;
  nowPlayingOpen: boolean;
  nowPlayingSideMode: NowPlayingSideMode;
  authModalOpen: boolean;
  waveSettingsOpen: boolean;
  eqPopoverOpen: boolean;
  devicesPopoverOpen: boolean;
  appInBackground: boolean;
  contextMenu: TrackContextMenuState | null;
  settingsModal: SettingsModalContext | null;

  // Appearance & Preferences
  language: string;
  accentMode: AccentMode;
  accentColorSource: AccentColorSource;
  customAccentRgb: string;
  customAccentSourceLabel: string | null;
  fckCensorEnabled: boolean;
  fckCensorIds: Set<string>;
  timelineWaveMode: TimelineWaveMode;
  playerBarTimelineStyle: TimelineStyle;
  nowPlayingTimelineStyle: TimelineStyle;
  timelineAccentColor: boolean;
  playerBarStyle: PlayerBarStyle;
  playerFillEdgeEffect: PlayerFillEdgeEffect;
  playerBarInset: boolean;
  animationFps: AnimationFpsMode;
  renderQuality: RenderQuality;
  reducedMotion: boolean;
  powerSavingMode: PowerSavingMode;
  powerSavingOnCellular: boolean;
  powerSavingBatteryThreshold: number;
  powerSavingDisableOnCharge: boolean;
  powerDeviceState: PowerDeviceState;
  effectivePowerSaving: boolean;
  effectivePowerSavingReason: PowerSavingReason;
  volumeDisplayMode: VolumeDisplayMode;
  volumeCurve: VolumeCurveMode;
  npFocusDelaySec: number;
  npFocusExitByGesture: boolean;
  npFocusExitByButtonOnly: boolean;
  npFocusMode: NowPlayingFocusMode;
  npStandardCleanLyrics: boolean;
  npStandardControlsOnCover: boolean;
  npButtonLayout: NowPlayingButtonLayout;
  npCustomLayout: NpCustomLayoutConfig;
  npCustomPresets: NpCustomLayoutPreset[];
  npActivePresetId: string | null;
  npLayoutEditorOpen: boolean;
  npFocusCoverScale: number;
  npFocusLyricsScale: number;
  npModernProgressPos: NowPlayingModernProgressPos;
  npModernLyricsAlign: NowPlayingLyricsAlign;
  npModernNoLyricsPosition: NowPlayingModernNoLyricsPos;
  npCoverEffect: NowPlayingCoverEffect;
  npCoverDissolveStrength: number;
  npCoverDissolveSpeed: number;
  npCoverDissolveAudioReactive: boolean;
  npCoverPulseStrength: number;
  npCoverTiltEnabled: boolean;
  npCoverTiltMaxDeg: number;
  npCoverTiltSensitivity: number;
  npCoverTiltSmoothing: number;
  npCoverTiltGlare: boolean;
  npCoverTiltAutoRecenter: boolean;
  npCoverTiltInvert: boolean;
  npShowArtistAvatars: boolean;
  hotkeyHudLayout: HotkeyHudLayout;
  hotkeyHudEdge: HotkeyHudEdge;
  hotkeyHudMonitor: string;
  lastSeenVersion: string | null;
  previousVersion: string | null;
  backdropEnabled: boolean;
  backdropStyle: BackdropStyle;
  backdropScope: BackdropScope;
  backdropDimOnPause: boolean;
  backdropNoise: boolean;
  backdropChromeFill: number;
  backdropChromeSize: number;
  backdropChromeEdgeGlow: number;
  developerMode: boolean;
  developerConfig: DeveloperConfig;
  waveVisualStyle: WaveVisualStyle;
  waveTitleInvert: boolean;
  waveTitleInvertMode: WaveTitleInvertMode;
  waveTitleInvertStrength: number;
  wideLayout: boolean;
  hideTabLabels: boolean;
  endlessStream: boolean;
  skipDislikedTracks: boolean;
  offlineFallbackEnabled: boolean;
  offlineFallbackActive: boolean;
  smartPauseEnabled: boolean;
  smartPauseOnZeroVolume: boolean;
  smartPauseResumeFromZeroVolume: boolean;
  smartPauseRestoreVolumeOnPlay: boolean;
  smartPauseRestoreVolumeMode: SmartPauseRestoreVolumeMode;
  smartPauseResumeOnSeek: boolean;
  smartPausePreZeroVolume: number;
  sidebarSectionOrder: CollectionSectionId[];
  showQuickAccessDock: boolean;
  highlightNewReleases: boolean;
  useNativeTitlebar: boolean;
  titlebarShowPlaybackInfo: boolean;
  titlebarShowVersion: boolean;
  rememberWindowState: boolean;
  lockWindowInFullscreen: boolean;
  windowDragLocked?: boolean;
  waveHistoryWindow: number;
  waveNoRepeat: boolean;
  uiScale: UiScaleSettings;
  autoDownloadLiked: boolean;
  autoDownloadMaxSizeMb: number;
  autoDownloadMaxTracks: number;
  autoDownloadMaxDurationMin: number;
  autoDownloadStaleDays: number;
  autoDownloadQuality: AutoDownloadQuality;
  winTaskbarCoverPreview: boolean;
  lyricsProviders: LyricsProviderConfig[];
  preferWordSync: boolean;
  simulateWordSync: boolean;
  lyricsOffsetSec: number;
  lyricsTranslateEnabled: boolean;
  lyricsTranslateProvider: TranslateProviderId;
  lyricsTranslateTargetLang: string;
  lyricsQuoteModalOpen: boolean;
  trackLyricsOverrides: Record<string, TrackLyricsOverride>;
  globalHotkeys: GlobalHotkeyBinding[];
  hotkeyErrors: Record<string, string>;
  closeToTray: boolean;
  highPriorityBackground: boolean;
  discordRpcEnabled: boolean;
  discordClientId: string;
  discordShowButton: boolean;
  crossfadeSec: number;
  audioOutputId: string;
  sleepTimerMode: SleepTimerMode;
  sleepTimerEndsAt: number | null;
  startupMode: StartupMode;
  ynisonStartupMode: YnisonStartupMode;
  hiddenYnisonDeviceIds: string[];
  activeCoverRgb: string | null;
  activeSecondaryRgb: string | null;
  recentItems: QuickAccessItem[];

  // Audio & playback
  isPlaying: boolean;
  isBuffering: boolean;
  playbackError: string | null;
  qualityMode: QualityMode;
  mobileQualityMode: AudioQuality;
  preferLossless: boolean;
  positionSec: number;
  volume: number;
  hotkeyHudVisible: boolean;
  hotkeyHudPayload: HotkeyHudPayload | null;
  shuffle: boolean;
  repeat: RepeatMode;
  eqEnabled: boolean;
  eqBands: number[];
  deviceAutoProfilesEnabled: boolean;
  deviceAudioProfiles: Record<string, AudioDeviceProfile>;
  activeAudioOutput: ActiveAudioOutput | null;
  carModeOpen: boolean;
  carModeAutoEnabled: boolean;
  carModeBluetoothDevices: { id: string; name: string }[];
  jamModalOpen: boolean;
  jamRelayUrl: string;
  genesisProToken: string | null;
  genesisProUser: GenesisProUser | null;
  genesisProSyncing: boolean;
  jamStatus: JamConnectionStatus;
  jamError: string | null;
  jamErrorCode: string | null;
  jamRoomCode: string | null;
  jamVersion: number;
  jamRole: JamMemberRole | null;
  jamLocalPaused: boolean;
  jamHostGraceUntilMs: number | null;
  jamMembers: JamMember[];
  jamGuestCanControl: boolean;
  jamSettings: JamRoomSettings | null;
  jamPlayback: JamPlaybackState | null;
  jamQueue: JamQueueItem[];
  jamContextQueue: JamTrack[];
  jamPartyPools: JamPartyPoolSummary[];
  jamPausedAtQueueEnd: boolean;
  jamPartyContribute: boolean;
  jamHistoryCount: number;
  jamVoteSkipIds: string[];
  jamClockOffsetMs: number;
  jamClockRttMs: number;
  jamDriftMs: number;
  jamUnavailableTrackId: string | null;
  jamPublicRooms: JamPublicRoom[];
  jamPublicRoomsLoading: boolean;
  jamFriendCode: string | null;
  jamFriends: JamFriend[];
  jamIncomingRequests: JamFriend[];
  jamOutgoingRequests: JamFriend[];
  jamFriendsLoading: boolean;
  jamPendingPinCode: string | null;

  // Current track & queue
  currentTrack: GenesisTrackSummary;
  currentTrackRaw: TrackItem | null;
  currentCoverUrl: string | null;
  currentAlbumId: number | null;
  hasPlayedTrack: boolean;
  queue: TrackItem[];
  queueIndex: number;
  userQueueCount: number;
  playHistory: TrackItem[];
  playbackSource: PlaybackSource | null;

  // Endless "My Wave" state
  waveActive: boolean;
  waveStationId: string;
  waveStationLabel: string | null;
  wavePinnedTitle: string | null;
  waveBatchId: string | null;
  waveSessionId: string | null;
  waveNotice: string | null;
  waveSettings: WaveSettingsInput;
  waveFetching: boolean;

  // Catalog & user data
  bootstrap: BootstrapInfo | null;
  account: AccountStatus | null;
  authChecking: boolean;
  ynisonState: YnisonSnapshot | null;
  ynisonControlTargetId: string | null;
  syncRole: SyncRole;
  playbackAnchor: PlaybackPositionAnchor | null;
  statsSyncStatus: StatsSyncStatus | null;
  syncPreferences: SyncPreferences;
  updateState: UpdateState | null;
  updateBannerDismissedVersion: string | null;
  whatsNewModal: {
    open: boolean;
    version: string;
    fromVersion: string | null;
    notes: string;
    releaseUrl: string | null;
    mode: "available" | "installed";
  } | null;
  likedTracks: TrackItem[];
  likedLoading: boolean;
  offlineTracks: TrackItem[];
  offlineIds: Set<string>;
  downloadingIds: Set<string>;
  batchDownload: BatchDownloadState | null;
  playlists: PlaylistItem[];
  likedPlaylists: PlaylistItem[];
  likedAlbums: AlbumSummary[];
  pinnedItems: QuickAccessItem[];
  playlistVersion: number;
  likedIds: Set<string>;
  dislikedIds: Set<string>;
  likedArtistIds: Set<string>;
  dislikedArtistIds: Set<string>;
  forYouFeed: ForYouFeed | null;
  chartTrackIds: Set<string>;
  forYouLoading: boolean;
  searchQuery: string;
  searchResult: SearchResult | null;
  searchLoading: boolean;

  // Actions — Navigation
  navigate: (route: AppRoute) => void;
  goBack: () => void;
  goForward: () => void;
  toggleSidebar: () => void;
  toggleDrawer: (tab: Exclude<RightDrawerTab, "closed">) => void;
  setDrawerWidth: (tab: ResizableDrawerTab, width: number, persist?: boolean) => void;
  resetDrawerWidth: (tab: ResizableDrawerTab) => void;
  setNowPlayingOpen: (open: boolean) => void;
  setNowPlayingSideMode: (mode: NowPlayingSideMode) => void;
  setAuthModalOpen: (open: boolean) => void;
  setWaveSettingsOpen: (open: boolean) => void;
  setEqPopoverOpen: (open: boolean) => void;
  setDevicesPopoverOpen: (open: boolean) => void;
  setAppInBackground: (bg: boolean) => void;
  setDesktopWindowHidden: (hidden: boolean) => void;
  openTrackMenu: (
    track: TrackItem,
    x: number,
    y: number,
    contextTracks?: TrackItem[],
    playbackSource?: PlaybackSource,
    source?: TrackContextMenuSource,
  ) => void;
  closeTrackMenu: () => void;
  openSettingsModal: (ctx: SettingsModalContext) => void;
  closeSettingsModal: () => void;

  // Actions — Appearance & Startup
  setAccentMode: (mode: AccentMode) => void;
  setAccentColorSource: (source: AccentColorSource) => void;
  setCustomAccentColor: (rgb: string, sourceLabel?: string | null) => void;
  setAccentFromTrack: (track: TrackItem) => Promise<void>;
  setFckCensorEnabled: (enabled: boolean) => void;
  refreshFckCensorIds: () => Promise<number>;
  setTimelineWaveMode: (mode: TimelineWaveMode) => void;
  setPlayerBarTimelineStyle: (style: TimelineStyle) => void;
  setNowPlayingTimelineStyle: (style: TimelineStyle) => void;
  setTimelineAccentColor: (enabled: boolean) => void;
  setPlayerBarStyle: (style: PlayerBarStyle) => void;
  setPlayerFillEdgeEffect: (effect: PlayerFillEdgeEffect) => void;
  setPlayerBarInset: (inset: boolean) => void;
  setAnimationFps: (fps: AnimationFpsMode) => void;
  setRenderQuality: (quality: RenderQuality) => void;
  setReducedMotion: (reduced: boolean) => void;
  setPowerSavingMode: (mode: PowerSavingMode) => void;
  setPowerSavingOnCellular: (enabled: boolean) => void;
  setPowerSavingBatteryThreshold: (threshold: number) => void;
  setPowerSavingDisableOnCharge: (enabled: boolean) => void;
  updatePowerDeviceState: (partial: Partial<PowerDeviceState>) => void;
  setVolumeDisplayMode: (mode: VolumeDisplayMode) => void;
  setVolumeCurve: (mode: VolumeCurveMode) => void;
  setNpFocusDelaySec: (sec: number) => void;
  setNpFocusExitByGesture: (enabled: boolean) => void;
  setNpFocusExitByButtonOnly: (enabled: boolean) => void;
  setNpFocusMode: (mode: NowPlayingFocusMode) => void;
  setNpStandardCleanLyrics: (enabled: boolean) => void;
  setNpStandardControlsOnCover: (enabled: boolean) => void;
  setNpButtonLayout: (layout: NowPlayingButtonLayout) => void;
  resetNpButtonLayout: () => void;
  setNpCustomLayout: (layout: NpCustomLayoutConfig) => void;
  saveNpCustomPreset: (name: string, layout?: NpCustomLayoutConfig) => NpCustomLayoutPreset;
  updateNpCustomPreset: (
    id: string,
    patch: { name?: string; layout?: NpCustomLayoutConfig },
  ) => void;
  deleteNpCustomPreset: (id: string) => void;
  applyNpCustomPreset: (id: string) => void;
  openNpLayoutEditor: () => void;
  closeNpLayoutEditor: () => void;
  setNpFocusCoverScale: (scale: number) => void;
  setNpFocusLyricsScale: (scale: number) => void;
  setNpModernProgressPos: (pos: NowPlayingModernProgressPos) => void;
  setNpModernLyricsAlign: (align: NowPlayingLyricsAlign) => void;
  setNpModernNoLyricsPosition: (pos: NowPlayingModernNoLyricsPos) => void;
  setNpCoverEffect: (effect: NowPlayingCoverEffect) => void;
  setNpCoverDissolveStrength: (strength: number) => void;
  setNpCoverDissolveSpeed: (speed: number) => void;
  setNpCoverDissolveAudioReactive: (enabled: boolean) => void;
  setNpCoverPulseStrength: (strength: number) => void;
  setNpCoverTiltEnabled: (enabled: boolean) => void;
  setNpCoverTiltMaxDeg: (deg: number) => void;
  setNpCoverTiltSensitivity: (value: number) => void;
  setNpCoverTiltSmoothing: (value: number) => void;
  setNpCoverTiltGlare: (enabled: boolean) => void;
  setNpCoverTiltAutoRecenter: (enabled: boolean) => void;
  setNpCoverTiltInvert: (enabled: boolean) => void;
  setNpShowArtistAvatars: (enabled: boolean) => void;
  setHotkeyHudLayout: (layout: HotkeyHudLayout) => void;
  setHotkeyHudEdge: (edge: HotkeyHudEdge) => void;
  setHotkeyHudMonitor: (monitor: string) => void;
  setBackdropEnabled: (enabled: boolean) => void;
  setBackdropStyle: (style: BackdropStyle) => void;
  setBackdropScope: (scope: BackdropScope) => void;
  setBackdropDimOnPause: (enabled: boolean) => void;
  setBackdropNoise: (enabled: boolean) => void;
  setBackdropChromeFill: (val: number) => void;
  setBackdropChromeSize: (val: number) => void;
  setBackdropChromeEdgeGlow: (val: number) => void;
  setDeveloperMode: (enabled: boolean) => void;
  setDeveloperConfig: (config: DeveloperConfig) => void;
  patchDeveloperConfig: <K extends keyof DeveloperConfig>(
    section: K,
    patch: Partial<DeveloperConfig[K]>,
  ) => void;
  resetDeveloperConfig: (section?: keyof DeveloperConfig) => void;
  setWaveVisualStyle: (style: WaveVisualStyle) => void;
  setWaveTitleInvert: (enabled: boolean) => void;
  setWaveTitleInvertMode: (mode: WaveTitleInvertMode) => void;
  setWaveTitleInvertStrength: (strength: number) => void;
  setWideLayout: (wide: boolean) => void;
  setHideTabLabels: (hide: boolean) => void;
  setEndlessStream: (enabled: boolean) => void;
  setWaveHistoryWindow: (count: number) => void;
  setWaveNoRepeat: (enabled: boolean) => void;
  dismissWaveNotice: () => void;
  setUiScale: (patch: Partial<UiScaleSettings>) => void;
  resetUiScale: () => void;
  setAutoDownloadLiked: (enabled: boolean) => void;
  setAutoDownloadMaxSizeMb: (mb: number) => void;
  setAutoDownloadMaxTracks: (count: number) => void;
  setAutoDownloadMaxDurationMin: (min: number) => void;
  setAutoDownloadStaleDays: (days: number) => void;
  setAutoDownloadQuality: (quality: AutoDownloadQuality) => void;
  setWinTaskbarCoverPreview: (enabled: boolean) => void;
  moveLyricsProvider: (id: LyricsProviderId, dir: -1 | 1) => void;
  toggleLyricsProvider: (id: LyricsProviderId) => void;
  setPreferWordSync: (prefer: boolean) => void;
  setSimulateWordSync: (simulate: boolean) => void;
  setLyricsOffsetSec: (offsetSec: number) => void;
  setLyricsTranslateEnabled: (enabled: boolean) => void;
  setLyricsTranslateProvider: (provider: TranslateProviderId) => void;
  setLyricsTranslateTargetLang: (lang: string) => void;
  setLyricsQuoteModalOpen: (open: boolean) => void;
  setTrackLyricsOverride: (
    track: {
      id: string;
      title: string;
      artist: string;
      coverUrl?: string | null;
    },
    patch: {
      offsetSec?: number;
      syncMode?: TrackLyricsSyncMode;
      providerId?: LyricsProviderId | null;
    },
  ) => void;
  resetTrackLyricsOverride: (trackId: string) => void;
  resetAllTrackLyricsOverrides: () => void;
  addGlobalHotkey: (binding: GlobalHotkeyBinding) => void;
  updateGlobalHotkey: (
    id: string,
    patch: Partial<Omit<GlobalHotkeyBinding, "id">>,
  ) => void;
  removeGlobalHotkey: (id: string) => void;
  syncGlobalHotkeysToBackend: () => Promise<void>;
  executeHotkeyAction: (
    action: GlobalHotkeyAction,
    value?: number | null,
    displayMode?: HotkeyDisplayMode | null,
  ) => void;
  setCloseToTray: (enabled: boolean) => void;
  setLanguage: (language: string) => void;
  setHighPriorityBackground: (enabled: boolean) => void;
  setSkipDislikedTracks: (enabled: boolean) => void;
  setOfflineFallbackEnabled: (enabled: boolean) => void;
  setSmartPauseEnabled: (enabled: boolean) => void;
  setSmartPauseOnZeroVolume: (enabled: boolean) => void;
  setSmartPauseResumeFromZeroVolume: (enabled: boolean) => void;
  setSmartPauseRestoreVolumeOnPlay: (enabled: boolean) => void;
  setSmartPauseRestoreVolumeMode: (mode: SmartPauseRestoreVolumeMode) => void;
  setSmartPauseResumeOnSeek: (enabled: boolean) => void;
  beginVolumeGesture: () => void;
  endVolumeGesture: () => void;
  setShowQuickAccessDock: (enabled: boolean) => void;
  setHighlightNewReleases: (enabled: boolean) => void;
  setUseNativeTitlebar: (enabled: boolean) => void;
  setTitlebarShowPlaybackInfo: (enabled: boolean) => void;
  setTitlebarShowVersion: (enabled: boolean) => void;
  setRememberWindowState: (enabled: boolean) => void;
  setLockWindowInFullscreen: (enabled: boolean) => void;
  setWindowDragLocked: (locked: boolean) => void;
  setDiscordRpcEnabled: (enabled: boolean) => void;
  setDiscordClientId: (clientId: string) => void;
  setDiscordShowButton: (show: boolean) => void;
  setCrossfadeSec: (sec: number) => void;
  setAudioOutputId: (deviceId: string) => void;
  setSleepTimer: (mode: SleepTimerMode, minutes?: number) => void;
  setStartupMode: (mode: StartupMode) => void;
  setYnisonStartupMode: (mode: YnisonStartupMode) => void;
  hideYnisonDevice: (deviceId: string) => void;
  unhideAllYnisonDevices: () => void;
  hydrateSettingsFromDb: () => Promise<void>;
  exportSettingsJson: () => string;
  importSettingsJson: (rawJson: string) => boolean;
  pushRecentItem: (item: QuickAccessItem) => void;
  restoreLastSession: () => Promise<void>;

  // Actions — Audio
  setQualityMode: (mode: QualityMode) => void;
  setMobileQualityMode: (mode: AudioQuality) => void;
  setPreferLossless: (prefer: boolean) => void;
  toggleShuffle: () => void;
  setRepeatMode: (mode: RepeatMode) => void;
  cycleRepeat: () => void;
  setEqEnabled: (enabled: boolean) => void;
  setEqBand: (index: number, gainDb: number) => void;
  setEqPreset: (gains: number[]) => void;
  setDeviceAutoProfilesEnabled: (enabled: boolean) => void;
  saveCurrentDeviceAudioProfile: () => void;
  applyDeviceAudioProfile: (deviceId: string) => void;
  deleteDeviceAudioProfile: (deviceId: string) => void;
  handleAudioOutputChanged: (device: ActiveAudioOutput) => void;
  setCarModeOpen: (open: boolean) => void;
  setCarModeAutoEnabled: (enabled: boolean) => void;
  toggleCarModeBluetoothDevice: (device: { id: string; name: string }) => void;
  removeCarModeBluetoothDevice: (deviceId: string) => void;
  setJamModalOpen: (open: boolean) => void;
  openJamPanel: () => void;
  setJamRelayUrl: (url: string) => void;
  createJamRoom: (settings?: JamRoomSettingsInput) => Promise<void>;
  joinJamRoom: (roomCodeOrUrl: string, pin?: string | null) => void;
  clearJamPendingPin: () => void;
  leaveJamRoom: () => void;
  closeJamRoom: () => void;
  addCurrentTrackToJamQueue: () => void;
  addTrackToJamQueue: (track: TrackItem) => void;
  removeJamQueueItem: (uid: string) => void;
  reorderJamQueueItem: (uid: string, toIndex: number) => void;
  playJamQueueItemNow: (uid: string) => void;
  voteSkipJamTrack: () => void;
  setJamGuestCanControl: (allowed: boolean) => void;
  setJamPartyContribute: (enabled: boolean) => void;
  updateJamRoomSettings: (settings: JamRoomSettingsInput) => void;
  setJamMemberRole: (targetClientId: string, role: "dj" | "guest") => void;
  kickJamMember: (targetClientId: string) => void;
  banJamMember: (targetClientId: string) => void;
  transferJamHost: (targetClientId: string) => void;
  loadPublicJamRooms: () => Promise<void>;
  loadJamFriends: () => Promise<void>;
  sendJamFriendRequest: (params: { query?: string; targetUserId?: string }) => Promise<{ ok: boolean; error?: string; status?: string; alreadyFriends?: boolean }>;
  respondJamFriendRequest: (userId: string, action: "accept" | "decline") => Promise<void>;
  removeJamFriend: (userId: string) => Promise<void>;
  handleJamInviteDeepLink: (rawUrl: string) => boolean;
  refreshGenesisProStatus: () => Promise<void>;
  syncGenesisProWithYandex: () => Promise<{ ok: boolean; error?: string }>;
  startGenesisProCheckout: (email: string) => Promise<{ ok: boolean; error?: string }>;
  redeemGenesisProKey: (key: string) => Promise<{ ok: boolean; error?: string }>;
  logoutGenesisPro: () => void;

  togglePlay: () => void;
  playTrack: (
    track: TrackItem,
    list?: TrackItem[],
    opts?: {
      fromWave?: boolean;
      autoplay?: boolean;
      startSec?: number;
      source?: PlaybackSource;
      _fallbackRole?: "probe_next" | "offline_track" | "retry_original";
      _syncSource?: MutationSource;
      _restoredSession?: boolean;
    },
  ) => Promise<void>;
  playList: (
    tracks: TrackItem[],
    opts?: {
      shuffle?: boolean;
      source?: PlaybackSource;
    },
  ) => Promise<void>;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  seekTo: (sec: number, opts?: { userInitiated?: boolean }) => void;
  setVolume: (vol: number, opts?: { skipAutoResume?: boolean }) => void;
  triggerHotkeyHud: (
    payload: HotkeyHudPayload,
    displayMode?: HotkeyDisplayMode | null,
  ) => void;

  // Actions — Endless Wave & Queue
  setYnisonState: (snapshot: YnisonSnapshot) => void;
  bootstrapYnisonAndSession: () => Promise<void>;
  recomputePlaybackPosition: () => number;
  refreshYnisonState: () => Promise<void>;
  discoverDevicesIfNeeded: (force?: boolean) => Promise<void>;
  reconcileYnisonSync: () => Promise<void>;
  selectYnisonDevice: (deviceId: string) => Promise<void>;
  attachToActiveDevice: (deviceId: string) => Promise<void>;
  transferPlaybackTo: (deviceId: string) => Promise<void>;
  takeoverToLocal: () => Promise<void>;
  setRemoteDeviceVolume: (deviceId: string, volume: number) => void;
  disconnectYnison: () => Promise<void>;
  reconnectYnison: () => Promise<void>;
  refreshStatsSyncStatus: () => Promise<void>;
  syncStatsNow: () => Promise<void>;
  syncStatsWithAddress: (address: string) => Promise<void>;
  removeStatsSyncPeer: (peerDeviceId: string) => Promise<void>;
  setSyncPreferences: (patch: Partial<SyncPreferences>) => Promise<void>;
  reloadSyncedData: (ev: {
    lyricsUpdated?: boolean;
    pinsUpdated?: boolean;
  }) => Promise<void>;
  setUpdateState: (state: UpdateState) => void;
  refreshUpdateState: () => Promise<void>;
  checkForUpdates: (autoDownload?: boolean) => Promise<void>;
  installDownloadedUpdate: (relaunch?: boolean) => Promise<void>;
  setAutoUpdateEnabled: (enabled: boolean) => Promise<void>;
  setUpdateChannel: (channel: UpdateChannel) => Promise<void>;
  dismissUpdateBanner: (version: string) => void;
  openWhatsNew: (mode?: "available" | "installed") => Promise<void>;
  closeWhatsNew: () => void;
  checkPostUpdateWhatsNew: () => Promise<void>;
  toggleWave: () => Promise<void>;
  refreshWaveFresh: () => Promise<void>;
  startWave: (
    forceRefresh?: boolean,
    stationOverride?: string,
    labelOverride?: string | null,
    opts?: {
      appendToQueue?: boolean;
      preserveTrackIds?: string[];
      freshSeed?: boolean;
      pinnedTitle?: string | null;
    },
  ) => Promise<void>;
  startStationWave: (
    stationId: string,
    label?: string,
    opts?: {
      appendToQueue?: boolean;
      preserveTrackIds?: string[];
      pinnedTitle?: string | null;
    },
  ) => Promise<void>;
  applyWaveSettings: (
    settings: WaveSettingsInput,
    pinnedTitle?: string | null,
  ) => Promise<void>;
  playNextInQueue: (track: TrackItem) => void;
  addToQueueEnd: (track: TrackItem) => void;
  addTracksToQueue: (tracks: TrackItem[]) => void;
  queueFromHere: (
    track: TrackItem,
    contextTracks: TrackItem[],
    source?: PlaybackSource,
  ) => void;

  // Actions — Search & Data
  setSearchQuery: (q: string) => void;
  runSearch: (q: string) => Promise<void>;
  setBootstrap: (info: BootstrapInfo) => void;
  setAccount: (account: AccountStatus | null) => void;
  setAuthChecking: (checking: boolean) => void;
  setLikedTracks: (tracks: TrackItem[]) => void;
  setLikedLoading: (loading: boolean) => void;
  setPlaylists: (playlists: PlaylistItem[]) => void;
  refreshLikedTracks: () => Promise<void>;
  refreshPlaylists: () => Promise<void>;
  bumpPlaylistVersion: () => void;
  markTrackLiked: (
    trackId: string,
    liked: boolean,
    track?: TrackItem | null,
  ) => void;
  dislikeTrack: (trackId: string) => Promise<void>;
  setLibraryIds: (ids: LibraryIds) => void;
  setLikedPlaylists: (playlists: PlaylistItem[]) => void;
  setLikedAlbums: (albums: AlbumSummary[]) => void;
  setOfflineTracks: (tracks: TrackItem[]) => void;
  downloadTrackOffline: (
    track: TrackItem,
    opts?: { auto?: boolean },
  ) => Promise<void>;
  pruneAutoDownloadedTracks: () => Promise<void>;
  toggleBatchDownload: (key: string, tracks: TrackItem[]) => void;
  stopBatchDownload: () => void;
  removeOfflineTrack: (trackId: string) => Promise<void>;
  togglePinPlaylist: (pl: PlaylistItem) => void;
  togglePinItem: (item: QuickAccessItem) => void;
  reorderPinnedItems: (fromId: string, toId: string) => void;
  reorderSidebarSections: (from: CollectionSectionId, to: CollectionSectionId) => void;
  createPlaylist: (
    title: string,
    visibility?: "private" | "public",
  ) => Promise<PlaylistItem | null>;
  deletePlaylist: (pl: PlaylistItem) => Promise<void>;
  addTrackToPlaylist: (pl: PlaylistItem, track: TrackItem) => Promise<void>;
  removeTrackFromPlaylist: (
    pl: PlaylistItem,
    track: TrackItem,
    positionHint?: number,
  ) => Promise<void>;
  uploadLocalFilesToPlaylist: (
    pl: PlaylistItem,
    files: File[],
  ) => Promise<{ uploaded: number; failed: string[] }>;
  renamePlaylist: (pl: PlaylistItem, title: string) => Promise<PlaylistItem | null>;
  uploadPlaylistCover: (
    pl: PlaylistItem,
    imageBase64: string,
    mimeType?: string,
  ) => Promise<PlaylistItem | null>;
  clearPlaylistCover: (pl: PlaylistItem) => Promise<PlaylistItem | null>;
  syncAndroidNativeQueue: () => void;
  reconcileAndroidNativePlayback: () => void;
  movePlaylistTrack: (
    pl: PlaylistItem,
    from: number,
    to: number,
  ) => Promise<void>;
  removePlaylistDuplicates: (pl: PlaylistItem) => Promise<number>;
  toggleArtistReaction: (
    artistId: string,
    reaction: "like" | "dislike",
  ) => Promise<void>;
  loadForYouFeed: (force?: boolean) => Promise<void>;
}

function getIdleTrack(): GenesisTrackSummary {
  return {
    id: "idle",
    title: i18n.t("store.nichego_ne_igraet"),
    artist: i18n.t("store.vklyuchi_moyu_volnu_ili_trek"),
    album: "",
    durationSec: 0,
    qualityLabel: "FLAC",
  };
}

const IDLE_TRACK: GenesisTrackSummary = getIdleTrack();

const DEFAULT_WAVE_SETTINGS: WaveSettingsInput = {
  language: null,
  moodEnergy: null,
  diversity: null,
  activity: null,
};

let idlePauseTimer: number | null = null;
export interface BatchDownloadState {
  key: string;
  total: number;
  completed: number;
}

let batchDownloadRunId = 0;

const syncState = createSyncCoordinatorState();
const DEVICE_DISCOVERY_COOLDOWN_MS = 5000;
let refreshYnisonInFlight: Promise<void> | null = null;
let bootstrapYnisonResolve: (() => void) | null = null;
let startupPullPromise: Promise<boolean> | null = null;

function recordLocalClaimFromState(
  ps: YnisonPlayerState | null | undefined,
): void {
  syncState.pendingRemoteEchoGuard = null;
  syncState.activeAudioOrigin = "local_user";
  syncState.localMutationEpoch += 1;
  const psStatusTs = ps
    ? (ps.statusTimestampMs ?? 0) > 0
      ? (ps.statusTimestampMs as number)
      : ps.timestampMs
    : 0;
  const psQueueTs = ps
    ? (ps.queueTimestampMs ?? 0) > 0
      ? (ps.queueTimestampMs as number)
      : ps.timestampMs
    : 0;
  if (psStatusTs > syncState.lastAppliedRemoteStatusTs) {
    syncState.lastAppliedRemoteStatusTs = psStatusTs;
  }
  if (psQueueTs > syncState.lastAppliedRemoteQueueTs) {
    syncState.lastAppliedRemoteQueueTs = psQueueTs;
  }
  syncState.localMutationTs = Math.max(Date.now(), psStatusTs, psQueueTs);
}

function applyLocalAudioVolume(
  vol: number,
  platform?: string | null,
): void {
  const androidSetSysVol =
    platform === "android" && typeof window !== "undefined"
      ? (
          window as unknown as {
            AndroidMedia?: { setSystemVolume?: (v: number) => void };
          }
        ).AndroidMedia?.setSystemVolume
      : undefined;
  if (typeof androidSetSysVol === "function") {
    // Single volume authority on Android: drive OS stream directly & keep ExoPlayer gain at 1.0
    audioEngine.setVolume(1.0);
    androidSetSysVol(vol);
  } else {
    audioEngine.setVolume(vol);
  }
}

const remoteVolumeCoalescer = createVolumeCoalescer((deviceId, volume) => {
  if (!isTauriRuntime()) return;
  void tauriApi.ynisonSetVolume(deviceId, volume).catch(() => {});
}, 90);

function clearSyncTimers(): void {
  remoteVolumeCoalescer.cancelAll();
  if (localVolSyncTimer !== null) {
    window.clearTimeout(localVolSyncTimer);
    localVolSyncTimer = null;
  }
}

async function fetchTracksBatched(ids: readonly string[]): Promise<TrackItem[]> {
  if (ids.length === 0 || !isTauriRuntime()) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (!id || id === "idle" || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  if (unique.length === 0) return [];
  const results: TrackItem[] = [];
  const CHUNK = 250;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const chunk = unique.slice(i, i + CHUNK);
    try {
      const tracks = await tauriApi.getTracksByIds(chunk);
      for (const tr of tracks) {
        indexTrackInCache(syncState.trackCache, tr);
        results.push(tr);
      }
    } catch {
      if (chunk.length === 1) {
        try {
          const single = await tauriApi.getTrackById(chunk[0]);
          indexTrackInCache(syncState.trackCache, single);
          results.push(single);
        } catch {
          // ignore transient track fetch error
        }
      }
    }
  }
  return results;
}

let localVolSyncTimer: number | null = null;
const VOLUME_GESTURE_IDLE_MS = 800;
let volumeGestureActive = false;
let volumeGestureStart: number | null = null;
let volumeGestureTimer: number | null = null;

function clearVolumeGestureTimer(): void {
  if (volumeGestureTimer !== null) {
    window.clearTimeout(volumeGestureTimer);
    volumeGestureTimer = null;
  }
}

function scheduleVolumeGestureReset(): void {
  clearVolumeGestureTimer();
  volumeGestureTimer = window.setTimeout(() => {
    volumeGestureTimer = null;
    if (!volumeGestureActive) {
      volumeGestureStart = null;
    }
  }, VOLUME_GESTURE_IDLE_MS);
}

function restoreVolumeIfNeededForPlay(state: AppStore): void {
  if (
    !state.smartPauseEnabled ||
    !state.smartPauseRestoreVolumeOnPlay ||
    !isZeroVolume(state.volume)
  ) {
    return;
  }
  const target =
    state.smartPauseRestoreVolumeMode === "one_percent"
      ? 0.01
      : clampPreZeroVolume(state.smartPausePreZeroVolume);
  state.setVolume(target, { skipAutoResume: true });
}

function syncRemoteQueue(s: AppStore) {
  if (!isTauriRuntime() || !isRemoteControlActive(s)) return;
  const targetId = s.ynisonControlTargetId;
  if (!targetId || !s.hasPlayedTrack || s.currentTrack.id === "idle") return;
  const allowLocal = isCastDeviceId(targetId);
  const queueIds = s.queue.map((t) => t.id);
  const { trackIds, currentIndex } = buildRemoteQueueSlice(
    queueIds,
    s.queueIndex,
    s.currentTrack.id,
    allowLocal,
  );
  if (trackIds.length === 0) return;
  syncState.fullRemoteQueueIds = [...trackIds];
  syncState.fullRemoteQueueIndex = currentIndex;
  const ps = s.ynisonState?.playerState;
  const entity =
    ps && ps.entityType
      ? { entityId: ps.entityId || s.currentTrack.id, entityType: ps.entityType }
      : buildLocalYnisonEntity(s);
  syncState.pendingQueuePush = {
    deviceId: targetId,
    trackId: trackIds[currentIndex] ?? s.currentTrack.id,
    queueSig: trackIds.join(","),
    untilWallMs: Date.now() + 4000,
  };
  void tauriApi
    .ynisonRemoteControl({
      type: "update_queue",
      trackIds,
      currentIndex,
      entityId: entity.entityId,
      entityType: entity.entityType,
      repeatMode: toYnisonRepeatMode(s.repeat),
    })
    .catch(() => {});
}

function isRemoteControlActive(s: AppStore): boolean {
  const ourId = s.bootstrap?.deviceId;
  return Boolean(
    syncState.role === "passive_connected" ||
      (s.ynisonControlTargetId && ourId && s.ynisonControlTargetId !== ourId),
  );
}

function buildLocalYnisonEntity(s: AppStore): {
  entityId: string;
  entityType: string;
} {
  if (s.waveActive) {
    return { entityId: s.waveStationId || "user:onyourwave", entityType: "RADIO" };
  }
  const src = s.playbackSource;
  if (src?.kind === "album" && src.id) {
    return { entityId: src.id, entityType: "ALBUM" };
  }
  if (src?.kind === "playlist" && src.id) {
    return { entityId: src.id, entityType: "PLAYLIST" };
  }
  if (src?.kind === "artist" && src.id) {
    return { entityId: src.id, entityType: "ARTIST" };
  }
  return { entityId: s.currentTrack.id || "", entityType: "VARIOUS" };
}

function reportLocalStateToYnison(
  s: AppStore,
  overrides?: { paused?: boolean; progressMs?: number; forceActive?: boolean },
) {
  if (!isTauriRuntime()) return;
  if (
    s.jamStatus === "connected" ||
    s.jamStatus === "connecting" ||
    s.jamStatus === "reconnecting"
  ) {
    return;
  }
  const ourId = s.bootstrap?.deviceId;
  if (
    !shouldEmitReportLocalState({
      accountPresent: Boolean(s.account),
      connectionState: s.ynisonState?.connectionState,
      role: syncState.role,
      playbackActivity: syncState.playbackActivity,
      hasPlayedTrack: s.hasPlayedTrack,
      currentTrackId: s.currentTrack.id,
      activeAudioOrigin: syncState.activeAudioOrigin,
      activeDeviceId: s.ynisonState?.activeDeviceId,
      controlTargetId: s.ynisonControlTargetId,
      ourDeviceId: ourId,
    })
  ) {
    return;
  }
  const { trackIds, currentIndex } = buildRemoteQueueSlice(
    s.queue.map((t) => t.id),
    s.queueIndex,
    s.currentTrack.id,
    false,
  );
  if (trackIds.length === 0) {
    return;
  }
  const { entityId, entityType } = buildLocalYnisonEntity(s);
  const mutationTs =
    syncState.localMutationTs > 0 ? syncState.localMutationTs : Date.now();
  const progressMs =
    overrides?.progressMs ??
    Math.round(
      s.playbackAnchor
        ? computePlaybackPositionMs(s.playbackAnchor, monotonicNowMs())
        : s.positionSec * 1000,
    );
  void tauriApi
    .ynisonReportLocalState({
      trackIds,
      currentIndex,
      entityId,
      entityType,
      paused: overrides?.paused ?? !s.isPlaying,
      progressMs,
      durationMs: Math.round(s.currentTrack.durationSec * 1000),
      volume: s.volume,
      repeatMode: toYnisonRepeatMode(s.repeat),
      statusTimestampMs: mutationTs,
      queueTimestampMs: mutationTs,
      volumeTimestampMs: mutationTs,
      isCurrentlyActive: overrides?.forceActive ?? syncState.role === "main",
    })
    .catch(() => {});
}

let hotkeyHudTimer: number | null = null;
let waveNoticeTimer: number | null = null;
let waveFetchPromise: Promise<void> | null = null;
let likedRefreshPromise: Promise<void> | null = null;
let playlistsRefreshPromise: Promise<void> | null = null;
let wavePlayedIds = new Set<string>();
let wavePlayedKeys = new Set<string>();
let waveSourceTrackIds = new Set<string>();
let waveTrackBatchIds = new Map<string, string>();
let persistedWaveHistory: WaveHistoryEntry[] = loadPersistedWaveHistory();
let consecutiveStreamErrors = 0;
let lastErrorTrackId: string | null = null;
let isAutoSkippingOnError = false;
let playTrackSeq = 0;

type OfflineFallbackPhase =
  | "idle"
  | "probing_next"
  | "playing_offline"
  | "retrying_original";

interface OfflineFallbackState {
  phase: OfflineFallbackPhase;
  targetIdx: number;
  initialNextIdx: number;
  afterPairIdx: number;
  failedRetryCount: number;
  lastOfflineTrackId: string | null;
  hudShown: boolean;
}

const DEFAULT_OFFLINE_FALLBACK_STATE: OfflineFallbackState = {
  phase: "idle",
  targetIdx: -1,
  initialNextIdx: -1,
  afterPairIdx: -1,
  failedRetryCount: 0,
  lastOfflineTrackId: null,
  hudShown: false,
};

let offlineFallbackState: OfflineFallbackState = {
  ...DEFAULT_OFFLINE_FALLBACK_STATE,
};
let offlineStartTimer: number | null = null;
let offlineHandledSeq = 0;
let playbackStartedSeq = 0;
let lastRequestedStartSec = 0;

function resolveEffectiveQuality(
  mode: QualityMode,
  mobileMode: AudioQuality,
  _fallbackPreferLossless?: boolean,
): AudioQuality {
  if (isMobilePlatform() && typeof window !== "undefined" && window.AndroidNetwork?.isWifi) {
    try {
      return window.AndroidNetwork.isWifi()
        ? normalizeAudioQuality(mode, "lossless")
        : normalizeAudioQuality(mobileMode, "high");
    } catch {
      return normalizeAudioQuality(mode, "lossless");
    }
  }
  return normalizeAudioQuality(mode, "lossless");
}

const prefetchedLyricsKeys = new Set<string>();

function syncLyricsCacheWindow(
  queue: TrackItem[],
  queueIndex: number,
  currentTrack: TrackItem | null,
  lyricsProviders: LyricsProviderConfig[],
  preferWordSync: boolean,
  trackLyricsOverrides: Record<string, TrackLyricsOverride>,
): void {
  if (!isTauriRuntime()) return;

  const windowTracks: TrackItem[] = [];
  const seen = new Set<string>();
  if (currentTrack && currentTrack.id !== "idle" && !currentTrack.id.startsWith("local:")) {
    seen.add(currentTrack.id);
    windowTracks.push(currentTrack);
  }
  const start = Math.max(0, queueIndex - 1);
  const end = Math.min(queue.length - 1, queueIndex + 2);
  for (let i = start; i <= end; i++) {
    const t = queue[i];
    if (t && t.id !== "idle" && !t.id.startsWith("local:") && !seen.has(t.id)) {
      seen.add(t.id);
      windowTracks.push(t);
    }
  }

  const keepIds = Array.from(seen);
  void tauriApi.pruneLyricsCache(keepIds).catch(() => {});

  const defaultProviders = lyricsProviders
    .filter((p) => p.enabled)
    .map((p) => p.id);

  for (const t of windowTracks) {
    const ov = trackLyricsOverrides[t.id];
    const providers = ov?.providerId ? [ov.providerId] : defaultProviders;
    if (providers.length === 0) continue;
    const syncMode = ov?.syncMode ?? "default";
    const wantWord =
      syncMode === "word"
        ? true
        : syncMode === "line"
          ? false
          : ov?.providerId
            ? false
            : preferWordSync;
    const key = `${t.id}:${providers.join(",")}:${wantWord}`;
    if (prefetchedLyricsKeys.has(key)) continue;
    prefetchedLyricsKeys.add(key);
    if (prefetchedLyricsKeys.size > 64) {
      prefetchedLyricsKeys.clear();
      prefetchedLyricsKeys.add(key);
    }

    void tauriApi
      .getTrackLyrics({
        trackId: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        durationSec: Math.max(1, Math.round(t.durationMs / 1000)),
        providers,
        preferWordSync: wantWord,
      })
      .catch(() => {
        prefetchedLyricsKeys.delete(key);
      });
  }
}

function pruneQueueStreamCache(
  queue: TrackItem[],
  queueIndex: number,
  currentTrackId?: string,
): void {
  if (!isTauriRuntime()) return;
  const keep = new Set<string>();
  if (currentTrackId && !currentTrackId.startsWith("local:")) {
    keep.add(currentTrackId);
  }
  const start = Math.max(0, queueIndex - 1);
  const end = Math.min(queue.length - 1, queueIndex + 2);
  for (let i = start; i <= end; i++) {
    const id = queue[i]?.id;
    if (id && !id.startsWith("local:")) {
      keep.add(id);
    }
  }
  void tauriApi.pruneStreamCache(Array.from(keep)).catch(() => {});
}

function parseHexToRgb(hex: string | null): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return [r, g, b];
}

function boostForDarkUi([r, g, b]: [number, number, number]): [number, number, number] {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum >= 115) return [r, g, b];
  const factor = Math.min(2.2, 130 / Math.max(25, lum));
  return [
    Math.min(245, Math.round(r * factor)),
    Math.min(245, Math.round(g * factor)),
    Math.min(245, Math.round(b * factor)),
  ];
}

function applyAccentCss(
  mode: AccentMode,
  coverRgb: string | null,
  resting: boolean,
  secondaryRgb?: string | null,
  customAccentRgb?: string | null,
): void {
  const root = document.documentElement.style;
  const { primaryRgb: effectiveRgb, secondaryRgb: effectiveSecondary } =
    resolveEffectiveVisualColors(
      mode,
      coverRgb,
      secondaryRgb ?? null,
      customAccentRgb ?? "124, 92, 255",
    );
  if (effectiveRgb) {
    root.setProperty("--cover-rgb", effectiveRgb);
  } else {
    root.removeProperty("--cover-rgb");
  }
  if (effectiveSecondary) {
    root.setProperty("--cover-rgb-2", effectiveSecondary);
  } else {
    root.removeProperty("--cover-rgb-2");
  }

  if (
    mode === "tidal" ||
    (mode !== "custom" && (resting || !effectiveRgb)) ||
    !effectiveRgb
  ) {
    root.removeProperty("--accent");
    root.removeProperty("--accent-rgb");
    root.removeProperty("--accent-fg");
    root.removeProperty("--surface");
    root.removeProperty("--surface-2");
    return;
  }

  const parts = effectiveRgb.split(",").map((n) => Number(n.trim()));
  if (parts.length === 3) {
    const [r, g, b] = boostForDarkUi([parts[0], parts[1], parts[2]]);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    root.setProperty("--accent", `rgb(${r}, ${g}, ${b})`);
    root.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);
    root.setProperty(
      "--accent-fg",
      lum > 150 ? "oklch(11.5% 0.006 265)" : "oklch(96% 0.004 265)",
    );
    // Tint surfaces with smoked-glass transparency so the ambient backdrop integrates cleanly
    root.setProperty(
      "--surface",
      `color-mix(in srgb, oklch(12.5% 0.008 265 / 0.74) 86%, rgb(${effectiveRgb} / 0.74) 14%)`,
    );
    root.setProperty(
      "--surface-2",
      `color-mix(in srgb, oklch(16.5% 0.01 265 / 0.90) 84%, rgb(${effectiveRgb} / 0.90) 16%)`,
    );
  }
}

let desktopWindowHidden = false;

export const useAppStore = create<AppStore>((set, get) => {
  const initialSettings = loadSettings();
  const initialPinsState = loadPinnedItemsState();
  pinnedItemsUpdatedAtMs = initialPinsState.updatedAtMs;
  applyUiScaleCss(initialSettings.uiScale);
  applyAccentCss(
    initialSettings.accentMode,
    null,
    true,
    null,
    initialSettings.customAccentRgb,
  );
  if (isTauriRuntime()) {
    void tauriApi
      .setFckCensorEnabled(initialSettings.fckCensorEnabled)
      .catch(() => {});
  }
  audioEngine.setVolumeCurve(initialSettings.volumeCurve ?? "logarithmic");
  audioEngine.setVolume(initialSettings.volume);
  audioEngine.setEqAll(initialSettings.eqBands);
  audioEngine.setEqEnabled(initialSettings.eqEnabled);
  audioEngine.setCrossfadeSec(initialSettings.crossfadeSec ?? 0);
  if (initialSettings.audioOutputId) {
    void audioEngine.setOutputDevice(initialSettings.audioOutputId);
  }
  let lastAppliedAudioOutputId: string | null = null;
  let carModeAutoTriggeredById: string | null = null;
  const JAM_FRIENDS_CACHE_KEY = "genesis.jam.friends.v1";
  const loadCachedJamFriends = (): { friendCode: string | null; friends: JamFriend[] } => {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(JAM_FRIENDS_CACHE_KEY) : null;
      if (!raw) return { friendCode: null, friends: [] };
      const parsed = JSON.parse(raw) as { friendCode?: string | null; friends?: JamFriend[] };
      return {
        friendCode: typeof parsed.friendCode === "string" ? parsed.friendCode : null,
        friends: Array.isArray(parsed.friends) ? parsed.friends : [],
      };
    } catch {
      return { friendCode: null, friends: [] };
    }
  };
  const saveCachedJamFriends = (friendCode: string | null, friends: JamFriend[]) => {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(JAM_FRIENDS_CACHE_KEY, JSON.stringify({ friendCode, friends }));
      }
    } catch {
      // ignore storage errors
    }
  };
  const cachedFriends = loadCachedJamFriends();

  type JamContextSource =
    | { kind: "wave"; stationId: string; sessionId: string | null; lastTrackId: string | null }
    | { kind: "finite"; tracks: JamTrack[]; cursor: number };

  let jamRemoteApplyDepth = 0;
  let lastAppliedRemoteVersion = 0;
  let jamApplyToken = 0;
  let lastJamHardSeekAtMs = 0;
  let lastJamTrackRecoveryAtMs = 0;
  let lastJamPrefetchedTrackId: string | null = null;
  let wasJamBuffering = false;
  let initialHostStateSentForRoom = "";
  let savedLocalRepeatBeforeJam: RepeatMode | null = null;
  let jamHostSource: JamContextSource | null = null;
  let hostSourceGen = 0;
  let hostContextRefillInFlight = false;
  let lastHostRefillAtMs = 0;
  let jamPartySource: JamContextSource | null = null;
  let partySourceGen = 0;
  let partyPoolSyncedForRoomKey = "";
  let partyPoolSyncInFlight = false;
  let lastPartyRefillAtMs = 0;

  const isStreamableJamTrack = (tr: { id?: string | null } | null | undefined): boolean =>
    Boolean(tr?.id && tr.id !== "idle" && !tr.id.startsWith("local:"));

  const resetJamSyncWatermarks = () => {
    lastAppliedRemoteVersion = 0;
    jamApplyToken += 1;
    lastJamHardSeekAtMs = 0;
    lastJamTrackRecoveryAtMs = 0;
    lastJamPrefetchedTrackId = null;
    wasJamBuffering = false;
    initialHostStateSentForRoom = "";
    jamHostSource = null;
    hostSourceGen += 1;
    hostContextRefillInFlight = false;
    lastHostRefillAtMs = 0;
    jamPartySource = null;
    partySourceGen += 1;
    partyPoolSyncedForRoomKey = "";
    partyPoolSyncInFlight = false;
    lastPartyRefillAtMs = 0;
    audioEngine.setPlaybackRate(1.0);
  };

  const canControlJamPlayback = (s: AppStore): boolean => {
    if (s.jamStatus !== "connected") return false;
    if (s.jamRole === "host" || s.jamRole === "dj") return true;
    if (s.jamSettings?.mode === "radio") return false;
    return s.jamGuestCanControl;
  };

  const trackItemToJamTrack = (tr: TrackItem): JamTrack => ({
    id: tr.id,
    title: tr.title,
    artist: tr.artist,
    album: tr.album,
    albumId: tr.albumId ?? null,
    durationSec: tr.durationMs > 0 ? tr.durationMs / 1000 : 0,
    coverUrl: tr.coverUrl ?? null,
  });

  const buildUpcomingContextTracks = (
    list: TrackItem[] | undefined,
    fallbackQueue: TrackItem[],
    currentId: string,
  ): JamTrack[] => {
    const src = (list && list.length > 0 ? list : fallbackQueue).filter(isStreamableJamTrack);
    if (!src || src.length === 0) return [];
    const idx = src.findIndex((t) => t.id === currentId);
    const upcoming = idx >= 0 ? src.slice(idx + 1, idx + 31) : src.slice(0, 30);
    return upcoming.filter((t) => t.id !== currentId).map(trackItemToJamTrack);
  };

  const captureHostSourceFromState = (
    s: AppStore,
    list: TrackItem[] | undefined,
    currentId: string,
    fromWave?: boolean,
  ): void => {
    hostSourceGen += 1;
    const isWave = fromWave !== undefined ? fromWave : s.waveActive;
    if (isWave) {
      jamHostSource = {
        kind: "wave",
        stationId: s.waveStationId || "user:onyourwave",
        sessionId: s.waveSessionId ?? null,
        lastTrackId: currentId || null,
      };
      return;
    }
    const srcList = (list && list.length > 0 ? list : s.queue)
      .filter(isStreamableJamTrack)
      .map(trackItemToJamTrack);
    if (srcList.length === 0) {
      jamHostSource = null;
      return;
    }
    const idx = srcList.findIndex((t) => t.id === currentId);
    const cursor = idx >= 0 ? Math.min(srcList.length, idx + 31) : Math.min(srcList.length, 30);
    jamHostSource = { kind: "finite", tracks: srcList, cursor };
  };

  const captureLocalPartySource = (s: AppStore): void => {
    partySourceGen += 1;
    const streamable = s.queue.filter(isStreamableJamTrack).map(trackItemToJamTrack);
    if (s.waveActive) {
      jamPartySource = {
        kind: "wave",
        stationId: s.waveStationId || "user:onyourwave",
        sessionId: s.waveSessionId ?? null,
        lastTrackId: streamable[streamable.length - 1]?.id ?? (isStreamableJamTrack(s.currentTrack) ? s.currentTrack.id : null),
      };
      return;
    }
    if (streamable.length > 0) {
      jamPartySource = { kind: "finite", tracks: streamable, cursor: 0 };
      return;
    }
    jamPartySource = null;
  };

  const fetchWaveBatchForJam = async (
    stationId: string,
    lastTrackId: string | null,
    sessionId: string | null,
  ): Promise<{ tracks: JamTrack[]; sessionId: string | null; stationId: string }> => {
    if (!isTauriRuntime()) return { tracks: [], sessionId, stationId };
    const callOnce = async (targetStation: string, targetSession: string | null, createSession: boolean) => {
      const batch = await tauriApi.getWaveTracks(targetStation, lastTrackId, {
        sessionId: targetSession,
        createSession,
      });
      const tracks = (batch.tracks || [])
        .filter(isStreamableJamTrack)
        .map(trackItemToJamTrack);
      return {
        tracks,
        sessionId: batch.radioSessionId ?? targetSession,
        stationId: batch.stationId || targetStation,
      };
    };

    try {
      const first = await callOnce(stationId, sessionId, !sessionId);
      if (first.tracks.length > 0) return first;
      if (sessionId) {
        const recreated = await callOnce(stationId, null, true);
        if (recreated.tracks.length > 0) return recreated;
      }
      if (stationId !== "user:onyourwave") {
        return await callOnce("user:onyourwave", null, true);
      }
      return first;
    } catch {
      if (stationId !== "user:onyourwave") {
        try {
          return await callOnce("user:onyourwave", null, true);
        } catch {
          return { tracks: [], sessionId: null, stationId: "user:onyourwave" };
        }
      }
      return { tracks: [], sessionId: null, stationId };
    }
  };

  const refillHostContextIfNeeded = async (opts?: {
    force?: boolean;
    autoAdvanceIfPaused?: boolean;
    lastTrackIdHint?: string | null;
  }): Promise<void> => {
    const s = get();
    if (s.jamStatus !== "connected" || s.jamRole !== "host") return;
    const roomMode = s.jamSettings?.mode ?? "party";
    if (roomMode === "round_robin") return;
    if (hostContextRefillInFlight) return;
    const now = Date.now();
    if (!opts?.force && now - lastHostRefillAtMs < 3500) return;

    const repeatMode: JamRepeatMode = s.jamSettings?.repeatMode ?? "off";
    const autoAdvance = Boolean(opts?.autoAdvanceIfPaused);

    if (jamHostSource?.kind === "wave") {
      if (!opts?.force && s.jamContextQueue.length > 3) return;
      hostContextRefillInFlight = true;
      lastHostRefillAtMs = now;
      const gen = hostSourceGen;
      try {
        const seed =
          s.jamContextQueue[s.jamContextQueue.length - 1]?.id ??
          jamHostSource.lastTrackId ??
          s.jamPlayback?.track?.id ??
          null;
        const res = await fetchWaveBatchForJam(
          jamHostSource.stationId,
          seed,
          jamHostSource.sessionId,
        );
        const latest = get();
        if (
          gen !== hostSourceGen ||
          latest.jamStatus !== "connected" ||
          latest.jamRole !== "host" ||
          (latest.jamSettings?.mode ?? "party") === "round_robin"
        ) {
          return;
        }
        if (res.tracks.length > 0) {
          jamHostSource = {
            kind: "wave",
            stationId: res.stationId,
            sessionId: res.sessionId,
            lastTrackId: res.tracks[res.tracks.length - 1].id,
          };
          jamClient.sendContextAppend(res.tracks, { autoAdvanceIfPaused: autoAdvance });
        }
      } finally {
        hostContextRefillInFlight = false;
      }
      return;
    }

    if (jamHostSource?.kind === "finite") {
      // If playlist has more unsent tracks (> 30 tracks), append next slice early
      if (jamHostSource.cursor < jamHostSource.tracks.length) {
        if (!opts?.force && s.jamContextQueue.length > 5) return;
        const slice = jamHostSource.tracks.slice(
          jamHostSource.cursor,
          jamHostSource.cursor + 25,
        );
        jamHostSource.cursor += slice.length;
        lastHostRefillAtMs = now;
        if (slice.length > 0) {
          jamClient.sendContextAppend(slice, { autoAdvanceIfPaused: autoAdvance });
        }
        return;
      }

      // Finite playlist/album reached the end: wait until contextQueue is empty
      if (s.jamContextQueue.length > 0) return;
      if (!opts?.force) {
        const pb = s.jamPlayback;
        const dur = pb?.track?.durationSec || s.currentTrack.durationSec || 0;
        const remaining = dur > 0 ? dur - s.positionSec : 0;
        if (!pb?.isPlaying || remaining > 20) return;
      }

      if (repeatMode === "one") return;

      if (repeatMode === "all" && jamHostSource.tracks.length > 0) {
        const loopSlice = jamHostSource.tracks.slice(0, 30);
        jamHostSource.cursor = loopSlice.length;
        lastHostRefillAtMs = now;
        jamClient.sendContextAppend(loopSlice, {
          allowDuplicates: true,
          autoAdvanceIfPaused: autoAdvance,
        });
        return;
      }

      // repeatMode === "off": automatically transition to infinite Wave by last track (`track:<id>`)
      hostContextRefillInFlight = true;
      lastHostRefillAtMs = now;
      const gen = hostSourceGen;
      try {
        const seedId =
          opts?.lastTrackIdHint ||
          s.jamPlayback?.track?.id ||
          jamHostSource.tracks[jamHostSource.tracks.length - 1]?.id ||
          null;
        const stationId = seedId ? `track:${seedId}` : "user:onyourwave";
        const res = await fetchWaveBatchForJam(stationId, seedId, null);
        const latest = get();
        if (
          gen !== hostSourceGen ||
          latest.jamStatus !== "connected" ||
          latest.jamRole !== "host" ||
          (latest.jamSettings?.mode ?? "party") === "round_robin"
        ) {
          return;
        }
        if (res.tracks.length > 0) {
          jamHostSource = {
            kind: "wave",
            stationId: res.stationId,
            sessionId: res.sessionId,
            lastTrackId: res.tracks[res.tracks.length - 1].id,
          };
          jamClient.sendContextAppend(res.tracks, { autoAdvanceIfPaused: autoAdvance });
        }
      } finally {
        hostContextRefillInFlight = false;
      }
      return;
    }

    // No host source yet, only refill on explicit fallback
    if (!opts?.force) return;
    hostContextRefillInFlight = true;
    lastHostRefillAtMs = now;
    const gen = hostSourceGen;
    try {
      const seedId = opts?.lastTrackIdHint || s.jamPlayback?.track?.id || null;
      const stationId = seedId ? `track:${seedId}` : "user:onyourwave";
      const res = await fetchWaveBatchForJam(stationId, seedId, null);
      const latest = get();
      if (
        gen !== hostSourceGen ||
        latest.jamStatus !== "connected" ||
        latest.jamRole !== "host" ||
        (latest.jamSettings?.mode ?? "party") === "round_robin"
      ) {
        return;
      }
      if (res.tracks.length > 0) {
        jamHostSource = {
          kind: "wave",
          stationId: res.stationId,
          sessionId: res.sessionId,
          lastTrackId: res.tracks[res.tracks.length - 1].id,
        };
        jamClient.sendContextAppend(res.tracks, { autoAdvanceIfPaused: autoAdvance });
      }
    } finally {
      hostContextRefillInFlight = false;
    }
  };

  const syncLocalPartyPool = async (opts: {
    mode: "replace" | "append";
    force?: boolean;
    autoAdvanceIfPaused?: boolean;
  }): Promise<void> => {
    const s = get();
    if (s.jamStatus !== "connected") return;
    if ((s.jamSettings?.mode ?? "party") !== "party") return;
    if (!s.jamPartyContribute) return;
    if (partyPoolSyncInFlight) return;
    const now = Date.now();
    if (opts.mode === "append" && !opts.force && now - lastPartyRefillAtMs < 3500) return;

    partyPoolSyncInFlight = true;
    lastPartyRefillAtMs = now;
    const playingId = s.jamPlayback?.track?.id ?? "";
    const autoAdvance = Boolean(opts.autoAdvanceIfPaused);
    const repeatMode: JamRepeatMode = s.jamSettings?.repeatMode ?? "off";

    try {
      if (opts.mode === "replace") {
        if (!jamPartySource) {
          captureLocalPartySource(s);
        }
        if (jamPartySource?.kind === "finite" && jamPartySource.tracks.length > 0) {
          const slice = jamPartySource.tracks
            .slice(0, 20)
            .filter((t) => t.id !== playingId);
          jamPartySource.cursor = Math.min(jamPartySource.tracks.length, 20);
          if (slice.length > 0) {
            jamClient.sendPartyPoolSync({
              tracks: slice,
              sourceKind: "playlist",
              mode: "replace",
              enabled: true,
              autoAdvanceIfPaused: autoAdvance,
            });
            return;
          }
        }

        // Local queue empty (or wave active) -> use local wave queue tracks or fetch My Wave
        const localWaveQueue = s.waveActive
          ? s.queue.filter(isStreamableJamTrack).map(trackItemToJamTrack).filter((t) => t.id !== playingId).slice(0, 20)
          : [];
        if (localWaveQueue.length > 0) {
          jamPartySource = {
            kind: "wave",
            stationId: s.waveStationId || "user:onyourwave",
            sessionId: s.waveSessionId ?? null,
            lastTrackId: localWaveQueue[localWaveQueue.length - 1].id,
          };
          jamClient.sendPartyPoolSync({
            tracks: localWaveQueue,
            sourceKind: "wave",
            mode: "replace",
            enabled: true,
            autoAdvanceIfPaused: autoAdvance,
          });
          return;
        }

        const stationId =
          jamPartySource?.kind === "wave" ? jamPartySource.stationId : "user:onyourwave";
        const sessionId = jamPartySource?.kind === "wave" ? jamPartySource.sessionId : null;
        const gen = partySourceGen;
        const res = await fetchWaveBatchForJam(stationId, null, sessionId);
        const latest = get();
        if (
          gen !== partySourceGen ||
          latest.jamStatus !== "connected" ||
          (latest.jamSettings?.mode ?? "party") !== "party" ||
          !latest.jamPartyContribute
        ) {
          return;
        }
        const filtered = res.tracks.filter((t) => t.id !== playingId);
        if (filtered.length > 0) {
          jamPartySource = {
            kind: "wave",
            stationId: res.stationId,
            sessionId: res.sessionId,
            lastTrackId: filtered[filtered.length - 1].id,
          };
          jamClient.sendPartyPoolSync({
            tracks: filtered,
            sourceKind: "wave",
            mode: "replace",
            enabled: true,
            autoAdvanceIfPaused: autoAdvance,
          });
        }
        return;
      }

      // mode === "append" (pool running low)
      if (jamPartySource?.kind === "finite") {
        if (jamPartySource.cursor < jamPartySource.tracks.length) {
          const slice = jamPartySource.tracks.slice(
            jamPartySource.cursor,
            jamPartySource.cursor + 20,
          );
          jamPartySource.cursor += slice.length;
          if (slice.length > 0) {
            jamClient.sendPartyPoolSync({
              tracks: slice,
              sourceKind: "playlist",
              mode: "append",
              enabled: true,
              autoAdvanceIfPaused: autoAdvance,
            });
            return;
          }
        }
        if (repeatMode === "all" && jamPartySource.tracks.length > 0) {
          const loopSlice = jamPartySource.tracks.slice(0, 20);
          jamPartySource.cursor = loopSlice.length;
          jamClient.sendPartyPoolSync({
            tracks: loopSlice,
            sourceKind: "playlist",
            mode: "append",
            enabled: true,
            allowDuplicates: true,
            autoAdvanceIfPaused: autoAdvance,
          });
          return;
        }
        // Transition finite participant pool to Wave by their last track
        const seedId = jamPartySource.tracks[jamPartySource.tracks.length - 1]?.id ?? null;
        const stationId = seedId ? `track:${seedId}` : "user:onyourwave";
        const gen = partySourceGen;
        const res = await fetchWaveBatchForJam(stationId, seedId, null);
        const latest = get();
        if (
          gen !== partySourceGen ||
          latest.jamStatus !== "connected" ||
          (latest.jamSettings?.mode ?? "party") !== "party" ||
          !latest.jamPartyContribute
        ) {
          return;
        }
        if (res.tracks.length > 0) {
          jamPartySource = {
            kind: "wave",
            stationId: res.stationId,
            sessionId: res.sessionId,
            lastTrackId: res.tracks[res.tracks.length - 1].id,
          };
          jamClient.sendPartyPoolSync({
            tracks: res.tracks,
            sourceKind: "wave",
            mode: "append",
            enabled: true,
            autoAdvanceIfPaused: autoAdvance,
          });
        }
        return;
      }

      // Wave refill (or no source yet -> user:onyourwave)
      const stationId =
        jamPartySource?.kind === "wave" ? jamPartySource.stationId : "user:onyourwave";
      const sessionId = jamPartySource?.kind === "wave" ? jamPartySource.sessionId : null;
      const lastId = jamPartySource?.kind === "wave" ? jamPartySource.lastTrackId : null;
      const gen = partySourceGen;
      const res = await fetchWaveBatchForJam(stationId, lastId, sessionId);
      const latest = get();
      if (
        gen !== partySourceGen ||
        latest.jamStatus !== "connected" ||
        (latest.jamSettings?.mode ?? "party") !== "party" ||
        !latest.jamPartyContribute
      ) {
        return;
      }
      if (res.tracks.length > 0) {
        jamPartySource = {
          kind: "wave",
          stationId: res.stationId,
          sessionId: res.sessionId,
          lastTrackId: res.tracks[res.tracks.length - 1].id,
        };
        jamClient.sendPartyPoolSync({
          tracks: res.tracks,
          sourceKind: "wave",
          mode: "append",
          enabled: true,
          autoAdvanceIfPaused: autoAdvance,
        });
      }
    } finally {
      partyPoolSyncInFlight = false;
    }
  };

  const buildLocalJamTrack = (s: AppStore): JamTrack | null => {
    if (!s.currentTrack || s.currentTrack.id === "idle") return null;
    return {
      id: s.currentTrack.id,
      title: s.currentTrack.title,
      artist: s.currentTrack.artist,
      album: s.currentTrack.album,
      albumId: s.currentAlbumId,
      durationSec: s.currentTrack.durationSec,
      coverUrl: s.currentCoverUrl,
    };
  };

  const triggerJamTrackLoad = (
    track: JamTrack,
    pb: JamPlaybackState,
    pbVersion: number,
    applyToken: number,
    targetPos: number,
  ) => {
    lastJamPrefetchedTrackId = null;
    const item: TrackItem = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      albumId: track.albumId,
      durationMs: Math.round((track.durationSec || 0) * 1000),
      coverUrl: track.coverUrl,
      available: true,
      explicit: false,
      accentColor: null,
      artists: [],
    };
    const s = get();
    // Hold jamRemoteApplyDepth ONLY synchronously while entering playTrack so it bypasses the
    // Jam user-action guard without blocking togglePlay() or jamSyncInterval during stream loading.
    jamRemoteApplyDepth += 1;
    let loadPromise: Promise<void>;
    try {
      loadPromise = s.playTrack(item, undefined, { autoplay: pb.isPlaying, startSec: targetPos });
    } finally {
      jamRemoteApplyDepth = Math.max(0, jamRemoteApplyDepth - 1);
    }
    void loadPromise.then(() => {
      const cur = get();
      if (cur.jamStatus !== "connected") return;
      const latestPb = cur.jamPlayback;
      if (!latestPb?.isPlaying || cur.jamLocalPaused) {
        audioEngine.setPlaybackRate(1.0);
        audioEngine.pause();
        return;
      }
      if (
        applyToken !== jamApplyToken ||
        (pbVersion > 0 && lastAppliedRemoteVersion !== pbVersion) ||
        cur.currentTrack.id !== track.id
      ) {
        return;
      }
      const postTarget = computeJamTargetPositionSec(
        latestPb,
        Date.now(),
        jamClient.getServerClockOffsetMs(),
      );
      const livePos = audioEngine.currentTime();
      if (Math.abs((Number.isFinite(livePos) ? livePos : cur.positionSec || 0) - postTarget) > 0.6) {
        audioEngine.seek(postTarget);
        lastJamHardSeekAtMs = Date.now();
      }
      if (latestPb.isPlaying && !cur.isPlaying) {
        void audioEngine.play().catch(() => {});
      }
    });
  };

  jamClient.setCallbacks({
    onStatusChange: (status, error, errorCode) => {
      if (status === "disconnected" || status === "error" || status === "reconnecting") {
        resetJamSyncWatermarks();
      }
      const restoredRepeat =
        status === "disconnected" && savedLocalRepeatBeforeJam !== null
          ? savedLocalRepeatBeforeJam
          : undefined;
      if (status === "disconnected") {
        savedLocalRepeatBeforeJam = null;
      }
      set((prev) => ({
        jamStatus: status,
        jamError: error ?? null,
        jamErrorCode: errorCode ?? null,
        ...(restoredRepeat !== undefined ? { repeat: restoredRepeat } : {}),
        ...(errorCode === "invalid_pin" && prev.jamRoomCode
          ? { jamPendingPinCode: prev.jamRoomCode }
          : {}),
        ...(status === "disconnected"
          ? {
              jamRoomCode: null,
              jamVersion: 0,
              jamRole: null,
              jamLocalPaused: false,
              jamHostGraceUntilMs: null,
              jamMembers: [],
              jamGuestCanControl: false,
              jamSettings: null,
              jamPlayback: null,
              jamQueue: [],
              jamContextQueue: [],
              jamPartyPools: [],
              jamPausedAtQueueEnd: false,
              jamHistoryCount: 0,
              jamVoteSkipIds: [],
              jamClockOffsetMs: 0,
              jamClockRttMs: 0,
              jamDriftMs: 0,
              jamUnavailableTrackId: null,
              jamPendingPinCode: null,
            }
          : {}),
      }));
      if (status === "disconnected") {
        window.setTimeout(() => {
          void get().loadPublicJamRooms();
          void get().loadJamFriends();
        }, 350);
      }
    },
    onClockSync: (stats) => {
      set({
        jamClockOffsetMs: stats.offsetMs,
        jamClockRttMs: stats.rttMs,
      });
    },
    onRoomState: (roomState: JamRoomState, serverClockOffsetMs: number) => {
      const clientId = jamClient.getClientId();
      const myMember = roomState.members.find((m) => m.id === clientId);
      const role: JamMemberRole =
        roomState.hostId === clientId ? "host" : myMember?.role ?? "guest";
      const normalizedQueue = (roomState.queue || []).map((item, idx) =>
        normalizeJamQueueItem(item, idx),
      );
      const settings = roomState.settings ?? null;
      const guestCanControl = settings?.guestCanControl ?? roomState.guestCanControl;
      const roomVersion =
        typeof roomState.version === "number"
          ? roomState.version
          : roomState.playback?.version ?? roomState.playback?.seq ?? 0;
      const prevState = get();
      const prevRole = prevState.jamRole;
      const prevPbTrackId = prevState.jamPlayback?.track?.id ?? "";
      const nextPbTrackId = roomState.playback?.track?.id ?? "";
      const roomRepeatMode: RepeatMode | undefined =
        settings?.repeatMode === "off" ||
        settings?.repeatMode === "all" ||
        settings?.repeatMode === "one"
          ? settings.repeatMode
          : undefined;
      if (savedLocalRepeatBeforeJam === null) {
        savedLocalRepeatBeforeJam = prevState.repeat;
      }

      const becameHost = role === "host" && prevRole !== "host";
      const canControlNow =
        role === "host" ||
        role === "dj" ||
        ((settings?.mode ?? "party") !== "radio" && guestCanControl);

      set((prev) => ({
        jamRoomCode: roomState.roomCode,
        jamVersion: roomVersion,
        jamRole: role,
        ...(canControlNow && prev.jamLocalPaused ? { jamLocalPaused: false } : {}),
        jamHostGraceUntilMs: roomState.hostGraceUntilMs ?? null,
        jamMembers: roomState.members,
        jamGuestCanControl: guestCanControl,
        jamSettings: settings,
        jamPlayback: roomState.playback ?? null,
        jamQueue: normalizedQueue,
        jamContextQueue: Array.isArray(roomState.contextQueue) ? roomState.contextQueue : [],
        jamPartyPools: Array.isArray(roomState.partyPools) ? roomState.partyPools : [],
        jamPausedAtQueueEnd: Boolean(roomState.pausedAtQueueEnd),
        jamHistoryCount: typeof roomState.historyCount === "number" ? roomState.historyCount : 0,
        jamVoteSkipIds: roomState.voteSkipIds ?? [],
        ...(roomRepeatMode !== undefined ? { repeat: roomRepeatMode } : {}),
        jamUnavailableTrackId:
          prevPbTrackId !== nextPbTrackId ? null : prev.jamUnavailableTrackId,
        jamPendingPinCode: null,
        jamError: null,
        jamErrorCode: null,
      }));

      // Clear stale host source if demoted from host; initialize fresh source when promoted to host
      if (prevRole === "host" && role !== "host") {
        jamHostSource = null;
        hostSourceGen += 1;
      } else if (becameHost && !jamHostSource) {
        const ctx = Array.isArray(roomState.contextQueue) ? roomState.contextQueue : [];
        if (ctx.length > 0) {
          jamHostSource = { kind: "finite", tracks: ctx.slice(), cursor: ctx.length };
        } else if (roomState.playback?.track) {
          jamHostSource = {
            kind: "wave",
            stationId: `track:${roomState.playback.track.id}`,
            sessionId: null,
            lastTrackId: roomState.playback.track.id,
          };
        }
      }

      const roomMode = settings?.mode ?? "party";
      // Auto-contribute local context (or My Wave) when entering Party mode
      const partySyncKey = `${roomState.roomCode}:${roomMode}`;
      if (roomMode === "party" && partyPoolSyncedForRoomKey !== partySyncKey) {
        partyPoolSyncedForRoomKey = partySyncKey;
        const curState = get();
        if (curState.jamPartyContribute) {
          void syncLocalPartyPool({ mode: "replace" });
        } else {
          jamClient.sendPartyPoolSync({ enabled: false, tracks: [], mode: "replace" });
        }
      } else if (roomMode !== "party" && partyPoolSyncedForRoomKey) {
        partyPoolSyncedForRoomKey = "";
      }

      const pb = roomState.playback;
      // Host immediately seeds the room with current local track & upcoming context queue
      if (!pb && role === "host" && initialHostStateSentForRoom !== roomState.roomCode) {
        initialHostStateSentForRoom = roomState.roomCode;
        const cur = get();
        const localTrack = buildLocalJamTrack(cur);
        if (localTrack && isStreamableJamTrack(localTrack)) {
          captureHostSourceFromState(cur, undefined, localTrack.id, cur.waveActive);
          const contextQueue =
            roomMode === "round_robin"
              ? []
              : buildUpcomingContextTracks(undefined, cur.queue, localTrack.id);
          jamClient.sendPlayTrack(localTrack, {
            positionSec: Number.isFinite(cur.positionSec) ? cur.positionSec : 0,
            isPlaying: Boolean(cur.isPlaying),
            contextQueue,
          });
        }
        return;
      }

      if (!pb) return;

      const pbVersion = pb.version ?? pb.seq ?? 0;
      if (pbVersion > 0 && pbVersion <= lastAppliedRemoteVersion) return;
      if (pbVersion > 0) lastAppliedRemoteVersion = pbVersion;

      const applyToken = ++jamApplyToken;
      const s = get();

      // Guest has locally paused their own playback: stay paused until they hit Play
      if (s.jamLocalPaused && !canControlNow) {
        audioEngine.setPlaybackRate(1.0);
        audioEngine.pause();
        if (s.isPlaying) set({ isPlaying: false });
        return;
      }

      const targetPos = computeJamTargetPositionSec(pb, Date.now(), serverClockOffsetMs);
      const mustLoadTrack = Boolean(pb.track) && pb.track!.id !== s.currentTrack.id;
      if (mustLoadTrack && pb.track) {
        triggerJamTrackLoad(pb.track, pb, pbVersion, applyToken, targetPos);
        return;
      }

      const liveLocalPos = audioEngine.currentTime();
      const effectiveLocalPos = Number.isFinite(liveLocalPos) ? liveLocalPos : s.positionSec || 0;
      if (
        Math.abs(effectiveLocalPos - targetPos) > 0.5 ||
        (pb.isPlaying && targetPos < 1.5 && !s.isPlaying)
      ) {
        audioEngine.setPlaybackRate(1.0);
        audioEngine.seek(targetPos);
        lastJamHardSeekAtMs = Date.now();
      }
      if (pb.isPlaying) {
        if (!s.isPlaying) {
          void audioEngine.play().catch(() => {});
        }
      } else {
        // Unconditionally pause so async loading / stale local state can never keep playing
        audioEngine.setPlaybackRate(1.0);
        audioEngine.pause();
      }
    },
    onQueueEmptyFallback: (info) => {
      const s = get();
      if (s.jamStatus !== "connected") return;
      const roomMode = info?.mode ?? s.jamSettings?.mode ?? "party";
      if (roomMode === "round_robin") return;
      if (roomMode === "party") {
        if (s.jamPartyContribute) {
          void syncLocalPartyPool({ mode: "append", force: true, autoAdvanceIfPaused: true });
        }
        return;
      }
      if (s.jamRole === "host") {
        void refillHostContextIfNeeded({
          force: true,
          autoAdvanceIfPaused: true,
          lastTrackIdHint: info?.lastTrackId ?? null,
        });
      }
    },
    onPartyPoolLow: () => {
      const s = get();
      if (
        s.jamStatus === "connected" &&
        (s.jamSettings?.mode ?? "party") === "party" &&
        s.jamPartyContribute
      ) {
        void syncLocalPartyPool({ mode: "append", force: true });
      }
    },
  });

  audioEngine.subscribeAudioOutputChanges((device) => {
    get().handleAudioOutputChanged(device);
  });

  // Continuous Spotify Jam Sync Engine loop (drift correction, buffering catch-up, track/pause recovery, prefetch)
  if (typeof window !== "undefined") {
    window.setInterval(() => {
      if (jamRemoteApplyDepth > 0) return;
      const s = get();
      if (s.jamStatus !== "connected") return;
      const pb = s.jamPlayback;
      if (!pb || !pb.track) return;

      const now = Date.now();
      const offsetMs = jamClient.getServerClockOffsetMs();
      const targetPos = computeJamTargetPositionSec(pb, now, offsetMs);
      const rawEnginePos = audioEngine.currentTime();
      const liveLocalPos = Number.isFinite(rawEnginePos) ? rawEnginePos : s.positionSec;

      // Guest local pause: keep audio silent and skip drift/prefetch until they resume
      if (s.jamLocalPaused && !canControlJamPlayback(s)) {
        audioEngine.setPlaybackRate(1.0);
        if (s.isPlaying) audioEngine.pause();
        return;
      }

      // Reconcile pause state unconditionally
      if (!pb.isPlaying) {
        audioEngine.setPlaybackRate(1.0);
        if (s.isPlaying) {
          audioEngine.pause();
        }
      }

      // Heal track mismatch if a room_state track load was missed or interrupted
      if (
        s.currentTrack.id !== pb.track.id &&
        s.jamUnavailableTrackId !== pb.track.id &&
        !s.isBuffering &&
        now - lastJamTrackRecoveryAtMs >= 2000
      ) {
        lastJamTrackRecoveryAtMs = now;
        const pbVersion = pb.version ?? pb.seq ?? 0;
        triggerJamTrackLoad(pb.track, pb, pbVersion, ++jamApplyToken, targetPos);
        return;
      }

      // Heal play-state mismatch when room is playing but local audio is unexpectedly paused
      if (
        pb.isPlaying &&
        !s.isPlaying &&
        !s.isBuffering &&
        s.currentTrack.id === pb.track.id &&
        s.jamUnavailableTrackId !== pb.track.id
      ) {
        if (Math.abs(liveLocalPos - targetPos) > 0.5) {
          audioEngine.setPlaybackRate(1.0);
          audioEngine.seek(targetPos);
          lastJamHardSeekAtMs = now;
        }
        void audioEngine.play().catch(() => {});
      }

      // Buffering catch-up: never pause room while buffering; jump to live position once resumed
      const forceCatchup = wasJamBuffering && !s.isBuffering && pb.isPlaying;
      wasJamBuffering = s.isBuffering;

      // Drift correction (dead zone <=80ms, smooth playbackRate 80..1500ms, hard seek >1500ms)
      if (s.currentTrack.id === pb.track.id && s.jamUnavailableTrackId !== pb.track.id) {
        const decision = evaluateDriftCorrection({
          localPosSec: liveLocalPos,
          targetPosSec: targetPos,
          isPlaying: s.isPlaying && pb.isPlaying,
          isBuffering: s.isBuffering,
          supportsPlaybackRate: audioEngine.supportsPlaybackRate(),
          nowMs: now,
          lastHardSeekAtMs: lastJamHardSeekAtMs,
          currentPlaybackRate: audioEngine.getPlaybackRate(),
          forceCatchup,
        });

        if (decision.action === "rate") {
          audioEngine.setPlaybackRate(decision.playbackRate);
        } else if (decision.action === "seek" && typeof decision.seekToSec === "number") {
          audioEngine.setPlaybackRate(1.0);
          audioEngine.seek(decision.seekToSec);
          lastJamHardSeekAtMs = now;
        }

        const roundedDrift = Math.round(decision.driftMs);
        if (Math.abs(roundedDrift - s.jamDriftMs) >= 15) {
          set({ jamDriftMs: roundedDrift });
        }
      }

      // Proactive context / party-pool auto-refill before tracks run out
      const activeMode = s.jamSettings?.mode ?? "party";
      if (activeMode === "radio" && s.jamRole === "host") {
        void refillHostContextIfNeeded();
      } else if (activeMode === "party" && s.jamPartyContribute) {
        const myId = jamClient.getClientId();
        const myPool = s.jamPartyPools.find((p) => p.clientId === myId);
        if (myPool && myPool.enabled && myPool.count <= 3) {
          void syncLocalPartyPool({ mode: "append" });
        }
      }

      // Prefetch next track (manual queue priority, then context queue) <= 15s before end
      const nextToPrefetch = shouldPrefetchNextJamTrack({
        currentPosSec: liveLocalPos,
        durationSec: pb.track.durationSec || s.currentTrack.durationSec,
        isPlaying: s.isPlaying && pb.isPlaying,
        role: s.jamRole,
        queue: s.jamQueue,
        contextQueue: s.jamContextQueue,
        prefetchedTrackId: lastJamPrefetchedTrackId,
        repeatMode: s.jamSettings?.repeatMode ?? "off",
      });
      if (nextToPrefetch && isTauriRuntime()) {
        lastJamPrefetchedTrackId = nextToPrefetch.id;
        const nextQuality = resolveEffectiveQuality(
          s.qualityMode,
          s.mobileQualityMode,
        );
        void tauriApi.prepareTrackStream(nextToPrefetch.id, nextQuality).catch(() => {});
      }
    }, 500);
  }

  const playSessionTracker = new PlaySessionTracker();

  function recordLocalPlayStat(
    track: GenesisTrackSummary,
    coverUrl: string | null,
    playedSec: number,
    overrideTime?: { dayKey: string; hour: number },
  ) {
    if (!isTauriRuntime() || track.id === "idle" || playedSec < 5) return;
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const dayKey = overrideTime?.dayKey || `${y}-${m}-${d}`;
    const hour =
      overrideTime && Number.isFinite(overrideTime.hour)
        ? overrideTime.hour
        : now.getHours();
    void tauriApi
      .recordPlayStat({
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        coverUrl,
        playedSec: Math.round(playedSec),
        dayKey,
        hour,
      })
      .catch(() => {});
  }

  function collectPersistedSettings(s: AppStore): PersistedSettings {
    return {
      language: s.language,
      accentMode: s.accentMode,
      accentColorSource: s.accentColorSource,
      customAccentRgb: s.customAccentRgb,
      customAccentSourceLabel: s.customAccentSourceLabel,
      fckCensorEnabled: s.fckCensorEnabled,
      timelineWaveMode: s.timelineWaveMode,
      playerBarTimelineStyle: s.playerBarTimelineStyle,
      nowPlayingTimelineStyle: s.nowPlayingTimelineStyle,
      timelineAccentColor: s.timelineAccentColor,
      playerBarStyle: s.playerBarStyle,
      playerFillEdgeEffect: s.playerFillEdgeEffect,
      playerBarInset: s.playerBarInset,
      animationFps: s.animationFps,
      renderQuality: s.renderQuality,
      reducedMotion: s.reducedMotion,
      powerSavingMode: s.powerSavingMode,
      powerSavingOnCellular: s.powerSavingOnCellular,
      powerSavingBatteryThreshold: s.powerSavingBatteryThreshold,
      powerSavingDisableOnCharge: s.powerSavingDisableOnCharge,
      volumeDisplayMode: s.volumeDisplayMode,
      volumeCurve: s.volumeCurve,
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusExitByGesture: s.npFocusExitByGesture,
      npFocusExitByButtonOnly: s.npFocusExitByButtonOnly,
      npFocusMode: s.npFocusMode,
      npStandardCleanLyrics: s.npStandardCleanLyrics,
      npStandardControlsOnCover: s.npStandardControlsOnCover,
      npButtonLayout: s.npButtonLayout,
      npCustomLayout: s.npCustomLayout,
      npCustomPresets: s.npCustomPresets,
      npActivePresetId: s.npActivePresetId,
      npFocusCoverScale: s.npFocusCoverScale,
      npFocusLyricsScale: s.npFocusLyricsScale,
      npModernProgressPos: s.npModernProgressPos,
      npModernLyricsAlign: s.npModernLyricsAlign,
      npModernNoLyricsPosition: s.npModernNoLyricsPosition,
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverDissolveSpeed: s.npCoverDissolveSpeed,
      npCoverDissolveAudioReactive: s.npCoverDissolveAudioReactive,
      npCoverPulseStrength: s.npCoverPulseStrength,
      npCoverTiltEnabled: s.npCoverTiltEnabled,
      npCoverTiltMaxDeg: s.npCoverTiltMaxDeg,
      npCoverTiltSensitivity: s.npCoverTiltSensitivity,
      npCoverTiltSmoothing: s.npCoverTiltSmoothing,
      npCoverTiltGlare: s.npCoverTiltGlare,
      npCoverTiltAutoRecenter: s.npCoverTiltAutoRecenter,
      npCoverTiltInvert: s.npCoverTiltInvert,
      npShowArtistAvatars: s.npShowArtistAvatars,
      hotkeyHudLayout: s.hotkeyHudLayout,
      hotkeyHudEdge: s.hotkeyHudEdge,
      hotkeyHudMonitor: s.hotkeyHudMonitor,
      lastSeenVersion: s.lastSeenVersion,
      previousVersion: s.previousVersion,
      backdropEnabled: s.backdropEnabled,
      backdropStyle: s.backdropStyle,
      backdropScope: s.backdropScope,
      backdropDimOnPause: s.backdropDimOnPause,
      backdropNoise: s.backdropNoise,
      backdropChromeFill: s.backdropChromeFill,
      backdropChromeSize: s.backdropChromeSize,
      backdropChromeEdgeGlow: s.backdropChromeEdgeGlow,
      developerMode: s.developerMode,
      developerConfig: s.developerConfig,
      waveVisualStyle: s.waveVisualStyle,
      waveTitleInvert: s.waveTitleInvert,
      waveTitleInvertMode: s.waveTitleInvertMode,
      waveTitleInvertStrength: s.waveTitleInvertStrength,
      wideLayout: s.wideLayout,
      drawerWidths: s.drawerWidths,
      hideTabLabels: s.hideTabLabels,
      endlessStream: s.endlessStream,
      skipDislikedTracks: s.skipDislikedTracks,
      offlineFallbackEnabled: s.offlineFallbackEnabled,
      smartPauseEnabled: s.smartPauseEnabled,
      smartPauseOnZeroVolume: s.smartPauseOnZeroVolume,
      smartPauseResumeFromZeroVolume: s.smartPauseResumeFromZeroVolume,
      smartPauseRestoreVolumeOnPlay: s.smartPauseRestoreVolumeOnPlay,
      smartPauseRestoreVolumeMode: s.smartPauseRestoreVolumeMode,
      smartPauseResumeOnSeek: s.smartPauseResumeOnSeek,
      smartPausePreZeroVolume: s.smartPausePreZeroVolume,
      sidebarSectionOrder: s.sidebarSectionOrder,
      showQuickAccessDock: s.showQuickAccessDock,
      highlightNewReleases: s.highlightNewReleases,
      useNativeTitlebar: s.useNativeTitlebar,
      titlebarShowPlaybackInfo: s.titlebarShowPlaybackInfo,
      titlebarShowVersion: s.titlebarShowVersion,
      rememberWindowState: s.rememberWindowState,
      lockWindowInFullscreen: s.lockWindowInFullscreen,
      waveHistoryWindow: s.waveHistoryWindow,
      waveNoRepeat: s.waveNoRepeat,
      uiScale: s.uiScale,
      autoDownloadLiked: s.autoDownloadLiked,
      autoDownloadMaxSizeMb: s.autoDownloadMaxSizeMb,
      autoDownloadMaxTracks: s.autoDownloadMaxTracks,
      autoDownloadMaxDurationMin: s.autoDownloadMaxDurationMin,
      autoDownloadStaleDays: s.autoDownloadStaleDays,
      autoDownloadQuality: s.autoDownloadQuality,
      winTaskbarCoverPreview: s.winTaskbarCoverPreview,
      lyricsProviders: s.lyricsProviders,
      preferWordSync: s.preferWordSync,
      simulateWordSync: s.simulateWordSync,
      lyricsOffsetSec: s.lyricsOffsetSec,
      lyricsTranslateEnabled: s.lyricsTranslateEnabled,
      lyricsTranslateProvider: s.lyricsTranslateProvider,
      lyricsTranslateTargetLang: s.lyricsTranslateTargetLang,
      trackLyricsOverrides: s.trackLyricsOverrides,
      nowPlayingLyricsOpen: s.nowPlayingSideMode === "lyrics",
      globalHotkeys: s.globalHotkeys,
      closeToTray: s.closeToTray,
      highPriorityBackground: s.highPriorityBackground,
      discordRpcEnabled: s.discordRpcEnabled,
      discordClientId: s.discordClientId,
      discordShowButton: s.discordShowButton,
      crossfadeSec: s.crossfadeSec,
      audioOutputId: s.audioOutputId,
      startupMode: s.startupMode,
      ynisonStartupMode: s.ynisonStartupMode,
      hiddenYnisonDeviceIds: s.hiddenYnisonDeviceIds,
      qualityMode: s.qualityMode,
      mobileQualityMode: s.mobileQualityMode,
      preferLossless: s.preferLossless,
      volume: s.volume,
      eqEnabled: s.eqEnabled,
      eqBands: s.eqBands,
      deviceAutoProfilesEnabled: s.deviceAutoProfilesEnabled,
      deviceAudioProfiles: s.deviceAudioProfiles,
      carModeAutoEnabled: s.carModeAutoEnabled,
      carModeBluetoothDevices: s.carModeBluetoothDevices,
      jamRelayUrl: s.jamRelayUrl,
      genesisProToken: s.genesisProToken,
      genesisProUser: s.genesisProUser,
    };
  }

  function persistCurrentSettings() {
    saveSettings(collectPersistedSettings(get()));
  }

  function applyTrackAccent(
    track: TrackItem,
    resting: boolean,
    fallbackRgb: string | null = null,
  ): { primaryRgb: string | null; secondaryRgb: string | null } {
    const state = get();
    const rgbTuple = parseHexToRgb(track.accentColor);
    const yandexRgb = rgbTuple
      ? `${rgbTuple[0]}, ${rgbTuple[1]}, ${rgbTuple[2]}`
      : null;

    if (state.accentColorSource === "yandex" && yandexRgb) {
      applyAccentCss(
        state.accentMode,
        yandexRgb,
        resting,
        yandexRgb,
        state.customAccentRgb,
      );
      return { primaryRgb: yandexRgb, secondaryRgb: yandexRgb };
    }

    const initialRgb = yandexRgb ?? fallbackRgb;
    applyAccentCss(
      state.accentMode,
      initialRgb,
      resting,
      initialRgb,
      state.customAccentRgb,
    );

    if (track.coverUrl) {
      void extractCoverPalette(track.coverUrl, get().developerConfig.coverPalette).then((pal) => {
        if (!pal) return;
        const cur = get();
        if (cur.currentTrack.id !== track.id) return;
        if (cur.accentColorSource === "yandex" && parseHexToRgb(track.accentColor)) {
          return;
        }
        const pStr = `${pal.primary[0]}, ${pal.primary[1]}, ${pal.primary[2]}`;
        const sStr = `${pal.secondary[0]}, ${pal.secondary[1]}, ${pal.secondary[2]}`;
        applyAccentCss(
          cur.accentMode,
          pStr,
          !cur.hasPlayedTrack || !cur.isPlaying,
          sStr,
          cur.customAccentRgb,
        );
        set({ activeCoverRgb: pStr, activeSecondaryRgb: sStr });
      });
    }

    return { primaryRgb: initialRgb, secondaryRgb: initialRgb };
  }

  function applySavedSettings(saved: Partial<PersistedSettings>) {
    const prevAccentColorSource = get().accentColorSource;
    const eqBands =
      Array.isArray(saved.eqBands) &&
      saved.eqBands.length === EQ_FREQUENCIES.length
        ? saved.eqBands
        : get().eqBands;
    const nextVol = typeof saved.volume === "number" ? saved.volume : get().volume;
    const nextEqEnabled =
      typeof saved.eqEnabled === "boolean" ? saved.eqEnabled : get().eqEnabled;

    audioEngine.setVolumeCurve(
      saved.volumeCurve !== undefined
        ? normalizeVolumeCurve(saved.volumeCurve)
        : get().volumeCurve,
    );
    audioEngine.setVolume(nextVol);
    audioEngine.setEqAll(eqBands);
    audioEngine.setEqEnabled(nextEqEnabled);
    if (typeof saved.crossfadeSec === "number") {
      audioEngine.setCrossfadeSec(saved.crossfadeSec);
    }
    if (typeof saved.audioOutputId === "string" && saved.audioOutputId) {
      void audioEngine.setOutputDevice(saved.audioOutputId);
    }
    if (typeof saved.closeToTray === "boolean") {
      void tauriApi.setTrayBehavior(saved.closeToTray).catch(() => {});
    }
    if (typeof saved.highPriorityBackground === "boolean" && !isMobilePlatform()) {
      void tauriApi
        .setHighPriorityBackground(saved.highPriorityBackground)
        .catch(() => {});
    }
    if (typeof saved.language === "string" && saved.language.trim()) {
      const langPref = saved.language.trim();
      void changeAppLanguage(langPref).then((effective) => {
        if (isTauriRuntime() && !isMobilePlatform()) {
          void tauriApi
            .setAppLanguage(effective, buildSystemLabels())
            .catch(() => {});
        }
      });
    }

    set((cur) => ({
      language:
        typeof saved.language === "string" && saved.language.trim()
          ? saved.language.trim()
          : cur.language,
      accentMode: saved.accentMode ?? cur.accentMode,
      accentColorSource:
        saved.accentColorSource !== undefined
          ? normalizeAccentColorSource(saved.accentColorSource)
          : cur.accentColorSource,
      customAccentRgb:
        typeof saved.customAccentRgb === "string" && saved.customAccentRgb
          ? saved.customAccentRgb
          : cur.customAccentRgb,
      customAccentSourceLabel:
        saved.customAccentSourceLabel !== undefined
          ? saved.customAccentSourceLabel
          : cur.customAccentSourceLabel,
      fckCensorEnabled:
        typeof saved.fckCensorEnabled === "boolean"
          ? saved.fckCensorEnabled
          : cur.fckCensorEnabled,
      timelineWaveMode: saved.timelineWaveMode ?? cur.timelineWaveMode,
      playerBarTimelineStyle:
        saved.playerBarTimelineStyle ??
        (saved.timelineWaveMode === "everywhere"
          ? "wave"
          : saved.timelineWaveMode === "now_playing" ||
              saved.timelineWaveMode === "off"
            ? "line"
            : cur.playerBarTimelineStyle),
      nowPlayingTimelineStyle:
        saved.nowPlayingTimelineStyle ??
        (saved.timelineWaveMode === "off"
          ? "line"
          : saved.timelineWaveMode === "everywhere" ||
              saved.timelineWaveMode === "now_playing"
            ? "wave"
            : cur.nowPlayingTimelineStyle),
      timelineAccentColor:
        typeof saved.timelineAccentColor === "boolean"
          ? saved.timelineAccentColor
          : cur.timelineAccentColor,
      playerBarStyle: saved.playerBarStyle ?? cur.playerBarStyle,
      playerFillEdgeEffect:
        saved.playerFillEdgeEffect !== undefined
          ? normalizePlayerFillEdgeEffect(saved.playerFillEdgeEffect)
          : cur.playerFillEdgeEffect,
      playerBarInset:
        typeof saved.playerBarInset === "boolean"
          ? saved.playerBarInset
          : cur.playerBarInset,
      animationFps:
        saved.animationFps !== undefined
          ? normalizeAnimationFps(saved.animationFps)
          : cur.animationFps,
      renderQuality:
        saved.renderQuality !== undefined
          ? normalizeRenderQuality(saved.renderQuality)
          : cur.renderQuality,
      reducedMotion:
        typeof saved.reducedMotion === "boolean"
          ? saved.reducedMotion
          : cur.reducedMotion,
      powerSavingMode:
        saved.powerSavingMode !== undefined
          ? normalizePowerSavingMode(saved.powerSavingMode)
          : cur.powerSavingMode,
      powerSavingOnCellular:
        typeof saved.powerSavingOnCellular === "boolean"
          ? saved.powerSavingOnCellular
          : cur.powerSavingOnCellular,
      powerSavingBatteryThreshold:
        saved.powerSavingBatteryThreshold !== undefined
          ? normalizePowerSavingBatteryThreshold(saved.powerSavingBatteryThreshold)
          : cur.powerSavingBatteryThreshold,
      powerSavingDisableOnCharge:
        typeof saved.powerSavingDisableOnCharge === "boolean"
          ? saved.powerSavingDisableOnCharge
          : cur.powerSavingDisableOnCharge,
      ...(() => {
        const nextMode =
          saved.powerSavingMode !== undefined
            ? normalizePowerSavingMode(saved.powerSavingMode)
            : cur.powerSavingMode;
        const nextCellular =
          typeof saved.powerSavingOnCellular === "boolean"
            ? saved.powerSavingOnCellular
            : cur.powerSavingOnCellular;
        const nextThreshold =
          saved.powerSavingBatteryThreshold !== undefined
            ? normalizePowerSavingBatteryThreshold(saved.powerSavingBatteryThreshold)
            : cur.powerSavingBatteryThreshold;
        const nextDisableOnCharge =
          typeof saved.powerSavingDisableOnCharge === "boolean"
            ? saved.powerSavingDisableOnCharge
            : cur.powerSavingDisableOnCharge;
        const eff = computeEffectivePowerSaving(
          {
            mode: nextMode,
            onCellular: nextCellular,
            batteryThreshold: nextThreshold,
            disableOnCharge: nextDisableOnCharge,
          },
          cur.powerDeviceState,
        );
        return {
          effectivePowerSaving: eff.active,
          effectivePowerSavingReason: eff.reason,
        };
      })(),
      volumeDisplayMode:
        saved.volumeDisplayMode !== undefined
          ? normalizeVolumeDisplayMode(saved.volumeDisplayMode)
          : cur.volumeDisplayMode,
      volumeCurve:
        saved.volumeCurve !== undefined
          ? normalizeVolumeCurve(saved.volumeCurve)
          : cur.volumeCurve,
      npFocusDelaySec:
        saved.npFocusDelaySec !== undefined
          ? normalizeNpFocusDelay(saved.npFocusDelaySec)
          : cur.npFocusDelaySec,
      npFocusExitByButtonOnly:
        typeof saved.npFocusExitByButtonOnly === "boolean"
          ? saved.npFocusExitByButtonOnly
          : cur.npFocusExitByButtonOnly,
      npFocusExitByGesture:
        saved.npFocusExitByButtonOnly === true
          ? false
          : typeof saved.npFocusExitByGesture === "boolean"
            ? saved.npFocusExitByGesture
            : cur.npFocusExitByGesture,
      npFocusMode:
        saved.npFocusMode !== undefined
          ? normalizeNpFocusMode(saved.npFocusMode)
          : cur.npFocusMode,
      npStandardCleanLyrics:
        typeof saved.npStandardCleanLyrics === "boolean"
          ? saved.npStandardCleanLyrics
          : (saved.npFocusMode as string | undefined) === "clean_lyrics"
            ? true
            : cur.npStandardCleanLyrics,
      npStandardControlsOnCover:
        typeof saved.npStandardControlsOnCover === "boolean"
          ? saved.npStandardControlsOnCover
          : cur.npStandardControlsOnCover,
      npButtonLayout:
        saved.npButtonLayout !== undefined
          ? normalizeNpButtonLayout(saved.npButtonLayout)
          : cur.npButtonLayout,
      npCustomLayout:
        saved.npCustomLayout !== undefined
          ? normalizeNpCustomLayout(saved.npCustomLayout)
          : cur.npCustomLayout,
      npCustomPresets:
        saved.npCustomPresets !== undefined
          ? normalizeNpCustomPresets(saved.npCustomPresets)
          : cur.npCustomPresets,
      npActivePresetId:
        saved.npActivePresetId !== undefined
          ? typeof saved.npActivePresetId === "string"
            ? saved.npActivePresetId
            : null
          : cur.npActivePresetId,
      npFocusCoverScale:
        saved.npFocusCoverScale !== undefined
          ? clampRange(saved.npFocusCoverScale, 1, 1.35, 1.15)
          : cur.npFocusCoverScale,
      npFocusLyricsScale:
        saved.npFocusLyricsScale !== undefined
          ? clampRange(saved.npFocusLyricsScale, 1, 1.6, 1.25)
          : cur.npFocusLyricsScale,
      npModernProgressPos:
        saved.npModernProgressPos !== undefined
          ? normalizeNpModernProgressPos(saved.npModernProgressPos)
          : cur.npModernProgressPos,
      npModernLyricsAlign:
        saved.npModernLyricsAlign !== undefined
          ? normalizeNpLyricsAlign(saved.npModernLyricsAlign)
          : cur.npModernLyricsAlign,
      npModernNoLyricsPosition:
        saved.npModernNoLyricsPosition !== undefined
          ? normalizeNpModernNoLyricsPos(saved.npModernNoLyricsPosition)
          : cur.npModernNoLyricsPosition,
      npCoverEffect:
        saved.npCoverEffect !== undefined
          ? normalizeNpCoverEffect(saved.npCoverEffect)
          : cur.npCoverEffect,
      npCoverDissolveStrength:
        saved.npCoverDissolveStrength !== undefined
          ? clampRange(saved.npCoverDissolveStrength, 0.2, 1, 0.65)
          : cur.npCoverDissolveStrength,
      npCoverDissolveSpeed:
        saved.npCoverDissolveSpeed !== undefined
          ? clampRange(saved.npCoverDissolveSpeed, 0.2, 3, 1)
          : cur.npCoverDissolveSpeed,
      npCoverDissolveAudioReactive:
        typeof saved.npCoverDissolveAudioReactive === "boolean"
          ? saved.npCoverDissolveAudioReactive
          : cur.npCoverDissolveAudioReactive,
      npCoverPulseStrength:
        saved.npCoverPulseStrength !== undefined
          ? clampRange(saved.npCoverPulseStrength, 0.3, 1, 0.7)
          : cur.npCoverPulseStrength,
      npCoverTiltEnabled:
        typeof saved.npCoverTiltEnabled === "boolean"
          ? saved.npCoverTiltEnabled
          : cur.npCoverTiltEnabled,
      npCoverTiltMaxDeg:
        saved.npCoverTiltMaxDeg !== undefined
          ? clampRange(saved.npCoverTiltMaxDeg, 5, 30, 14)
          : cur.npCoverTiltMaxDeg,
      npCoverTiltSensitivity:
        saved.npCoverTiltSensitivity !== undefined
          ? clampRange(saved.npCoverTiltSensitivity, 0.4, 2.0, 1.0)
          : cur.npCoverTiltSensitivity,
      npCoverTiltSmoothing:
        saved.npCoverTiltSmoothing !== undefined
          ? clampRange(saved.npCoverTiltSmoothing, 0.05, 0.35, 0.14)
          : cur.npCoverTiltSmoothing,
      npCoverTiltGlare:
        typeof saved.npCoverTiltGlare === "boolean"
          ? saved.npCoverTiltGlare
          : cur.npCoverTiltGlare,
      npCoverTiltAutoRecenter:
        typeof saved.npCoverTiltAutoRecenter === "boolean"
          ? saved.npCoverTiltAutoRecenter
          : cur.npCoverTiltAutoRecenter,
      npCoverTiltInvert:
        typeof saved.npCoverTiltInvert === "boolean"
          ? saved.npCoverTiltInvert
          : cur.npCoverTiltInvert,
      npShowArtistAvatars:
        typeof saved.npShowArtistAvatars === "boolean"
          ? saved.npShowArtistAvatars
          : cur.npShowArtistAvatars,
      hotkeyHudLayout:
        saved.hotkeyHudLayout !== undefined
          ? normalizeHotkeyHudLayout(saved.hotkeyHudLayout)
          : cur.hotkeyHudLayout,
      hotkeyHudEdge:
        saved.hotkeyHudEdge !== undefined
          ? normalizeHotkeyHudEdge(saved.hotkeyHudEdge)
          : cur.hotkeyHudEdge,
      hotkeyHudMonitor:
        typeof saved.hotkeyHudMonitor === "string" && saved.hotkeyHudMonitor.trim()
          ? saved.hotkeyHudMonitor.trim()
          : cur.hotkeyHudMonitor,
      lastSeenVersion:
        typeof saved.lastSeenVersion === "string" && saved.lastSeenVersion.trim()
          ? saved.lastSeenVersion.trim()
          : cur.lastSeenVersion,
      previousVersion:
        typeof saved.previousVersion === "string" && saved.previousVersion.trim()
          ? saved.previousVersion.trim()
          : cur.previousVersion,
      backdropEnabled:
        typeof saved.backdropEnabled === "boolean"
          ? saved.backdropEnabled
          : cur.backdropEnabled,
      backdropStyle: saved.backdropStyle ?? cur.backdropStyle,
      backdropScope: saved.backdropScope ?? cur.backdropScope,
      backdropDimOnPause:
        typeof saved.backdropDimOnPause === "boolean"
          ? saved.backdropDimOnPause
          : cur.backdropDimOnPause,
      backdropNoise:
        typeof saved.backdropNoise === "boolean"
          ? saved.backdropNoise
          : cur.backdropNoise,
      backdropChromeFill:
        typeof saved.backdropChromeFill === "number" &&
        Number.isFinite(saved.backdropChromeFill)
          ? Math.max(0, Math.min(1, saved.backdropChromeFill))
          : cur.backdropChromeFill,
      backdropChromeSize:
        typeof saved.backdropChromeSize === "number" &&
        Number.isFinite(saved.backdropChromeSize)
          ? Math.max(0, Math.min(1, saved.backdropChromeSize))
          : cur.backdropChromeSize,
      backdropChromeEdgeGlow:
        typeof saved.backdropChromeEdgeGlow === "number" &&
        Number.isFinite(saved.backdropChromeEdgeGlow)
          ? Math.max(0, Math.min(1, saved.backdropChromeEdgeGlow))
          : cur.backdropChromeEdgeGlow,
      developerMode:
        typeof saved.developerMode === "boolean"
          ? saved.developerMode
          : cur.developerMode,
      developerConfig: saved.developerConfig
        ? normalizeDeveloperConfig(saved.developerConfig)
        : cur.developerConfig,
      waveVisualStyle: saved.waveVisualStyle ?? cur.waveVisualStyle,
      waveTitleInvert:
        typeof saved.waveTitleInvert === "boolean"
          ? saved.waveTitleInvert
          : cur.waveTitleInvert,
      waveTitleInvertMode:
        saved.waveTitleInvertMode !== undefined
          ? normalizeWaveTitleInvertMode(saved.waveTitleInvertMode)
          : cur.waveTitleInvertMode,
      waveTitleInvertStrength:
        saved.waveTitleInvertStrength !== undefined
          ? clampWaveTitleInvertStrength(saved.waveTitleInvertStrength)
          : cur.waveTitleInvertStrength,
      wideLayout:
        typeof saved.wideLayout === "boolean" ? saved.wideLayout : cur.wideLayout,
      drawerWidths:
        saved.drawerWidths !== undefined
          ? normalizeDrawerWidths(saved.drawerWidths)
          : cur.drawerWidths,
      hideTabLabels:
        typeof saved.hideTabLabels === "boolean"
          ? saved.hideTabLabels
          : cur.hideTabLabels,
      skipDislikedTracks:
        typeof saved.skipDislikedTracks === "boolean"
          ? saved.skipDislikedTracks
          : cur.skipDislikedTracks,
      offlineFallbackEnabled:
        typeof saved.offlineFallbackEnabled === "boolean"
          ? saved.offlineFallbackEnabled
          : cur.offlineFallbackEnabled,
      smartPauseEnabled:
        typeof saved.smartPauseEnabled === "boolean"
          ? saved.smartPauseEnabled
          : cur.smartPauseEnabled,
      smartPauseOnZeroVolume:
        typeof saved.smartPauseOnZeroVolume === "boolean"
          ? saved.smartPauseOnZeroVolume
          : cur.smartPauseOnZeroVolume,
      smartPauseResumeFromZeroVolume:
        typeof saved.smartPauseResumeFromZeroVolume === "boolean"
          ? saved.smartPauseResumeFromZeroVolume
          : cur.smartPauseResumeFromZeroVolume,
      smartPauseRestoreVolumeOnPlay:
        typeof saved.smartPauseRestoreVolumeOnPlay === "boolean"
          ? saved.smartPauseRestoreVolumeOnPlay
          : cur.smartPauseRestoreVolumeOnPlay,
      smartPauseRestoreVolumeMode:
        saved.smartPauseRestoreVolumeMode !== undefined
          ? normalizeSmartPauseRestoreVolumeMode(saved.smartPauseRestoreVolumeMode)
          : cur.smartPauseRestoreVolumeMode,
      smartPauseResumeOnSeek:
        typeof saved.smartPauseResumeOnSeek === "boolean"
          ? saved.smartPauseResumeOnSeek
          : cur.smartPauseResumeOnSeek,
      smartPausePreZeroVolume:
        saved.smartPausePreZeroVolume !== undefined
          ? clampPreZeroVolume(saved.smartPausePreZeroVolume)
          : cur.smartPausePreZeroVolume,
      sidebarSectionOrder:
        saved.sidebarSectionOrder !== undefined
          ? normalizeSidebarSectionOrder(saved.sidebarSectionOrder)
          : cur.sidebarSectionOrder,
      showQuickAccessDock:
        typeof saved.showQuickAccessDock === "boolean"
          ? saved.showQuickAccessDock
          : cur.showQuickAccessDock,
      highlightNewReleases:
        typeof saved.highlightNewReleases === "boolean"
          ? saved.highlightNewReleases
          : cur.highlightNewReleases,
      useNativeTitlebar:
        typeof saved.useNativeTitlebar === "boolean"
          ? saved.useNativeTitlebar
          : cur.useNativeTitlebar,
      titlebarShowPlaybackInfo:
        typeof saved.titlebarShowPlaybackInfo === "boolean"
          ? saved.titlebarShowPlaybackInfo
          : cur.titlebarShowPlaybackInfo,
      titlebarShowVersion:
        typeof saved.titlebarShowVersion === "boolean"
          ? saved.titlebarShowVersion
          : cur.titlebarShowVersion,
      rememberWindowState:
        typeof saved.rememberWindowState === "boolean"
          ? saved.rememberWindowState
          : cur.rememberWindowState,
      lockWindowInFullscreen:
        typeof saved.lockWindowInFullscreen === "boolean"
          ? saved.lockWindowInFullscreen
          : cur.lockWindowInFullscreen,
      endlessStream:
        typeof saved.endlessStream === "boolean"
          ? saved.endlessStream
          : cur.endlessStream,
      waveHistoryWindow:
        saved.waveHistoryWindow !== undefined
          ? clampWaveHistoryWindow(saved.waveHistoryWindow)
          : cur.waveHistoryWindow,
      waveNoRepeat:
        typeof saved.waveNoRepeat === "boolean"
          ? saved.waveNoRepeat
          : cur.waveNoRepeat,
      uiScale: saved.uiScale ? mergeUiScale(saved.uiScale) : cur.uiScale,
      autoDownloadLiked:
        typeof saved.autoDownloadLiked === "boolean"
          ? saved.autoDownloadLiked
          : cur.autoDownloadLiked,
      autoDownloadMaxSizeMb:
        typeof saved.autoDownloadMaxSizeMb === "number" &&
        Number.isFinite(saved.autoDownloadMaxSizeMb) &&
        saved.autoDownloadMaxSizeMb >= 0
          ? Math.round(saved.autoDownloadMaxSizeMb)
          : cur.autoDownloadMaxSizeMb,
      autoDownloadMaxTracks:
        typeof saved.autoDownloadMaxTracks === "number" &&
        Number.isFinite(saved.autoDownloadMaxTracks) &&
        saved.autoDownloadMaxTracks >= 0
          ? Math.round(saved.autoDownloadMaxTracks)
          : cur.autoDownloadMaxTracks,
      autoDownloadMaxDurationMin:
        typeof saved.autoDownloadMaxDurationMin === "number" &&
        Number.isFinite(saved.autoDownloadMaxDurationMin) &&
        saved.autoDownloadMaxDurationMin >= 0
          ? Math.round(saved.autoDownloadMaxDurationMin)
          : cur.autoDownloadMaxDurationMin,
      autoDownloadStaleDays:
        typeof saved.autoDownloadStaleDays === "number" &&
        Number.isFinite(saved.autoDownloadStaleDays) &&
        saved.autoDownloadStaleDays >= 0
          ? Math.round(saved.autoDownloadStaleDays)
          : cur.autoDownloadStaleDays,
      autoDownloadQuality:
        saved.autoDownloadQuality !== undefined
          ? normalizeAutoDownloadQuality(saved.autoDownloadQuality)
          : cur.autoDownloadQuality,
      winTaskbarCoverPreview:
        typeof saved.winTaskbarCoverPreview === "boolean"
          ? saved.winTaskbarCoverPreview
          : cur.winTaskbarCoverPreview,
      lyricsProviders:
        Array.isArray(saved.lyricsProviders) &&
        saved.lyricsProviders.length > 0
          ? normalizeLyricsProviders(saved.lyricsProviders)
          : normalizeLyricsProviders(cur.lyricsProviders),
      preferWordSync:
        typeof saved.preferWordSync === "boolean"
          ? saved.preferWordSync
          : cur.preferWordSync,
      simulateWordSync:
        typeof saved.simulateWordSync === "boolean"
          ? saved.simulateWordSync
          : cur.simulateWordSync,
      lyricsOffsetSec:
        typeof saved.lyricsOffsetSec === "number"
          ? roundLyricsOffset(saved.lyricsOffsetSec)
          : cur.lyricsOffsetSec,
      lyricsTranslateEnabled:
        typeof saved.lyricsTranslateEnabled === "boolean"
          ? saved.lyricsTranslateEnabled
          : cur.lyricsTranslateEnabled,
      lyricsTranslateProvider:
        typeof saved.lyricsTranslateProvider === "string"
          ? normalizeTranslateProvider(saved.lyricsTranslateProvider)
          : cur.lyricsTranslateProvider,
      lyricsTranslateTargetLang:
        typeof saved.lyricsTranslateTargetLang === "string"
          ? normalizeTranslateTargetLang(saved.lyricsTranslateTargetLang)
          : cur.lyricsTranslateTargetLang,
      trackLyricsOverrides:
        saved.trackLyricsOverrides !== undefined
          ? sanitizeTrackLyricsOverrides(saved.trackLyricsOverrides)
          : cur.trackLyricsOverrides,
      nowPlayingSideMode:
        typeof saved.nowPlayingLyricsOpen === "boolean"
          ? saved.nowPlayingLyricsOpen
            ? "lyrics"
            : "none"
          : cur.nowPlayingSideMode,
      globalHotkeys: Array.isArray(saved.globalHotkeys)
        ? saved.globalHotkeys
        : cur.globalHotkeys,
      closeToTray:
        typeof saved.closeToTray === "boolean"
          ? saved.closeToTray
          : cur.closeToTray,
      highPriorityBackground:
        typeof saved.highPriorityBackground === "boolean"
          ? saved.highPriorityBackground
          : cur.highPriorityBackground,
      discordRpcEnabled:
        typeof saved.discordRpcEnabled === "boolean"
          ? saved.discordRpcEnabled
          : cur.discordRpcEnabled,
      discordClientId:
        typeof saved.discordClientId === "string"
          ? saved.discordClientId
          : cur.discordClientId,
      discordShowButton:
        typeof saved.discordShowButton === "boolean"
          ? saved.discordShowButton
          : cur.discordShowButton,
      crossfadeSec:
        typeof saved.crossfadeSec === "number"
          ? saved.crossfadeSec
          : cur.crossfadeSec,
      audioOutputId:
        typeof saved.audioOutputId === "string"
          ? saved.audioOutputId
          : cur.audioOutputId,
      startupMode: saved.startupMode ?? cur.startupMode,
      ynisonStartupMode:
        saved.ynisonStartupMode !== undefined
          ? normalizeYnisonStartupMode(saved.ynisonStartupMode)
          : cur.ynisonStartupMode,
      hiddenYnisonDeviceIds:
        saved.hiddenYnisonDeviceIds !== undefined
          ? normalizeHiddenDeviceIds(saved.hiddenYnisonDeviceIds)
          : cur.hiddenYnisonDeviceIds,
      qualityMode:
        saved.qualityMode === "low" ||
        saved.qualityMode === "high" ||
        saved.qualityMode === "lossless"
          ? saved.qualityMode
          : saved.qualityMode === "auto"
            ? "lossless"
            : typeof saved.preferLossless === "boolean"
              ? saved.preferLossless
                ? "lossless"
                : "high"
              : cur.qualityMode,
      mobileQualityMode:
        saved.mobileQualityMode !== undefined
          ? normalizeAudioQuality(saved.mobileQualityMode, cur.mobileQualityMode)
          : cur.mobileQualityMode,
      preferLossless:
        typeof saved.preferLossless === "boolean"
          ? saved.preferLossless
          : cur.preferLossless,
      volume: nextVol,
      eqEnabled: nextEqEnabled,
      eqBands,
    }));

    const nextUiScale = saved.uiScale
      ? mergeUiScale(saved.uiScale)
      : get().uiScale;
    applyUiScaleCss(nextUiScale);
    const curAfter = get();
    if (
      curAfter.currentTrackRaw &&
      curAfter.accentColorSource !== prevAccentColorSource
    ) {
      const { primaryRgb, secondaryRgb } = applyTrackAccent(
        curAfter.currentTrackRaw,
        !curAfter.hasPlayedTrack || !curAfter.isPlaying,
        curAfter.activeCoverRgb,
      );
      set({ activeCoverRgb: primaryRgb, activeSecondaryRgb: secondaryRgb });
    } else {
      applyAccentCss(
        curAfter.accentMode,
        curAfter.activeCoverRgb,
        !curAfter.hasPlayedTrack || !curAfter.isPlaying,
        curAfter.activeSecondaryRgb,
        curAfter.customAccentRgb,
      );
    }
    void tauriApi.setFckCensorEnabled(curAfter.fckCensorEnabled).catch(() => {});
  }

  async function ensureWaveBuffer(force = false): Promise<void> {
    if (waveFetchPromise) {
      await waveFetchPromise;
      const afterWait = get();
      if (
        !force ||
        countRemainingPlayableTracks(
          afterWait.queue,
          afterWait.queueIndex,
          resolveSkipDislikedSet(afterWait.skipDislikedTracks, afterWait.dislikedIds),
        ) > 0
      ) {
        return;
      }
    }

    const state = get();
    if (!state.waveActive || !isTauriRuntime() || !state.account) {
      return;
    }
    const remainingPlayable = countRemainingPlayableTracks(
      state.queue,
      state.queueIndex,
      resolveSkipDislikedSet(state.skipDislikedTracks, state.dislikedIds),
    );
    if (!force && remainingPlayable > 5) return;

    const run = (async () => {
      set({ waveFetching: true });
      try {
        const cur = get();
        if (!cur.waveActive || !cur.account) return;
        const lastId = findLastNonLocalTrackId(cur.queue);
        const queueRefs = buildRotorQueueRefs(cur.queue, 18);
        const activeDislikedIds = resolveSkipDislikedSet(
          cur.skipDislikedTracks,
          cur.dislikedIds,
        );
        const {
          excludeIds,
          excludeKeys,
          upcomingIds,
          upcomingKeys,
          recentOrderIds,
          recentOrderKeys,
        } = buildWaveExcludeSets({
          stationId: cur.waveStationId,
          queue: cur.queue,
          queueIndex: cur.queueIndex,
          currentTrackId: cur.currentTrackRaw?.id ?? null,
          currentTrackKey: cur.currentTrackRaw
            ? normalizeTrackKey(cur.currentTrackRaw)
            : null,
          playHistory: cur.playHistory,
          persistedWaveHistory,
          dislikedIds: activeDislikedIds,
          sourceTrackIds: waveSourceTrackIds,
          playedInWaveIds: wavePlayedIds,
          playedInWaveKeys: wavePlayedKeys,
          waveHistoryWindow: cur.waveHistoryWindow,
          waveNoRepeat: cur.waveNoRepeat,
        });

        const tailTrack = cur.queue[cur.queue.length - 1] ?? cur.currentTrackRaw;
        const lastArtistKey = tailTrack ? tailTrack.artist : null;

        const res = await fetchWaveBatchWithFallback({
          fetchPage: (station, seed, refs, sessId) =>
            tauriApi.getWaveTracks(station, seed, {
              sessionId: sessId,
              queueIds: refs,
              settings: cur.waveSettings,
              createSession: false,
            }),
          recreateSession: (station) =>
            tauriApi.getWaveTracks(station, null, {
              settings: cur.waveSettings,
              createSession: true,
            }),
          stationId: cur.waveStationId,
          sessionId: cur.waveSessionId,
          initialSeedId: lastId,
          initialQueueRefs: queueRefs,
          excludeIds,
          excludeKeys,
          dislikedIds: activeDislikedIds,
          currentTrackId: cur.currentTrackRaw?.id ?? null,
          upcomingIds,
          upcomingKeys,
          recentOrderIds,
          recentOrderKeys,
          lastArtistKey,
          maxPages: 4,
          allowMyWaveFallback: true,
        });

        if (res.tracks.length > 0) {
          for (const [tid, bid] of Object.entries(res.trackBatchIds)) {
            waveTrackBatchIds.set(tid, bid);
          }
          set((s) => {
            const existingUpcoming = new Set(
              s.queue
                .slice(Math.max(0, s.queueIndex + 1))
                .map((t) => t.id),
            );
            const existingUpcomingKeys = new Set(
              s.queue
                .slice(Math.max(0, s.queueIndex + 1))
                .map((t) => normalizeTrackKey(t)),
            );
            const deduped = res.tracks.filter(
              (t) =>
                !existingUpcoming.has(t.id) &&
                !existingUpcomingKeys.has(normalizeTrackKey(t)) &&
                (!s.skipDislikedTracks || !isDislikedId(s.dislikedIds, t.id)),
            );
            const toAppend = deduped.length > 0 ? deduped : res.tracks;
            const nextQueue = [...s.queue, ...toAppend];
            // Prune batchId map to tracks still in queue or currently playing
            const keepIds = new Set(nextQueue.map((t) => t.id));
            if (s.currentTrackRaw?.id) keepIds.add(s.currentTrackRaw.id);
            for (const tid of waveTrackBatchIds.keys()) {
              if (!keepIds.has(tid)) waveTrackBatchIds.delete(tid);
            }
            const nextStationId = res.stationId || s.waveStationId;
            const switchedToMyWave =
              nextStationId === "user:onyourwave" &&
              s.waveStationId !== "user:onyourwave";
            return {
              queue: nextQueue,
              waveBatchId: res.batchId ?? s.waveBatchId,
              waveSessionId: res.radioSessionId ?? s.waveSessionId,
              waveStationId: nextStationId,
              waveStationLabel: switchedToMyWave ? null : s.waveStationLabel,
              waveNotice: res.exhausted
                ? i18n.t("store.svezhie_treki_po_tekushchim_filtram")
                : null,
            };
          });
          if (res.exhausted) {
            if (waveNoticeTimer !== null) window.clearTimeout(waveNoticeTimer);
            waveNoticeTimer = window.setTimeout(() => {
              waveNoticeTimer = null;
              set({ waveNotice: null });
            }, 6000);
          }
        }
      } catch (err) {
        console.error("Failed to fetch next wave batch:", err);
      } finally {
        set({ waveFetching: false });
      }
    })();

    waveFetchPromise = run;
    try {
      await run;
    } finally {
      if (waveFetchPromise === run) {
        waveFetchPromise = null;
      }
    }
  }

  function clearOfflineStartTimer() {
    if (offlineStartTimer !== null) {
      window.clearTimeout(offlineStartTimer);
      offlineStartTimer = null;
    }
  }

  function resetOfflineFallback() {
    clearOfflineStartTimer();
    offlineFallbackState = { ...DEFAULT_OFFLINE_FALLBACK_STATE };
    if (get().offlineFallbackActive) {
      set({ offlineFallbackActive: false });
    }
  }

  function markPlaybackStarted() {
    playbackStartedSeq = playTrackSeq;
    clearOfflineStartTimer();
    if (
      offlineFallbackState.phase === "probing_next" ||
      offlineFallbackState.phase === "retrying_original"
    ) {
      const wasRetrying = offlineFallbackState.phase === "retrying_original";
      const hadHud = offlineFallbackState.hudShown;
      offlineFallbackState = { ...DEFAULT_OFFLINE_FALLBACK_STATE };
      const cur = get();
      if (cur.offlineFallbackActive) {
        set({ offlineFallbackActive: false });
      }
      if (wasRetrying && hadHud) {
        cur.triggerHotkeyHud(
          {
            kind: "play",
            title: i18n.t("store.soedinenie_vosstanovleno"),
            subtitle: i18n.t("store.vernulis_k_ocheredi"),
            coverUrl: cur.currentCoverUrl,
          },
          "app",
        );
      }
    }
  }

  async function enterOfflineFallback() {
    const s = get();
    const nonDisliked = s.skipDislikedTracks
      ? s.offlineTracks.filter((t) => !isDislikedId(s.dislikedIds, t.id))
      : s.offlineTracks;
    const pool = nonDisliked.length > 0 ? nonDisliked : s.offlineTracks;
    if (pool.length === 0) {
      clearOfflineStartTimer();
      offlineFallbackState = { ...DEFAULT_OFFLINE_FALLBACK_STATE };
      set({
        offlineFallbackActive: false,
        isBuffering: false,
        isPlaying: false,
        playbackError: i18n.t("store.net_podklyucheniya_i_net_skachannykh"),
      });
      return;
    }
    const filtered =
      pool.length > 1 && offlineFallbackState.lastOfflineTrackId
        ? pool.filter((t) => t.id !== offlineFallbackState.lastOfflineTrackId)
        : pool;
    const pickFrom = filtered.length > 0 ? filtered : pool;
    const chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    const firstTime = !offlineFallbackState.hudShown;
    offlineFallbackState.phase = "playing_offline";
    offlineFallbackState.lastOfflineTrackId = chosen.id;
    offlineFallbackState.hudShown = true;
    set({ offlineFallbackActive: true, playbackError: null });
    if (firstTime) {
      s.triggerHotkeyHud(
        {
          kind: "track_next",
          title: i18n.t("store.oflayn_rezhim"),
          subtitle: i18n.t("store.vernyomsya_k_ocheredi_posle_treka"),
          coverUrl: chosen.coverUrl,
        },
        "app",
      );
    }
    await s.playTrack(chosen, undefined, {
      fromWave: s.waveActive,
      _fallbackRole: "offline_track",
    });
  }

  async function handleTrackStartFailure(seq: number) {
    if (seq !== playTrackSeq || seq === offlineHandledSeq) return;
    const s = get();
    if (
      !s.offlineFallbackEnabled ||
      !isTauriRuntime() ||
      isRemoteControlActive(s)
    ) {
      return;
    }
    offlineHandledSeq = seq;
    clearOfflineStartTimer();

    const skipSet = resolveSkipDislikedSet(s.skipDislikedTracks, s.dislikedIds);
    const findNextIdx = (afterIdx: number, excludeIdx = -1): number => {
      let found = findNextPlayableQueueIndex(s.queue, afterIdx, skipSet);
      if (
        found === -1 &&
        !s.waveActive &&
        s.repeat === "all" &&
        s.queue.length > 1
      ) {
        const wrapped = findNextPlayableQueueIndex(s.queue, -1, skipSet);
        if (wrapped >= 0 && wrapped !== excludeIdx) {
          found = wrapped;
        }
      }
      return found;
    };

    if (offlineFallbackState.phase === "idle") {
      const aIdx =
        s.queue[s.queueIndex]?.id === s.currentTrack.id
          ? s.queueIndex
          : s.queue.findIndex((t) => t.id === s.currentTrack.id);
      const safeAIdx = aIdx >= 0 ? aIdx : s.queueIndex;
      const bIdx = safeAIdx >= 0 ? findNextIdx(safeAIdx, safeAIdx) : -1;
      const cIdx = bIdx >= 0 ? findNextIdx(bIdx, bIdx) : -1;

      if (bIdx >= 0 && s.queue[bIdx]) {
        offlineFallbackState = {
          phase: "probing_next",
          targetIdx: safeAIdx,
          initialNextIdx: bIdx,
          afterPairIdx: cIdx >= 0 && cIdx !== safeAIdx ? cIdx : -1,
          failedRetryCount: 0,
          lastOfflineTrackId: null,
          hudShown: false,
        };
        await s.playTrack(s.queue[bIdx], s.queue, {
          fromWave: s.waveActive,
          _fallbackRole: "probe_next",
        });
        return;
      }

      offlineFallbackState = {
        phase: "idle",
        targetIdx: safeAIdx,
        initialNextIdx: -1,
        afterPairIdx: -1,
        failedRetryCount: 0,
        lastOfflineTrackId: null,
        hudShown: false,
      };
      await enterOfflineFallback();
      return;
    }

    if (offlineFallbackState.phase === "probing_next") {
      await enterOfflineFallback();
      return;
    }

    if (offlineFallbackState.phase === "retrying_original") {
      offlineFallbackState.failedRetryCount += 1;
      if (offlineFallbackState.failedRetryCount >= 3) {
        let nextTarget = -1;
        if (
          offlineFallbackState.afterPairIdx >= 0 &&
          offlineFallbackState.targetIdx !== offlineFallbackState.afterPairIdx
        ) {
          nextTarget = offlineFallbackState.afterPairIdx;
          offlineFallbackState.afterPairIdx = -1;
        } else if (offlineFallbackState.targetIdx >= 0) {
          nextTarget = findNextIdx(
            offlineFallbackState.targetIdx,
            offlineFallbackState.targetIdx,
          );
        }
        if (nextTarget >= 0) {
          offlineFallbackState.targetIdx = nextTarget;
        }
        offlineFallbackState.failedRetryCount = 0;
      }
      await enterOfflineFallback();
      return;
    }

    if (offlineFallbackState.phase === "playing_offline") {
      if (s.offlineTracks.length > 1) {
        await enterOfflineFallback();
      } else {
        clearOfflineStartTimer();
        offlineFallbackState = { ...DEFAULT_OFFLINE_FALLBACK_STATE };
        set({
          offlineFallbackActive: false,
          isBuffering: false,
          isPlaying: false,
          playbackError: i18n.t("store.ne_udalos_vosproizvesti_skachannyy_trek"),
        });
      }
    }
  }

  async function tryReturnToOriginalQueue(): Promise<boolean> {
    const s = get();
    if (!s.offlineFallbackEnabled || s.queue.length === 0) {
      resetOfflineFallback();
      return false;
    }
    const skipSet = resolveSkipDislikedSet(s.skipDislikedTracks, s.dislikedIds);
    let idx = offlineFallbackState.targetIdx;
    if (idx < 0 || idx >= s.queue.length) {
      idx = Math.max(0, Math.min(s.queue.length - 1, s.queueIndex));
    }
    if (s.queue[idx] && isDislikedId(skipSet, s.queue[idx].id)) {
      const nextValid = findNextPlayableQueueIndex(s.queue, idx - 1, skipSet);
      if (nextValid >= 0) idx = nextValid;
    }
    const targetTrack = s.queue[idx];
    if (!targetTrack) {
      resetOfflineFallback();
      return false;
    }
    offlineFallbackState.phase = "retrying_original";
    offlineFallbackState.targetIdx = idx;
    await s.playTrack(targetTrack, s.queue, {
      fromWave: s.waveActive,
      _fallbackRole: "retry_original",
    });
    return true;
  }

  async function executeDeviceSelection(
    deviceId: string,
    opts: { forceAttach?: boolean; forceTransfer?: boolean },
  ): Promise<void> {
    const state = get();
    const ourId = state.bootstrap?.deviceId;
    const wasRemote = isRemoteControlActive(state);
    const wasPlaying = state.isPlaying;
    const prevTargetId = state.ynisonControlTargetId;
    const prevRole = syncState.role;
    const prevPendingSwitch = syncState.pendingTargetSwitch;
    const prevPendingQueuePush = syncState.pendingQueuePush;
    const prevAnchorSig = syncState.lastRemoteAnchorSig;

    const plan = resolveDeviceSelectionPlan({
      targetDeviceId: deviceId,
      ourDeviceId: ourId,
      activeDeviceId: state.ynisonState?.activeDeviceId,
      currentControlTargetId: prevTargetId,
      playbackActivity: syncState.playbackActivity,
      hasPlayableTrack: state.hasPlayedTrack,
      currentTrackId: state.currentTrack.id,
      forceAttach: opts.forceAttach,
      forceTransfer: opts.forceTransfer,
    });

    const allowLocal = isCastDeviceId(deviceId);
    const curPosMs = Math.round(
      state.playbackAnchor
        ? computePlaybackPositionMs(state.playbackAnchor, monotonicNowMs())
        : state.positionSec * 1000,
    );
    const pushSlice = plan.shouldPushQueue
      ? buildRemoteQueueSlice(
          state.queue.map((t) => t.id),
          state.queueIndex,
          state.currentTrack.id,
          allowLocal,
        )
      : null;
    const pushEntity = plan.shouldPushQueue ? buildLocalYnisonEntity(state) : null;

    syncState.pendingTargetSwitch = {
      deviceId,
      untilWallMs: Date.now() + 3000,
      mode: plan.action === "takeover_local" ? "takeover_to_self" : "remote_switch",
    };
    if (plan.shouldPushQueue && pushSlice && pushSlice.trackIds.length > 0) {
      syncState.pendingQueuePush = {
        deviceId,
        trackId: pushSlice.trackIds[pushSlice.currentIndex] ?? state.currentTrack.id,
        queueSig: pushSlice.trackIds.join(","),
        untilWallMs: Date.now() + 4000,
      };
    } else {
      syncState.pendingQueuePush = null;
    }
    syncState.lastRemoteAnchorSig = null;
    syncState.role = plan.nextRole;
    set({
      ynisonControlTargetId: plan.nextTargetId,
      syncRole: plan.nextRole,
    });

    if (plan.action !== "takeover_local") {
      if (wasPlaying) {
        audioEngine.pause();
      }
      audioEngine.setRemoteMode(true);
    } else {
      audioEngine.setRemoteMode(false);
    }

    if (isTauriRuntime() && plan.shouldSendSetActiveDevice) {
      try {
        await tauriApi.ynisonSetActiveDevice(deviceId);
      } catch {
        // Roll back target & role on IPC failure (BUG-15)
        syncState.role = prevRole;
        syncState.pendingTargetSwitch = prevPendingSwitch;
        syncState.pendingQueuePush = prevPendingQueuePush;
        syncState.lastRemoteAnchorSig = prevAnchorSig;
        audioEngine.setRemoteMode(wasRemote);
        set({
          ynisonControlTargetId: prevTargetId,
          syncRole: prevRole,
          playbackError: i18n.t("devices.ne_udalos_pereklyuchit_ustroystvo"),
        });
        return;
      }
    }

    if (plan.action === "takeover_local" && wasRemote) {
      syncState.pendingQueuePush = null;
      syncState.pendingRepeatSync = null;
      recordLocalClaimFromState(state.ynisonState?.playerState);
      const ps = state.ynisonState?.playerState;
      if (ps?.trackId && isTauriRuntime()) {
        try {
          const tracks = await fetchTracksBatched(
            ps.trackIds?.length ? ps.trackIds : [ps.trackId],
          );
          const track =
            tracks.find((t) => trackKeyMatches(t.id, ps.trackId)) ??
            findTrackInCache(syncState.trackCache, ps.trackId) ??
            (await tauriApi.getTrackById(ps.trackId));
          const preservedQueue =
            tracks.length > 0
              ? tracks
              : state.queue.some((t) => trackKeyMatches(t.id, track.id))
                ? state.queue
                : undefined;
          const anchor =
            state.playbackAnchor ??
            createPlaybackAnchor(
              ps.progressMs,
              ps.paused,
              ps.playbackSpeed,
              ps.durationMs > 0 ? ps.durationMs : track.durationMs,
              monotonicNowMs(),
            );
          await get().playTrack(track, preservedQueue, {
            autoplay: !ps.paused,
            startSec: computePlaybackPositionSec(anchor, monotonicNowMs()),
            fromWave: ps.entityType === "RADIO",
            _syncSource: "local_user",
          });
        } catch {
          // ignore
        }
      } else if (state.hasPlayedTrack) {
        syncState.playbackActivity = state.isPlaying ? "active_playing" : "user_paused";
        reportLocalStateToYnison(get());
      }
    } else if (
      plan.shouldPushQueue &&
      pushSlice &&
      pushSlice.trackIds.length > 0 &&
      pushEntity &&
      isTauriRuntime()
    ) {
      try {
        await tauriApi.ynisonRemoteControl({
          type: "play_queue",
          trackIds: pushSlice.trackIds,
          currentIndex: pushSlice.currentIndex,
          entityId: pushEntity.entityId,
          entityType: pushEntity.entityType,
          paused: !wasPlaying,
          progressMs: curPosMs,
          durationMs: Math.max(0, Math.round(state.currentTrack.durationSec * 1000)),
          repeatMode: toYnisonRepeatMode(state.repeat),
        });
      } catch {
        syncState.role = prevRole;
        syncState.pendingTargetSwitch = prevPendingSwitch;
        syncState.pendingQueuePush = prevPendingQueuePush;
        syncState.lastRemoteAnchorSig = prevAnchorSig;
        audioEngine.setRemoteMode(wasRemote);
        set({
          ynisonControlTargetId: prevTargetId,
          syncRole: prevRole,
          playbackError: i18n.t("devices.ne_udalos_pereklyuchit_ustroystvo"),
        });
      }
    }
  }

  audioEngine.bindCallbacks({
    onTimeUpdate: (currentSec, durationSec) => {
      const curState = get();
      if (isRemoteControlActive(curState)) return;
      if (
        playbackStartedSeq !== playTrackSeq &&
        currentSec > lastRequestedStartSec + 0.1
      ) {
        markPlaybackStarted();
      }
      set((state) => {
        const nextDurSec =
          durationSec > 0 && Math.abs(state.currentTrack.durationSec - durationSec) > 1
            ? Math.round(durationSec)
            : state.currentTrack.durationSec;
        return {
          positionSec: currentSec,
          playbackAnchor: createPlaybackAnchor(
            currentSec * 1000,
            !state.isPlaying,
            1,
            nextDurSec * 1000,
            monotonicNowMs(),
          ),
          currentTrack:
            nextDurSec !== state.currentTrack.durationSec
              ? { ...state.currentTrack, durationSec: nextDurSec }
              : state.currentTrack,
        };
      });
    },
    onPlaying: () => {
      const curState = get();
      if (isRemoteControlActive(curState)) return;
      markPlaybackStarted();
    },
    onPlayStateChange: (playing) => {
      const state = get();
      if (isRemoteControlActive(state)) return;
      if (idlePauseTimer !== null) {
        window.clearTimeout(idlePauseTimer);
        idlePauseTimer = null;
      }

      if (playing) {
        consecutiveStreamErrors = 0;
        lastErrorTrackId = null;
        applyAccentCss(
          state.accentMode,
          state.activeCoverRgb,
          false,
          state.activeSecondaryRgb,
          state.customAccentRgb,
        );
      } else {
        saveSession(
          state.currentTrackRaw,
          state.queue,
          state.queueIndex,
          audioEngine.currentTime(),
          state.waveActive,
          state.waveStationId,
          state.route,
        );
        idlePauseTimer = window.setTimeout(() => {
          const cur = get();
          if (!cur.isPlaying) {
            applyAccentCss(
              cur.accentMode,
              cur.activeCoverRgb,
              true,
              cur.activeSecondaryRgb,
              cur.customAccentRgb,
            );
          }
        }, 30_000);
      }

      const guard = syncState.pendingRemoteEchoGuard;
      const matchedRemoteEcho = Boolean(
        guard &&
          guard.paused === !playing &&
          trackKeyMatches(guard.trackId, state.currentTrack.id),
      );
      if (playing) {
        syncState.playbackActivity = "active_playing";
      } else if (syncState.playbackActivity !== "restored_paused") {
        syncState.playbackActivity = "user_paused";
      }
      if (matchedRemoteEcho) {
        syncState.pendingRemoteEchoGuard = null;
        syncState.activeAudioOrigin = "local_user";
      } else {
        syncState.pendingRemoteEchoGuard = null;
        syncState.activeAudioOrigin = "local_user";
        if (syncState.playbackActivity !== "restored_paused") {
          syncState.localMutationEpoch += 1;
          syncState.localMutationTs = Date.now();
        }
      }

      const curSec = audioEngine.currentTime();
      if (state.currentTrack.id !== "idle") {
        if (playing && playSessionTracker.getCurrentTrackId() !== state.currentTrack.id) {
          playSessionTracker.startSession(
            state.currentTrack.id,
            state.currentTrack.durationSec,
            true,
            Date.now(),
          );
        } else {
          playSessionTracker.updateDuration(state.currentTrack.durationSec);
          playSessionTracker.setPlaying(playing, Date.now());
        }
      }
      set({
        isPlaying: playing,
        positionSec: curSec,
        playbackAnchor: createPlaybackAnchor(
          curSec * 1000,
          !playing,
          1,
          state.currentTrack.durationSec * 1000,
          monotonicNowMs(),
        ),
      });
      if (!matchedRemoteEcho) {
        reportLocalStateToYnison(get(), {
          paused: !playing,
          progressMs: Math.round(curSec * 1000),
        });
      }
    },
    onEnded: () => {
      const state = get();
      if (isRemoteControlActive(state)) return;
      syncState.activeAudioOrigin = "local_user";
      syncState.pendingRemoteEchoGuard = null;
      syncState.localMutationEpoch += 1;
      syncState.localMutationTs = Date.now();
      if (isTauriRuntime() && state.account && state.currentTrack.id !== "idle") {
        // Auto-save liked track to offline cache after finishing it
        if (
          state.autoDownloadLiked &&
          state.currentTrackRaw &&
          state.likedIds.has(state.currentTrackRaw.id) &&
          !state.offlineIds.has(state.currentTrackRaw.id)
        ) {
          void get().downloadTrackOffline(state.currentTrackRaw, { auto: true });
        }
        void tauriApi.reportPlayAudio({
          trackId: state.currentTrack.id,
          albumId: state.currentAlbumId,
          playedSeconds: state.currentTrack.durationSec,
          totalSeconds: state.currentTrack.durationSec,
          endPositionSeconds: state.currentTrack.durationSec,
        });
        const consumedPlay = playSessionTracker.consume(Date.now());
        if (consumedPlay && consumedPlay.elapsedSec >= 5) {
          recordLocalPlayStat(
            state.currentTrack,
            state.currentCoverUrl,
            consumedPlay.elapsedSec,
          );
        }
        if (state.waveActive && offlineFallbackState.phase !== "playing_offline") {
          const trackBatchId =
            waveTrackBatchIds.get(state.currentTrack.id) ?? state.waveBatchId;
          void tauriApi.sendWaveFeedback({
            stationId: state.waveStationId,
            sessionId: state.waveSessionId,
            kind: "trackFinished",
            batchId: trackBatchId,
            trackId: state.currentTrack.id,
            albumId: state.currentAlbumId,
            totalPlayedSeconds: state.currentTrack.durationSec,
          });
        }
      }

      if (state.sleepTimerMode === "end_of_track") {
        audioEngine.pause();
        set({ sleepTimerMode: "off", sleepTimerEndsAt: null, isPlaying: false });
        return;
      }

      if (state.jamStatus === "connected") {
        const pbVersion = state.jamPlayback?.version ?? state.jamVersion;
        jamClient.sendTrackEnded(state.currentTrack.id, pbVersion);
        return;
      }

      if (state.repeat === "one") {
        playSessionTracker.startSession(
          state.currentTrack.id,
          state.currentTrack.durationSec,
          true,
          Date.now(),
        );
        audioEngine.seek(0);
        void audioEngine.play();
        return;
      }
      void get().playNext();
    },
    onError: (message) => {
      const cur = get();
      if (isRemoteControlActive(cur)) return;
      if (
        cur.jamStatus === "connected" &&
        cur.currentTrack.id !== "idle" &&
        cur.jamPlayback?.track?.id === cur.currentTrack.id
      ) {
        set({
          jamUnavailableTrackId: cur.currentTrack.id,
          isBuffering: false,
          playbackError: null,
        });
        jamClient.sendTrackUnavailable(
          cur.currentTrack.id,
          cur.jamPlayback?.version ?? cur.jamVersion,
        );
        return;
      }
      if (
        cur.offlineFallbackEnabled &&
        isTauriRuntime() &&
        !isRemoteControlActive(cur) &&
        playbackStartedSeq !== playTrackSeq
      ) {
        void handleTrackStartFailure(playTrackSeq);
        return;
      }
      if (
        cur.waveActive &&
        cur.currentTrack.id !== "idle" &&
        cur.currentTrack.id !== lastErrorTrackId &&
        consecutiveStreamErrors < 3
      ) {
        consecutiveStreamErrors += 1;
        lastErrorTrackId = cur.currentTrack.id;
        isAutoSkippingOnError = true;
        set({ isBuffering: false });
        void cur.playNext();
        return;
      }
      set({ playbackError: message, isBuffering: false });
    },
    onNextTrack: () => void get().playNext(),
    onPrevTrack: () => void get().playPrev(),
    onLikeTrack: () => get().executeHotkeyAction("like"),
    onDislikeTrack: () => get().executeHotkeyAction("dislike"),
    onRemotePlay: () => {
      const s = get();
      if (s.jamStatus === "connected") {
        if (canControlJamPlayback(s)) {
          if (!s.jamPlayback?.isPlaying) s.togglePlay();
        } else if (s.jamLocalPaused) {
          s.togglePlay();
        }
        return;
      }
      if (isRemoteControlActive(s)) {
        if (!s.isPlaying) s.togglePlay();
      } else {
        void audioEngine.play();
      }
    },
    onRemotePause: () => {
      const s = get();
      if (s.jamStatus === "connected") {
        if (canControlJamPlayback(s)) {
          if (s.jamPlayback?.isPlaying) s.togglePlay();
        } else if (!s.jamLocalPaused) {
          s.togglePlay();
        }
        return;
      }
      if (isRemoteControlActive(s)) {
        if (s.isPlaying) s.togglePlay();
      } else {
        audioEngine.pause();
      }
    },
    onRemoteSeek: (sec) => {
      const s = get();
      if (s.jamStatus === "connected") {
        s.seekTo(sec);
        return;
      }
      if (isRemoteControlActive(s)) {
        s.seekTo(sec);
      } else {
        audioEngine.seek(sec);
      }
    },
  });

  if (typeof window !== "undefined") {
    const persistSnapshot = () => {
      const s = get();
      saveSession(
        s.currentTrackRaw,
        s.queue,
        s.queueIndex,
        audioEngine.currentTime() || s.positionSec,
        s.waveActive,
        s.waveStationId,
        s.route,
      );
    };
    window.addEventListener("beforeunload", persistSnapshot);
    document.addEventListener("visibilitychange", () => {
      const hidden = document.hidden;
      const cur = get();
      if (
        cur.highPriorityBackground &&
        isTauriRuntime() &&
        !isMobilePlatform()
      ) {
        return;
      }
      const nextBg =
        isTauriRuntime() && !isMobilePlatform()
          ? desktopWindowHidden || hidden
          : hidden;
      set({ appInBackground: nextBg });
      if (hidden) persistSnapshot();
    });
    (
      window as unknown as { __genesisSetBackground?: (bg: boolean) => void }
    ).__genesisSetBackground = (bg: boolean) => {
      set({ appInBackground: bg });
      if (isTauriRuntime()) {
        void tauriApi.setAppBackgroundState(bg).catch(() => {});
      }
      if (bg) persistSnapshot();
    };
    audioEngine.onStreamProxyReady(() => {
      get().syncAndroidNativeQueue();
    });
  }

  return {
    route: { view: "wave" },
    history: [{ view: "wave" }],
    historyIndex: 0,
    sidebarCollapsed: false,
    drawer: "closed",
    drawerWidths: initialSettings.drawerWidths,
    nowPlayingOpen: false,
    nowPlayingSideMode: initialSettings.nowPlayingLyricsOpen ? "lyrics" : "none",
    authModalOpen: false,
    waveSettingsOpen: false,
    eqPopoverOpen: false,
    devicesPopoverOpen: false,
    appInBackground: false,
    contextMenu: null,
    settingsModal: null,

    language: initialSettings.language ?? "auto",
    accentMode: initialSettings.accentMode,
    accentColorSource: normalizeAccentColorSource(initialSettings.accentColorSource),
    customAccentRgb: initialSettings.customAccentRgb ?? "124, 92, 255",
    customAccentSourceLabel: initialSettings.customAccentSourceLabel ?? null,
    fckCensorEnabled: initialSettings.fckCensorEnabled ?? true,
    fckCensorIds: new Set<string>(),
    timelineWaveMode: initialSettings.timelineWaveMode,
    playerBarTimelineStyle:
      initialSettings.playerBarTimelineStyle ??
      (initialSettings.timelineWaveMode === "everywhere" ? "wave" : "line"),
    nowPlayingTimelineStyle:
      initialSettings.nowPlayingTimelineStyle ??
      (initialSettings.timelineWaveMode === "off" ? "line" : "wave"),
    timelineAccentColor: initialSettings.timelineAccentColor ?? true,
    playerBarStyle: initialSettings.playerBarStyle ?? "classic",
    playerFillEdgeEffect: normalizePlayerFillEdgeEffect(
      initialSettings.playerFillEdgeEffect,
    ),
    playerBarInset: initialSettings.playerBarInset ?? false,
    animationFps: normalizeAnimationFps(initialSettings.animationFps),
    renderQuality: normalizeRenderQuality(initialSettings.renderQuality),
    reducedMotion: Boolean(initialSettings.reducedMotion),
    powerSavingMode: normalizePowerSavingMode(initialSettings.powerSavingMode),
    powerSavingOnCellular: initialSettings.powerSavingOnCellular ?? true,
    powerSavingBatteryThreshold: normalizePowerSavingBatteryThreshold(
      initialSettings.powerSavingBatteryThreshold,
    ),
    powerSavingDisableOnCharge: initialSettings.powerSavingDisableOnCharge ?? true,
    powerDeviceState: { ...DEFAULT_POWER_DEVICE_STATE },
    ...(() => {
      const eff = computeEffectivePowerSaving(
        {
          mode: normalizePowerSavingMode(initialSettings.powerSavingMode),
          onCellular: initialSettings.powerSavingOnCellular ?? true,
          batteryThreshold: normalizePowerSavingBatteryThreshold(
            initialSettings.powerSavingBatteryThreshold,
          ),
          disableOnCharge: initialSettings.powerSavingDisableOnCharge ?? true,
        },
        DEFAULT_POWER_DEVICE_STATE,
      );
      return {
        effectivePowerSaving: eff.active,
        effectivePowerSavingReason: eff.reason,
      };
    })(),
    volumeDisplayMode: initialSettings.volumeDisplayMode ?? "hover_beside_slider",
    volumeCurve: initialSettings.volumeCurve ?? "logarithmic",
    npFocusDelaySec: initialSettings.npFocusDelaySec ?? 5,
    npFocusExitByButtonOnly: initialSettings.npFocusExitByButtonOnly ?? false,
    npFocusExitByGesture: initialSettings.npFocusExitByButtonOnly
      ? false
      : (initialSettings.npFocusExitByGesture ?? true),
    npFocusMode: initialSettings.npFocusMode ?? "standard",
    npStandardCleanLyrics: initialSettings.npStandardCleanLyrics ?? false,
    npStandardControlsOnCover: initialSettings.npStandardControlsOnCover ?? false,
    npButtonLayout: normalizeNpButtonLayout(initialSettings.npButtonLayout),
    npCustomLayout: normalizeNpCustomLayout(initialSettings.npCustomLayout),
    npCustomPresets: normalizeNpCustomPresets(initialSettings.npCustomPresets),
    npActivePresetId: initialSettings.npActivePresetId ?? null,
    npLayoutEditorOpen: false,
    npFocusCoverScale: initialSettings.npFocusCoverScale ?? 1.15,
    npFocusLyricsScale: initialSettings.npFocusLyricsScale ?? 1.25,
    npModernProgressPos: initialSettings.npModernProgressPos ?? "title_fill",
    npModernLyricsAlign: initialSettings.npModernLyricsAlign ?? "center",
    npModernNoLyricsPosition: initialSettings.npModernNoLyricsPosition ?? "center",
    npCoverEffect: initialSettings.npCoverEffect ?? "standard",
    npCoverDissolveStrength: initialSettings.npCoverDissolveStrength ?? 0.65,
    npCoverDissolveSpeed: initialSettings.npCoverDissolveSpeed ?? 1,
    npCoverDissolveAudioReactive: initialSettings.npCoverDissolveAudioReactive ?? true,
    npCoverPulseStrength: initialSettings.npCoverPulseStrength ?? 0.7,
    npCoverTiltEnabled: initialSettings.npCoverTiltEnabled ?? false,
    npCoverTiltMaxDeg: initialSettings.npCoverTiltMaxDeg ?? 14,
    npCoverTiltSensitivity: initialSettings.npCoverTiltSensitivity ?? 1.0,
    npCoverTiltSmoothing: initialSettings.npCoverTiltSmoothing ?? 0.14,
    npCoverTiltGlare: initialSettings.npCoverTiltGlare ?? true,
    npCoverTiltAutoRecenter: initialSettings.npCoverTiltAutoRecenter ?? false,
    npCoverTiltInvert: initialSettings.npCoverTiltInvert ?? false,
    npShowArtistAvatars: initialSettings.npShowArtistAvatars ?? true,
    hotkeyHudLayout: initialSettings.hotkeyHudLayout ?? "center_horizontal",
    hotkeyHudEdge: initialSettings.hotkeyHudEdge ?? "right",
    hotkeyHudMonitor: initialSettings.hotkeyHudMonitor ?? "active",
    lastSeenVersion: initialSettings.lastSeenVersion ?? null,
    previousVersion: initialSettings.previousVersion ?? null,
    backdropEnabled: initialSettings.backdropEnabled,
    backdropStyle: initialSettings.backdropStyle,
    backdropScope: initialSettings.backdropScope,
    backdropDimOnPause: initialSettings.backdropDimOnPause ?? true,
    backdropNoise: initialSettings.backdropNoise ?? false,
    backdropChromeFill:
      typeof initialSettings.backdropChromeFill === "number" &&
      Number.isFinite(initialSettings.backdropChromeFill)
        ? Math.max(0, Math.min(1, initialSettings.backdropChromeFill))
        : 0,
    backdropChromeSize:
      typeof initialSettings.backdropChromeSize === "number" &&
      Number.isFinite(initialSettings.backdropChromeSize)
        ? Math.max(0, Math.min(1, initialSettings.backdropChromeSize))
        : 0.5,
    backdropChromeEdgeGlow:
      typeof initialSettings.backdropChromeEdgeGlow === "number" &&
      Number.isFinite(initialSettings.backdropChromeEdgeGlow)
        ? Math.max(0, Math.min(1, initialSettings.backdropChromeEdgeGlow))
        : 1,
    developerMode: initialSettings.developerMode ?? false,
    developerConfig: normalizeDeveloperConfig(initialSettings.developerConfig),
    waveVisualStyle: initialSettings.waveVisualStyle,
    waveTitleInvert: initialSettings.waveTitleInvert ?? true,
    waveTitleInvertMode: initialSettings.waveTitleInvertMode ?? "difference",
    waveTitleInvertStrength: initialSettings.waveTitleInvertStrength ?? 1,
    wideLayout: initialSettings.wideLayout,
    hideTabLabels: initialSettings.hideTabLabels,
    endlessStream: initialSettings.endlessStream,
    skipDislikedTracks: initialSettings.skipDislikedTracks ?? true,
    offlineFallbackEnabled: initialSettings.offlineFallbackEnabled ?? false,
    offlineFallbackActive: false,
    smartPauseEnabled: initialSettings.smartPauseEnabled ?? true,
    smartPauseOnZeroVolume: initialSettings.smartPauseOnZeroVolume ?? true,
    smartPauseResumeFromZeroVolume:
      initialSettings.smartPauseResumeFromZeroVolume ?? false,
    smartPauseRestoreVolumeOnPlay:
      initialSettings.smartPauseRestoreVolumeOnPlay ?? false,
    smartPauseRestoreVolumeMode:
      initialSettings.smartPauseRestoreVolumeMode ?? "previous",
    smartPauseResumeOnSeek: initialSettings.smartPauseResumeOnSeek ?? true,
    smartPausePreZeroVolume: initialSettings.smartPausePreZeroVolume ?? 0.78,
    sidebarSectionOrder: normalizeSidebarSectionOrder(
      initialSettings.sidebarSectionOrder,
    ),
    showQuickAccessDock: initialSettings.showQuickAccessDock ?? true,
    highlightNewReleases: initialSettings.highlightNewReleases ?? true,
    useNativeTitlebar: initialSettings.useNativeTitlebar ?? false,
    titlebarShowPlaybackInfo: initialSettings.titlebarShowPlaybackInfo ?? true,
    titlebarShowVersion: initialSettings.titlebarShowVersion ?? true,
    rememberWindowState: initialSettings.rememberWindowState ?? true,
    lockWindowInFullscreen: initialSettings.lockWindowInFullscreen ?? false,
    windowDragLocked: false,
    waveHistoryWindow: initialSettings.waveHistoryWindow,
    waveNoRepeat: initialSettings.waveNoRepeat,
    uiScale: initialSettings.uiScale,
    autoDownloadLiked: initialSettings.autoDownloadLiked,
    autoDownloadMaxSizeMb: initialSettings.autoDownloadMaxSizeMb ?? 0,
    autoDownloadMaxTracks: initialSettings.autoDownloadMaxTracks ?? 0,
    autoDownloadMaxDurationMin: initialSettings.autoDownloadMaxDurationMin ?? 0,
    autoDownloadStaleDays: initialSettings.autoDownloadStaleDays ?? 0,
    autoDownloadQuality: normalizeAutoDownloadQuality(
      initialSettings.autoDownloadQuality,
    ),
    winTaskbarCoverPreview: initialSettings.winTaskbarCoverPreview ?? false,
    lyricsProviders: normalizeLyricsProviders(initialSettings.lyricsProviders),
    preferWordSync: initialSettings.preferWordSync ?? true,
    simulateWordSync: initialSettings.simulateWordSync ?? false,
    lyricsOffsetSec: initialSettings.lyricsOffsetSec ?? 0,
    lyricsTranslateEnabled: initialSettings.lyricsTranslateEnabled ?? false,
    lyricsTranslateProvider: normalizeTranslateProvider(
      initialSettings.lyricsTranslateProvider,
    ),
    lyricsTranslateTargetLang: normalizeTranslateTargetLang(
      initialSettings.lyricsTranslateTargetLang,
    ),
    lyricsQuoteModalOpen: false,
    trackLyricsOverrides: initialSettings.trackLyricsOverrides ?? {},
    globalHotkeys: Array.isArray(initialSettings.globalHotkeys)
      ? initialSettings.globalHotkeys
      : [],
    hotkeyErrors: {},
    closeToTray: initialSettings.closeToTray ?? true,
    highPriorityBackground: initialSettings.highPriorityBackground ?? false,
    discordRpcEnabled: initialSettings.discordRpcEnabled ?? true,
    discordClientId: initialSettings.discordClientId ?? "",
    discordShowButton: initialSettings.discordShowButton ?? true,
    crossfadeSec: initialSettings.crossfadeSec ?? 0,
    audioOutputId: initialSettings.audioOutputId ?? "",
    sleepTimerMode: "off",
    sleepTimerEndsAt: null,
    startupMode: initialSettings.startupMode,
    ynisonStartupMode: initialSettings.ynisonStartupMode,
    hiddenYnisonDeviceIds: initialSettings.hiddenYnisonDeviceIds,
    activeCoverRgb: null,
    activeSecondaryRgb: null,
    recentItems: loadRecents(),

    isPlaying: false,
    isBuffering: false,
    playbackError: null,
    qualityMode: initialSettings.qualityMode,
    mobileQualityMode: normalizeAudioQuality(
      initialSettings.mobileQualityMode,
      "high",
    ),
    preferLossless: initialSettings.qualityMode === "lossless",
    positionSec: 0,
    volume: initialSettings.volume,
    hotkeyHudVisible: false,
    hotkeyHudPayload: null,
    shuffle: false,
    repeat: "off",
    eqEnabled: initialSettings.eqEnabled,
    eqBands: initialSettings.eqBands,
    deviceAutoProfilesEnabled: initialSettings.deviceAutoProfilesEnabled ?? true,
    deviceAudioProfiles: initialSettings.deviceAudioProfiles ?? {},
    activeAudioOutput: null,
    carModeOpen: false,
    carModeAutoEnabled: initialSettings.carModeAutoEnabled ?? false,
    carModeBluetoothDevices: initialSettings.carModeBluetoothDevices ?? [],
    jamModalOpen: false,
    jamRelayUrl: initialSettings.jamRelayUrl ?? "",
    genesisProToken: initialSettings.genesisProToken ?? null,
    genesisProUser: initialSettings.genesisProUser ?? null,
    genesisProSyncing: false,
    jamStatus: "disconnected",
    jamError: null,
    jamErrorCode: null,
    jamRoomCode: null,
    jamVersion: 0,
    jamRole: null,
    jamLocalPaused: false,
    jamHostGraceUntilMs: null,
    jamMembers: [],
    jamGuestCanControl: false,
    jamSettings: null,
    jamPlayback: null,
    jamQueue: [],
    jamContextQueue: [],
    jamPartyPools: [],
    jamPausedAtQueueEnd: false,
    jamPartyContribute: true,
    jamHistoryCount: 0,
    jamVoteSkipIds: [],
    jamClockOffsetMs: 0,
    jamClockRttMs: 0,
    jamDriftMs: 0,
    jamUnavailableTrackId: null,
    jamPublicRooms: [],
    jamPublicRoomsLoading: false,
    jamFriendCode: cachedFriends.friendCode,
    jamFriends: cachedFriends.friends,
    jamIncomingRequests: [],
    jamOutgoingRequests: [],
    jamFriendsLoading: false,
    jamPendingPinCode: null,

    currentTrack: IDLE_TRACK,
    currentTrackRaw: null,
    currentCoverUrl: null,
    currentAlbumId: null,
    hasPlayedTrack: false,
    queue: [],
    queueIndex: -1,
    userQueueCount: 0,
    playHistory: [],
    playbackSource: null,

    waveActive: false,
    waveStationId: "user:onyourwave",
    waveStationLabel: null,
    wavePinnedTitle: null,
    waveBatchId: null,
    waveSessionId: null,
    waveNotice: null,
    waveSettings: DEFAULT_WAVE_SETTINGS,
    waveFetching: false,

    bootstrap: null,
    account: loadCachedAccount(),
    authChecking: isTauriRuntime(),
    ynisonState: null,
    ynisonControlTargetId: null,
    syncRole: "solo",
    playbackAnchor: null,
    statsSyncStatus: null,
    syncPreferences: { ...DEFAULT_SYNC_PREFERENCES },
    updateState: null,
    updateBannerDismissedVersion: null,
    whatsNewModal: null,
    likedTracks: [],
    likedLoading: false,
    offlineTracks: [],
    offlineIds: new Set<string>(),
    downloadingIds: new Set<string>(),
    batchDownload: null,
    playlists: [],
    likedPlaylists: [],
    likedAlbums: [],
    pinnedItems: initialPinsState.items,
    playlistVersion: 0,
    likedIds: new Set<string>(),
    dislikedIds: new Set<string>(),
    likedArtistIds: new Set<string>(),
    dislikedArtistIds: new Set<string>(),
    forYouFeed: null,
    chartTrackIds: new Set<string>(),
    forYouLoading: false,
    searchQuery: "",
    searchResult: null,
    searchLoading: false,

    navigate: (route) =>
      set((state) => {
        const sliced = state.history.slice(0, state.historyIndex + 1);
        sliced.push(route);
        return {
          route,
          history: sliced,
          historyIndex: sliced.length - 1,
        };
      }),

    goBack: () =>
      set((state) => {
        if (state.historyIndex <= 0) return state;
        const nextIdx = state.historyIndex - 1;
        return {
          historyIndex: nextIdx,
          route: state.history[nextIdx],
        };
      }),

    goForward: () =>
      set((state) => {
        if (state.historyIndex >= state.history.length - 1) return state;
        const nextIdx = state.historyIndex + 1;
        return {
          historyIndex: nextIdx,
          route: state.history[nextIdx],
        };
      }),

    toggleSidebar: () =>
      set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

    toggleDrawer: (tab) =>
      set((state) => ({
        drawer: state.drawer === tab ? "closed" : tab,
      })),

    setDrawerWidth: (tab, width, persist = true) => {
      const clamped = Math.min(
        MAX_DRAWER_WIDTH,
        Math.max(MIN_DRAWER_WIDTHS[tab], Math.round(width)),
      );
      set((state) => ({
        drawerWidths:
          state.drawerWidths[tab] === clamped
            ? state.drawerWidths
            : { ...state.drawerWidths, [tab]: clamped },
      }));
      if (persist) persistCurrentSettings();
    },

    resetDrawerWidth: (tab) => {
      set((state) => ({
        drawerWidths: {
          ...state.drawerWidths,
          [tab]: DEFAULT_DRAWER_WIDTHS[tab],
        },
      }));
      persistCurrentSettings();
    },

    setNowPlayingOpen: (nowPlayingOpen) =>
      set(
        nowPlayingOpen
          ? { nowPlayingOpen }
          : { nowPlayingOpen: false, npLayoutEditorOpen: false },
      ),
    setNowPlayingSideMode: (nowPlayingSideMode) => {
      set({ nowPlayingSideMode });
      persistCurrentSettings();
    },
    setAuthModalOpen: (authModalOpen) => set({ authModalOpen }),
    setWaveSettingsOpen: (waveSettingsOpen) => set({ waveSettingsOpen }),
    setEqPopoverOpen: (eqPopoverOpen) => set({ eqPopoverOpen }),
    setDevicesPopoverOpen: (devicesPopoverOpen) => set({ devicesPopoverOpen }),
    setAppInBackground: (appInBackground) => set({ appInBackground }),
    setDesktopWindowHidden: (hidden) => {
      desktopWindowHidden = hidden;
      const cur = get();
      const nextBg = cur.highPriorityBackground
        ? hidden
        : hidden || (typeof document !== "undefined" && document.hidden);
      set({ appInBackground: nextBg });
    },
    openTrackMenu: (track, x, y, contextTracks, playbackSource, source) =>
      set({ contextMenu: { track, x, y, contextTracks, playbackSource, source } }),
    closeTrackMenu: () => set({ contextMenu: null }),
    openSettingsModal: (settingsModal) => set({ settingsModal }),
    closeSettingsModal: () => set({ settingsModal: null }),

    setAccentMode: (accentMode) => {
      const s = get();
      applyAccentCss(
        accentMode,
        s.activeCoverRgb,
        !s.hasPlayedTrack || !s.isPlaying,
        s.activeSecondaryRgb,
        s.customAccentRgb,
      );
      set({ accentMode });
      persistCurrentSettings();
    },

    setAccentColorSource: (accentColorSource) => {
      const normalized = normalizeAccentColorSource(accentColorSource);
      set({ accentColorSource: normalized });
      const s = get();
      if (s.currentTrackRaw) {
        const { primaryRgb, secondaryRgb } = applyTrackAccent(
          s.currentTrackRaw,
          !s.hasPlayedTrack || !s.isPlaying,
          s.activeCoverRgb,
        );
        set({ activeCoverRgb: primaryRgb, activeSecondaryRgb: secondaryRgb });
      }
      persistCurrentSettings();
    },

    setCustomAccentColor: (rgb, sourceLabel = null) => {
      const s = get();
      applyAccentCss(
        "custom",
        s.activeCoverRgb,
        !s.hasPlayedTrack || !s.isPlaying,
        s.activeSecondaryRgb,
        rgb,
      );
      set({
        accentMode: "custom",
        customAccentRgb: rgb,
        customAccentSourceLabel: sourceLabel,
      });
      persistCurrentSettings();
    },

    setAccentFromTrack: async (track) => {
      let rgbStr: string | null = null;
      const fromHex = parseHexToRgb(track.accentColor);
      const yandexRgb = fromHex
        ? `${fromHex[0]}, ${fromHex[1]}, ${fromHex[2]}`
        : null;

      if (get().accentColorSource === "yandex") {
        if (yandexRgb) {
          rgbStr = yandexRgb;
        } else if (track.coverUrl) {
          try {
            const pal = await extractCoverPalette(
              track.coverUrl,
              get().developerConfig.coverPalette,
            );
            if (pal) {
              rgbStr = `${pal.primary[0]}, ${pal.primary[1]}, ${pal.primary[2]}`;
            }
          } catch {
            // fallback below
          }
        }
      } else {
        if (track.coverUrl) {
          try {
            const pal = await extractCoverPalette(
              track.coverUrl,
              get().developerConfig.coverPalette,
            );
            if (pal) {
              rgbStr = `${pal.primary[0]}, ${pal.primary[1]}, ${pal.primary[2]}`;
            }
          } catch {
            // fallback to accentColor if available
          }
        }
        if (!rgbStr && yandexRgb) {
          rgbStr = yandexRgb;
        }
      }

      if (!rgbStr) {
        rgbStr = get().activeCoverRgb ?? get().customAccentRgb;
      }
      get().setCustomAccentColor(rgbStr, `${track.title} — ${track.artist}`);
    },

    setFckCensorEnabled: (fckCensorEnabled) => {
      set({ fckCensorEnabled });
      persistCurrentSettings();
      if (isTauriRuntime()) {
        void tauriApi.setFckCensorEnabled(fckCensorEnabled).catch(() => {});
      }
    },

    refreshFckCensorIds: async () => {
      if (!isTauriRuntime()) return 0;
      const count = await tauriApi.refreshFckCensorList();
      const ids = await tauriApi.getFckCensorTrackIds();
      set({ fckCensorIds: new Set(ids) });
      return count;
    },

    setTimelineWaveMode: (timelineWaveMode) => {
      set({ timelineWaveMode });
      persistCurrentSettings();
    },

    setPlayerBarTimelineStyle: (playerBarTimelineStyle) => {
      set({ playerBarTimelineStyle });
      persistCurrentSettings();
    },

    setNowPlayingTimelineStyle: (nowPlayingTimelineStyle) => {
      set({ nowPlayingTimelineStyle });
      persistCurrentSettings();
    },

    setTimelineAccentColor: (timelineAccentColor) => {
      set({ timelineAccentColor });
      persistCurrentSettings();
    },

    setPlayerBarStyle: (playerBarStyle) => {
      set({ playerBarStyle });
      persistCurrentSettings();
    },

    setPlayerFillEdgeEffect: (playerFillEdgeEffect) => {
      set({ playerFillEdgeEffect });
      persistCurrentSettings();
    },

    setPlayerBarInset: (playerBarInset) => {
      set({ playerBarInset });
      persistCurrentSettings();
    },

    setAnimationFps: (animationFps) => {
      set({ animationFps });
      persistCurrentSettings();
    },

    setRenderQuality: (renderQuality) => {
      set({ renderQuality });
      persistCurrentSettings();
    },

    setReducedMotion: (reducedMotion) => {
      set({ reducedMotion });
      persistCurrentSettings();
    },

    setPowerSavingMode: (mode) => {
      const powerSavingMode = normalizePowerSavingMode(mode);
      set((s) => {
        const eff = computeEffectivePowerSaving(
          {
            mode: powerSavingMode,
            onCellular: s.powerSavingOnCellular,
            batteryThreshold: s.powerSavingBatteryThreshold,
            disableOnCharge: s.powerSavingDisableOnCharge,
          },
          s.powerDeviceState,
        );
        return {
          powerSavingMode,
          effectivePowerSaving: eff.active,
          effectivePowerSavingReason: eff.reason,
        };
      });
      persistCurrentSettings();
    },

    setPowerSavingOnCellular: (powerSavingOnCellular) => {
      set((s) => {
        const eff = computeEffectivePowerSaving(
          {
            mode: s.powerSavingMode,
            onCellular: powerSavingOnCellular,
            batteryThreshold: s.powerSavingBatteryThreshold,
            disableOnCharge: s.powerSavingDisableOnCharge,
          },
          s.powerDeviceState,
        );
        return {
          powerSavingOnCellular,
          effectivePowerSaving: eff.active,
          effectivePowerSavingReason: eff.reason,
        };
      });
      persistCurrentSettings();
    },

    setPowerSavingBatteryThreshold: (threshold) => {
      const powerSavingBatteryThreshold = normalizePowerSavingBatteryThreshold(threshold);
      set((s) => {
        const eff = computeEffectivePowerSaving(
          {
            mode: s.powerSavingMode,
            onCellular: s.powerSavingOnCellular,
            batteryThreshold: powerSavingBatteryThreshold,
            disableOnCharge: s.powerSavingDisableOnCharge,
          },
          s.powerDeviceState,
        );
        return {
          powerSavingBatteryThreshold,
          effectivePowerSaving: eff.active,
          effectivePowerSavingReason: eff.reason,
        };
      });
      persistCurrentSettings();
    },

    setPowerSavingDisableOnCharge: (powerSavingDisableOnCharge) => {
      set((s) => {
        const eff = computeEffectivePowerSaving(
          {
            mode: s.powerSavingMode,
            onCellular: s.powerSavingOnCellular,
            batteryThreshold: s.powerSavingBatteryThreshold,
            disableOnCharge: powerSavingDisableOnCharge,
          },
          s.powerDeviceState,
        );
        return {
          powerSavingDisableOnCharge,
          effectivePowerSaving: eff.active,
          effectivePowerSavingReason: eff.reason,
        };
      });
      persistCurrentSettings();
    },

    updatePowerDeviceState: (partial) => {
      set((s) => {
        const nextDevice: PowerDeviceState = {
          ...s.powerDeviceState,
          ...partial,
        };
        const eff = computeEffectivePowerSaving(
          {
            mode: s.powerSavingMode,
            onCellular: s.powerSavingOnCellular,
            batteryThreshold: s.powerSavingBatteryThreshold,
            disableOnCharge: s.powerSavingDisableOnCharge,
          },
          nextDevice,
        );
        return {
          powerDeviceState: nextDevice,
          effectivePowerSaving: eff.active,
          effectivePowerSavingReason: eff.reason,
        };
      });
    },

    setVolumeDisplayMode: (volumeDisplayMode) => {
      set({ volumeDisplayMode });
      persistCurrentSettings();
    },

    setVolumeCurve: (volumeCurve) => {
      const normalized = normalizeVolumeCurve(volumeCurve);
      audioEngine.setVolumeCurve(normalized);
      set({ volumeCurve: normalized });
      persistCurrentSettings();
    },

    setNpFocusDelaySec: (sec) => {
      set({ npFocusDelaySec: normalizeNpFocusDelay(sec) });
      persistCurrentSettings();
    },

    setNpFocusExitByGesture: (npFocusExitByGesture) => {
      set(
        npFocusExitByGesture
          ? { npFocusExitByGesture: true, npFocusExitByButtonOnly: false }
          : { npFocusExitByGesture: false },
      );
      persistCurrentSettings();
    },

    setNpFocusExitByButtonOnly: (npFocusExitByButtonOnly) => {
      set(
        npFocusExitByButtonOnly
          ? { npFocusExitByButtonOnly: true, npFocusExitByGesture: false }
          : { npFocusExitByButtonOnly: false },
      );
      persistCurrentSettings();
    },

    setNpFocusMode: (mode) => {
      const normalized = normalizeNpFocusMode(mode);
      set(
        normalized === "custom"
          ? { npFocusMode: normalized }
          : { npFocusMode: normalized, npLayoutEditorOpen: false },
      );
      persistCurrentSettings();
    },

    setNpStandardCleanLyrics: (npStandardCleanLyrics) => {
      set({ npStandardCleanLyrics });
      persistCurrentSettings();
    },

    setNpStandardControlsOnCover: (npStandardControlsOnCover) => {
      set({ npStandardControlsOnCover });
      persistCurrentSettings();
    },

    setNpButtonLayout: (layout) => {
      set({ npButtonLayout: normalizeNpButtonLayout(layout) });
      persistCurrentSettings();
    },

    resetNpButtonLayout: () => {
      set({
        npButtonLayout: {
          top: [...DEFAULT_NP_BUTTON_LAYOUT.top],
          primary: [...DEFAULT_NP_BUTTON_LAYOUT.primary],
          capsule: [...DEFAULT_NP_BUTTON_LAYOUT.capsule],
          hidden: [...DEFAULT_NP_BUTTON_LAYOUT.hidden],
        },
      });
      persistCurrentSettings();
    },

    setNpCustomLayout: (layout) => {
      set({ npCustomLayout: normalizeNpCustomLayout(layout) });
      persistCurrentSettings();
    },

    saveNpCustomPreset: (name, layout) => {
      const s = get();
      const trimmed = name.trim().slice(0, 60) || `Пресет ${s.npCustomPresets.length + 1}`;
      const preset: NpCustomLayoutPreset = {
        id: `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        updatedAt: Date.now(),
        layout: cloneLayoutConfig(normalizeNpCustomLayout(layout ?? s.npCustomLayout)),
      };
      set({
        npCustomPresets: [preset, ...s.npCustomPresets].slice(0, 24),
        npActivePresetId: preset.id,
        npCustomLayout: cloneLayoutConfig(preset.layout),
      });
      persistCurrentSettings();
      return preset;
    },

    updateNpCustomPreset: (id, patch) => {
      const s = get();
      const next = s.npCustomPresets.map((p) => {
        if (p.id !== id) return p;
        return {
          ...p,
          name:
            patch.name !== undefined && patch.name.trim()
              ? patch.name.trim().slice(0, 60)
              : p.name,
          layout:
            patch.layout !== undefined
              ? cloneLayoutConfig(normalizeNpCustomLayout(patch.layout))
              : p.layout,
          updatedAt: Date.now(),
        };
      });
      set({ npCustomPresets: next });
      persistCurrentSettings();
    },

    deleteNpCustomPreset: (id) => {
      const s = get();
      const next = s.npCustomPresets.filter((p) => p.id !== id);
      set({
        npCustomPresets: next,
        npActivePresetId: s.npActivePresetId === id ? null : s.npActivePresetId,
      });
      persistCurrentSettings();
    },

    applyNpCustomPreset: (id) => {
      const s = get();
      const found = s.npCustomPresets.find((p) => p.id === id);
      if (!found) return;
      set({
        npCustomLayout: cloneLayoutConfig(found.layout),
        npActivePresetId: found.id,
      });
      persistCurrentSettings();
    },

    openNpLayoutEditor: () => {
      if (isMobilePlatform()) return;
      set({
        npFocusMode: "custom",
        nowPlayingOpen: true,
        settingsModal: null,
        npLayoutEditorOpen: true,
      });
      persistCurrentSettings();
    },

    closeNpLayoutEditor: () => {
      set({ npLayoutEditorOpen: false });
    },

    setNpFocusCoverScale: (scale) => {
      set({ npFocusCoverScale: clampRange(scale, 1, 1.35, 1.15) });
      persistCurrentSettings();
    },

    setNpFocusLyricsScale: (scale) => {
      set({ npFocusLyricsScale: clampRange(scale, 1, 1.6, 1.25) });
      persistCurrentSettings();
    },

    setNpModernProgressPos: (pos) => {
      set({ npModernProgressPos: normalizeNpModernProgressPos(pos) });
      persistCurrentSettings();
    },

    setNpModernLyricsAlign: (align) => {
      set({ npModernLyricsAlign: normalizeNpLyricsAlign(align) });
      persistCurrentSettings();
    },

    setNpModernNoLyricsPosition: (pos) => {
      set({ npModernNoLyricsPosition: normalizeNpModernNoLyricsPos(pos) });
      persistCurrentSettings();
    },

    setNpCoverEffect: (effect) => {
      set({ npCoverEffect: normalizeNpCoverEffect(effect) });
      persistCurrentSettings();
    },

    setNpCoverDissolveStrength: (strength) => {
      set({ npCoverDissolveStrength: clampRange(strength, 0.2, 1, 0.65) });
      persistCurrentSettings();
    },

    setNpCoverDissolveSpeed: (speed) => {
      set({ npCoverDissolveSpeed: clampRange(speed, 0.2, 3, 1) });
      persistCurrentSettings();
    },

    setNpCoverDissolveAudioReactive: (npCoverDissolveAudioReactive) => {
      set({ npCoverDissolveAudioReactive });
      persistCurrentSettings();
    },

    setNpCoverPulseStrength: (strength) => {
      set({ npCoverPulseStrength: clampRange(strength, 0.3, 1, 0.7) });
      persistCurrentSettings();
    },

    setNpCoverTiltEnabled: (npCoverTiltEnabled) => {
      set({ npCoverTiltEnabled });
      persistCurrentSettings();
    },

    setNpCoverTiltMaxDeg: (deg) => {
      set({ npCoverTiltMaxDeg: Math.round(clampRange(deg, 5, 30, 14)) });
      persistCurrentSettings();
    },

    setNpCoverTiltSensitivity: (value) => {
      set({ npCoverTiltSensitivity: clampRange(value, 0.4, 2.0, 1.0) });
      persistCurrentSettings();
    },

    setNpCoverTiltSmoothing: (value) => {
      set({ npCoverTiltSmoothing: clampRange(value, 0.05, 0.35, 0.14) });
      persistCurrentSettings();
    },

    setNpCoverTiltGlare: (npCoverTiltGlare) => {
      set({ npCoverTiltGlare });
      persistCurrentSettings();
    },

    setNpCoverTiltAutoRecenter: (npCoverTiltAutoRecenter) => {
      set({ npCoverTiltAutoRecenter });
      persistCurrentSettings();
    },

    setNpCoverTiltInvert: (npCoverTiltInvert) => {
      set({ npCoverTiltInvert });
      persistCurrentSettings();
    },

    setNpShowArtistAvatars: (npShowArtistAvatars) => {
      set({ npShowArtistAvatars });
      persistCurrentSettings();
    },

    setHotkeyHudLayout: (hotkeyHudLayout) => {
      set({ hotkeyHudLayout });
      persistCurrentSettings();
    },

    setHotkeyHudEdge: (hotkeyHudEdge) => {
      set({ hotkeyHudEdge });
      persistCurrentSettings();
    },

    setHotkeyHudMonitor: (hotkeyHudMonitor) => {
      set({ hotkeyHudMonitor: hotkeyHudMonitor.trim() || "active" });
      persistCurrentSettings();
    },

    setBackdropEnabled: (backdropEnabled) => {
      set({
        backdropEnabled,
        backdropStyle: backdropEnabled ? "shader" : "off",
      });
      persistCurrentSettings();
    },

    setBackdropStyle: (backdropStyle) => {
      set({ backdropStyle, backdropEnabled: backdropStyle !== "off" });
      persistCurrentSettings();
    },

    setBackdropScope: (backdropScope) => {
      set({ backdropScope });
      persistCurrentSettings();
    },

    setBackdropDimOnPause: (backdropDimOnPause) => {
      set({ backdropDimOnPause });
      persistCurrentSettings();
    },

    setBackdropNoise: (backdropNoise) => {
      set({ backdropNoise });
      persistCurrentSettings();
    },

    setBackdropChromeFill: (val) => {
      const clamped = Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 0;
      set({ backdropChromeFill: clamped });
      persistCurrentSettings();
    },

    setBackdropChromeSize: (val) => {
      const clamped = Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 0.5;
      set({ backdropChromeSize: clamped });
      persistCurrentSettings();
    },

    setBackdropChromeEdgeGlow: (val) => {
      const clamped = Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 1;
      set({ backdropChromeEdgeGlow: clamped });
      persistCurrentSettings();
    },

    setDeveloperMode: (developerMode) => {
      set({ developerMode });
      persistCurrentSettings();
    },

    setDeveloperConfig: (config) => {
      const next = normalizeDeveloperConfig(config);
      set({ developerConfig: next });
      persistCurrentSettings();
      clearCoverPaletteCache();
      const cur = get();
      const coverUrl = cur.currentTrackRaw?.coverUrl ?? cur.currentCoverUrl;
      if (
        coverUrl &&
        cur.accentMode === "dynamic" &&
        cur.accentColorSource === "cover"
      ) {
        const trackId = cur.currentTrack.id;
        void extractCoverPalette(coverUrl, next.coverPalette).then((pal) => {
          if (!pal) return;
          const latest = get();
          if (latest.currentTrack.id !== trackId) return;
          const pStr = `${pal.primary[0]}, ${pal.primary[1]}, ${pal.primary[2]}`;
          const sStr = `${pal.secondary[0]}, ${pal.secondary[1]}, ${pal.secondary[2]}`;
          applyAccentCss(
            latest.accentMode,
            pStr,
            !latest.hasPlayedTrack || !latest.isPlaying,
            sStr,
            latest.customAccentRgb,
          );
          set({ activeCoverRgb: pStr, activeSecondaryRgb: sStr });
        });
      }
    },

    patchDeveloperConfig: (section, patch) => {
      const cur = get().developerConfig;
      const next = normalizeDeveloperConfig({
        ...cur,
        [section]: {
          ...cur[section],
          ...patch,
        },
      });
      set({ developerConfig: next });
      persistCurrentSettings();
      if (section === "coverPalette") {
        clearCoverPaletteCache();
        const state = get();
        const coverUrl = state.currentTrackRaw?.coverUrl ?? state.currentCoverUrl;
        if (
          coverUrl &&
          state.accentMode === "dynamic" &&
          state.accentColorSource === "cover"
        ) {
          const trackId = state.currentTrack.id;
          void extractCoverPalette(coverUrl, next.coverPalette).then((pal) => {
            if (!pal) return;
            const latest = get();
            if (latest.currentTrack.id !== trackId) return;
            const pStr = `${pal.primary[0]}, ${pal.primary[1]}, ${pal.primary[2]}`;
            const sStr = `${pal.secondary[0]}, ${pal.secondary[1]}, ${pal.secondary[2]}`;
            applyAccentCss(
              latest.accentMode,
              pStr,
              !latest.hasPlayedTrack || !latest.isPlaying,
              sStr,
              latest.customAccentRgb,
            );
            set({ activeCoverRgb: pStr, activeSecondaryRgb: sStr });
          });
        }
      }
    },

    resetDeveloperConfig: (section) => {
      if (!section) {
        set({
          developerConfig: normalizeDeveloperConfig(DEFAULT_DEVELOPER_CONFIG),
        });
      } else {
        const cur = get().developerConfig;
        set({
          developerConfig: normalizeDeveloperConfig({
            ...cur,
            [section]: { ...DEFAULT_DEVELOPER_CONFIG[section] },
          }),
        });
      }
      persistCurrentSettings();
      if (!section || section === "coverPalette") {
        clearCoverPaletteCache();
        const state = get();
        const coverUrl = state.currentTrackRaw?.coverUrl ?? state.currentCoverUrl;
        if (
          coverUrl &&
          state.accentMode === "dynamic" &&
          state.accentColorSource === "cover"
        ) {
          const trackId = state.currentTrack.id;
          void extractCoverPalette(
            coverUrl,
            state.developerConfig.coverPalette,
          ).then((pal) => {
            if (!pal) return;
            const latest = get();
            if (latest.currentTrack.id !== trackId) return;
            const pStr = `${pal.primary[0]}, ${pal.primary[1]}, ${pal.primary[2]}`;
            const sStr = `${pal.secondary[0]}, ${pal.secondary[1]}, ${pal.secondary[2]}`;
            applyAccentCss(
              latest.accentMode,
              pStr,
              !latest.hasPlayedTrack || !latest.isPlaying,
              sStr,
              latest.customAccentRgb,
            );
            set({ activeCoverRgb: pStr, activeSecondaryRgb: sStr });
          });
        }
      }
    },

    setWaveVisualStyle: (waveVisualStyle) => {
      set({ waveVisualStyle });
      persistCurrentSettings();
    },

    setWaveTitleInvert: (waveTitleInvert) => {
      set({ waveTitleInvert });
      persistCurrentSettings();
    },

    setWaveTitleInvertMode: (waveTitleInvertMode) => {
      set({ waveTitleInvertMode: normalizeWaveTitleInvertMode(waveTitleInvertMode) });
      persistCurrentSettings();
    },

    setWaveTitleInvertStrength: (waveTitleInvertStrength) => {
      set({
        waveTitleInvertStrength: clampWaveTitleInvertStrength(
          waveTitleInvertStrength,
        ),
      });
      persistCurrentSettings();
    },

    setWideLayout: (wideLayout) => {
      set({ wideLayout });
      persistCurrentSettings();
    },

    setHideTabLabels: (hideTabLabels) => {
      set({ hideTabLabels });
      persistCurrentSettings();
    },

    setEndlessStream: (endlessStream) => {
      set({ endlessStream });
      persistCurrentSettings();
    },

    setWaveHistoryWindow: (count) => {
      const waveHistoryWindow = clampWaveHistoryWindow(count);
      const prev = get();
      if (prev.waveActive) {
        const { excludeIds, excludeKeys } = buildWaveExcludeSets({
          stationId: prev.waveStationId,
          queue: prev.queue,
          queueIndex: prev.queueIndex,
          currentTrackId: prev.currentTrackRaw?.id ?? null,
          currentTrackKey: prev.currentTrackRaw
            ? normalizeTrackKey(prev.currentTrackRaw)
            : null,
          playHistory: prev.playHistory,
          persistedWaveHistory,
          dislikedIds: resolveSkipDislikedSet(
            prev.skipDislikedTracks,
            prev.dislikedIds,
          ),
          sourceTrackIds: waveSourceTrackIds,
          playedInWaveIds: wavePlayedIds,
          playedInWaveKeys: wavePlayedKeys,
          waveHistoryWindow,
          waveNoRepeat: prev.waveNoRepeat,
        });
        // Exclude upcoming items only if they hit history/played/source (not upcomingIds itself)
        const historyBlockIds = new Set<string>(
          resolveSkipDislikedSet(prev.skipDislikedTracks, prev.dislikedIds),
        );
        const historyBlockKeys = new Set<string>();
        const protectedEnd = Math.min(
          prev.queue.length,
          Math.max(0, prev.queueIndex + 1 + prev.userQueueCount),
        );
        for (const t of prev.playHistory.slice(0, waveHistoryWindow)) {
          historyBlockIds.add(t.id);
          historyBlockKeys.add(normalizeTrackKey(t));
        }
        for (const e of persistedWaveHistory.slice(0, waveHistoryWindow)) {
          historyBlockIds.add(e.id);
          historyBlockKeys.add(e.key);
        }
        if (prev.waveNoRepeat) {
          for (const id of wavePlayedIds) historyBlockIds.add(id);
          for (const k of wavePlayedKeys) historyBlockKeys.add(k);
        }
        void excludeIds;
        void excludeKeys;
        const pruned = pruneWaveTailForNoRepeat(
          prev.queue,
          prev.queueIndex,
          prev.userQueueCount,
          historyBlockIds,
          historyBlockKeys,
        );
        set({ waveHistoryWindow, queue: pruned });
        persistCurrentSettings();
        if (protectedEnd <= pruned.length) {
          void ensureWaveBuffer();
        }
        return;
      }
      set({ waveHistoryWindow });
      persistCurrentSettings();
    },

    setWaveNoRepeat: (waveNoRepeat) => {
      const prev = get();
      if (waveNoRepeat && prev.waveActive) {
        const blockIds = new Set<string>(wavePlayedIds);
        const blockKeys = new Set<string>(wavePlayedKeys);
        for (const e of persistedWaveHistory) {
          blockIds.add(e.id);
          blockKeys.add(e.key);
        }
        const pruned = pruneWaveTailForNoRepeat(
          prev.queue,
          prev.queueIndex,
          prev.userQueueCount,
          blockIds,
          blockKeys,
        );
        set({ waveNoRepeat, queue: pruned });
        persistCurrentSettings();
        void ensureWaveBuffer();
        return;
      }
      set({ waveNoRepeat });
      persistCurrentSettings();
    },

    dismissWaveNotice: () => {
      if (waveNoticeTimer !== null) {
        window.clearTimeout(waveNoticeTimer);
        waveNoticeTimer = null;
      }
      set({ waveNotice: null });
    },

    setUiScale: (patch) => {
      const next = mergeUiScale({ ...get().uiScale, ...patch });
      applyUiScaleCss(next);
      set({ uiScale: next });
      persistCurrentSettings();
    },

    resetUiScale: () => {
      applyUiScaleCss(DEFAULT_UI_SCALE);
      set({ uiScale: DEFAULT_UI_SCALE });
      persistCurrentSettings();
    },

    setAutoDownloadLiked: (autoDownloadLiked) => {
      set({ autoDownloadLiked });
      persistCurrentSettings();
    },

    setAutoDownloadMaxSizeMb: (mb) => {
      set({ autoDownloadMaxSizeMb: Math.max(0, Math.round(mb)) });
      persistCurrentSettings();
      void get().pruneAutoDownloadedTracks();
    },

    setAutoDownloadMaxTracks: (count) => {
      set({ autoDownloadMaxTracks: Math.max(0, Math.round(count)) });
      persistCurrentSettings();
      void get().pruneAutoDownloadedTracks();
    },

    setAutoDownloadMaxDurationMin: (min) => {
      set({ autoDownloadMaxDurationMin: Math.max(0, Math.round(min)) });
      persistCurrentSettings();
    },

    setAutoDownloadStaleDays: (days) => {
      set({ autoDownloadStaleDays: Math.max(0, Math.round(days)) });
      persistCurrentSettings();
      void get().pruneAutoDownloadedTracks();
    },

    setAutoDownloadQuality: (quality) => {
      set({ autoDownloadQuality: normalizeAutoDownloadQuality(quality) });
      persistCurrentSettings();
    },

    setWinTaskbarCoverPreview: (winTaskbarCoverPreview) => {
      set({ winTaskbarCoverPreview });
      persistCurrentSettings();
    },

    moveLyricsProvider: (id, dir) => {
      set((state) => {
        const list = [...state.lyricsProviders];
        const idx = list.findIndex((p) => p.id === id);
        if (idx < 0) return state;
        const target = idx + dir;
        if (target < 0 || target >= list.length) return state;
        const [item] = list.splice(idx, 1);
        list.splice(target, 0, item);
        return { lyricsProviders: list };
      });
      persistCurrentSettings();
    },

    toggleLyricsProvider: (id) => {
      set((state) => {
        const next = state.lyricsProviders.map((p) =>
          p.id === id ? { ...p, enabled: !p.enabled } : p,
        );
        // Ensure at least one provider remains enabled
        if (!next.some((p) => p.enabled)) return state;
        return { lyricsProviders: next };
      });
      persistCurrentSettings();
    },

    setPreferWordSync: (preferWordSync) => {
      set({ preferWordSync });
      persistCurrentSettings();
    },

    setSimulateWordSync: (simulateWordSync) => {
      set({ simulateWordSync });
      persistCurrentSettings();
    },

    setLyricsOffsetSec: (offsetSec) => {
      set({ lyricsOffsetSec: roundLyricsOffset(offsetSec) });
      persistCurrentSettings();
    },

    setLyricsTranslateEnabled: (enabled) => {
      set({ lyricsTranslateEnabled: enabled });
      persistCurrentSettings();
    },

    setLyricsTranslateProvider: (provider) => {
      set({ lyricsTranslateProvider: normalizeTranslateProvider(provider) });
      persistCurrentSettings();
    },

    setLyricsTranslateTargetLang: (lang) => {
      set({ lyricsTranslateTargetLang: normalizeTranslateTargetLang(lang) });
      persistCurrentSettings();
    },

    setLyricsQuoteModalOpen: (open) => {
      set({ lyricsQuoteModalOpen: open });
    },

    setTrackLyricsOverride: (track, patch) => {
      if (!track.id || track.id === "idle") return;
      const now = Date.now();
      set((state) => {
        const existing = state.trackLyricsOverrides[track.id];
        const nextOffset =
          patch.offsetSec !== undefined
            ? roundLyricsOffset(patch.offsetSec)
            : (existing?.offsetSec ?? 0);
        const nextSyncMode =
          patch.syncMode !== undefined
            ? patch.syncMode
            : (existing?.syncMode ?? "default");
        const nextProviderId =
          patch.providerId !== undefined
            ? patch.providerId
            : (existing?.providerId ?? null);

        const nextMap = { ...state.trackLyricsOverrides };
        if (
          nextOffset === 0 &&
          nextSyncMode === "default" &&
          nextProviderId === null
        ) {
          delete nextMap[track.id];
          lyricsSyncCache[track.id] = { value: null, updatedAtMs: now };
        } else {
          const entry: TrackLyricsOverride = {
            trackId: track.id,
            title: track.title || existing?.title || i18n.t("store.bez_nazvaniya"),
            artist: track.artist || existing?.artist || "",
            coverUrl:
              track.coverUrl !== undefined
                ? track.coverUrl
                : (existing?.coverUrl ?? null),
            offsetSec: nextOffset,
            syncMode: nextSyncMode,
            providerId: nextProviderId,
            updatedAt: now,
          };
          nextMap[track.id] = entry;
          lyricsSyncCache[track.id] = { value: entry, updatedAtMs: now };
        }
        return { trackLyricsOverrides: nextMap };
      });
      persistCurrentSettings();
      syncLyricsEntriesToDb();
    },

    resetTrackLyricsOverride: (trackId) => {
      const now = Date.now();
      set((state) => {
        if (!state.trackLyricsOverrides[trackId]) return state;
        const nextMap = { ...state.trackLyricsOverrides };
        delete nextMap[trackId];
        return { trackLyricsOverrides: nextMap };
      });
      lyricsSyncCache[trackId] = { value: null, updatedAtMs: now };
      persistCurrentSettings();
      syncLyricsEntriesToDb();
    },

    resetAllTrackLyricsOverrides: () => {
      const now = Date.now();
      const prevIds = Object.keys(get().trackLyricsOverrides);
      for (const id of prevIds) {
        lyricsSyncCache[id] = { value: null, updatedAtMs: now };
      }
      set({ trackLyricsOverrides: {} });
      persistCurrentSettings();
      syncLyricsEntriesToDb();
    },

    pushRecentItem: (item) =>
      set((state) => {
        const next = [
          item,
          ...state.recentItems.filter((r) => r.id !== item.id),
        ].slice(0, 20);
        saveRecents(next);
        return { recentItems: next };
      }),

    setStartupMode: (startupMode) => {
      set({ startupMode });
      persistCurrentSettings();
    },

    setYnisonStartupMode: (ynisonStartupMode) => {
      set({ ynisonStartupMode });
      persistCurrentSettings();
    },

    hideYnisonDevice: (deviceId) => {
      const cur = get().hiddenYnisonDeviceIds;
      if (cur.includes(deviceId)) return;
      set({ hiddenYnisonDeviceIds: [...cur, deviceId] });
      persistCurrentSettings();
    },

    unhideAllYnisonDevices: () => {
      set({ hiddenYnisonDeviceIds: [] });
      persistCurrentSettings();
    },

    setCloseToTray: (closeToTray) => {
      set({ closeToTray });
      persistCurrentSettings();
      if (isTauriRuntime()) {
        void tauriApi.setTrayBehavior(closeToTray).catch(() => {});
      }
    },

    setLanguage: (rawLang) => {
      const language = rawLang.trim() || "auto";
      set({ language });
      persistCurrentSettings();
      void changeAppLanguage(language).then((effective) => {
        if (isTauriRuntime() && !isMobilePlatform()) {
          void tauriApi
            .setAppLanguage(effective, buildSystemLabels())
            .catch(() => {});
        }
      });
    },

    setHighPriorityBackground: (highPriorityBackground) => {
      set({
        highPriorityBackground,
        appInBackground: highPriorityBackground
          ? false
          : typeof document !== "undefined"
            ? document.hidden
            : false,
      });
      persistCurrentSettings();
      if (isTauriRuntime() && !isMobilePlatform()) {
        void tauriApi
          .setHighPriorityBackground(highPriorityBackground)
          .catch(() => {});
      }
    },

    setSkipDislikedTracks: (skipDislikedTracks) => {
      set({ skipDislikedTracks });
      persistCurrentSettings();
    },

    setOfflineFallbackEnabled: (offlineFallbackEnabled) => {
      if (!offlineFallbackEnabled) {
        resetOfflineFallback();
      }
      set({ offlineFallbackEnabled });
      persistCurrentSettings();
    },

    setSmartPauseEnabled: (smartPauseEnabled) => {
      set({ smartPauseEnabled });
      persistCurrentSettings();
    },

    setSmartPauseOnZeroVolume: (smartPauseOnZeroVolume) => {
      set({ smartPauseOnZeroVolume });
      persistCurrentSettings();
    },

    setSmartPauseResumeFromZeroVolume: (smartPauseResumeFromZeroVolume) => {
      set({ smartPauseResumeFromZeroVolume });
      persistCurrentSettings();
    },

    setSmartPauseRestoreVolumeOnPlay: (smartPauseRestoreVolumeOnPlay) => {
      set({ smartPauseRestoreVolumeOnPlay });
      persistCurrentSettings();
    },

    setSmartPauseRestoreVolumeMode: (mode) => {
      set({
        smartPauseRestoreVolumeMode: normalizeSmartPauseRestoreVolumeMode(mode),
      });
      persistCurrentSettings();
    },

    setSmartPauseResumeOnSeek: (smartPauseResumeOnSeek) => {
      set({ smartPauseResumeOnSeek });
      persistCurrentSettings();
    },

    beginVolumeGesture: () => {
      volumeGestureActive = true;
      clearVolumeGestureTimer();
      const curVol = get().volume;
      volumeGestureStart = !isZeroVolume(curVol) ? curVol : null;
    },

    endVolumeGesture: () => {
      volumeGestureActive = false;
      clearVolumeGestureTimer();
      volumeGestureStart = null;
    },

    setShowQuickAccessDock: (showQuickAccessDock) => {
      set({ showQuickAccessDock });
      persistCurrentSettings();
    },

    setHighlightNewReleases: (highlightNewReleases) => {
      set({ highlightNewReleases });
      persistCurrentSettings();
    },

    setUseNativeTitlebar: (useNativeTitlebar) => {
      set({ useNativeTitlebar });
      persistCurrentSettings();
    },

    setTitlebarShowPlaybackInfo: (titlebarShowPlaybackInfo) => {
      set({ titlebarShowPlaybackInfo });
      persistCurrentSettings();
    },

    setTitlebarShowVersion: (titlebarShowVersion) => {
      set({ titlebarShowVersion });
      persistCurrentSettings();
    },

    setRememberWindowState: (rememberWindowState) => {
      set({ rememberWindowState });
      persistCurrentSettings();
    },

    setLockWindowInFullscreen: (lockWindowInFullscreen) => {
      set({ lockWindowInFullscreen });
      persistCurrentSettings();
    },

    setWindowDragLocked: (windowDragLocked) => {
      set({ windowDragLocked });
    },

    setDiscordRpcEnabled: (discordRpcEnabled) => {
      set({ discordRpcEnabled });
      persistCurrentSettings();
    },

    setDiscordClientId: (discordClientId) => {
      set({ discordClientId });
      persistCurrentSettings();
    },

    setDiscordShowButton: (discordShowButton) => {
      set({ discordShowButton });
      persistCurrentSettings();
    },

    setCrossfadeSec: (sec) => {
      const crossfadeSec = Math.max(0, Math.min(12, Math.round(sec)));
      audioEngine.setCrossfadeSec(crossfadeSec);
      set({ crossfadeSec });
      persistCurrentSettings();
    },

    setAudioOutputId: (audioOutputId) => {
      set({ audioOutputId });
      void audioEngine.setOutputDevice(audioOutputId);
      persistCurrentSettings();
    },

    setSleepTimer: (mode, minutes) => {
      if (mode === "off") {
        set({ sleepTimerMode: "off", sleepTimerEndsAt: null });
      } else if (mode === "end_of_track") {
        set({ sleepTimerMode: "end_of_track", sleepTimerEndsAt: null });
      } else {
        const mins = Math.max(1, minutes ?? 30);
        set({
          sleepTimerMode: "countdown",
          sleepTimerEndsAt: Date.now() + mins * 60_000,
        });
      }
    },

    syncGlobalHotkeysToBackend: async () => {
      if (!isTauriRuntime()) return;
      const state = get();
      if (state.bootstrap?.platform === "android") return;
      try {
        const errs = await tauriApi.syncGlobalHotkeys(state.globalHotkeys);
        const errMap: Record<string, string> = {};
        for (const e of errs) {
          errMap[e.id] = e.error;
        }
        set({ hotkeyErrors: errMap });
      } catch {
        // ignore
      }
    },

    addGlobalHotkey: (binding) => {
      set((state) => ({
        globalHotkeys: [...state.globalHotkeys, binding],
      }));
      persistCurrentSettings();
      void get().syncGlobalHotkeysToBackend();
    },

    updateGlobalHotkey: (id, patch) => {
      set((state) => ({
        globalHotkeys: state.globalHotkeys.map((b) =>
          b.id === id ? { ...b, ...patch } : b,
        ),
      }));
      persistCurrentSettings();
      void get().syncGlobalHotkeysToBackend();
    },

    removeGlobalHotkey: (id) => {
      set((state) => ({
        globalHotkeys: state.globalHotkeys.filter((b) => b.id !== id),
      }));
      persistCurrentSettings();
      void get().syncGlobalHotkeysToBackend();
    },

    executeHotkeyAction: (action, value, displayMode) => {
      const state = get();
      const mode: HotkeyDisplayMode = displayMode ?? "app";
      const clampStep = (v: number | null | undefined, fallback: number) =>
        Math.max(1, Math.min(100, Number.isFinite(v) ? Number(v) : fallback));

      const applyHotkeyVolume = (raw: number) => {
        const next = Math.max(0, Math.min(1, Math.round(raw * 100) / 100));
        const pct = Math.round(next * 100);
        state.setVolume(next);
        state.triggerHotkeyHud(
          {
            kind: "volume",
            title: pct === 0 ? i18n.t("store.zvuk_vyklyuchen") : i18n.t("store.gromkost"),
            progress: pct,
            badge: `${pct}%`,
          },
          mode,
        );
      };

      const emitTrackChangeHud = (
        beforeId: string,
        beforeQueueIdx: number,
        kind: "track_next" | "track_prev",
        badge: string,
        promise: Promise<void>,
      ) => {
        const showFromState = (s: AppStore) => {
          if (s.currentTrack.id === "idle") return;
          s.triggerHotkeyHud(
            {
              kind,
              title: s.currentTrack.title,
              subtitle: s.currentTrack.artist,
              badge,
              coverUrl: s.currentCoverUrl,
            },
            mode,
          );
        };
        const syncAfter = get();
        if (
          syncAfter.currentTrack.id !== beforeId ||
          syncAfter.queueIndex !== beforeQueueIdx
        ) {
          showFromState(syncAfter);
        } else {
          void promise.then(() => {
            const asyncAfter = get();
            if (
              asyncAfter.currentTrack.id !== beforeId ||
              asyncAfter.queueIndex !== beforeQueueIdx
            ) {
              showFromState(asyncAfter);
            } else if (kind === "track_prev" && asyncAfter.hasPlayedTrack) {
              showFromState(asyncAfter);
            }
          });
        }
      };

      switch (action) {
        case "volume_up": {
          const step = clampStep(value, 5) / 100;
          const remoteDev =
            isRemoteControlActive(state) && state.ynisonControlTargetId
              ? state.ynisonState?.devices.find(
                  (d) => d.deviceId === state.ynisonControlTargetId,
                )
              : null;
          const baseVol = remoteDev ? remoteDev.volume : state.volume;
          applyHotkeyVolume(baseVol + step);
          break;
        }
        case "volume_down": {
          const step = clampStep(value, 5) / 100;
          const remoteDev =
            isRemoteControlActive(state) && state.ynisonControlTargetId
              ? state.ynisonState?.devices.find(
                  (d) => d.deviceId === state.ynisonControlTargetId,
                )
              : null;
          const baseVol = remoteDev ? remoteDev.volume : state.volume;
          applyHotkeyVolume(baseVol - step);
          break;
        }
        case "volume_set": {
          const target = Math.max(
            0,
            Math.min(100, Number.isFinite(value) ? Number(value) : 50),
          );
          applyHotkeyVolume(target / 100);
          break;
        }
        case "next_track": {
          const beforeId = state.currentTrack.id;
          const beforeIdx = state.queueIndex;
          const p = state.playNext();
          emitTrackChangeHud(beforeId, beforeIdx, "track_next", i18n.t("store.sleduyushchiy"), p);
          break;
        }
        case "prev_track": {
          const beforeId = state.currentTrack.id;
          const beforeIdx = state.queueIndex;
          const p = state.playPrev();
          emitTrackChangeHud(beforeId, beforeIdx, "track_prev", i18n.t("store.predydushchiy"), p);
          break;
        }
        case "play_pause": {
          state.togglePlay();
          const cur = get();
          if (cur.hasPlayedTrack && cur.currentTrack.id !== "idle") {
            const willPlay = !state.isPlaying;
            cur.triggerHotkeyHud(
              {
                kind: willPlay ? "play" : "pause",
                title: cur.currentTrack.title,
                subtitle: cur.currentTrack.artist,
                badge: willPlay ? i18n.t("store.igraet") : i18n.t("store.pauza"),
                coverUrl: cur.currentCoverUrl,
              },
              mode,
            );
          }
          break;
        }
        case "stop": {
          if (state.jamStatus === "connected") {
            if (canControlJamPlayback(state)) {
              jamClient.sendPause(0);
            } else if (!state.jamLocalPaused) {
              state.togglePlay();
            }
            break;
          }
          if (isRemoteControlActive(state)) {
            if (state.hasPlayedTrack) {
              const nowMono = monotonicNowMs();
              const posMs = Math.round(
                state.playbackAnchor
                  ? computePlaybackPositionMs(state.playbackAnchor, nowMono)
                  : state.positionSec * 1000,
              );
              const durMs = Math.round(state.currentTrack.durationSec * 1000);
              const nextAnchor = createPlaybackAnchor(
                posMs,
                true,
                state.playbackAnchor?.playbackSpeed ?? 1,
                durMs,
                nowMono,
              );
              set({
                isPlaying: false,
                positionSec: posMs / 1000,
                playbackAnchor: nextAnchor,
              });
              if (isTauriRuntime()) {
                void tauriApi
                  .ynisonRemoteControl({
                    type: "set_playing_status",
                    paused: true,
                    progressMs: posMs,
                    durationMs: durMs,
                  })
                  .catch(() => {});
              }
              state.triggerHotkeyHud(
                {
                  kind: "stop",
                  title: state.currentTrack.title,
                  subtitle: state.currentTrack.artist,
                  badge: i18n.t("store.stop"),
                  coverUrl: state.currentCoverUrl,
                },
                mode,
              );
            }
            break;
          }
          if (state.hasPlayedTrack) {
            audioEngine.pause();
            state.seekTo(0);
            state.triggerHotkeyHud(
              {
                kind: "stop",
                title: state.currentTrack.title,
                subtitle: state.currentTrack.artist,
                badge: i18n.t("store.stop"),
                coverUrl: state.currentCoverUrl,
              },
              mode,
            );
          }
          break;
        }
        case "like": {
          const track = state.currentTrackRaw;
          if (!track || track.id === "idle") return;
          const nextLiked = !state.likedIds.has(track.id);
          state.markTrackLiked(track.id, nextLiked, track);
          state.triggerHotkeyHud(
            {
              kind: nextLiked ? "like" : "unlike",
              title: nextLiked
                ? i18n.t("store.dobavleno_v_mne_nravitsya")
                : i18n.t("store.ubrano_iz_mne_nravitsya"),
              subtitle: `${track.title} — ${track.artist}`,
              coverUrl: track.coverUrl,
            },
            mode,
          );
          if (isTauriRuntime() && state.account) {
            void tauriApi
              .toggleTrackLike(track.id, nextLiked)
              .catch(() => state.markTrackLiked(track.id, !nextLiked, track));
          }
          break;
        }
        case "dislike": {
          const track = state.currentTrackRaw;
          if (!track || track.id === "idle") return;
          const wasDisliked = state.dislikedIds.has(track.id);
          state.triggerHotkeyHud(
            {
              kind: wasDisliked ? "undislike" : "dislike",
              title: wasDisliked ? i18n.t("store.dizlayk_snyat") : i18n.t("store.trek_skryt"),
              subtitle: `${track.title} — ${track.artist}`,
              coverUrl: track.coverUrl,
            },
            mode,
          );
          void state.dislikeTrack(track.id);
          break;
        }
      }
    },

    exportSettingsJson: () => {
      return JSON.stringify(collectPersistedSettings(get()), null, 2);
    },

    importSettingsJson: (rawJson: string) => {
      if (!rawJson || typeof rawJson !== "string") return false;
      try {
        const parsed = JSON.parse(rawJson) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return false;
        }
        const obj = parsed as Partial<PersistedSettings>;
        const hasKnownKey =
          "accentMode" in obj ||
          "accentColorSource" in obj ||
          "qualityMode" in obj ||
          "volume" in obj ||
          "playerBarStyle" in obj ||
          "animationFps" in obj ||
          "waveVisualStyle" in obj ||
          "uiScale" in obj;
        if (!hasKnownKey) return false;
        applySavedSettings(obj);
        persistCurrentSettings();
        return true;
      } catch {
        return false;
      }
    },

    hydrateSettingsFromDb: async () => {
      if (!isTauriRuntime()) return;
      try {
        const saved = (await tauriApi.loadAppSettings()) as Partial<PersistedSettings> | null;
        if (saved && typeof saved === "object") {
          applySavedSettings(saved);
          void tauriApi
            .getFckCensorTrackIds()
            .then((ids) => {
              if (ids.length > 0) set({ fckCensorIds: new Set(ids) });
            })
            .catch(() => {});
          const persisted = collectPersistedSettings(get());
          try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(persisted));
          } catch {
            // ignore
          }
          scheduleAndroidSettingsBackup(persisted);
        }

        // Hydrate sync preferences, lyrics sync doc, and pinned items sync doc
        try {
          const prefs = await tauriApi.getSyncPreferences();
          set({ syncPreferences: prefs });
        } catch {
          // keep default sync preferences
        }

        void get().refreshUpdateState();

        try {
          const dbPins = await tauriApi.loadPinnedItemsSync();
          const sanitizedDbPins = sanitizeQuickAccessItems(dbPins.items);
          const curPins = get().pinnedItems;
          if (dbPins.updatedAtMs > pinnedItemsUpdatedAtMs) {
            savePinnedItemsLocal(sanitizedDbPins, dbPins.updatedAtMs);
            set({ pinnedItems: sanitizedDbPins });
          } else if (
            curPins.length > 0 &&
            (dbPins.updatedAtMs === 0 || pinnedItemsUpdatedAtMs > dbPins.updatedAtMs)
          ) {
            const ts = pinnedItemsUpdatedAtMs > 0 ? pinnedItemsUpdatedAtMs : Date.now();
            savePinnedItemsLocal(curPins, ts);
            await tauriApi.savePinnedItemsSync({ items: curPins, updatedAtMs: ts });
          }
        } catch {
          // ignore
        }

        try {
          const dbLyrics = await tauriApi.loadLyricsOverridesSync();
          const dbEntries = dbLyrics.entries ?? {};
          const curOverrides = get().trackLyricsOverrides;
          if (Object.keys(dbEntries).length > 0) {
            lyricsSyncCache = { ...dbEntries };
            const nextMap = { ...curOverrides };
            for (const [trackId, entry] of Object.entries(dbEntries)) {
              if (entry.value === null) {
                delete nextMap[trackId];
              } else {
                const parsed = sanitizeTrackLyricsOverrideEntry(trackId, entry.value);
                if (parsed) nextMap[trackId] = parsed;
              }
            }
            set({ trackLyricsOverrides: nextMap });
            persistCurrentSettings();
          } else if (Object.keys(curOverrides).length > 0) {
            const seeded: Record<string, SyncedLyricsEntry> = {};
            for (const [trackId, ov] of Object.entries(curOverrides)) {
              seeded[trackId] = {
                value: ov,
                updatedAtMs: ov.updatedAt || Date.now(),
              };
            }
            lyricsSyncCache = seeded;
            await tauriApi.saveLyricsOverridesSync({ entries: seeded });
          }
        } catch {
          // ignore
        }
      } catch {
        // ignore if not saved yet
      }
    },

    restoreLastSession: async () => {
      const state = get();
      if (
        state.startupMode === "none" ||
        state.hasPlayedTrack ||
        syncState.role === "passive_connected" ||
        syncState.role === "main" ||
        isRemoteControlActive(state)
      ) {
        return;
      }
      const saved = loadSession();
      if (!saved || !saved.track) return;

      const rawSavedRoute = saved.route as AppRoute | { view: "home" } | undefined;
      const normalizedRoute: AppRoute | null =
        rawSavedRoute && rawSavedRoute.view === "home"
          ? { view: "wave" }
          : (rawSavedRoute as AppRoute | undefined) ?? null;

      if (normalizedRoute && normalizedRoute.view !== "wave") {
        set({
          route: normalizedRoute,
          history: [{ view: "wave" }, normalizedRoute],
          historyIndex: 1,
        });
      }
      if (saved.waveStationId) {
        set({ waveStationId: saved.waveStationId });
      }
      if (saved.waveActive) {
        const savedIdx = Math.max(
          0,
          saved.queue.findIndex((t) => t.id === saved.track.id),
        );
        const playedSlice = saved.queue.slice(0, savedIdx + 1);
        wavePlayedIds = new Set(playedSlice.map((t) => t.id));
        wavePlayedKeys = new Set(playedSlice.map((t) => normalizeTrackKey(t)));
        wavePlayedIds.add(saved.track.id);
        wavePlayedKeys.add(normalizeTrackKey(saved.track));
        waveSourceTrackIds = new Set();
      }

      const shouldPlay = state.startupMode === "autoplay";
      await get().playTrack(saved.track, saved.queue, {
        fromWave: saved.waveActive,
        autoplay: shouldPlay,
        startSec: saved.positionSec,
        _restoredSession: true,
      });
    },

    setQualityMode: (qualityMode) => {
      const prev = get();
      const nextMode = normalizeAudioQuality(qualityMode, "lossless");
      const nextPreferLossless = nextMode === "lossless";
      if (
        prev.qualityMode === nextMode &&
        prev.preferLossless === nextPreferLossless
      ) {
        return;
      }
      set({ qualityMode: nextMode, preferLossless: nextPreferLossless });
      persistCurrentSettings();

      const effectiveQuality = resolveEffectiveQuality(
        nextMode,
        prev.mobileQualityMode,
      );
      // Immediately reload the active track stream with the newly selected quality
      if (isTauriRuntime() && prev.hasPlayedTrack && prev.currentTrackRaw) {
        const track = prev.currentTrackRaw;
        const resumeAt = audioEngine.currentTime() || prev.positionSec;
        const wasPlaying = prev.isPlaying;
        set({ isBuffering: true, playbackError: null });
        void tauriApi
          .prepareTrackStream(track.id, effectiveQuality)
          .then(async (prepared) => {
            if (get().currentTrack.id !== track.id) return;
            const durSec = Math.max(1, Math.round(track.durationMs / 1000));
            set((state) => ({
              currentTrack: {
                ...state.currentTrack,
                qualityLabel: prepared.qualityBadge,
              },
              isBuffering: false,
            }));
            await audioEngine.loadSource(
              prepared.streamUrl,
              resumeAt,
              wasPlaying,
              {
                title: track.title,
                artist: track.artist,
                album: track.album,
                coverUrl: track.coverUrl,
                durationSec: durSec,
              },
            );
          })
          .catch((err) => {
            set({
              isBuffering: false,
              playbackError: i18n.t("store.ne_udalos_pereklyuchit_kachestvo_arg0", { arg0: String(err) }),
            });
          });
      }
    },

    setMobileQualityMode: (mobileQualityMode) => {
      const prev = get();
      const nextMobile = normalizeAudioQuality(mobileQualityMode, "high");
      if (prev.mobileQualityMode === nextMobile) return;
      set({ mobileQualityMode: nextMobile });
      persistCurrentSettings();
      if (
        isMobilePlatform() &&
        isTauriRuntime() &&
        prev.hasPlayedTrack &&
        prev.currentTrackRaw &&
        typeof window !== "undefined" &&
        window.AndroidNetwork?.isWifi &&
        !window.AndroidNetwork.isWifi()
      ) {
        const track = prev.currentTrackRaw;
        const resumeAt = audioEngine.currentTime() || prev.positionSec;
        const wasPlaying = prev.isPlaying;
        set({ isBuffering: true, playbackError: null });
        void tauriApi
          .prepareTrackStream(track.id, nextMobile)
          .then(async (prepared) => {
            if (get().currentTrack.id !== track.id) return;
            const durSec = Math.max(1, Math.round(track.durationMs / 1000));
            set((state) => ({
              currentTrack: {
                ...state.currentTrack,
                qualityLabel: prepared.qualityBadge,
              },
              isBuffering: false,
            }));
            await audioEngine.loadSource(
              prepared.streamUrl,
              resumeAt,
              wasPlaying,
              {
                title: track.title,
                artist: track.artist,
                album: track.album,
                coverUrl: track.coverUrl,
                durationSec: durSec,
              },
            );
          })
          .catch((err) => {
            set({
              isBuffering: false,
              playbackError: i18n.t("store.ne_udalos_pereklyuchit_kachestvo_arg0", { arg0: String(err) }),
            });
          });
      }
    },

    setPreferLossless: (preferLossless) => {
      get().setQualityMode(preferLossless ? "lossless" : "high");
    },

    toggleShuffle: () => {
      if (isRemoteControlActive(get())) return;
      set((s) => ({ shuffle: !s.shuffle }));
    },
    setRepeatMode: (mode) => {
      const prev = get();
      if (prev.jamStatus === "connected") {
        if (!canControlJamPlayback(prev)) return;
        set({
          repeat: mode,
          jamSettings: prev.jamSettings ? { ...prev.jamSettings, repeatMode: mode } : null,
        });
        jamClient.sendSetRepeatMode(mode);
        return;
      }
      const isRemote = isRemoteControlActive(prev);
      const isTargetRadio = isRemote
        ? prev.ynisonState?.playerState?.entityType === "RADIO"
        : prev.waveActive;
      const effectiveMode: RepeatMode =
        isTargetRadio && mode === "all" ? "off" : mode;
      set({ repeat: effectiveMode });
      const cur = get();
      if (isRemote && isTauriRuntime()) {
        syncState.pendingRepeatSync = {
          mode: effectiveMode,
          untilWallMs: Date.now() + 3000,
        };
        void tauriApi
          .ynisonRemoteControl({
            type: "set_repeat_mode",
            repeatMode: toYnisonRepeatMode(effectiveMode),
          })
          .catch(() => {});
      } else {
        recordLocalClaimFromState(cur.ynisonState?.playerState);
        reportLocalStateToYnison(cur);
      }
    },
    cycleRepeat: () => {
      const prev = get();
      if (prev.jamStatus === "connected") {
        if (!canControlJamPlayback(prev)) return;
        const currentJamRepeat: RepeatMode = prev.jamSettings?.repeatMode ?? prev.repeat;
        const nextJamRepeat: RepeatMode =
          currentJamRepeat === "off"
            ? "all"
            : currentJamRepeat === "all"
              ? "one"
              : "off";
        get().setRepeatMode(nextJamRepeat);
        return;
      }
      const isRemote = isRemoteControlActive(prev);
      const isTargetRadio = isRemote
        ? prev.ynisonState?.playerState?.entityType === "RADIO"
        : prev.waveActive;
      const nextRepeat = computeCycleRepeat(prev.repeat, isTargetRadio);
      get().setRepeatMode(nextRepeat);
    },

    setEqEnabled: (eqEnabled) => {
      audioEngine.setEqEnabled(eqEnabled);
      set({ eqEnabled });
      persistCurrentSettings();
    },

    setEqBand: (index, gainDb) => {
      audioEngine.setEqBand(index, gainDb);
      set((state) => {
        const next = [...state.eqBands];
        next[index] = gainDb;
        return { eqBands: next };
      });
      persistCurrentSettings();
    },

    setEqPreset: (gains) => {
      audioEngine.setEqAll(gains);
      set({ eqBands: [...gains] });
      persistCurrentSettings();
    },

    setDeviceAutoProfilesEnabled: (enabled) => {
      set({ deviceAutoProfilesEnabled: enabled });
      persistCurrentSettings();
    },

    saveCurrentDeviceAudioProfile: () => {
      const s = get();
      const dev = s.activeAudioOutput;
      if (!dev) return;
      const profile: AudioDeviceProfile = {
        id: dev.id,
        name: dev.name,
        kind: dev.kind,
        eqEnabled: s.eqEnabled,
        eqBands: [...s.eqBands],
        volume: Math.max(0.05, Math.min(1, s.volume)),
      };
      set({
        deviceAudioProfiles: {
          ...s.deviceAudioProfiles,
          [dev.id]: profile,
        },
      });
      lastAppliedAudioOutputId = dev.id;
      persistCurrentSettings();
    },

    applyDeviceAudioProfile: (deviceId) => {
      const profile = get().deviceAudioProfiles[deviceId];
      if (!profile) return;
      const safeBands =
        Array.isArray(profile.eqBands) && profile.eqBands.length === EQ_FREQUENCIES.length
          ? [...profile.eqBands]
          : Array(EQ_FREQUENCIES.length).fill(0);
      const safeVol = Math.max(0.05, Math.min(1, Number(profile.volume) || 0.78));
      audioEngine.setEqAll(safeBands);
      audioEngine.setEqEnabled(Boolean(profile.eqEnabled));
      audioEngine.setVolume(safeVol);
      set({
        eqEnabled: Boolean(profile.eqEnabled),
        eqBands: safeBands,
        volume: safeVol,
      });
      lastAppliedAudioOutputId = deviceId;
      persistCurrentSettings();
    },

    deleteDeviceAudioProfile: (deviceId) => {
      set((state) => {
        const next = { ...state.deviceAudioProfiles };
        delete next[deviceId];
        return { deviceAudioProfiles: next };
      });
      if (lastAppliedAudioOutputId === deviceId) {
        lastAppliedAudioOutputId = null;
      }
      persistCurrentSettings();
    },

    handleAudioOutputChanged: (device) => {
      set({ activeAudioOutput: device });
      const s = get();

      // Car Mode auto-launch / auto-close by bound Bluetooth device
      if (s.carModeAutoEnabled) {
        const isBoundBt =
          device.kind === "bluetooth" &&
          s.carModeBluetoothDevices.some((d) => d.id === device.id);
        if (isBoundBt) {
          carModeAutoTriggeredById = device.id;
          if (!s.carModeOpen) {
            set({ carModeOpen: true });
          }
        } else if (carModeAutoTriggeredById && device.id !== carModeAutoTriggeredById) {
          carModeAutoTriggeredById = null;
          if (s.carModeOpen) {
            set({ carModeOpen: false });
          }
        }
      }

      if (!s.deviceAutoProfilesEnabled) return;
      if (lastAppliedAudioOutputId === device.id) return;
      const profile = s.deviceAudioProfiles[device.id];
      if (!profile) {
        lastAppliedAudioOutputId = device.id;
        return;
      }
      lastAppliedAudioOutputId = device.id;
      const safeBands =
        Array.isArray(profile.eqBands) && profile.eqBands.length === EQ_FREQUENCIES.length
          ? [...profile.eqBands]
          : Array(EQ_FREQUENCIES.length).fill(0);
      const safeVol = Math.max(0.05, Math.min(1, Number(profile.volume) || s.volume));
      audioEngine.setEqAll(safeBands);
      audioEngine.setEqEnabled(Boolean(profile.eqEnabled));
      audioEngine.setVolume(safeVol);
      set({
        eqEnabled: Boolean(profile.eqEnabled),
        eqBands: safeBands,
        volume: safeVol,
      });
    },

    setCarModeOpen: (open) => {
      if (!open) carModeAutoTriggeredById = null;
      set({ carModeOpen: open });
    },

    setCarModeAutoEnabled: (enabled) => {
      set({ carModeAutoEnabled: enabled });
      if (!enabled) carModeAutoTriggeredById = null;
      persistCurrentSettings();
    },

    toggleCarModeBluetoothDevice: (device) => {
      set((state) => {
        const exists = state.carModeBluetoothDevices.some((d) => d.id === device.id);
        const next = exists
          ? state.carModeBluetoothDevices.filter((d) => d.id !== device.id)
          : [...state.carModeBluetoothDevices, { id: device.id, name: device.name }].slice(0, 20);
        return { carModeBluetoothDevices: next };
      });
      persistCurrentSettings();
    },

    removeCarModeBluetoothDevice: (deviceId) => {
      set((state) => ({
        carModeBluetoothDevices: state.carModeBluetoothDevices.filter((d) => d.id !== deviceId),
      }));
      if (carModeAutoTriggeredById === deviceId) {
        carModeAutoTriggeredById = null;
      }
      persistCurrentSettings();
    },

    setJamModalOpen: (open) => {
      if (isMobilePlatform()) {
        set({ jamModalOpen: open });
      } else {
        set((s) => ({
          jamModalOpen: open,
          drawer: open ? "jam" : s.drawer === "jam" ? "closed" : s.drawer,
        }));
      }
    },

    openJamPanel: () => {
      if (isMobilePlatform()) {
        set({ jamModalOpen: true });
      } else {
        set((s) => ({
          drawer: s.drawer === "jam" ? "closed" : "jam",
          jamModalOpen: false,
        }));
      }
    },

    setJamRelayUrl: (url) => {
      set({ jamRelayUrl: url.trim() });
      persistCurrentSettings();
    },

    createJamRoom: async (settings) => {
      const s = get();
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      let token = s.genesisProToken;
      if (!token) {
        await get().syncGenesisProWithYandex();
        token = get().genesisProToken;
      }
      if (!token) {
        set({
          jamStatus: "error",
          jamError: "Для создания Jam-комнаты нужна подписка Genesis Pro",
          jamErrorCode: "pro_required",
        });
        return;
      }
      resetJamSyncWatermarks();
      captureLocalPartySource(s);
      if (savedLocalRepeatBeforeJam === null) {
        savedLocalRepeatBeforeJam = s.repeat;
      }
      set({ jamStatus: "connecting", jamError: null, jamErrorCode: null, jamPendingPinCode: null });
      try {
        const { roomCode, settings: createdSettings } = await createProJamRoom(
          relayUrl,
          token,
          settings,
        );
        const clientId =
          s.bootstrap?.deviceId || `jam-${Math.random().toString(36).slice(2, 10)}`;
        const clientName =
          s.genesisProUser?.displayName ||
          s.account?.account.displayName ||
          s.account?.account.login ||
          "Host";
        set({
          jamRoomCode: roomCode,
          jamRole: "host",
          jamLocalPaused: false,
          jamSettings: createdSettings ?? null,
          jamError: null,
          jamErrorCode: null,
        });
        jamClient.connect({
          relayUrl,
          roomCode,
          clientId,
          clientName,
          avatarUrl: s.account?.account.avatarUrl ?? s.genesisProUser?.avatarUrl ?? null,
          token,
          pin: settings?.pin ?? null,
        });
      } catch (err) {
        set({
          jamStatus: "error",
          jamError: err instanceof Error ? err.message : String(err),
          jamErrorCode: "create_failed",
        });
      }
    },

    joinJamRoom: (rawCodeOrUrl, pin) => {
      const s = get();
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      const parsed = parseJamInviteInput(rawCodeOrUrl);
      if (!parsed) {
        set({
          jamStatus: "error",
          jamError: "Неверный код или ссылка комнаты",
          jamErrorCode: "invalid_code",
        });
        return;
      }
      resetJamSyncWatermarks();
      captureLocalPartySource(s);
      if (savedLocalRepeatBeforeJam === null) {
        savedLocalRepeatBeforeJam = s.repeat;
      }
      const clientId =
        s.bootstrap?.deviceId || `jam-${Math.random().toString(36).slice(2, 10)}`;
      const clientName =
        s.genesisProUser?.displayName ||
        s.account?.account.displayName ||
        s.account?.account.login ||
        "Guest";
      set({
        jamRoomCode: parsed.code,
        jamRole: "guest",
        jamLocalPaused: false,
        jamError: null,
        jamErrorCode: null,
        jamPendingPinCode: null,
      });
      jamClient.connect({
        relayUrl,
        roomCode: parsed.code,
        clientId,
        clientName,
        avatarUrl: s.account?.account.avatarUrl ?? s.genesisProUser?.avatarUrl ?? null,
        token: s.genesisProToken,
        pin: pin ?? parsed.pin ?? null,
      });
    },

    clearJamPendingPin: () => set({ jamPendingPinCode: null, jamError: null, jamErrorCode: null }),

    refreshGenesisProStatus: async () => {
      const s = get();
      const token = s.genesisProToken;
      if (!token) return;
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      try {
        const { user, refreshedToken } = await fetchProProfile(relayUrl, token);
        set({ genesisProToken: refreshedToken, genesisProUser: user });
        persistCurrentSettings();
      } catch {
        // Keep cached state on transient network failure
      }
    },

    syncGenesisProWithYandex: async () => {
      const s = get();
      if (!isTauriRuntime()) {
        return { ok: false, error: "Доступно только в приложении" };
      }
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      set({ genesisProSyncing: true, jamError: null });
      try {
        const res = await tauriApi.genesisProAuthYandex(relayUrl);
        if (!res?.token || !res?.user) {
          throw new Error("Сервер не вернул профиль Genesis Pro");
        }
        set({
          genesisProToken: res.token,
          genesisProUser: res.user,
          genesisProSyncing: false,
          jamError: null,
        });
        persistCurrentSettings();
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        set({ genesisProSyncing: false });
        return { ok: false, error: msg };
      }
    },

    startGenesisProCheckout: async (email) => {
      const s = get();
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      let token = s.genesisProToken;
      set({ genesisProSyncing: true, jamError: null });
      try {
        if (!token) {
          const authRes = await get().syncGenesisProWithYandex();
          if (!authRes.ok) throw new Error(authRes.error || "Не удалось авторизоваться");
          token = get().genesisProToken;
        }
        if (!token) throw new Error("Не удалось получить токен Genesis Pro");
        const { paymentUrl } = await createLavaProCheckout(relayUrl, token, email);
        try {
          if (isTauriRuntime()) {
            const { openUrl } = await import("@tauri-apps/plugin-opener");
            await openUrl(paymentUrl);
          } else {
            window.open(paymentUrl, "_blank", "noopener,noreferrer");
          }
        } catch {
          window.open(paymentUrl, "_blank", "noopener,noreferrer");
        }
        set({ genesisProSyncing: false, jamError: null });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        set({ genesisProSyncing: false, jamError: msg });
        return { ok: false, error: msg };
      }
    },

    redeemGenesisProKey: async (key) => {
      let s = get();
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      const clientName =
        s.account?.account.displayName || s.account?.account.login || "Genesis Pro";
      set({ jamError: null });
      try {
        if (!s.genesisProToken && isTauriRuntime()) {
          await get().syncGenesisProWithYandex();
          s = get();
        }
        const { token, user } = await redeemProKey(
          relayUrl,
          key.trim(),
          clientName,
          s.genesisProToken,
        );
        set({ genesisProToken: token, genesisProUser: user, jamError: null });
        persistCurrentSettings();
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        set({ jamError: msg });
        return { ok: false, error: msg };
      }
    },

    logoutGenesisPro: () => {
      set({
        genesisProToken: null,
        genesisProUser: null,
        genesisProSyncing: false,
      });
      persistCurrentSettings();
    },

    leaveJamRoom: () => {
      resetJamSyncWatermarks();
      jamClient.disconnect(true);
      set({
        jamStatus: "disconnected",
        jamError: null,
        jamErrorCode: null,
        jamRoomCode: null,
        jamVersion: 0,
        jamRole: null,
        jamLocalPaused: false,
        jamHostGraceUntilMs: null,
        jamMembers: [],
        jamGuestCanControl: false,
        jamSettings: null,
        jamPlayback: null,
        jamQueue: [],
        jamContextQueue: [],
        jamPartyPools: [],
        jamPausedAtQueueEnd: false,
        jamHistoryCount: 0,
        jamVoteSkipIds: [],
        ...(savedLocalRepeatBeforeJam !== null ? { repeat: savedLocalRepeatBeforeJam } : {}),
        jamClockOffsetMs: 0,
        jamClockRttMs: 0,
        jamDriftMs: 0,
        jamUnavailableTrackId: null,
        jamPendingPinCode: null,
      });
      savedLocalRepeatBeforeJam = null;
      window.setTimeout(() => {
        void get().loadPublicJamRooms();
        void get().loadJamFriends();
      }, 300);
    },

    closeJamRoom: () => {
      const s = get();
      if (s.jamRole !== "host" || (s.jamStatus !== "connected" && s.jamStatus !== "reconnecting")) {
        return;
      }
      resetJamSyncWatermarks();
      jamClient.closeRoomAndDisconnect();
      set({
        jamStatus: "disconnected",
        jamError: null,
        jamErrorCode: null,
        jamRoomCode: null,
        jamVersion: 0,
        jamRole: null,
        jamLocalPaused: false,
        jamHostGraceUntilMs: null,
        jamMembers: [],
        jamGuestCanControl: false,
        jamSettings: null,
        jamPlayback: null,
        jamQueue: [],
        jamContextQueue: [],
        jamPartyPools: [],
        jamPausedAtQueueEnd: false,
        jamHistoryCount: 0,
        jamVoteSkipIds: [],
        ...(savedLocalRepeatBeforeJam !== null ? { repeat: savedLocalRepeatBeforeJam } : {}),
        jamClockOffsetMs: 0,
        jamClockRttMs: 0,
        jamDriftMs: 0,
        jamUnavailableTrackId: null,
        jamPendingPinCode: null,
      });
      savedLocalRepeatBeforeJam = null;
      window.setTimeout(() => {
        void get().loadPublicJamRooms();
        void get().loadJamFriends();
      }, 400);
    },

    addCurrentTrackToJamQueue: () => {
      const s = get();
      const tr = buildLocalJamTrack(s);
      if (!tr || s.jamStatus !== "connected") return;
      jamClient.sendQueueAdd(tr);
    },

    addTrackToJamQueue: (track) => {
      const s = get();
      if (s.jamStatus !== "connected") return;
      jamClient.sendQueueAdd(trackItemToJamTrack(track));
    },

    removeJamQueueItem: (uid) => {
      if (get().jamStatus !== "connected") return;
      jamClient.sendQueueRemove(uid);
    },

    reorderJamQueueItem: (uid, toIndex) => {
      if (get().jamStatus !== "connected") return;
      jamClient.sendQueueReorder(uid, toIndex);
    },

    playJamQueueItemNow: (uid) => {
      if (get().jamStatus !== "connected") return;
      jamClient.sendQueuePlayNow(uid);
    },

    voteSkipJamTrack: () => {
      if (get().jamStatus !== "connected") return;
      jamClient.sendVoteSkip();
    },

    setJamGuestCanControl: (allowed) => {
      const s = get();
      if (s.jamRole !== "host" || s.jamStatus !== "connected") return;
      set({
        jamGuestCanControl: allowed,
        jamSettings: s.jamSettings ? { ...s.jamSettings, guestCanControl: allowed } : null,
      });
      jamClient.sendUpdateSettings({ guestCanControl: allowed });
    },

    setJamPartyContribute: (enabled) => {
      const s = get();
      partySourceGen += 1;
      set({ jamPartyContribute: enabled });
      if (s.jamStatus !== "connected" || (s.jamSettings?.mode ?? "party") !== "party") return;
      if (enabled) {
        void syncLocalPartyPool({ mode: "replace", force: true });
      } else {
        jamClient.sendPartyPoolSync({ enabled: false, tracks: [], mode: "replace" });
      }
    },

    updateJamRoomSettings: (settings) => {
      const s = get();
      if (s.jamRole !== "host" || s.jamStatus !== "connected") return;
      jamClient.sendUpdateSettings(settings);
    },

    setJamMemberRole: (targetClientId, role) => {
      const s = get();
      if (s.jamRole !== "host" || s.jamStatus !== "connected") return;
      jamClient.sendSetRole(targetClientId, role);
    },

    kickJamMember: (targetClientId) => {
      if (get().jamStatus !== "connected") return;
      jamClient.sendKickMember(targetClientId);
    },

    banJamMember: (targetClientId) => {
      const s = get();
      if (s.jamRole !== "host" || s.jamStatus !== "connected") return;
      jamClient.sendBanMember(targetClientId);
    },

    transferJamHost: (targetClientId) => {
      const s = get();
      if (s.jamRole !== "host" || s.jamStatus !== "connected") return;
      jamClient.sendTransferHost(targetClientId);
    },

    loadPublicJamRooms: async () => {
      const relayUrl = get().jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      set({ jamPublicRoomsLoading: true });
      try {
        const rooms = await fetchPublicJamRooms(relayUrl);
        set({ jamPublicRooms: rooms, jamPublicRoomsLoading: false });
      } catch {
        set({ jamPublicRoomsLoading: false });
      }
    },

    loadJamFriends: async () => {
      let s = get();
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      let token = s.genesisProToken;
      if (!token && isTauriRuntime()) {
        const authRes = await get().syncGenesisProWithYandex();
        if (authRes.ok) token = get().genesisProToken;
      }
      if (!token) return;
      set({ jamFriendsLoading: true });
      try {
        const payload = await fetchFriends(relayUrl, token);
        saveCachedJamFriends(payload.friendCode || null, payload.friends);
        set({
          jamFriendCode: payload.friendCode || null,
          jamFriends: payload.friends,
          jamIncomingRequests: payload.incoming,
          jamOutgoingRequests: payload.outgoing,
          jamFriendsLoading: false,
        });
      } catch {
        set({ jamFriendsLoading: false });
      }
    },

    sendJamFriendRequest: async (params) => {
      let s = get();
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      let token = s.genesisProToken;
      if (!token && isTauriRuntime()) {
        const authRes = await get().syncGenesisProWithYandex();
        if (authRes.ok) token = get().genesisProToken;
      }
      if (!token) return { ok: false, error: "Нужна авторизация в аккаунте Яндекса" };
      try {
        const res = await sendFriendRequest(relayUrl, token, params);
        void get().loadJamFriends();
        return res;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },

    respondJamFriendRequest: async (userId, action) => {
      const s = get();
      if (!s.genesisProToken) return;
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      try {
        await respondFriendRequest(relayUrl, s.genesisProToken, userId, action);
        void get().loadJamFriends();
      } catch {
        // ignore
      }
    },

    removeJamFriend: async (userId) => {
      const s = get();
      if (!s.genesisProToken) return;
      const relayUrl = s.jamRelayUrl.trim() || DEFAULT_GENESIS_RELAY_URL;
      try {
        await removeJamFriendApi(relayUrl, s.genesisProToken, userId);
        void get().loadJamFriends();
      } catch {
        // ignore
      }
    },

    handleJamInviteDeepLink: (rawUrl) => {
      const parsed = parseJamInviteInput(rawUrl);
      if (!parsed) return false;
      if (isMobilePlatform()) {
        set({ jamModalOpen: true });
      } else {
        set({ drawer: "jam", jamModalOpen: false });
      }
      get().joinJamRoom(parsed.code, parsed.pin ?? null);
      return true;
    },

    togglePlay: () => {
      const state = get();
      if (state.jamStatus === "connected" && jamRemoteApplyDepth === 0) {
        if (!canControlJamPlayback(state)) {
          // Guest without room control: toggle local pause, rejoining live broadcast on Play
          if (!state.jamLocalPaused) {
            audioEngine.setPlaybackRate(1.0);
            audioEngine.pause();
            set({ isPlaying: false, jamLocalPaused: true });
          } else {
            set({ jamLocalPaused: false });
            const pb = state.jamPlayback;
            if (pb?.track) {
              const targetPos = computeJamTargetPositionSec(
                pb,
                Date.now(),
                jamClient.getServerClockOffsetMs(),
              );
              if (state.currentTrack.id !== pb.track.id) {
                triggerJamTrackLoad(
                  pb.track,
                  pb,
                  pb.version ?? pb.seq ?? 0,
                  ++jamApplyToken,
                  targetPos,
                );
              } else {
                audioEngine.setPlaybackRate(1.0);
                audioEngine.seek(targetPos);
                lastJamHardSeekAtMs = Date.now();
                if (pb.isPlaying) {
                  void audioEngine.play().catch(() => {});
                }
              }
            }
          }
          return;
        }
        if (state.jamLocalPaused) set({ jamLocalPaused: false });
        if (state.jamPlayback?.track) {
          const livePos =
            !state.isBuffering && state.currentTrack.id === state.jamPlayback.track.id
              ? audioEngine.currentTime()
              : undefined;
          const posArg =
            typeof livePos === "number" && Number.isFinite(livePos) ? livePos : undefined;
          if (state.jamPlayback.isPlaying) {
            jamClient.sendPause(posArg);
          } else {
            jamClient.sendPlay(posArg);
          }
          return;
        }
        const localTrack = buildLocalJamTrack(state);
        if (localTrack && isStreamableJamTrack(localTrack)) {
          const roomMode = state.jamSettings?.mode ?? "party";
          if (state.jamRole === "host") {
            captureHostSourceFromState(state, undefined, localTrack.id, state.waveActive);
          }
          const contextQueue =
            roomMode === "round_robin"
              ? []
              : buildUpcomingContextTracks(undefined, state.queue, localTrack.id);
          jamClient.sendPlayTrack(localTrack, {
            positionSec: Number.isFinite(state.positionSec) ? state.positionSec : 0,
            isPlaying: true,
            contextQueue,
          });
          return;
        }
      }
      if (isRemoteControlActive(state)) {
        const nextPaused = state.isPlaying;
        const nowMono = monotonicNowMs();
        const posMs = Math.round(
          state.playbackAnchor
            ? computePlaybackPositionMs(state.playbackAnchor, nowMono)
            : state.positionSec * 1000,
        );
        const durMs = Math.round(state.currentTrack.durationSec * 1000);
        const speed = state.playbackAnchor?.playbackSpeed ?? 1;
        set({
          isPlaying: !nextPaused,
          positionSec: posMs / 1000,
          playbackAnchor: createPlaybackAnchor(
            posMs,
            nextPaused,
            speed,
            durMs,
            nowMono,
          ),
        });
        void tauriApi
          .ynisonRemoteControl({
            type: "set_playing_status",
            paused: nextPaused,
            progressMs: posMs,
            durationMs: durMs,
          })
          .catch(() => {});
        return;
      }
      if (!state.hasPlayedTrack) {
        restoreVolumeIfNeededForPlay(state);
        void state.startWave(false);
        return;
      }
      recordLocalClaimFromState(state.ynisonState?.playerState);
      if (state.isPlaying) {
        clearOfflineStartTimer();
        syncState.playbackActivity = "user_paused";
        audioEngine.pause();
      } else {
        syncState.playbackActivity = "active_playing";
        const ourId = state.bootstrap?.deviceId;
        if (
          ourId &&
          (syncState.role === "solo" ||
            syncState.role === "connecting_bootstrap" ||
            syncState.role === "main") &&
          state.currentTrack.id !== "idle" &&
          !state.currentTrack.id.startsWith("local:")
        ) {
          syncState.role = "main";
          set({ syncRole: "main", ynisonControlTargetId: ourId });
          if (
            isTauriRuntime() &&
            state.ynisonState?.connectionState === "connected" &&
            state.ynisonState?.activeDeviceId !== ourId
          ) {
            syncState.pendingTargetSwitch = {
              deviceId: ourId,
              untilWallMs: Date.now() + 3000,
              mode: "takeover_to_self",
            };
            void tauriApi.ynisonSetActiveDevice(ourId).catch(() => {});
          }
        }
        restoreVolumeIfNeededForPlay(get());
        void audioEngine.play().catch((err) => {
          set({ playbackError: String(err) });
        });
      }
    },

    playTrack: async (track, list, opts) => {
      const reqSeq = ++playTrackSeq;
      const prevState = get();
      const fromWave = opts?.fromWave ?? false;
      const autoplay = opts?.autoplay ?? true;
      const startSec = opts?.startSec ?? 0;
      const fallbackRole = opts?._fallbackRole;
      const isOfflineFallbackTrack = fallbackRole === "offline_track";
      const isRestoredSession = Boolean(opts?._restoredSession);

      if (
        prevState.jamStatus === "connected" &&
        jamRemoteApplyDepth === 0 &&
        !isRestoredSession &&
        !isOfflineFallbackTrack
      ) {
        if (!canControlJamPlayback(prevState)) {
          // Guest without playback control: in Jam rooms, add to collaborative queue if allowed
          if (
            prevState.jamSettings?.mode !== "radio" &&
            (prevState.jamSettings?.guestCanAddQueue ?? true) &&
            isStreamableJamTrack(track)
          ) {
            jamClient.sendQueueAdd(trackItemToJamTrack(track));
          }
          return;
        }
        if (!isStreamableJamTrack(track)) return;
        const roomMode = prevState.jamSettings?.mode ?? "party";
        if (prevState.jamRole === "host") {
          captureHostSourceFromState(prevState, list, track.id, fromWave);
        }
        const contextQueue =
          roomMode === "round_robin"
            ? []
            : buildUpcomingContextTracks(list, prevState.queue, track.id);
        jamClient.sendPlayTrack(trackItemToJamTrack(track), {
          positionSec: startSec,
          isPlaying: autoplay,
          contextQueue,
        });
        if (roomMode === "party" && prevState.jamPartyContribute && (list?.length || fromWave)) {
          const sourceKind: JamContextSourceKind = fromWave ? "wave" : "playlist";
          partySourceGen += 1;
          if (fromWave) {
            jamPartySource = {
              kind: "wave",
              stationId: prevState.waveStationId || "user:onyourwave",
              sessionId: prevState.waveSessionId ?? null,
              lastTrackId: contextQueue[contextQueue.length - 1]?.id ?? track.id,
            };
          } else if (list && list.length > 0) {
            const full = list.filter(isStreamableJamTrack).map(trackItemToJamTrack);
            const idx = full.findIndex((t) => t.id === track.id);
            jamPartySource = {
              kind: "finite",
              tracks: full,
              cursor: idx >= 0 ? Math.min(full.length, idx + 21) : Math.min(full.length, 20),
            };
          }
          if (contextQueue.length > 0) {
            jamClient.sendPartyPoolSync({
              tracks: contextQueue.slice(0, 20),
              sourceKind,
              mode: "replace",
              enabled: true,
            });
          }
        }
        return;
      }
      const syncSource: MutationSource = opts?._syncSource ?? "local_user";
      lastRequestedStartSec = startSec;
      indexTrackInCache(syncState.trackCache, track);

      if (!fallbackRole) {
        resetOfflineFallback();
      } else {
        clearOfflineStartTimer();
      }

      if (!isAutoSkippingOnError) {
        consecutiveStreamErrors = 0;
        lastErrorTrackId = null;
      }
      isAutoSkippingOnError = false;

      if (!isOfflineFallbackTrack) {
        if (fromWave) {
          wavePlayedIds.add(track.id);
          wavePlayedKeys.add(normalizeTrackKey(track));
          persistedWaveHistory = recordWaveHistoryTrack(
            persistedWaveHistory,
            track,
          );
          savePersistedWaveHistory(persistedWaveHistory);
        } else {
          wavePlayedIds.clear();
          wavePlayedKeys.clear();
          waveSourceTrackIds.clear();
          waveTrackBatchIds.clear();
        }
      }

      const isSameTrackReload =
        isOfflineFallbackTrack && prevState.currentTrack.id === track.id;

      if (
        autoplay &&
        syncSource !== "remote_sync" &&
        isTauriRuntime() &&
        prevState.account &&
        prevState.currentTrack.id !== "idle" &&
        !isSameTrackReload
      ) {
        const prevConsumed = playSessionTracker.consume(Date.now());
        if (prevConsumed && prevConsumed.elapsedSec >= 5) {
          recordLocalPlayStat(
            prevState.currentTrack,
            prevState.currentCoverUrl,
            prevConsumed.elapsedSec,
          );
        }
      }

      if (
        autoplay &&
        syncSource !== "remote_sync" &&
        isTauriRuntime() &&
        prevState.account &&
        prevState.currentTrack.id !== "idle" &&
        prevState.positionSec > 5
      ) {
        void tauriApi.reportPlayAudio({
          trackId: prevState.currentTrack.id,
          albumId: prevState.currentAlbumId,
          playedSeconds: prevState.positionSec,
          totalSeconds: prevState.currentTrack.durationSec,
          endPositionSeconds: prevState.positionSec,
        });
        if (
          prevState.waveActive &&
          prevState.positionSec < prevState.currentTrack.durationSec * 0.85
        ) {
          const prevBatchId =
            waveTrackBatchIds.get(prevState.currentTrack.id) ??
            prevState.waveBatchId;
          void tauriApi.sendWaveFeedback({
            stationId: prevState.waveStationId,
            sessionId: prevState.waveSessionId,
            kind: "skip",
            batchId: prevBatchId,
            trackId: prevState.currentTrack.id,
            albumId: prevState.currentAlbumId,
            totalPlayedSeconds: prevState.positionSec,
          });
        }
      }

      const nextQueue = list && list.length > 0 ? list : prevState.queue;
      const idx = nextQueue.findIndex((t) => t.id === track.id);

      const effectiveQuality = resolveEffectiveQuality(
        prevState.qualityMode,
        prevState.mobileQualityMode,
      );
      const summary: GenesisTrackSummary = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationSec: Math.max(1, Math.round(track.durationMs / 1000)),
        qualityLabel:
          effectiveQuality === "lossless"
            ? "FLAC"
            : effectiveQuality === "low"
              ? "LQ"
              : "MP3",
      };

      const autoDlMeta = loadAutoDlMeta();
      if (autoDlMeta[track.id]) {
        autoDlMeta[track.id].lastPlayedAtMs = Date.now();
        saveAutoDlMeta(autoDlMeta);
      }

      if (!isSameTrackReload) {
        playSessionTracker.startSession(
          track.id,
          summary.durationSec,
          false,
          Date.now(),
        );
      }

      // Resting accent stays neutral on startup if restored on pause!
      const { primaryRgb: coverRgb, secondaryRgb } = applyTrackAccent(
        track,
        !autoplay,
      );

      set((state) => {
        if (isOfflineFallbackTrack) {
          return {
            currentTrack: summary,
            currentTrackRaw: track,
            currentCoverUrl: track.coverUrl,
            currentAlbumId: track.albumId,
            activeCoverRgb: coverRgb,
            activeSecondaryRgb: secondaryRgb,
            hasPlayedTrack: true,
            positionSec: startSec,
            isBuffering: autoplay,
            playbackError: null,
          };
        }

        const prevItem =
          autoplay &&
          state.queueIndex >= 0 &&
          state.queueIndex < state.queue.length
            ? state.queue[state.queueIndex]
            : null;
        const nextHistory =
          prevItem && prevItem.id !== track.id
            ? [
                prevItem,
                ...state.playHistory.filter((h) => h.id !== prevItem.id),
              ].slice(0, 120)
            : state.playHistory;
        const resolvedIdx = idx >= 0 ? idx : 0;
        const sameQueue = !list || list === state.queue;
        const nextUserQueueCount = sameQueue
          ? Math.max(
              0,
              state.queueIndex + 1 + state.userQueueCount - (resolvedIdx + 1),
            )
          : 0;

        return {
          currentTrack: summary,
          currentTrackRaw: track,
          currentCoverUrl: track.coverUrl,
          currentAlbumId: track.albumId,
          activeCoverRgb: coverRgb,
          activeSecondaryRgb: secondaryRgb,
          hasPlayedTrack: true,
          waveActive: fromWave,
          waveStationLabel: fromWave ? state.waveStationLabel : null,
          wavePinnedTitle: fromWave ? state.wavePinnedTitle : null,
          repeat: fromWave && state.repeat === "all" ? "off" : state.repeat,
          playbackSource:
            opts?.source ??
            (fromWave
              ? { kind: "wave", title: state.waveStationLabel ?? undefined }
              : list && list.length > 0
                ? state.playbackSource
                : state.playbackSource),
          queue: nextQueue,
          queueIndex: resolvedIdx,
          userQueueCount: nextUserQueueCount,
          playHistory: nextHistory,
          positionSec: startSec,
          playbackAnchor: createPlaybackAnchor(
            startSec * 1000,
            !autoplay,
            1,
            summary.durationSec * 1000,
            monotonicNowMs(),
          ),
          isBuffering: autoplay,
          ...(!autoplay && !isRemoteControlActive(prevState)
            ? { isPlaying: false }
            : {}),
          playbackError: null,
        };
      });

      if (!isOfflineFallbackTrack) {
        saveSession(
          track,
          nextQueue,
          idx >= 0 ? idx : 0,
          startSec,
          fromWave,
          get().waveStationId,
          get().route,
        );
      }

      if (!isTauriRuntime()) {
        if (isRestoredSession && !autoplay) {
          syncState.playbackActivity = "restored_paused";
        } else {
          syncState.playbackActivity = autoplay ? "active_playing" : "user_paused";
        }
        set({ isBuffering: false });
        return;
      }

      const isCastTarget = isCastDeviceId(prevState.ynisonControlTargetId);
      if (isRemoteControlActive(prevState) && !isRestoredSession) {
        if (!isCastTarget && track.id.startsWith("local:")) {
          // BUG-11: Local-only track cannot play on Ynison target; cleanly transition to local main
          const ourId = prevState.bootstrap?.deviceId ?? null;
          syncState.role = ourId ? "main" : "solo";
          syncState.playbackActivity = autoplay ? "active_playing" : "user_paused";
          recordLocalClaimFromState(prevState.ynisonState?.playerState);
          audioEngine.setRemoteMode(false);
          set({
            syncRole: syncState.role,
            ynisonControlTargetId: ourId,
          });
          if (ourId) {
            if (
              prevState.ynisonState?.connectionState === "connected" &&
              prevState.ynisonState?.activeDeviceId !== ourId
            ) {
              syncState.pendingTargetSwitch = {
                deviceId: ourId,
                untilWallMs: Date.now() + 3000,
                mode: "takeover_to_self",
              };
            }
            void tauriApi.ynisonSetActiveDevice(ourId).catch(() => {});
          }
        } else {
          const st = get();
          const { trackIds, currentIndex: qIdx } = buildRemoteQueueSlice(
            st.queue.map((t) => t.id),
            st.queueIndex,
            track.id,
            isCastTarget,
          );
          const safeIds = trackIds.length > 0 ? trackIds : [track.id];
          syncState.fullRemoteQueueIds = [...safeIds];
          syncState.fullRemoteQueueIndex = qIdx;
          const ps = st.ynisonState?.playerState;
          const entity =
            !list && ps?.entityType
              ? { entityId: ps.entityId || track.id, entityType: ps.entityType }
              : buildLocalYnisonEntity(st);
          if (prevState.ynisonControlTargetId) {
            syncState.pendingQueuePush = {
              deviceId: prevState.ynisonControlTargetId,
              trackId: track.id,
              queueSig: safeIds.join(","),
              untilWallMs: Date.now() + 4000,
            };
          }
          const nowMono = monotonicNowMs();
          set({
            isBuffering: false,
            isPlaying: autoplay,
            playbackAnchor: createPlaybackAnchor(
              startSec * 1000,
              !autoplay,
              1,
              Math.max(0, Math.round(track.durationMs)),
              nowMono,
            ),
          });
          void tauriApi
            .ynisonRemoteControl({
              type: "play_queue",
              trackIds: safeIds,
              currentIndex: qIdx,
              entityId: entity.entityId,
              entityType: entity.entityType,
              paused: !autoplay,
              progressMs: Math.round(startSec * 1000),
              durationMs: Math.max(0, Math.round(track.durationMs)),
              repeatMode: toYnisonRepeatMode(st.repeat),
            })
            .catch(() => {});
          return;
        }
      }

      if (isRestoredSession && !autoplay) {
        syncState.playbackActivity = "restored_paused";
        syncState.activeAudioOrigin = "local_user";
        syncState.pendingRemoteEchoGuard = null;
      } else if (syncSource === "remote_sync") {
        syncState.activeAudioOrigin = autoplay ? "remote_sync" : "local_user";
        syncState.pendingRemoteEchoGuard = {
          trackId: track.id,
          paused: !autoplay,
          statusTs: syncState.lastAppliedRemoteStatusTs,
        };
        syncState.playbackActivity = autoplay ? "active_playing" : "user_paused";
      } else {
        recordLocalClaimFromState(prevState.ynisonState?.playerState);
        syncState.playbackActivity = autoplay ? "active_playing" : "user_paused";
        const ourId = prevState.bootstrap?.deviceId;
        if (
          ourId &&
          !track.id.startsWith("local:") &&
          (syncState.role === "solo" ||
            syncState.role === "connecting_bootstrap" ||
            syncState.role === "main")
        ) {
          syncState.role = "main";
          set({ syncRole: "main", ynisonControlTargetId: ourId });
          if (
            prevState.ynisonState?.connectionState === "connected" &&
            prevState.ynisonState?.activeDeviceId !== ourId
          ) {
            syncState.pendingTargetSwitch = {
              deviceId: ourId,
              untilWallMs: Date.now() + 3000,
              mode: "takeover_to_self",
            };
            void tauriApi.ynisonSetActiveDevice(ourId).catch(() => {});
          }
        }
      }

      const shouldStartWatchdog =
        autoplay &&
        prevState.offlineFallbackEnabled &&
        !isOfflineFallbackTrack &&
        !track.id.startsWith("local:") &&
        !prevState.offlineIds.has(track.id);
      if (shouldStartWatchdog) {
        offlineStartTimer = window.setTimeout(() => {
          offlineStartTimer = null;
          if (reqSeq === playTrackSeq && playbackStartedSeq !== reqSeq) {
            void handleTrackStartFailure(reqSeq);
          }
        }, 5000);
      }

      try {
        const curState = get();
        const wantQuality = resolveEffectiveQuality(
          curState.qualityMode,
          curState.mobileQualityMode,
        );
        const prepared = await tauriApi.prepareTrackStream(
          track.id,
          wantQuality,
        );
        if (reqSeq !== playTrackSeq) return;
        set((state) => ({
          currentTrack: {
            ...state.currentTrack,
            qualityLabel: prepared.qualityBadge,
          },
          isBuffering: false,
        }));

        const latestBeforeLoad = get();
        const isJamActiveNow = latestBeforeLoad.jamStatus === "connected";
        const effectiveAutoplay = isJamActiveNow
          ? Boolean(
              latestBeforeLoad.jamPlayback?.isPlaying &&
                !latestBeforeLoad.jamLocalPaused,
            )
          : autoplay;
        const effectiveStartSec =
          isJamActiveNow && latestBeforeLoad.jamPlayback?.track?.id === track.id
            ? computeJamTargetPositionSec(
                latestBeforeLoad.jamPlayback,
                Date.now(),
                jamClient.getServerClockOffsetMs(),
              )
            : startSec;

        await audioEngine.loadSource(
          prepared.streamUrl,
          effectiveStartSec,
          effectiveAutoplay,
          {
            title: track.title,
            artist: track.artist,
            album: track.album,
            coverUrl: track.coverUrl,
            durationSec: summary.durationSec,
          },
        );
        if (reqSeq !== playTrackSeq) return;
        if (isJamActiveNow) {
          const afterLoad = get();
          if (
            afterLoad.jamStatus === "connected" &&
            (!afterLoad.jamPlayback?.isPlaying || afterLoad.jamLocalPaused)
          ) {
            audioEngine.setPlaybackRate(1.0);
            audioEngine.pause();
          }
        }

        if (autoplay) {
          const cur = get();
          // Immediately auto-download liked track as soon as it starts playing
          if (
            cur.autoDownloadLiked &&
            !track.id.startsWith("local:") &&
            cur.likedIds.has(track.id) &&
            !cur.offlineIds.has(track.id)
          ) {
            void cur.downloadTrackOffline(track, { auto: true });
          }
        }

        if (fromWave && !isOfflineFallbackTrack) {
          if (autoplay) {
            const curWaveState = get();
            const trackBatchId =
              waveTrackBatchIds.get(track.id) ?? curWaveState.waveBatchId;
            void tauriApi.sendWaveFeedback({
              stationId: curWaveState.waveStationId,
              sessionId: curWaveState.waveSessionId,
              kind: "trackStarted",
              batchId: trackBatchId,
              trackId: track.id,
              albumId: track.albumId,
              totalPlayedSeconds: 0,
            });
          }
          void ensureWaveBuffer();
        }

        const curAfter = get();
        if (syncSource !== "remote_sync" && !(isRestoredSession && !autoplay)) {
          reportLocalStateToYnison(curAfter, {
            paused: !autoplay,
            progressMs: Math.round(startSec * 1000),
          });
        }
        if (!isOfflineFallbackTrack) {
          const q = curAfter.queue;
          const curIdx = curAfter.queueIndex;
          pruneQueueStreamCache(q, curIdx, track.id);
          syncLyricsCacheWindow(
            q,
            curIdx,
            track,
            curAfter.lyricsProviders,
            curAfter.preferWordSync,
            curAfter.trackLyricsOverrides,
          );
          const nextPlayableIdx = findNextPlayableQueueIndex(
            q,
            curIdx,
            resolveSkipDislikedSet(
              curAfter.skipDislikedTracks,
              curAfter.dislikedIds,
            ),
          );
          const nextTrack = nextPlayableIdx >= 0 ? q[nextPlayableIdx] : null;
          if (nextTrack && !curAfter.offlineIds.has(nextTrack.id)) {
            const nextQuality = resolveEffectiveQuality(
              curAfter.qualityMode,
              curAfter.mobileQualityMode,
            );
            void tauriApi.prepareTrackStream(nextTrack.id, nextQuality);
          }
        }
      } catch (err) {
        const msg = String(err);
        if (syncSource === "remote_sync" && reqSeq === playTrackSeq) {
          syncState.activeAudioOrigin = "local_user";
          syncState.pendingRemoteEchoGuard = null;
        }
        if (reqSeq !== playTrackSeq || msg.includes("AbortError")) {
          return;
        }
        const curBeforeSkip = get();
        if (
          curBeforeSkip.offlineFallbackEnabled &&
          autoplay &&
          !isRemoteControlActive(curBeforeSkip)
        ) {
          void handleTrackStartFailure(reqSeq);
          return;
        }
        if (
          curBeforeSkip.currentTrack.id === track.id &&
          curBeforeSkip.waveActive &&
          autoplay &&
          track.id !== lastErrorTrackId &&
          consecutiveStreamErrors < 3
        ) {
          consecutiveStreamErrors += 1;
          lastErrorTrackId = track.id;
          isAutoSkippingOnError = true;
          set({ isBuffering: false });
          void curBeforeSkip.playNext();
          return;
        }
        console.warn("Не удалось подготовить трек:", err);
        set({
          isBuffering: false,
          isPlaying: false,
          playbackError: null,
        });
      }
    },

    playList: async (tracks, opts) => {
      if (tracks.length === 0) return;
      const state = get();
      const nonDisliked = state.skipDislikedTracks
        ? tracks.filter((t) => !isDislikedId(state.dislikedIds, t.id))
        : tracks;
      const candidates = nonDisliked.length > 0 ? nonDisliked : tracks;
      const chosen = opts?.shuffle
        ? candidates[Math.floor(Math.random() * candidates.length)]
        : candidates[0];
      await state.playTrack(chosen, tracks, {
        fromWave: false,
        source: opts?.source,
      });
    },

    playNext: async () => {
      const state = get();
      if (state.jamStatus === "connected" && jamRemoteApplyDepth === 0) {
        if (!canControlJamPlayback(state)) return;
        jamClient.sendNextTrack();
        return;
      }
      if (isRemoteControlActive(state)) {
        const allowLocal = isCastDeviceId(state.ynisonControlTargetId);
        const ps = state.ynisonState?.playerState;
        const entityId = ps?.entityId || state.currentTrack.id;
        const entityType = ps?.entityType || buildLocalYnisonEntity(state).entityType;
        const fullIds =
          syncState.fullRemoteQueueIds.length >= state.queue.length
            ? syncState.fullRemoteQueueIds
            : state.queue.map((t) => t.id);

        if (fullIds.length > 0) {
          let curIdx =
            syncState.fullRemoteQueueIds.length >= state.queue.length
              ? Math.max(0, syncState.fullRemoteQueueIndex)
              : Math.max(0, state.queueIndex);
          if (
            curIdx >= fullIds.length ||
            (state.currentTrack.id !== "idle" &&
              !trackKeyMatches(fullIds[curIdx], state.currentTrack.id))
          ) {
            const matched = fullIds.findIndex((id) =>
              trackKeyMatches(id, state.currentTrack.id),
            );
            if (matched >= 0) curIdx = matched;
          }
          const nextIdx =
            curIdx + 1 < fullIds.length
              ? curIdx + 1
              : state.repeat === "all"
                ? 0
                : -1;
          if (nextIdx >= 0) {
            const targetId = fullIds[nextIdx];
            const targetTrack =
              state.queue.find((t) => trackKeyMatches(t.id, targetId)) ??
              findTrackInCache(syncState.trackCache, targetId);
            const { trackIds, currentIndex } = buildRemoteQueueSlice(
              fullIds,
              nextIdx,
              targetId,
              allowLocal,
            );
            if (trackIds.length > 0) {
              if (state.ynisonControlTargetId) {
                syncState.pendingQueuePush = {
                  deviceId: state.ynisonControlTargetId,
                  trackId: targetId,
                  queueSig: trackIds.join(","),
                  untilWallMs: Date.now() + 4000,
                };
              }
              syncState.fullRemoteQueueIndex = nextIdx;
              const hydratedIdx = state.queue.findIndex((t) =>
                trackKeyMatches(t.id, targetId),
              );
              if (hydratedIdx >= 0) {
                set({ queueIndex: hydratedIdx });
              }
              void tauriApi
                .ynisonRemoteControl({
                  type: "play_queue",
                  trackIds,
                  currentIndex,
                  entityId: entityId || targetId,
                  entityType,
                  paused: false,
                  progressMs: 0,
                  durationMs: targetTrack
                    ? Math.max(0, Math.round(targetTrack.durationMs))
                    : 0,
                  repeatMode: toYnisonRepeatMode(state.repeat),
                })
                .catch(() => {});
            }
          }
          return;
        }
        if (
          state.ynisonControlTargetId?.startsWith("glagol:") ||
          state.ynisonControlTargetId?.startsWith("dlna:") ||
          state.ynisonControlTargetId?.startsWith("chromecast:")
        ) {
          void tauriApi.ynisonRemoteControl({ type: "next" }).catch(() => {});
          return;
        }
        return;
      }
      if (offlineFallbackState.phase === "playing_offline") {
        if (await tryReturnToOriginalQueue()) {
          return;
        }
      }
      if (state.queue.length === 0) return;

      if (state.waveActive) {
        // Infinite streams have no playlist loop/shuffle cycling: always advance forward and replenish.
        let nextWaveIdx = findNextPlayableQueueIndex(
          state.queue,
          state.queueIndex,
          resolveSkipDislikedSet(state.skipDislikedTracks, state.dislikedIds),
        );
        if (nextWaveIdx === -1) {
          await ensureWaveBuffer(true);
          const fresh = get();
          nextWaveIdx = findNextPlayableQueueIndex(
            fresh.queue,
            fresh.queueIndex,
            resolveSkipDislikedSet(fresh.skipDislikedTracks, fresh.dislikedIds),
          );
          if (nextWaveIdx === -1) {
            await ensureWaveBuffer(true);
            const retried = get();
            nextWaveIdx = findNextPlayableQueueIndex(
              retried.queue,
              retried.queueIndex,
              resolveSkipDislikedSet(
                retried.skipDislikedTracks,
                retried.dislikedIds,
              ),
            );
            if (nextWaveIdx === -1) return;
            await retried.playTrack(retried.queue[nextWaveIdx], retried.queue, {
              fromWave: true,
            });
            return;
          }
          await fresh.playTrack(fresh.queue[nextWaveIdx], fresh.queue, {
            fromWave: true,
          });
          return;
        }
        await state.playTrack(state.queue[nextWaveIdx], state.queue, {
          fromWave: true,
        });
        return;
      }

      const fresh = get();
      const len = fresh.queue.length;
      const isDisliked = (i: number) =>
        fresh.skipDislikedTracks &&
        isDislikedId(fresh.dislikedIds, fresh.queue[i]?.id);
      let nextIdx = fresh.queueIndex + 1;

      if (fresh.shuffle && fresh.userQueueCount === 0 && len > 1) {
        const candidates: number[] = [];
        for (let i = 0; i < len; i++) {
          if (i !== fresh.queueIndex && !isDisliked(i)) candidates.push(i);
        }
        if (candidates.length === 0) return;
        nextIdx = candidates[Math.floor(Math.random() * candidates.length)];
      } else {
        // Auto-advance skips disliked tracks (manual clicks still play them).
        let steps = 0;
        while (steps < len) {
          if (nextIdx >= len) {
            if (fresh.repeat === "all") {
              nextIdx = 0;
            } else if (fresh.endlessStream && isTauriRuntime() && fresh.account) {
              const src = fresh.playbackSource;
              const cur = fresh.currentTrackRaw;
              let stationId = "";
              let label = "";
              if (src?.kind === "album" && (src.id || cur?.albumId)) {
                const aid = src.id || String(cur?.albumId);
                stationId = `album:${aid}`;
                label = i18n.t("store.po_albomu_arg0", { arg0: src.title || cur?.album || i18n.t("store.albom") });
              } else if (src?.kind === "playlist" && src.id) {
                stationId = `playlist:${src.id}`;
                label = i18n.t("store.po_pleylistu_arg0", { arg0: src.title || i18n.t("store.pleylist") });
              } else if (src?.kind === "artist" && src.id) {
                stationId = `artist:${src.id}`;
                label = i18n.t("store.po_ispolnitelyu_arg0", { arg0: src.title || cur?.artist || "" }).trim();
              } else if (src?.kind === "likes") {
                stationId = "user:onyourwave";
                label = i18n.t("store.po_kollektsii");
              } else if (cur?.albumId) {
                stationId = `album:${cur.albumId}`;
                label = i18n.t("store.po_albomu_arg0", { arg0: cur.album || cur.title });
              } else if (cur && !cur.id.startsWith("local:")) {
                stationId = `track:${cur.id}`;
                label = i18n.t("store.po_treku_arg0", { arg0: cur.title });
              } else {
                stationId = "user:onyourwave";
                label = i18n.t("store.personalnyy_potok");
              }
              const preserveTrackIds = fresh.queue
                .map((t) => t.id)
                .filter((id) => id && id !== "idle" && !id.startsWith("local:"));
              await fresh.startStationWave(stationId, label, {
                appendToQueue: true,
                preserveTrackIds,
              });
              return;
            } else {
              return;
            }
          }
          if (!isDisliked(nextIdx)) break;
          nextIdx += 1;
          steps += 1;
        }
        if (steps >= len) return;
      }

      await fresh.playTrack(fresh.queue[nextIdx], fresh.queue, {
        fromWave: false,
      });
    },

    playPrev: async () => {
      const state = get();
      if (state.jamStatus === "connected" && jamRemoteApplyDepth === 0) {
        if (!canControlJamPlayback(state)) return;
        jamClient.sendPrevTrack();
        return;
      }
      const { queue, queueIndex, positionSec, repeat, waveActive, playTrack } =
        state;
      if (isRemoteControlActive(state)) {
        const liveSec = state.playbackAnchor
          ? computePlaybackPositionSec(state.playbackAnchor, monotonicNowMs())
          : positionSec;
        if (liveSec >= 10) {
          state.seekTo(0);
          return;
        }
        const allowLocal = isCastDeviceId(state.ynisonControlTargetId);
        const ps = state.ynisonState?.playerState;
        const entityId = ps?.entityId || state.currentTrack.id;
        const entityType = ps?.entityType || buildLocalYnisonEntity(state).entityType;
        const fullIds =
          syncState.fullRemoteQueueIds.length >= state.queue.length
            ? syncState.fullRemoteQueueIds
            : state.queue.map((t) => t.id);

        if (fullIds.length > 0) {
          let curIdx =
            syncState.fullRemoteQueueIds.length >= state.queue.length
              ? Math.max(0, syncState.fullRemoteQueueIndex)
              : Math.max(0, state.queueIndex);
          if (
            curIdx >= fullIds.length ||
            (state.currentTrack.id !== "idle" &&
              !trackKeyMatches(fullIds[curIdx], state.currentTrack.id))
          ) {
            const matched = fullIds.findIndex((id) =>
              trackKeyMatches(id, state.currentTrack.id),
            );
            if (matched >= 0) curIdx = matched;
          }
          const prevIdx =
            curIdx - 1 >= 0
              ? curIdx - 1
              : repeat === "all" && fullIds.length > 1
                ? fullIds.length - 1
                : -1;
          if (prevIdx >= 0) {
            const targetId = fullIds[prevIdx];
            const targetTrack =
              state.queue.find((t) => trackKeyMatches(t.id, targetId)) ??
              findTrackInCache(syncState.trackCache, targetId);
            const { trackIds, currentIndex } = buildRemoteQueueSlice(
              fullIds,
              prevIdx,
              targetId,
              allowLocal,
            );
            if (trackIds.length > 0) {
              if (state.ynisonControlTargetId) {
                syncState.pendingQueuePush = {
                  deviceId: state.ynisonControlTargetId,
                  trackId: targetId,
                  queueSig: trackIds.join(","),
                  untilWallMs: Date.now() + 4000,
                };
              }
              syncState.fullRemoteQueueIndex = prevIdx;
              const hydratedIdx = state.queue.findIndex((t) =>
                trackKeyMatches(t.id, targetId),
              );
              if (hydratedIdx >= 0) {
                set({ queueIndex: hydratedIdx });
              }
              void tauriApi
                .ynisonRemoteControl({
                  type: "play_queue",
                  trackIds,
                  currentIndex,
                  entityId: entityId || targetId,
                  entityType,
                  paused: false,
                  progressMs: 0,
                  durationMs: targetTrack
                    ? Math.max(0, Math.round(targetTrack.durationMs))
                    : 0,
                  repeatMode: toYnisonRepeatMode(repeat),
                })
                .catch(() => {});
            }
          } else {
            state.seekTo(0);
          }
          return;
        }
        if (
          state.ynisonControlTargetId?.startsWith("glagol:") ||
          state.ynisonControlTargetId?.startsWith("dlna:") ||
          state.ynisonControlTargetId?.startsWith("chromecast:")
        ) {
          void tauriApi.ynisonRemoteControl({ type: "prev" }).catch(() => {});
          return;
        }
        return;
      }
      // If >= 10 seconds have elapsed, restart the current track
      if (positionSec >= 10) {
        audioEngine.seek(0);
        set({ positionSec: 0 });
        return;
      }
      if (queue.length === 0) return;

      const isPrevDisliked = (i: number) =>
        state.skipDislikedTracks && isDislikedId(state.dislikedIds, queue[i]?.id);
      let prevIdx = queueIndex - 1;
      while (prevIdx >= 0 && isPrevDisliked(prevIdx)) {
        prevIdx -= 1;
      }
      if (prevIdx >= 0) {
        await playTrack(queue[prevIdx], queue, { fromWave: waveActive });
        return;
      }

      // First track in queue and < 10s elapsed:
      // In an active stream there is no playlist wrap-around; otherwise wrap if repeat === "all".
      if (!waveActive && repeat === "all" && queue.length > 1) {
        let wrapIdx = queue.length - 1;
        while (wrapIdx > queueIndex && isPrevDisliked(wrapIdx)) {
          wrapIdx -= 1;
        }
        if (wrapIdx > queueIndex) {
          await playTrack(queue[wrapIdx], queue, {
            fromWave: false,
          });
        } else {
          audioEngine.seek(0);
          set({ positionSec: 0 });
        }
      } else {
        audioEngine.seek(0);
        set({ positionSec: 0 });
      }
    },

    seekTo: (sec, opts) => {
      const state = get();
      if (state.jamStatus === "connected" && jamRemoteApplyDepth === 0) {
        if (!canControlJamPlayback(state)) return;
        jamClient.sendSeek(sec);
        return;
      }
      const isRemote = isRemoteControlActive(state);
      const shouldResume =
        Boolean(opts?.userInitiated) &&
        state.smartPauseEnabled &&
        state.smartPauseResumeOnSeek &&
        !state.isPlaying &&
        (isRemote ? state.currentTrack.id !== "idle" : state.hasPlayedTrack);
      const nowMono = monotonicNowMs();
      const durMs = Math.round(state.currentTrack.durationSec * 1000);
      if (isRemote) {
        const nextIsPlaying = shouldResume ? true : state.isPlaying;
        const speed = state.playbackAnchor?.playbackSpeed ?? 1;
        set({
          positionSec: sec,
          playbackAnchor: createPlaybackAnchor(
            sec * 1000,
            !nextIsPlaying,
            speed,
            durMs,
            nowMono,
          ),
          ...(shouldResume ? { isPlaying: true } : {}),
        });
        void tauriApi
          .ynisonRemoteControl({
            type: "set_playing_status",
            paused: !nextIsPlaying,
            progressMs: Math.round(sec * 1000),
            durationMs: durMs,
          })
          .catch(() => {});
        return;
      }
      recordLocalClaimFromState(state.ynisonState?.playerState);
      audioEngine.seek(sec);
      set({
        positionSec: sec,
        playbackAnchor: createPlaybackAnchor(
          sec * 1000,
          !(shouldResume || state.isPlaying),
          1,
          durMs,
          nowMono,
        ),
      });
      if (shouldResume) {
        syncState.playbackActivity = "active_playing";
        const ourId = state.bootstrap?.deviceId;
        if (
          ourId &&
          (syncState.role === "solo" ||
            syncState.role === "connecting_bootstrap" ||
            syncState.role === "main") &&
          state.currentTrack.id !== "idle" &&
          !state.currentTrack.id.startsWith("local:")
        ) {
          syncState.role = "main";
          set({ syncRole: "main", ynisonControlTargetId: ourId });
          if (
            isTauriRuntime() &&
            state.ynisonState?.connectionState === "connected" &&
            state.ynisonState?.activeDeviceId !== ourId
          ) {
            syncState.pendingTargetSwitch = {
              deviceId: ourId,
              untilWallMs: Date.now() + 3000,
              mode: "takeover_to_self",
            };
            void tauriApi.ynisonSetActiveDevice(ourId).catch(() => {});
          }
        }
        restoreVolumeIfNeededForPlay(get());
        void audioEngine.play().catch((err) => {
          set({ playbackError: String(err) });
        });
      }
      reportLocalStateToYnison(get(), { progressMs: Math.round(sec * 1000) });
    },

    setVolume: (volume, opts) => {
      if (!Number.isFinite(volume)) return;
      const clamped = Math.max(0, Math.min(1, volume));
      const state = get();
      if (isRemoteControlActive(state) && state.ynisonControlTargetId) {
        get().setRemoteDeviceVolume(state.ynisonControlTargetId, clamped);
        return;
      }
      const prevVol = state.volume;
      const wasZero = isZeroVolume(prevVol);
      const nowZero = isZeroVolume(clamped);

      if (!volumeGestureActive) {
        if (volumeGestureStart === null && !wasZero && clamped !== prevVol) {
          volumeGestureStart = prevVol;
        }
        scheduleVolumeGestureReset();
      }

      let nextPreZeroVolume: number | undefined;
      if (!wasZero && nowZero) {
        const candidate =
          volumeGestureStart !== null && !isZeroVolume(volumeGestureStart)
            ? volumeGestureStart
            : prevVol;
        if (!isZeroVolume(candidate)) {
          nextPreZeroVolume = clampPreZeroVolume(candidate);
        }
      }

      applyLocalAudioVolume(clamped, state.bootstrap?.platform);
      set({
        volume: clamped,
        ...(nextPreZeroVolume !== undefined
          ? { smartPausePreZeroVolume: nextPreZeroVolume }
          : {}),
      });
      persistCurrentSettings();
      if (
        state.smartPauseEnabled &&
        state.smartPauseOnZeroVolume &&
        !wasZero &&
        nowZero &&
        state.isPlaying
      ) {
        clearOfflineStartTimer();
        audioEngine.pause();
      } else if (
        !opts?.skipAutoResume &&
        state.smartPauseEnabled &&
        state.smartPauseResumeFromZeroVolume &&
        wasZero &&
        !nowZero &&
        !state.isPlaying &&
        state.hasPlayedTrack
      ) {
        void audioEngine.play().catch((err) => {
          set({ playbackError: String(err) });
        });
      }
      const ourId = state.bootstrap?.deviceId;
      if (isTauriRuntime() && state.account && ourId) {
        remoteVolumeCoalescer.schedule(ourId, clamped);
      }
    },

    setYnisonState: (snapshot) => {
      const prev = get();
      if (!prev.account) return;
      if (
        prev.jamStatus === "connected" ||
        prev.jamStatus === "connecting" ||
        prev.jamStatus === "reconnecting"
      ) {
        // Isolate Ynison while a Jam session is active so multi-device sync cannot hijack or pause Jam audio
        set({ ynisonState: snapshot });
        return;
      }
      const nowMono = monotonicNowMs();
      const nowWall = Date.now();
      const ourId = prev.bootstrap?.deviceId ?? (snapshot.selfDeviceId || undefined);
      const wasRemote = isRemoteControlActive(prev);

      const effectiveDevices = applyOptimisticVolumeToDevices(
        snapshot.devices,
        syncState.pendingRemoteVolume,
        nowMono,
      );
      const effectiveSnapshot =
        effectiveDevices === snapshot.devices
          ? snapshot
          : { ...snapshot, devices: effectiveDevices };

      const evalRes = evaluateSnapshotRoleAndTransitions(
        syncState,
        effectiveSnapshot,
        {
          ourDeviceId: ourId,
          ynisonStartupMode: prev.ynisonStartupMode,
          currentControlTargetId: prev.ynisonControlTargetId,
          hasPlayedTrack: prev.hasPlayedTrack,
          isPlaying: prev.isPlaying,
          currentTrackId: prev.currentTrack.id,
          positionSec: prev.positionSec,
          currentDurationSec: prev.currentTrack.durationSec,
          repeat: prev.repeat,
          waveActive: prev.waveActive,
          queueTrackIds: prev.queue.map((t) => t.id),
          queueIndex: prev.queueIndex,
        },
        nowWall,
        nowMono,
      );

      if (!evalRes.accepted) {
        return;
      }

      if (
        bootstrapYnisonResolve &&
        (effectiveSnapshot.connectionState === "connected" ||
          effectiveSnapshot.connectionState === "disconnected")
      ) {
        const resolve = bootstrapYnisonResolve;
        bootstrapYnisonResolve = null;
        resolve();
      }

      set({
        ynisonState: effectiveSnapshot,
        ynisonControlTargetId: evalRes.nextTargetId,
        syncRole: evalRes.nextRole,
      });

      if (evalRes.shouldPauseLocalAudio) {
        audioEngine.pause();
      }
      audioEngine.setRemoteMode(evalRes.controllingRemote);

      if (evalRes.shouldClearRemoteUi) {
        if (evalRes.targetVanished) {
          syncState.playbackActivity = "idle";
        }
        syncState.fullRemoteQueueIds = [];
        syncState.fullRemoteQueueIndex = 0;
        syncState.lastFetchedRemoteTrackId = null;
        syncState.remoteQueueHydrationSeq += 1;
        syncState.remoteTrackHydrationSeq += 1;
        syncState.mainQueueHydrationSeq += 1;
        syncState.lastRemoteAnchorSig = null;
        set({
          currentTrack: IDLE_TRACK,
          currentTrackRaw: null,
          currentCoverUrl: null,
          currentAlbumId: null,
          hasPlayedTrack: false,
          isPlaying: false,
          positionSec: 0,
          playbackAnchor: null,
          queue: [],
          queueIndex: -1,
          userQueueCount: 0,
          waveActive: false,
          waveSessionId: null,
          waveStationLabel: null,
          wavePinnedTitle: null,
          playbackSource: null,
          playHistory: [],
          offlineFallbackActive: false,
        });
      }

      if (evalRes.shouldClaimActiveDeviceOnStartup && ourId && isTauriRuntime()) {
        void tauriApi.ynisonSetActiveDevice(ourId).catch(() => {});
        const ps = effectiveSnapshot.playerState;
        if (evalRes.shouldPullRemoteOnStartup && ps?.trackId) {
          const pullTrackId = ps.trackId;
          const ids = ps.trackIds?.length ? ps.trackIds : [pullTrackId];
          let pullRun: Promise<boolean> | null = null;
          pullRun = (async (): Promise<boolean> => {
            try {
              const tracks = await fetchTracksBatched(ids);
              const cur = get();
              if (syncState.role !== "main" || cur.hasPlayedTrack || !cur.account) {
                return false;
              }
              const target =
                tracks.find((t) => trackKeyMatches(t.id, pullTrackId)) ??
                findTrackInCache(syncState.trackCache, pullTrackId) ??
                (await tauriApi.getTrackById(pullTrackId).catch(() => null));
              if (!target) return false;
              const anchor = createPlaybackAnchor(
                ps.progressMs,
                ps.paused,
                ps.playbackSpeed,
                ps.durationMs > 0 ? ps.durationMs : target.durationMs,
                monotonicNowMs(),
              );
              await cur.playTrack(target, tracks.length > 0 ? tracks : undefined, {
                autoplay: !ps.paused,
                startSec: computePlaybackPositionSec(anchor, monotonicNowMs()),
                fromWave: ps.entityType === "RADIO",
                _syncSource: "remote_sync",
              });
              return true;
            } catch {
              return false;
            } finally {
              if (startupPullPromise === pullRun) {
                startupPullPromise = null;
              }
            }
          })();
          startupPullPromise = pullRun;
        }
      }

      if (evalRes.controllingRemote) {
        if (!wasRemote) {
          syncState.lastFetchedRemoteTrackId = null;
          syncState.remoteQueueHydrationSeq += 1;
          syncState.remoteTrackHydrationSeq += 1;
          syncState.mainQueueHydrationSeq += 1;
          set({
            waveActive: false,
            waveSessionId: null,
            waveStationLabel: null,
            wavePinnedTitle: null,
            playbackSource: null,
            playHistory: [],
            userQueueCount: 0,
            offlineFallbackActive: false,
          });
        }

        const ps = effectiveSnapshot.playerState;
        if (!ps) return;
        const targetKey = evalRes.nextTargetId ?? "";
        const remoteIds = ps.trackIds ?? [];

        if (syncState.pendingQueuePush) {
          const expired = nowWall >= syncState.pendingQueuePush.untilWallMs;
          const wrongDevice = syncState.pendingQueuePush.deviceId !== targetKey;
          const confirmed =
            trackKeyMatches(ps.trackId, syncState.pendingQueuePush.trackId) &&
            remoteIds.join(",") === syncState.pendingQueuePush.queueSig;
          if (expired || wrongDevice || confirmed) {
            syncState.pendingQueuePush = null;
          }
        }

        if (
          syncState.pendingRepeatSync &&
          nowWall >= syncState.pendingRepeatSync.untilWallMs
        ) {
          syncState.pendingRepeatSync = null;
        }
        let nextRepeat = prev.repeat;
        if (ps.repeatMode) {
          const mappedRepeat = fromYnisonRepeatMode(ps.repeatMode);
          const isTargetRadio = ps.entityType === "RADIO";
          const clampedRepeat =
            isTargetRadio && mappedRepeat === "all" ? "off" : mappedRepeat;
          if (syncState.pendingRepeatSync) {
            if (clampedRepeat === syncState.pendingRepeatSync.mode) {
              syncState.pendingRepeatSync = null;
            }
          } else if (clampedRepeat !== prev.repeat) {
            nextRepeat = clampedRepeat;
          }
        }

        const waitingDifferentTrack = Boolean(
          syncState.pendingQueuePush &&
            !trackKeyMatches(ps.trackId, syncState.pendingQueuePush.trackId),
        );
        if (waitingDifferentTrack) {
          if (nextRepeat !== prev.repeat) {
            set({ repeat: nextRepeat });
          }
          return;
        }

        const ignoreStaleRemoteQueue = Boolean(syncState.pendingQueuePush);
        const nextPlaying = !ps.paused;
        const fallbackDurMs =
          prev.currentTrack.durationSec > 0
            ? prev.currentTrack.durationSec * 1000
            : 0;
        const { anchor, isDuplicate, isOlderOutOfOrder } =
          resolveRemotePlaybackAnchor(
            syncState,
            targetKey,
            ps,
            effectiveSnapshot.receivedAtMonotonicMs ?? 0,
            nowMono,
            fallbackDurMs,
          );

        const trackChanged = Boolean(
          ps.trackId && !trackKeyMatches(ps.trackId, prev.currentTrack.id),
        );
        const playStateChanged = nextPlaying !== prev.isPlaying;
        const nextPos = computePlaybackPositionSec(anchor, nowMono);
        const posDrift = Math.abs(nextPos - prev.positionSec);

        let shouldSnapPos = false;
        if (trackChanged || playStateChanged) {
          shouldSnapPos = true;
        } else if (!isDuplicate && !isOlderOutOfOrder) {
          shouldSnapPos = !nextPlaying ? posDrift > 0.25 : posDrift > 1.8;
        }

        let nextRemoteQueue = prev.queue;
        let nextRemoteIdx = prev.queueIndex;
        if (!ignoreStaleRemoteQueue) {
          if (remoteIds.length > 0) {
            syncState.fullRemoteQueueIds = [...remoteIds];
            syncState.fullRemoteQueueIndex =
              ps.currentIndex >= 0 ? ps.currentIndex : 0;

            const queueChanged =
              remoteIds.length !== prev.queue.length ||
              remoteIds.some((id, i) => !trackKeyMatches(prev.queue[i]?.id, id));

            const byId = new Map<string, TrackItem>();
            for (const t of prev.queue) {
              indexTrackInCache(syncState.trackCache, t);
              byId.set(t.id, t);
              const base = normalizeTrackId(t.id);
              if (base) byId.set(base, t);
            }

            if (queueChanged) {
              const knownTracks = assembleQueueFromIds(
                remoteIds,
                syncState.trackCache,
                byId,
              );
              if (knownTracks.length > 0) {
                nextRemoteQueue = knownTracks;
                const tid = ps.trackId || remoteIds[ps.currentIndex] || "";
                nextRemoteIdx = resolveAssembledQueueIndex(
                  remoteIds,
                  knownTracks,
                  ps.currentIndex >= 0
                    ? ps.currentIndex
                    : syncState.fullRemoteQueueIndex,
                  tid,
                );
              }
              const { windowMissingIds, backgroundMissingIds } =
                planTrackHydrationBatches(
                  remoteIds,
                  ps.currentIndex >= 0 ? ps.currentIndex : 0,
                  syncState.trackCache,
                  byId,
                );

              if (
                (windowMissingIds.length > 0 || backgroundMissingIds.length > 0) &&
                isTauriRuntime()
              ) {
                const fetchSeq = ++syncState.remoteQueueHydrationSeq;
                void (async () => {
                  if (windowMissingIds.length > 0) {
                    await fetchTracksBatched(windowMissingIds);
                    if (
                      fetchSeq !== syncState.remoteQueueHydrationSeq ||
                      syncState.pendingQueuePush ||
                      syncState.role !== "passive_connected"
                    ) {
                      return;
                    }
                    const cur = get();
                    if (!isRemoteControlActive(cur)) return;
                    const assembled = assembleQueueFromIds(
                      syncState.fullRemoteQueueIds,
                      syncState.trackCache,
                      byId,
                    );
                    if (assembled.length > 0) {
                      const activeTid =
                        cur.ynisonState?.playerState?.trackId ||
                        cur.currentTrack.id;
                      const targetRemoteIdx =
                        cur.ynisonState?.playerState?.currentIndex ??
                        syncState.fullRemoteQueueIndex;
                      const activeIdx = resolveAssembledQueueIndex(
                        syncState.fullRemoteQueueIds,
                        assembled,
                        targetRemoteIdx,
                        activeTid,
                      );
                      set({ queue: assembled, queueIndex: activeIdx });
                    }
                  }
                  if (backgroundMissingIds.length > 0) {
                    await fetchTracksBatched(backgroundMissingIds);
                    if (
                      fetchSeq !== syncState.remoteQueueHydrationSeq ||
                      syncState.pendingQueuePush ||
                      syncState.role !== "passive_connected"
                    ) {
                      return;
                    }
                    const cur = get();
                    if (!isRemoteControlActive(cur)) return;
                    const fullAssembled = assembleQueueFromIds(
                      syncState.fullRemoteQueueIds,
                      syncState.trackCache,
                      byId,
                    );
                    if (fullAssembled.length > 0) {
                      const activeTid =
                        cur.ynisonState?.playerState?.trackId ||
                        cur.currentTrack.id;
                      const targetRemoteIdx =
                        cur.ynisonState?.playerState?.currentIndex ??
                        syncState.fullRemoteQueueIndex;
                      const activeIdx = resolveAssembledQueueIndex(
                        syncState.fullRemoteQueueIds,
                        fullAssembled,
                        targetRemoteIdx,
                        activeTid,
                      );
                      set({ queue: fullAssembled, queueIndex: activeIdx });
                    }
                  }
                })();
              }
            } else if (ps.trackId) {
              const targetRemoteIdx =
                ps.currentIndex >= 0
                  ? ps.currentIndex
                  : syncState.fullRemoteQueueIndex;
              if (
                targetRemoteIdx >= 0 &&
                targetRemoteIdx < remoteIds.length
              ) {
                nextRemoteIdx = resolveAssembledQueueIndex(
                  remoteIds,
                  prev.queue,
                  targetRemoteIdx,
                  ps.trackId,
                );
              } else {
                const curAtIdx = prev.queue[prev.queueIndex];
                if (trackKeyMatches(curAtIdx?.id, ps.trackId)) {
                  nextRemoteIdx = prev.queueIndex;
                } else {
                  const foundIdx = prev.queue.findIndex((t) =>
                    trackKeyMatches(t.id, ps.trackId),
                  );
                  if (foundIdx >= 0) nextRemoteIdx = foundIdx;
                }
              }
            }
          } else {
            syncState.fullRemoteQueueIds = [];
            syncState.fullRemoteQueueIndex = 0;
          }
        }

        if (!ps.trackId) {
          return;
        }

        set((cur) => ({
          isPlaying: nextPlaying,
          repeat: nextRepeat,
          positionSec: shouldSnapPos ? nextPos : cur.positionSec,
          playbackAnchor: anchor,
          queue: nextRemoteQueue,
          queueIndex: nextRemoteIdx,
          hasPlayedTrack: ps.trackId ? true : cur.hasPlayedTrack,
          currentTrack:
            ps.durationMs > 0
              ? {
                  ...cur.currentTrack,
                  durationSec: Math.max(1, Math.round(ps.durationMs / 1000)),
                }
              : cur.currentTrack,
        }));

        const cachedTrack =
          nextRemoteQueue.find((t) => trackKeyMatches(t.id, ps.trackId)) ??
          findTrackInCache(syncState.trackCache, ps.trackId);

        if (cachedTrack && (!trackKeyMatches(prev.currentTrack.id, cachedTrack.id) || !prev.hasPlayedTrack)) {
          syncState.lastFetchedRemoteTrackId = ps.trackId;
          const cur = get();
          const { primaryRgb: coverRgb, secondaryRgb } = applyTrackAccent(
            cachedTrack,
            !cur.isPlaying,
            cur.activeCoverRgb,
          );
          set({
            currentTrack: {
              id: cachedTrack.id,
              title: cachedTrack.title,
              artist: cachedTrack.artist,
              album: cachedTrack.album,
              durationSec: Math.max(1, Math.round(cachedTrack.durationMs / 1000)),
              qualityLabel: "YNISON",
            },
            currentTrackRaw: cachedTrack,
            currentCoverUrl: cachedTrack.coverUrl,
            currentAlbumId: cachedTrack.albumId,
            activeCoverRgb: coverRgb,
            activeSecondaryRgb: secondaryRgb,
            hasPlayedTrack: true,
          });
        } else if (
          !cachedTrack &&
          !trackKeyMatches(ps.trackId, prev.currentTrack.id) &&
          !trackKeyMatches(ps.trackId, syncState.lastFetchedRemoteTrackId) &&
          isTauriRuntime()
        ) {
          const targetTrackId = ps.trackId;
          const hydrationSeq = ++syncState.remoteTrackHydrationSeq;
          void fetchTracksBatched([targetTrackId])
            .then((tracks) => {
              const track =
                tracks.find((t) => trackKeyMatches(t.id, targetTrackId)) ??
                tracks[0];
              if (!track) return;
              const cur = get();
              if (
                hydrationSeq !== syncState.remoteTrackHydrationSeq ||
                !isRemoteControlActive(cur) ||
                !trackKeyMatches(
                  cur.ynisonState?.playerState?.trackId,
                  targetTrackId,
                )
              ) {
                return;
              }
              syncState.lastFetchedRemoteTrackId = targetTrackId;
              const { primaryRgb: coverRgb, secondaryRgb } = applyTrackAccent(
                track,
                !cur.isPlaying,
                cur.activeCoverRgb,
              );
              set({
                currentTrack: {
                  id: track.id,
                  title: track.title,
                  artist: track.artist,
                  album: track.album,
                  durationSec: Math.max(1, Math.round(track.durationMs / 1000)),
                  qualityLabel: "YNISON",
                },
                currentTrackRaw: track,
                currentCoverUrl: track.coverUrl,
                currentAlbumId: track.albumId,
                activeCoverRgb: coverRgb,
                activeSecondaryRgb: secondaryRgb,
                hasPlayedTrack: true,
              });
            })
            .catch(() => {
              if (syncState.lastFetchedRemoteTrackId === targetTrackId) {
                syncState.lastFetchedRemoteTrackId = null;
              }
            });
        }
        return;
      }

      // Apply incoming volume changes directed at our own device (BUG-12 single authority on Android)
      if (ourId) {
        const selfDev = effectiveSnapshot.devices.find(
          (d) => d.deviceId === ourId,
        );
        if (
          selfDev &&
          selfDev.volumeFromDeviceId &&
          selfDev.volumeFromDeviceId !== ourId &&
          (selfDev.volumeTimestampMs ?? 0) > syncState.lastRemoteVolumeTs
        ) {
          syncState.lastRemoteVolumeTs = selfDev.volumeTimestampMs ?? 0;
          const remoteVol = Number.isFinite(selfDev.volume)
            ? Math.max(0, Math.min(1, selfDev.volume))
            : prev.volume;
          applyLocalAudioVolume(remoteVol, prev.bootstrap?.platform);
          set({ volume: remoteVol });
          persistCurrentSettings();
        }
      }

      const ps = effectiveSnapshot.playerState;
      const effect = evalRes.mainEffect;
      if (!ps || !effect) return;

      if (effect.shouldUpdateRepeat !== null) {
        set({ repeat: effect.shouldUpdateRepeat });
      }

      if (effect.shouldUpdateQueueIds && effect.shouldUpdateQueueIds.length > 0) {
        const incomingIds = effect.shouldUpdateQueueIds;
        const incomingIdx = effect.shouldUpdateQueueIndex ?? 0;
        const byId = new Map<string, TrackItem>();
        for (const t of get().queue) {
          indexTrackInCache(syncState.trackCache, t);
          byId.set(t.id, t);
          const base = normalizeTrackId(t.id);
          if (base) byId.set(base, t);
        }
        const missing = incomingIds.filter(
          (id) => !findTrackInCache(syncState.trackCache, id) && !byId.has(id),
        );
        const mainQueueSeq = ++syncState.mainQueueHydrationSeq;
        const expectedEpoch = syncState.localMutationEpoch;
        const applyQueue = () => {
          const cur = get();
          if (
            mainQueueSeq !== syncState.mainQueueHydrationSeq ||
            expectedEpoch !== syncState.localMutationEpoch ||
            syncState.role !== "main" ||
            isRemoteControlActive(cur)
          ) {
            return;
          }
          const assembled = assembleQueueFromIds(
            incomingIds,
            syncState.trackCache,
            byId,
          );
          if (assembled.length > 0) {
            const activeId = ps.trackId || cur.currentTrack.id;
            const resolvedIdx = resolveAssembledQueueIndex(
              incomingIds,
              assembled,
              incomingIdx,
              activeId,
            );
            set({ queue: assembled, queueIndex: resolvedIdx });
          }
        };
        if (missing.length > 0 && isTauriRuntime()) {
          void fetchTracksBatched(missing).then(() => applyQueue());
        } else {
          applyQueue();
        }
      }

      if (effect.shouldLoadTrackId) {
        const targetId = effect.shouldLoadTrackId;
        const startSec = Math.max(0, ps.progressMs / 1000);
        const cached =
          get().queue.find((t) => trackKeyMatches(t.id, targetId)) ??
          findTrackInCache(syncState.trackCache, targetId);
        if (cached) {
          void get().playTrack(cached, undefined, {
            autoplay: !ps.paused,
            startSec,
            fromWave: effect.preserveWave,
            _syncSource: "remote_sync",
          });
        } else if (isTauriRuntime()) {
          const trackHydrationSeq = ++syncState.remoteTrackHydrationSeq;
          const expectedEpoch = syncState.localMutationEpoch;
          void fetchTracksBatched([targetId]).then((tracks) => {
            const cur = get();
            if (
              trackHydrationSeq !== syncState.remoteTrackHydrationSeq ||
              expectedEpoch !== syncState.localMutationEpoch ||
              syncState.role !== "main" ||
              isRemoteControlActive(cur)
            ) {
              return;
            }
            const track =
              tracks.find((t) => trackKeyMatches(t.id, targetId)) ?? tracks[0];
            if (!track) return;
            void cur.playTrack(track, undefined, {
              autoplay: !ps.paused,
              startSec,
              fromWave: effect.preserveWave,
              _syncSource: "remote_sync",
            });
          });
        }
      } else {
        if (effect.shouldSeekSec !== null) {
          const cur = get();
          audioEngine.seek(effect.shouldSeekSec);
          set({
            positionSec: effect.shouldSeekSec,
            playbackAnchor: createPlaybackAnchor(
              effect.shouldSeekSec * 1000,
              effect.shouldSetPaused !== null ? effect.shouldSetPaused : !cur.isPlaying,
              1,
              cur.currentTrack.durationSec * 1000,
              monotonicNowMs(),
            ),
          });
        }
        if (effect.shouldSetPaused === true) {
          syncState.pendingRemoteEchoGuard = {
            trackId: get().currentTrack.id,
            paused: true,
            statusTs: syncState.lastAppliedRemoteStatusTs,
          };
          if (get().isPlaying) {
            syncState.activeAudioOrigin = "remote_sync";
          }
          audioEngine.pause();
        } else if (effect.shouldSetPaused === false) {
          syncState.pendingRemoteEchoGuard = {
            trackId: get().currentTrack.id,
            paused: false,
            statusTs: syncState.lastAppliedRemoteStatusTs,
          };
          syncState.activeAudioOrigin = "remote_sync";
          void audioEngine.play().catch(() => {
            syncState.activeAudioOrigin = "local_user";
            syncState.pendingRemoteEchoGuard = null;
          });
        }
      }
    },

    bootstrapYnisonAndSession: async () => {
      if (!isTauriRuntime()) {
        await get().restoreLastSession();
        return;
      }
      syncState.role = "connecting_bootstrap";
      syncState.bootstrapDeadlineMonotonicMs = monotonicNowMs() + 1800;
      set({ syncRole: "connecting_bootstrap" });

      const waitForInitialSnapshot = new Promise<void>((resolve) => {
        if (syncState.startupHandled) {
          resolve();
          return;
        }
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          if (bootstrapYnisonResolve === done) {
            bootstrapYnisonResolve = null;
          }
          resolve();
        };
        bootstrapYnisonResolve = done;
        window.setTimeout(done, 1800);
      });

      await Promise.allSettled([
        get().refreshYnisonState(),
        waitForInitialSnapshot,
      ]);

      if (startupPullPromise) {
        await startupPullPromise;
      }

      if (get().syncRole === "connecting_bootstrap") {
        syncState.role = "solo";
        set({ syncRole: "solo" });
      }
      const afterBootstrap = get();
      if (
        afterBootstrap.syncRole !== "passive_connected" &&
        afterBootstrap.syncRole !== "main" &&
        (syncState.role as SyncRole) !== "passive_connected" &&
        (syncState.role as SyncRole) !== "main" &&
        !afterBootstrap.hasPlayedTrack
      ) {
        await get().restoreLastSession();
      }
    },

    recomputePlaybackPosition: () => {
      const s = get();
      const isRemote = isRemoteControlActive(s);
      if (isRemote && s.playbackAnchor) {
        const sec = computePlaybackPositionSec(s.playbackAnchor, monotonicNowMs());
        set({ positionSec: sec });
        return sec;
      }
      if (!isRemote && s.hasPlayedTrack) {
        const sec = audioEngine.currentTime();
        set({
          positionSec: sec,
          playbackAnchor: createPlaybackAnchor(
            sec * 1000,
            !s.isPlaying,
            1,
            s.currentTrack.durationSec * 1000,
            monotonicNowMs(),
          ),
        });
        return sec;
      }
      return s.positionSec;
    },

    refreshYnisonState: async () => {
      if (!isTauriRuntime()) return;
      if (refreshYnisonInFlight) return refreshYnisonInFlight;
      refreshYnisonInFlight = (async () => {
        try {
          syncState.lastDeviceDiscoveryMonotonicMs = monotonicNowMs();
          const snap = await tauriApi.refreshDevices();
          get().setYnisonState(snap);
        } catch {
          // ignore
        } finally {
          refreshYnisonInFlight = null;
        }
      })();
      return refreshYnisonInFlight;
    },

    discoverDevicesIfNeeded: async (force = false) => {
      if (!isTauriRuntime()) return;
      const nowMono = monotonicNowMs();
      if (
        !force &&
        syncState.lastDeviceDiscoveryMonotonicMs > 0 &&
        nowMono - syncState.lastDeviceDiscoveryMonotonicMs <
          DEVICE_DISCOVERY_COOLDOWN_MS
      ) {
        return;
      }
      await get().refreshYnisonState();
    },

    reconcileYnisonSync: async () => {
      if (!isTauriRuntime()) return;
      const state = get();
      if (!state.account) return;
      if (
        state.jamStatus === "connected" ||
        state.jamStatus === "connecting" ||
        state.jamStatus === "reconnecting"
      ) {
        return;
      }
      if (isRemoteControlActive(state)) {
        state.recomputePlaybackPosition();
        try {
          const snap = await tauriApi.ynisonSyncNow();
          get().setYnisonState(snap);
        } catch {
          // ignore
        }
      } else if (
        syncState.role === "main" &&
        state.ynisonState?.connectionState === "connected" &&
        state.isPlaying &&
        state.hasPlayedTrack &&
        state.currentTrack.id !== "idle"
      ) {
        reportLocalStateToYnison(state);
      }
    },

    disconnectYnison: async () => {
      const wasRemote = isRemoteControlActive(get());
      clearSyncTimers();
      syncState.pendingTargetSwitch = null;
      syncState.pendingQueuePush = null;
      syncState.pendingRepeatSync = null;
      syncState.pendingRemoteVolume = {};
      syncState.positionAnchor = null;
      syncState.pendingRemoteEchoGuard = null;
      syncState.activeAudioOrigin = "local_user";
      syncState.lastRemoteVolumeTs = 0;
      syncState.lastRemoteAnchorSig = null;
      syncState.lastAppliedRemoteStatusTs = 0;
      syncState.lastAppliedRemoteQueueTs = 0;
      syncState.lastFetchedRemoteTrackId = null;
      syncState.remoteQueueHydrationSeq += 1;
      syncState.remoteTrackHydrationSeq += 1;
      syncState.mainQueueHydrationSeq += 1;
      syncState.fullRemoteQueueIds = [];
      syncState.fullRemoteQueueIndex = 0;

      if (wasRemote) {
        syncState.role = "solo";
        syncState.playbackActivity = "idle";
        audioEngine.setRemoteMode(false);
        set({
          ynisonControlTargetId: null,
          syncRole: "solo",
          currentTrack: IDLE_TRACK,
          currentTrackRaw: null,
          currentCoverUrl: null,
          currentAlbumId: null,
          hasPlayedTrack: false,
          isPlaying: false,
          positionSec: 0,
          playbackAnchor: null,
          queue: [],
          queueIndex: -1,
          userQueueCount: 0,
          waveActive: false,
          waveSessionId: null,
          waveStationLabel: null,
          wavePinnedTitle: null,
          playbackSource: null,
          playHistory: [],
        });
      } else {
        syncState.role = "solo";
        set({ ynisonControlTargetId: null, syncRole: "solo" });
      }
      if (!isTauriRuntime()) return;
      try {
        await tauriApi.ynisonDisconnect();
      } catch {
        // ignore
      }
    },

    reconnectYnison: async () => {
      if (!isTauriRuntime()) return;
      try {
        await tauriApi.ynisonReconnect();
        await get().refreshYnisonState();
      } catch {
        // ignore
      }
    },

    attachToActiveDevice: async (deviceId) => {
      await executeDeviceSelection(deviceId, { forceAttach: true });
    },

    transferPlaybackTo: async (deviceId) => {
      await executeDeviceSelection(deviceId, { forceTransfer: true });
    },

    takeoverToLocal: async () => {
      const ourId = get().bootstrap?.deviceId;
      if (!ourId) return;
      await executeDeviceSelection(ourId, {});
    },

    selectYnisonDevice: async (deviceId) => {
      await executeDeviceSelection(deviceId, {});
    },

    setRemoteDeviceVolume: (deviceId, volume) => {
      if (!deviceId || !Number.isFinite(volume)) return;
      const clamped = Math.max(0, Math.min(1, volume));
      const nowMono = monotonicNowMs();
      const prevDev = get().ynisonState?.devices.find(
        (d) => d.deviceId === deviceId,
      );
      syncState.pendingRemoteVolume[deviceId] = {
        volume: clamped,
        untilMonotonicMs: nowMono + 1500,
        setAtWallMs: Date.now(),
        baselineRemoteVolumeTs: prevDev?.volumeTimestampMs ?? 0,
      };
      set((s) => {
        if (!s.ynisonState) return s;
        return {
          ynisonState: {
            ...s.ynisonState,
            devices: s.ynisonState.devices.map((d) =>
              d.deviceId === deviceId ? { ...d, volume: clamped } : d,
            ),
          },
        };
      });
      if (isTauriRuntime()) {
        remoteVolumeCoalescer.schedule(deviceId, clamped);
      }
    },

    refreshStatsSyncStatus: async () => {
      if (!isTauriRuntime()) return;
      try {
        const status = await tauriApi.getStatsSyncStatus();
        set({ statsSyncStatus: status });
      } catch {
        // ignore
      }
    },

    syncStatsNow: async () => {
      if (!isTauriRuntime()) return;
      await tauriApi.syncStatsNow();
      await get().refreshStatsSyncStatus();
    },

    syncStatsWithAddress: async (address) => {
      if (!isTauriRuntime()) return;
      await tauriApi.syncStatsWithAddress(address);
      await get().refreshStatsSyncStatus();
    },

    removeStatsSyncPeer: async (peerDeviceId) => {
      if (!isTauriRuntime()) return;
      await tauriApi.removeStatsSyncPeer(peerDeviceId);
      await get().refreshStatsSyncStatus();
    },

    setSyncPreferences: async (patch) => {
      const next: SyncPreferences = {
        ...get().syncPreferences,
        ...patch,
      };
      set({ syncPreferences: next });
      if (isTauriRuntime()) {
        await tauriApi.setSyncPreferences(next).catch(() => {});
      }
    },

    reloadSyncedData: async ({ lyricsUpdated, pinsUpdated }) => {
      if (!isTauriRuntime()) return;
      if (pinsUpdated) {
        try {
          const dbPins = await tauriApi.loadPinnedItemsSync();
          if (dbPins.updatedAtMs > pinnedItemsUpdatedAtMs) {
            const items = sanitizeQuickAccessItems(dbPins.items);
            savePinnedItemsLocal(items, dbPins.updatedAtMs);
            set({ pinnedItems: items });
          }
        } catch {
          // ignore
        }
      }
      if (lyricsUpdated) {
        try {
          const dbLyrics = await tauriApi.loadLyricsOverridesSync();
          const dbEntries = dbLyrics.entries ?? {};
          lyricsSyncCache = { ...dbEntries };
          const nextMap = { ...get().trackLyricsOverrides };
          for (const [trackId, entry] of Object.entries(dbEntries)) {
            if (entry.value === null) {
              delete nextMap[trackId];
            } else {
              const parsed = sanitizeTrackLyricsOverrideEntry(trackId, entry.value);
              if (parsed) nextMap[trackId] = parsed;
            }
          }
          set({ trackLyricsOverrides: nextMap });
          persistCurrentSettings();
        } catch {
          // ignore
        }
      }
    },

    setUpdateState: (updateState) => set({ updateState }),

    refreshUpdateState: async () => {
      if (!isTauriRuntime()) return;
      try {
        const updateState = await tauriApi.getUpdateState();
        set({ updateState });
      } catch {
        // ignore
      }
    },

    checkForUpdates: async (autoDownload) => {
      if (!isTauriRuntime()) return;
      try {
        const updateState = await tauriApi.checkForUpdates(autoDownload);
        set({ updateState, updateBannerDismissedVersion: null });
      } catch (err) {
        set((s) => ({
          updateState: s.updateState
            ? { ...s.updateState, status: "error", error: String(err) }
            : null,
        }));
      }
    },

    installDownloadedUpdate: async (relaunch = true) => {
      if (!isTauriRuntime()) return;
      const curState = get();
      const downloadedPath = curState.updateState?.downloadedPath;
      const isDowngrade = curState.updateState?.isDowngrade === true;
      if (
        !isDowngrade &&
        (curState.bootstrap?.platform === "android" || isMobilePlatform()) &&
        downloadedPath &&
        typeof window !== "undefined" &&
        window.AndroidUpdater?.installApk?.(downloadedPath)
      ) {
        return;
      }
      try {
        await tauriApi.installDownloadedUpdate(relaunch);
      } catch (err) {
        set((s) => ({
          updateState: s.updateState
            ? { ...s.updateState, status: "error", error: String(err) }
            : null,
        }));
      }
    },

    setAutoUpdateEnabled: async (enabled) => {
      set((s) => ({
        updateState: s.updateState
          ? { ...s.updateState, autoUpdateEnabled: enabled }
          : null,
      }));
      if (!isTauriRuntime()) return;
      try {
        const updateState = await tauriApi.setAutoUpdateEnabled(enabled);
        set({ updateState });
      } catch {
        // ignore
      }
    },

    setUpdateChannel: async (channel) => {
      set((s) => ({
        updateBannerDismissedVersion: null,
        updateState: s.updateState
          ? {
              ...s.updateState,
              channel,
              status: "checking",
              error: null,
              downloadProgress: 0,
              downloadedPath: null,
              isDowngrade: false,
            }
          : null,
      }));
      if (!isTauriRuntime()) return;
      try {
        const updateState = await tauriApi.setUpdateChannel(channel);
        set({ updateState, updateBannerDismissedVersion: null });
      } catch (err) {
        set((s) => ({
          updateState: s.updateState
            ? { ...s.updateState, status: "error", error: String(err) }
            : null,
        }));
      }
    },

    dismissUpdateBanner: (version) =>
      set({ updateBannerDismissedVersion: version }),

    openWhatsNew: async (requestedMode) => {
      const state = get();
      const upd = state.updateState;
      const hasNewerUpdate =
        Boolean(upd?.latestVersion) &&
        (upd?.status === "available" ||
          upd?.status === "downloading" ||
          upd?.status === "ready");
      const mode: "available" | "installed" =
        requestedMode ?? (hasNewerUpdate ? "available" : "installed");

      const currentVer =
        state.bootstrap?.version ?? upd?.currentVersion ?? "1.12.0";
      const version =
        mode === "available" && upd?.latestVersion
          ? upd.latestVersion
          : currentVer;

      const fromVersion =
        mode === "available"
          ? currentVer !== version
            ? currentVer
            : null
          : state.previousVersion && state.previousVersion !== version
            ? state.previousVersion
            : null;

      let notes = "";
      if (mode === "available") {
        notes = upd?.releaseNotes ?? "";
        if (!notes.trim() && isTauriRuntime()) {
          try {
            notes = (await tauriApi.getReleaseNotes(version, fromVersion)) ?? "";
          } catch {
            notes = "";
          }
        }
      } else {
        if (fromVersion && isTauriRuntime()) {
          try {
            notes = (await tauriApi.getReleaseNotes(version, fromVersion)) ?? "";
          } catch {
            notes = "";
          }
        }
        if (!notes.trim()) {
          notes = upd?.currentReleaseNotes ?? "";
        }
        if (!notes.trim() && isTauriRuntime()) {
          try {
            notes = (await tauriApi.getReleaseNotes(version, null)) ?? "";
          } catch {
            notes = "";
          }
        }
      }

      const releaseUrl =
        mode === "available" && upd?.releaseUrl
          ? upd.releaseUrl
          : `https://github.com/YMGenesis-Team/Genesis-App/releases/tag/v${version}`;

      set({
        whatsNewModal: {
          open: true,
          version,
          fromVersion,
          notes,
          releaseUrl,
          mode,
        },
      });
    },

    closeWhatsNew: () => set({ whatsNewModal: null }),

    checkPostUpdateWhatsNew: async () => {
      const state = get();
      const currentVer = state.bootstrap?.version?.trim();
      if (!currentVer) return;
      const prevSeen = state.lastSeenVersion?.trim() || null;
      if (prevSeen === currentVer) return;

      set({
        lastSeenVersion: currentVer,
        previousVersion: prevSeen ?? state.previousVersion,
      });
      persistCurrentSettings();

      if (!prevSeen) return;

      let notes = "";
      if (isTauriRuntime()) {
        try {
          notes = (await tauriApi.getReleaseNotes(currentVer, prevSeen)) ?? "";
        } catch {
          notes = "";
        }
      }
      if (!notes.trim()) {
        notes = state.updateState?.currentReleaseNotes ?? "";
      }
      if (!notes.trim()) return;

      set({
        whatsNewModal: {
          open: true,
          version: currentVer,
          fromVersion: prevSeen,
          notes,
          releaseUrl: `https://github.com/YMGenesis-Team/Genesis-App/releases/tag/v${currentVer}`,
          mode: "installed",
        },
      });
    },

    triggerHotkeyHud: (payload, displayMode = "app") => {
      const mode: HotkeyDisplayMode = displayMode ?? "app";
      if (mode === "none") return;

      const state = get();
      const doc = typeof document !== "undefined" ? document.documentElement : null;
      const computedAccent = doc
        ? getComputedStyle(doc).getPropertyValue("--accent-rgb").trim()
        : "";
      const enriched: HotkeyHudPayload = {
        ...payload,
        accentRgb:
          payload.accentRgb ??
          (computedAccent || state.activeCoverRgb || state.customAccentRgb),
        theme:
          payload.theme ??
          (doc?.getAttribute("data-theme") || "obsidian"),
        layout: payload.layout ?? state.hotkeyHudLayout,
        edge: payload.edge ?? state.hotkeyHudEdge,
        monitor: payload.monitor ?? state.hotkeyHudMonitor,
      };

      const appFocused =
        typeof document !== "undefined" ? document.hasFocus() : true;

      if (
        mode === "global" &&
        (!appFocused || enriched.forceShow) &&
        isTauriRuntime() &&
        state.bootstrap?.platform !== "android"
      ) {
        if (hotkeyHudTimer !== null) {
          window.clearTimeout(hotkeyHudTimer);
          hotkeyHudTimer = null;
        }
        set({ hotkeyHudVisible: false });
        void tauriApi.showGlobalHotkeyHud(enriched).catch(() => {});
        return;
      }

      if (hotkeyHudTimer !== null) {
        window.clearTimeout(hotkeyHudTimer);
      }
      set({ hotkeyHudVisible: true, hotkeyHudPayload: enriched });
      hotkeyHudTimer = window.setTimeout(() => {
        hotkeyHudTimer = null;
        set({ hotkeyHudVisible: false });
      }, 1500);
    },

    toggleWave: async () => {
      const state = get();
      if (!state.account) {
        set({ authModalOpen: true });
        return;
      }
      if (state.waveActive && state.hasPlayedTrack) {
        state.togglePlay();
        return;
      }
      await state.startWave(true);
    },

    startWave: async (
      forceRefresh = false,
      stationOverride?: string,
      labelOverride?: string | null,
      opts?: {
        appendToQueue?: boolean;
        preserveTrackIds?: string[];
        freshSeed?: boolean;
        pinnedTitle?: string | null;
      },
    ) => {
      const state = get();
      if (!isTauriRuntime() || !state.account) {
        set({ authModalOpen: true });
        return;
      }
      const appendToQueue = opts?.appendToQueue ?? false;
      const freshSeed = opts?.freshSeed ?? false;
      resetOfflineFallback();
      consecutiveStreamErrors = 0;
      lastErrorTrackId = null;
      wavePlayedIds = new Set();
      wavePlayedKeys = new Set();
      if (!appendToQueue) {
        waveTrackBatchIds.clear();
      }
      waveSourceTrackIds = new Set(
        opts?.preserveTrackIds ??
          (appendToQueue
            ? state.queue
                .map((t) => t.id)
                .filter((id) => id && id !== "idle" && !id.startsWith("local:"))
            : []),
      );

      const targetStation = stationOverride || state.waveStationId || "user:onyourwave";
      const nextLabel =
        labelOverride !== undefined
          ? labelOverride
          : stationOverride && stationOverride !== state.waveStationId
            ? null
            : state.waveStationLabel;
      const isJamWithActiveTrack =
        state.jamStatus === "connected" &&
        Boolean(state.jamPlayback?.track) &&
        !state.jamPausedAtQueueEnd;
      set({
        ...(isJamWithActiveTrack ? {} : { isBuffering: true }),
        playbackError: null,
        waveNotice: null,
        waveStationId: targetStation,
        waveStationLabel: nextLabel,
        wavePinnedTitle:
          opts?.pinnedTitle !== undefined
            ? opts.pinnedTitle
            : appendToQueue
              ? state.wavePinnedTitle
              : null,
        ...(freshSeed || !appendToQueue
          ? { waveBatchId: null, waveSessionId: null }
          : {}),
      });
      try {
        const candidateSeed = freshSeed
          ? null
          : appendToQueue
            ? findLastNonLocalTrackId(state.queue)
            : forceRefresh
              ? findLastNonLocalTrackId(
                  state.playHistory[0]
                    ? [state.playHistory[0]]
                    : state.currentTrackRaw
                      ? [state.currentTrackRaw]
                      : [],
                )
              : findLastNonLocalTrackId(state.queue);

        const prevWaveTracks = freshSeed
          ? state.queue.filter(
              (t) => t.id && t.id !== "idle" && !t.id.startsWith("local:"),
            )
          : [];
        const combinedPlayedIds = freshSeed
          ? new Set([...wavePlayedIds, ...prevWaveTracks.map((t) => t.id)])
          : wavePlayedIds;
        const combinedPlayedKeys = freshSeed
          ? new Set([
              ...wavePlayedKeys,
              ...prevWaveTracks.map((t) => normalizeTrackKey(t)),
            ])
          : wavePlayedKeys;

        const {
          excludeIds,
          excludeKeys,
          upcomingIds,
          upcomingKeys,
          recentOrderIds,
          recentOrderKeys,
        } = buildWaveExcludeSets({
          stationId: targetStation,
          queue: appendToQueue ? state.queue : [],
          queueIndex: appendToQueue ? state.queueIndex : -1,
          currentTrackId: state.currentTrackRaw?.id ?? null,
          currentTrackKey: state.currentTrackRaw
            ? normalizeTrackKey(state.currentTrackRaw)
            : null,
          playHistory: state.playHistory,
          persistedWaveHistory,
          dislikedIds: resolveSkipDislikedSet(
            state.skipDislikedTracks,
            state.dislikedIds,
          ),
          sourceTrackIds: waveSourceTrackIds,
          playedInWaveIds: combinedPlayedIds,
          playedInWaveKeys: combinedPlayedKeys,
          waveHistoryWindow: freshSeed
            ? Math.max(state.waveHistoryWindow, 40)
            : state.waveHistoryWindow,
          waveNoRepeat: freshSeed ? true : state.waveNoRepeat,
        });

        const initialRefs = appendToQueue
          ? buildRotorQueueRefs(state.queue, 18)
          : [];
        const startWithNewSession = !appendToQueue;
        let usedFirstCall = false;

        const res = await fetchWaveBatchWithFallback({
          fetchPage: (station, seed, refs, sessId) => {
            const createNow = startWithNewSession && !usedFirstCall;
            usedFirstCall = true;
            return tauriApi.getWaveTracks(station, seed, {
              sessionId: createNow ? null : sessId,
              queueIds: refs,
              settings: state.waveSettings,
              createSession: createNow,
            });
          },
          recreateSession: (station) =>
            tauriApi.getWaveTracks(station, null, {
              settings: state.waveSettings,
              createSession: true,
            }),
          stationId: targetStation,
          sessionId: startWithNewSession ? null : state.waveSessionId,
          initialSeedId: candidateSeed,
          initialQueueRefs: initialRefs,
          excludeIds,
          excludeKeys,
          dislikedIds: resolveSkipDislikedSet(
            state.skipDislikedTracks,
            state.dislikedIds,
          ),
          currentTrackId: state.currentTrackRaw?.id ?? null,
          upcomingIds,
          upcomingKeys,
          recentOrderIds,
          recentOrderKeys,
          lastArtistKey: state.currentTrackRaw?.artist ?? null,
          maxPages: 4,
          allowMyWaveFallback: true,
        });

        if (res.tracks.length === 0) {
          set({ isBuffering: false, playbackError: i18n.t("store.volna_ne_vernula_treki") });
          return;
        }
        for (const [tid, bid] of Object.entries(res.trackBatchIds)) {
          waveTrackBatchIds.set(tid, bid);
        }
        const resolvedStation = res.stationId || targetStation;
        const resolvedLabel =
          resolvedStation === "user:onyourwave" &&
          targetStation !== "user:onyourwave"
            ? null
            : nextLabel;
        const cur = get();
        const nextQueue = appendToQueue
          ? [...cur.queue, ...res.tracks]
          : res.tracks;

        set({
          waveActive: true,
          waveBatchId: res.batchId,
          waveSessionId: res.radioSessionId,
          waveStationId: resolvedStation,
          waveStationLabel: resolvedLabel,
          waveNotice: res.exhausted
            ? i18n.t("store.svezhie_treki_po_tekushchim_filtram")
            : null,
          ...(cur.jamStatus !== "connected" && cur.repeat === "all" ? { repeat: "off" } : {}),
        });
        if (res.exhausted) {
          if (waveNoticeTimer !== null) window.clearTimeout(waveNoticeTimer);
          waveNoticeTimer = window.setTimeout(() => {
            waveNoticeTimer = null;
            set({ waveNotice: null });
          }, 6000);
        }

        // Send radioStarted after the Rotor session is created so session_id is attached
        if (forceRefresh || freshSeed || !appendToQueue) {
          const firstTrack = res.tracks[0];
          void tauriApi
            .sendWaveFeedback({
              stationId: resolvedStation,
              sessionId: res.radioSessionId,
              kind: "radioStarted",
              batchId: null,
              trackId: firstTrack?.id ?? null,
              albumId: firstTrack?.albumId ?? null,
              totalPlayedSeconds: null,
            })
            .catch(() => {});
        }

        const latestJam = get();
        if (latestJam.jamStatus === "connected") {
          const roomMode = latestJam.jamSettings?.mode ?? "party";
          const playingId = latestJam.jamPlayback?.track?.id ?? "";
          const isRoomEmptyOrEnded =
            !latestJam.jamPlayback?.track || latestJam.jamPausedAtQueueEnd;
          const waveJamTracks = res.tracks
            .filter(isStreamableJamTrack)
            .map(trackItemToJamTrack);
          const canControl = canControlJamPlayback(latestJam);

          if (waveJamTracks.length === 0) {
            set({ isBuffering: false });
            return;
          }

          if (roomMode === "party") {
            const poolCandidates = isRoomEmptyOrEnded
              ? waveJamTracks
              : waveJamTracks.filter((t) => t.id !== playingId);
            const poolTracks = (poolCandidates.length > 0 ? poolCandidates : waveJamTracks).slice(
              0,
              20,
            );
            partySourceGen += 1;
            jamPartySource = {
              kind: "wave",
              stationId: resolvedStation,
              sessionId: res.radioSessionId ?? null,
              lastTrackId: poolTracks[poolTracks.length - 1]?.id ?? waveJamTracks[0].id,
            };
            if (!latestJam.jamPartyContribute) {
              set({ jamPartyContribute: true });
            }

            if (isRoomEmptyOrEnded && canControl) {
              const first = waveJamTracks[0];
              const rest = waveJamTracks.slice(1, 21);
              if (latestJam.jamRole === "host") {
                captureHostSourceFromState(get(), res.tracks, first.id, true);
              }
              jamClient.sendPartyPoolSync({
                tracks: rest.length > 0 ? rest : waveJamTracks.slice(0, 20),
                sourceKind: "wave",
                mode: "replace",
                enabled: true,
              });
              jamClient.sendPlayTrack(first, {
                positionSec: 0,
                isPlaying: true,
                contextQueue: rest,
              });
            } else {
              // Do not interrupt currently playing track and do not add to manual queue
              jamClient.sendPartyPoolSync({
                tracks: poolTracks,
                sourceKind: "wave",
                mode: "replace",
                enabled: true,
                autoAdvanceIfPaused: isRoomEmptyOrEnded,
              });
            }
            set({ isBuffering: false });
            return;
          }

          if (roomMode === "radio") {
            if (canControl) {
              if (isRoomEmptyOrEnded) {
                const first = waveJamTracks[0];
                const rest = waveJamTracks.slice(1, 31);
                if (latestJam.jamRole === "host") {
                  captureHostSourceFromState(get(), res.tracks, first.id, true);
                }
                jamClient.sendPlayTrack(first, {
                  positionSec: 0,
                  isPlaying: true,
                  contextQueue: rest,
                });
              } else {
                // Update host contextQueue to Wave without interrupting the playing track
                const upcoming = waveJamTracks
                  .filter((t) => t.id !== playingId)
                  .slice(0, 30);
                if (latestJam.jamRole === "host") {
                  hostSourceGen += 1;
                  jamHostSource = {
                    kind: "wave",
                    stationId: resolvedStation,
                    sessionId: res.radioSessionId ?? null,
                    lastTrackId:
                      upcoming[upcoming.length - 1]?.id ?? waveJamTracks[0].id,
                  };
                }
                jamClient.sendContextSync(upcoming);
              }
            }
            set({ isBuffering: false });
            return;
          }

          // round_robin mode
          if (isRoomEmptyOrEnded && canControl) {
            jamClient.sendPlayTrack(waveJamTracks[0], {
              positionSec: 0,
              isPlaying: true,
              contextQueue: [],
            });
          } else if (
            latestJam.jamRole === "host" ||
            latestJam.jamRole === "dj" ||
            (latestJam.jamSettings?.guestCanAddQueue ?? true)
          ) {
            jamClient.sendQueueAdd(waveJamTracks[0]);
          }
          set({ isBuffering: false });
          return;
        }

        await get().playTrack(res.tracks[0], nextQueue, { fromWave: true });
      } catch (err) {
        set({ isBuffering: false, playbackError: String(err) });
      }
    },

    refreshWaveFresh: async () => {
      await get().startWave(true, undefined, undefined, { freshSeed: true });
    },

    startStationWave: async (stationId, label, opts) => {
      await get().startWave(true, stationId, label ?? null, opts);
    },

    playNextInQueue: (track) => {
      const state = get();
      if (!state.hasPlayedTrack || state.queue.length === 0) {
        void state.playTrack(track, [track], { fromWave: false });
        return;
      }
      const next = [...state.queue];
      const insertAt = Math.min(next.length, Math.max(0, state.queueIndex + 1));
      next.splice(insertAt, 0, track);
      set({
        queue: next,
        userQueueCount: state.userQueueCount + 1,
      });
      pruneQueueStreamCache(next, state.queueIndex, state.currentTrack.id);
      syncLyricsCacheWindow(
        next,
        state.queueIndex,
        state.currentTrackRaw,
        state.lyricsProviders,
        state.preferWordSync,
        state.trackLyricsOverrides,
      );
      const updated = get();
      if (isRemoteControlActive(updated)) {
        syncRemoteQueue(updated);
      } else {
        recordLocalClaimFromState(updated.ynisonState?.playerState);
        reportLocalStateToYnison(updated);
      }
    },

    addToQueueEnd: (track) => {
      get().addTracksToQueue([track]);
    },

    addTracksToQueue: (tracks) => {
      if (tracks.length === 0) return;
      const state = get();
      if (!state.hasPlayedTrack || state.queue.length === 0) {
        void state.playTrack(tracks[0], tracks, { fromWave: false });
        return;
      }
      const next = [...state.queue];
      const insertAt = Math.min(
        next.length,
        Math.max(0, state.queueIndex + 1 + state.userQueueCount),
      );
      next.splice(insertAt, 0, ...tracks);
      set({
        queue: next,
        userQueueCount: state.userQueueCount + tracks.length,
      });
      pruneQueueStreamCache(next, state.queueIndex, state.currentTrack.id);
      syncLyricsCacheWindow(
        next,
        state.queueIndex,
        state.currentTrackRaw,
        state.lyricsProviders,
        state.preferWordSync,
        state.trackLyricsOverrides,
      );
      const updated = get();
      if (isRemoteControlActive(updated)) {
        syncRemoteQueue(updated);
      } else {
        recordLocalClaimFromState(updated.ynisonState?.playerState);
        reportLocalStateToYnison(updated);
      }
    },

    queueFromHere: (track, contextTracks, source) => {
      const state = get();
      const idx = contextTracks.findIndex((t) => t.id === track.id);
      const newContext = idx >= 0 ? contextTracks.slice(idx) : [track];
      if (!state.hasPlayedTrack || state.queue.length === 0) {
        void state.playTrack(newContext[0], newContext, {
          fromWave: false,
          source,
        });
        return;
      }
      const keepEnd = Math.min(
        state.queue.length,
        Math.max(0, state.queueIndex + 1 + state.userQueueCount),
      );
      const head = state.queue.slice(0, keepEnd);
      const nextQueue = [...head, ...newContext];
      wavePlayedIds.clear();
      wavePlayedKeys.clear();
      waveSourceTrackIds.clear();
      waveTrackBatchIds.clear();
      set({
        queue: nextQueue,
        waveActive: false,
        waveSessionId: null,
        waveNotice: null,
        waveStationLabel: null,
        wavePinnedTitle: null,
        playbackSource: source ?? state.playbackSource,
      });
      pruneQueueStreamCache(nextQueue, state.queueIndex, state.currentTrack.id);
      syncLyricsCacheWindow(
        nextQueue,
        state.queueIndex,
        state.currentTrackRaw,
        state.lyricsProviders,
        state.preferWordSync,
        state.trackLyricsOverrides,
      );
      const updated = get();
      if (isRemoteControlActive(updated)) {
        syncRemoteQueue(updated);
      } else {
        recordLocalClaimFromState(updated.ynisonState?.playerState);
        reportLocalStateToYnison(updated);
      }
    },

    applyWaveSettings: async (settings, pinnedTitle) => {
      set({
        waveSettings: settings,
        waveSettingsOpen: false,
        wavePinnedTitle: pinnedTitle ?? null,
      });
      const parts = [
        settings.activity,
        settings.moodEnergy,
        settings.diversity,
        settings.language,
      ].filter(Boolean);
      if (parts.length > 0) {
        const labels: Record<string, string> = {
          "wake-up": i18n.t("store.prosnutsya"),
          road: i18n.t("store.v_doroge"),
          work: i18n.t("store.rabota"),
          workout: i18n.t("store.trenirovka"),
          sleep: i18n.t("store.pered_snom"),
          active: i18n.t("store.bodroe"),
          fun: i18n.t("store.vesyoloe"),
          calm: i18n.t("store.spokoynoe"),
          sad: i18n.t("store.grustnoe"),
          favorite: i18n.t("store.lyubimoe"),
          discover: i18n.t("store.novoe"),
          popular: i18n.t("store.populyarnoe"),
          russian: i18n.t("store.russkiy"),
          "not-russian": i18n.t("store.inostrannyy"),
          "without-words": i18n.t("store.bez_slov"),
        };
        const title = parts.map((p) => labels[p!] ?? p!).slice(0, 2).join(" · ");
        set({ waveStationLabel: title });
        get().pushRecentItem({
          kind: "wave",
          id: `wave:${parts.join("-")}`,
          title: i18n.t("store.volna_arg0", { arg0: title }),
          stationId: settings.activity ? `activity:${settings.activity}` : "user:onyourwave",
          waveSettings: settings,
        });
      } else {
        set({ waveStationLabel: null });
      }
      if (!isTauriRuntime() || !get().account) return;
      try {
        const stationId = await tauriApi.updateWaveSettings(settings);
        set({ waveStationId: stationId });
        await get().startWave(true, stationId, get().waveStationLabel, {
          freshSeed: true,
          pinnedTitle: pinnedTitle ?? null,
        });
      } catch (err) {
        set({ playbackError: i18n.t("store.oshibka_nastroyki_volny_arg0", { arg0: String(err) }) });
      }
    },

    setSearchQuery: (searchQuery) => set({ searchQuery }),

    runSearch: async (q) => {
      set({ searchQuery: q });
      if (!q.trim()) {
        set({ searchResult: null, searchLoading: false });
        return;
      }
      if (!isTauriRuntime()) return;
      set({ searchLoading: true });
      try {
        const res = await tauriApi.searchCatalog(q);
        set({ searchResult: res, searchLoading: false });
      } catch (err) {
        set({ searchLoading: false, playbackError: String(err) });
      }
    },

    setBootstrap: (bootstrap) => set({ bootstrap }),
    setAccount: (account) => {
      saveCachedAccount(account);
      if (!account) {
        clearSyncTimers();
        startupPullPromise = null;
        if (bootstrapYnisonResolve) {
          const resolve = bootstrapYnisonResolve;
          bootstrapYnisonResolve = null;
          resolve();
        }
        resetSyncCoordinatorState(syncState);
        audioEngine.setRemoteMode(false);
        set({
          account,
          ynisonState: null,
          ynisonControlTargetId: null,
          syncRole: "solo",
          playbackAnchor: null,
        });
        return;
      }
      set({ account });
      const uid = account?.account?.uid;
      if (uid !== undefined && uid !== null) {
        void reportAccountLogin(uid, {
          displayName: account?.account?.displayName || account?.account?.fullName || null,
          login: account?.account?.login || null,
        });
      }
    },
    setAuthChecking: (authChecking) => set({ authChecking }),

    setLikedTracks: (likedTracks) =>
      set({
        likedTracks,
        likedLoading: false,
        likedIds: new Set(likedTracks.map((t) => t.id)),
      }),
    setLikedLoading: (likedLoading) => set({ likedLoading }),
    setPlaylists: (playlists) => set({ playlists }),
    refreshLikedTracks: async () => {
      const uid = get().account?.account.uid;
      if (!isTauriRuntime() || !uid) return;
      if (likedRefreshPromise) return likedRefreshPromise;
      let run: Promise<void> | null = null;
      run = (async () => {
        try {
          const tracks = await tauriApi.getLikedTracks(null);
          if (get().account?.account.uid === uid) {
            get().setLikedTracks(tracks);
          }
        } catch {
          // Keep existing cached likedTracks on transient failure
        } finally {
          if (likedRefreshPromise === run) {
            likedRefreshPromise = null;
          }
        }
      })();
      likedRefreshPromise = run;
      return run;
    },
    refreshPlaylists: async () => {
      const uid = get().account?.account.uid;
      if (!isTauriRuntime() || !uid) return;
      if (playlistsRefreshPromise) return playlistsRefreshPromise;
      let run: Promise<void> | null = null;
      run = (async () => {
        try {
          await Promise.allSettled([
            tauriApi.getUserPlaylists().then((pls) => {
              if (get().account?.account.uid === uid) {
                set({ playlists: pls });
              }
            }),
            tauriApi.getLikedPlaylists().then((pls) => {
              if (get().account?.account.uid === uid) {
                set({ likedPlaylists: pls });
              }
            }),
          ]);
        } finally {
          if (playlistsRefreshPromise === run) {
            playlistsRefreshPromise = null;
          }
        }
      })();
      playlistsRefreshPromise = run;
      return run;
    },
    bumpPlaylistVersion: () =>
      set((s) => ({ playlistVersion: s.playlistVersion + 1 })),
    markTrackLiked: (trackId, liked, track) => {
      const before = get();
      let missingTrackPayload = false;
      set((state) => {
        const next = new Set(state.likedIds);
        if (liked) next.add(trackId);
        else next.delete(trackId);

        let nextLikedTracks = state.likedTracks;
        if (!liked) {
          if (state.likedTracks.some((t) => t.id === trackId)) {
            nextLikedTracks = state.likedTracks.filter((t) => t.id !== trackId);
          }
        } else if (!state.likedTracks.some((t) => t.id === trackId)) {
          const resolved =
            (track && track.id === trackId ? track : null) ??
            (state.currentTrackRaw?.id === trackId
              ? state.currentTrackRaw
              : null) ??
            state.queue.find((t) => t.id === trackId) ??
            state.playHistory.find((t) => t.id === trackId) ??
            state.searchResult?.tracks.find((t) => t.id === trackId) ??
            null;
          if (resolved) {
            nextLikedTracks = [resolved, ...state.likedTracks];
          } else {
            missingTrackPayload = true;
          }
        }

        if (liked && state.dislikedIds.has(trackId)) {
          const nextDisliked = new Set(state.dislikedIds);
          nextDisliked.delete(trackId);
          if (isTauriRuntime() && state.account) {
            void tauriApi.setTrackDislike(trackId, false).catch(() => {});
          }
          return {
            likedIds: next,
            likedTracks: nextLikedTracks,
            dislikedIds: nextDisliked,
          };
        }
        return { likedIds: next, likedTracks: nextLikedTracks };
      });
      if (missingTrackPayload && isTauriRuntime() && before.account) {
        void get().refreshLikedTracks();
      }
      if (liked && before.autoDownloadLiked) {
        const curTrack = before.currentTrackRaw;
        if (
          curTrack &&
          curTrack.id === trackId &&
          !curTrack.id.startsWith("local:") &&
          !before.offlineIds.has(trackId)
        ) {
          void get().downloadTrackOffline(curTrack, { auto: true });
        }
      }
    },
    dislikeTrack: async (trackId) => {
      const state = get();

      // Second press removes the dislike.
      if (state.dislikedIds.has(trackId)) {
        const nextDisliked = new Set(state.dislikedIds);
        nextDisliked.delete(trackId);
        set({ dislikedIds: nextDisliked });
        if (isTauriRuntime() && state.account) {
          try {
            await tauriApi.setTrackDislike(trackId, false);
          } catch {
            const revert = new Set(get().dislikedIds);
            revert.add(trackId);
            set({ dislikedIds: revert });
          }
        }
        return;
      }

      const nextDisliked = new Set(state.dislikedIds);
      nextDisliked.add(trackId);
      const nextLiked = new Set(state.likedIds);
      nextLiked.delete(trackId);
      set({
        dislikedIds: nextDisliked,
        likedIds: nextLiked,
        likedTracks: state.likedTracks.filter((t) => t.id !== trackId),
      });

      if (isTauriRuntime() && state.account) {
        void tauriApi.setTrackDislike(trackId, true).catch(() => {});
        if (state.waveActive) {
          const trackBatchId =
            waveTrackBatchIds.get(trackId) ?? state.waveBatchId;
          const dislikedTrack =
            state.currentTrackRaw?.id === trackId
              ? state.currentTrackRaw
              : state.queue.find((t) => t.id === trackId);
          void tauriApi.sendWaveFeedback({
            stationId: state.waveStationId,
            sessionId: state.waveSessionId,
            kind: "dislike",
            batchId: trackBatchId,
            trackId,
            albumId: dislikedTrack?.albumId ?? null,
            totalPlayedSeconds: state.positionSec,
          });
        }
      }

      if (state.currentTrack.id === trackId && state.skipDislikedTracks) {
        await get().playNext();
      }
    },

    setLibraryIds: (ids) =>
      set({
        dislikedIds: new Set(ids.dislikedTrackIds),
        likedArtistIds: new Set(ids.likedArtistIds),
        dislikedArtistIds: new Set(ids.dislikedArtistIds),
      }),

    setLikedPlaylists: (likedPlaylists) => set({ likedPlaylists }),
    setLikedAlbums: (likedAlbums) => set({ likedAlbums }),

    setOfflineTracks: (offlineTracks) => {
      set({
        offlineTracks,
        offlineIds: new Set(offlineTracks.map((t) => t.id)),
      });
      if (isTauriRuntime()) {
        void get().pruneAutoDownloadedTracks();
      }
    },

    pruneAutoDownloadedTracks: async () => {
      if (!isTauriRuntime()) return;
      const state = get();
      const maxSizeMb = state.autoDownloadMaxSizeMb ?? 0;
      const maxTracks = state.autoDownloadMaxTracks ?? 0;
      const staleDays = state.autoDownloadStaleDays ?? 0;
      if (maxSizeMb <= 0 && maxTracks <= 0 && staleDays <= 0) return;

      const metaMap = loadAutoDlMeta();
      const activeId = state.currentTrack.id;
      const now = Date.now();
      const staleMs = staleDays > 0 ? staleDays * 86_400_000 : 0;

      // Only consider offline tracks that were auto-downloaded (never manual downloads)
      const candidates = state.offlineTracks.filter((t) => Boolean(metaMap[t.id]));
      if (candidates.length === 0) return;

      const toRemove = new Set<string>();

      // A. Stale cleanup
      if (staleMs > 0) {
        for (const t of candidates) {
          if (t.id === activeId) continue;
          const m = metaMap[t.id];
          const lastUsed = Math.max(m?.lastPlayedAtMs ?? 0, m?.downloadedAtMs ?? 0);
          if (lastUsed > 0 && now - lastUsed > staleMs) {
            toRemove.add(t.id);
          }
        }
      }

      // Sort remaining by oldest played first
      let remaining = candidates
        .filter((t) => !toRemove.has(t.id))
        .sort((a, b) => {
          const ma = metaMap[a.id];
          const mb = metaMap[b.id];
          const ta = Math.max(ma?.lastPlayedAtMs ?? 0, ma?.downloadedAtMs ?? 0);
          const tb = Math.max(mb?.lastPlayedAtMs ?? 0, mb?.downloadedAtMs ?? 0);
          return ta - tb;
        });

      // B. Track count limit
      if (maxTracks > 0 && remaining.length > maxTracks) {
        const nextRemaining: TrackItem[] = [];
        let excess = remaining.length - maxTracks;
        for (const t of remaining) {
          if (excess > 0 && t.id !== activeId) {
            toRemove.add(t.id);
            excess -= 1;
          } else {
            nextRemaining.push(t);
          }
        }
        remaining = nextRemaining;
      }

      // C. Total size limit (MB)
      if (maxSizeMb > 0 && remaining.length > 0) {
        const maxBytes = maxSizeMb * 1024 * 1024;
        let sizes: Record<string, number> = {};
        try {
          sizes = await tauriApi.getOfflineTrackSizes();
        } catch {
          sizes = {};
        }
        let totalBytes = remaining.reduce((sum, t) => sum + (sizes[t.id] ?? 0), 0);
        if (totalBytes > maxBytes) {
          for (const t of remaining) {
            if (totalBytes <= maxBytes) break;
            if (t.id === activeId) continue;
            toRemove.add(t.id);
            totalBytes -= sizes[t.id] ?? 0;
          }
        }
      }

      if (toRemove.size === 0) return;

      for (const id of toRemove) {
        try {
          await tauriApi.removeOfflineTrack(id);
          delete metaMap[id];
        } catch {
          // ignore single remove failure
        }
      }
      saveAutoDlMeta(metaMap);
      set((s) => {
        const off = s.offlineTracks.filter((t) => !toRemove.has(t.id));
        return {
          offlineTracks: off,
          offlineIds: new Set(off.map((t) => t.id)),
        };
      });
    },

    downloadTrackOffline: async (track, opts) => {
      if (!isTauriRuntime()) return;
      const state = get();
      const isAuto = Boolean(opts?.auto);
      if (state.downloadingIds.has(track.id) || state.offlineIds.has(track.id)) {
        return;
      }
      if (isAuto && state.autoDownloadMaxDurationMin > 0) {
        const durSec = Math.max(0, track.durationMs / 1000);
        if (durSec > state.autoDownloadMaxDurationMin * 60) {
          return;
        }
      }
      const effectiveQuality =
        state.autoDownloadQuality === "same"
          ? resolveEffectiveQuality(state.qualityMode, state.mobileQualityMode)
          : normalizeAudioQuality(state.autoDownloadQuality, "lossless");
      const nextDl = new Set(state.downloadingIds);
      nextDl.add(track.id);
      set({ downloadingIds: nextDl });
      try {
        await tauriApi.downloadTrackOffline(track, effectiveQuality);
        const metaMap = loadAutoDlMeta();
        if (isAuto) {
          const now = Date.now();
          metaMap[track.id] = { downloadedAtMs: now, lastPlayedAtMs: now };
        } else {
          // Manual download promotes/protects track from auto-cleanup
          delete metaMap[track.id];
        }
        saveAutoDlMeta(metaMap);
        set((s) => {
          const off = [track, ...s.offlineTracks.filter((t) => t.id !== track.id)];
          const dl = new Set(s.downloadingIds);
          dl.delete(track.id);
          return {
            offlineTracks: off,
            offlineIds: new Set(off.map((t) => t.id)),
            downloadingIds: dl,
          };
        });
        if (isAuto) {
          void get().pruneAutoDownloadedTracks();
        }
      } catch (err) {
        set((s) => {
          const dl = new Set(s.downloadingIds);
          dl.delete(track.id);
          return {
            downloadingIds: dl,
            playbackError: i18n.t("store.ne_udalos_skachat_trek_arg0", { arg0: String(err) }),
          };
        });
      }
    },

    stopBatchDownload: () => {
      batchDownloadRunId += 1;
      set({ batchDownload: null });
    },

    toggleBatchDownload: (key, tracks) => {
      if (!isTauriRuntime()) return;
      const current = get().batchDownload;
      if (current?.key === key) {
        get().stopBatchDownload();
        return;
      }

      const downloadable = tracks.filter(
        (t) => t.id && !t.id.startsWith("local:"),
      );
      if (downloadable.length === 0) return;

      const initialCompleted = downloadable.filter((t) =>
        get().offlineIds.has(t.id),
      ).length;
      if (initialCompleted >= downloadable.length) return;

      const runId = ++batchDownloadRunId;
      set({
        batchDownload: {
          key,
          total: downloadable.length,
          completed: initialCompleted,
        },
      });

      void (async () => {
        for (const track of downloadable) {
          if (batchDownloadRunId !== runId) return;
          if (!get().offlineIds.has(track.id)) {
            await get().downloadTrackOffline(track);
          }
          if (batchDownloadRunId !== runId) return;
          const completed = downloadable.filter((t) =>
            get().offlineIds.has(t.id),
          ).length;
          set({
            batchDownload: {
              key,
              total: downloadable.length,
              completed,
            },
          });
        }
        if (batchDownloadRunId === runId) {
          set({ batchDownload: null });
        }
      })();
    },

    removeOfflineTrack: async (trackId) => {
      if (!isTauriRuntime()) return;
      await tauriApi.removeOfflineTrack(trackId);
      set((s) => {
        const off = s.offlineTracks.filter((t) => t.id !== trackId);
        return {
          offlineTracks: off,
          offlineIds: new Set(off.map((t) => t.id)),
        };
      });
    },

    togglePinItem: (item) => {
      const cur = get().pinnedItems;
      const next = cur.some((p) => p.id === item.id)
        ? cur.filter((p) => p.id !== item.id)
        : [...cur, item];
      const ts = Date.now();
      syncPinnedItemsToDb(next, ts);
      set({ pinnedItems: next });
    },

    reorderPinnedItems: (fromId, toId) => {
      if (fromId === toId) return;
      const cur = get().pinnedItems;
      const fromIdx = cur.findIndex((p) => p.id === fromId);
      const toIdx = cur.findIndex((p) => p.id === toId);
      if (fromIdx === -1 || toIdx === -1) return;
      const next = [...cur];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      const ts = Date.now();
      syncPinnedItemsToDb(next, ts);
      set({ pinnedItems: next });
    },

    reorderSidebarSections: (from, to) => {
      if (from === to) return;
      const cur = get().sidebarSectionOrder;
      const fromIdx = cur.indexOf(from);
      const toIdx = cur.indexOf(to);
      if (fromIdx === -1 || toIdx === -1) return;
      const next = [...cur];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      set({ sidebarSectionOrder: next });
      persistCurrentSettings();
    },

    togglePinPlaylist: (pl) => {
      get().togglePinItem(playlistToQuickAccess(pl));
    },

    createPlaylist: async (title, visibility = "private") => {
      if (!isTauriRuntime() || !get().account) return null;
      const created = await tauriApi.createPlaylist(title, visibility);
      set((s) => ({
        playlists: [
          created,
          ...s.playlists.filter((p) => playlistKey(p) !== playlistKey(created)),
        ],
        playlistVersion: s.playlistVersion + 1,
      }));
      return created;
    },

    deletePlaylist: async (pl) => {
      if (!isTauriRuntime() || !get().account) return;
      await tauriApi.deletePlaylist(pl.kind);
      const key = playlistKey(pl);
      const pinId = `pl:${key}`;
      const curPins = get().pinnedItems;
      const nextPins = curPins.filter((p) => p.id !== pinId);
      if (nextPins.length !== curPins.length) {
        syncPinnedItemsToDb(nextPins, Date.now());
      }
      set((s) => {
        const viewingDeleted =
          s.route.view === "playlist" && playlistKey(s.route.playlist) === key;
        return {
          playlists: s.playlists.filter((p) => playlistKey(p) !== key),
          pinnedItems: nextPins,
          playlistVersion: s.playlistVersion + 1,
          route: viewingDeleted ? { view: "playlists" } : s.route,
        };
      });
    },

    addTrackToPlaylist: async (pl, track) => {
      if (!isTauriRuntime() || !get().account) return;
      if (track.id.startsWith("local:")) {
        await tauriApi.uploadLocalIdToPlaylist(pl.kind, track.id);
        const refreshed = await tauriApi.getUserPlaylists().catch(() => null);
        set((s) => ({
          playlists: refreshed ?? s.playlists,
          playlistVersion: s.playlistVersion + 1,
        }));
      } else {
        const updated = await tauriApi.addTrackToPlaylist(
          pl.kind,
          track.id,
          track.albumId,
        );
        const key = playlistKey(updated);
        set((s) => ({
          playlists: s.playlists.map((p) =>
            playlistKey(p) === key ? updated : p,
          ),
          playlistVersion: s.playlistVersion + 1,
        }));
      }
    },

    removeTrackFromPlaylist: async (pl, track, positionHint) => {
      if (!isTauriRuntime() || !get().account) return;
      const updated = await tauriApi.removeTrackFromPlaylist(
        pl.kind,
        track.id,
        positionHint,
      );
      const key = playlistKey(updated);
      set((s) => ({
        playlists: s.playlists.map((p) =>
          playlistKey(p) === key ? updated : p,
        ),
        playlistVersion: s.playlistVersion + 1,
      }));
    },

    uploadLocalFilesToPlaylist: async (pl, files) => {
      if (!isTauriRuntime() || !get().account || files.length === 0) {
        return { uploaded: 0, failed: [] };
      }
      let uploaded = 0;
      const failed: string[] = [];
      for (const file of files) {
        try {
          const buf = await file.arrayBuffer();
          const bytes = Array.from(new Uint8Array(buf));
          await tauriApi.uploadLocalTrackToPlaylist(pl.kind, file.name, bytes);
          uploaded += 1;
        } catch (err) {
          failed.push(`${file.name}: ${String(err)}`);
        }
      }
      if (uploaded > 0) {
        const refreshed = await tauriApi.getUserPlaylists().catch(() => null);
        set((s) => ({
          playlists: refreshed ?? s.playlists,
          playlistVersion: s.playlistVersion + 1,
        }));
      }
      return { uploaded, failed };
    },

    renamePlaylist: async (pl, title) => {
      if (!isTauriRuntime() || !get().account) return null;
      const updated = await tauriApi.renamePlaylist(pl.kind, title);
      const key = playlistKey(updated);
      const pinId = `pl:${key}`;
      const curPins = get().pinnedItems;
      const changedPin = curPins.some((p) => p.id === pinId);
      const nextPins = changedPin
        ? curPins.map((p) => (p.id === pinId ? playlistToQuickAccess(updated) : p))
        : curPins;
      if (changedPin) {
        syncPinnedItemsToDb(nextPins, Date.now());
      }
      set((s) => ({
        playlists: s.playlists.map((p) =>
          playlistKey(p) === key ? updated : p,
        ),
        pinnedItems: nextPins,
        route:
          s.route.view === "playlist" && playlistKey(s.route.playlist) === key
            ? { view: "playlist", playlist: updated }
            : s.route,
        playlistVersion: s.playlistVersion + 1,
      }));
      return updated;
    },

    uploadPlaylistCover: async (pl, imageBase64, mimeType) => {
      if (!isTauriRuntime() || !get().account) return null;
      const updated = await tauriApi.uploadPlaylistCover(
        pl.kind,
        imageBase64,
        mimeType,
      );
      const key = playlistKey(updated);
      const pinId = `pl:${key}`;
      const curPins = get().pinnedItems;
      const changedPin = curPins.some((p) => p.id === pinId);
      const nextPins = changedPin
        ? curPins.map((p) => (p.id === pinId ? playlistToQuickAccess(updated) : p))
        : curPins;
      if (changedPin) {
        syncPinnedItemsToDb(nextPins, Date.now());
      }
      set((s) => ({
        playlists: s.playlists.map((p) =>
          playlistKey(p) === key ? updated : p,
        ),
        pinnedItems: nextPins,
        route:
          s.route.view === "playlist" && playlistKey(s.route.playlist) === key
            ? { view: "playlist", playlist: updated }
            : s.route,
        playlistVersion: s.playlistVersion + 1,
      }));
      return updated;
    },

    clearPlaylistCover: async (pl) => {
      if (!isTauriRuntime() || !get().account) return null;
      const updated = await tauriApi.clearPlaylistCover(pl.kind);
      const key = playlistKey(updated);
      const pinId = `pl:${key}`;
      const curPins = get().pinnedItems;
      const changedPin = curPins.some((p) => p.id === pinId);
      const nextPins = changedPin
        ? curPins.map((p) => (p.id === pinId ? playlistToQuickAccess(updated) : p))
        : curPins;
      if (changedPin) {
        syncPinnedItemsToDb(nextPins, Date.now());
      }
      set((s) => ({
        playlists: s.playlists.map((p) =>
          playlistKey(p) === key ? updated : p,
        ),
        pinnedItems: nextPins,
        route:
          s.route.view === "playlist" && playlistKey(s.route.playlist) === key
            ? { view: "playlist", playlist: updated }
            : s.route,
        playlistVersion: s.playlistVersion + 1,
      }));
      return updated;
    },

    syncAndroidNativeQueue: () => {
      const s = get();
      if (s.bootstrap?.platform !== "android") return;
      if (s.queue.length === 0) {
        // Avoid wiping a live native background queue on cold start before session snapshot is restored
        const snap = audioEngine.getNativePlaybackSnapshot(false);
        if (!s.hasPlayedTrack && snap?.hasMedia) {
          return;
        }
        audioEngine.syncNativeQueue([], -1, s.repeat);
        return;
      }
      const mapped = [];
      let mappedIndex = -1;
      // Cap native queue window to 250 items around current index to keep IPC lightweight
      const maxWindow = 250;
      const start = Math.max(0, Math.min(s.queueIndex - 50, Math.max(0, s.queue.length - maxWindow)));
      const end = Math.min(s.queue.length, start + maxWindow);
      for (let i = start; i < end; i++) {
        const tr = s.queue[i];
        const streamUrl = audioEngine.buildNativeStreamUrl(tr.id);
        if (!streamUrl) continue;
        if (i === s.queueIndex) {
          mappedIndex = mapped.length;
        }
        mapped.push({
          trackId: tr.id,
          streamUrl,
          title: tr.title,
          artist: tr.artist,
          album: tr.album,
          coverUrl: tr.coverUrl ?? "",
          durationMs: Math.max(0, Math.round(tr.durationMs || 0)),
          isLiked: s.likedIds.has(tr.id),
          isDisliked: s.dislikedIds.has(tr.id),
        });
      }
      if (mapped.length > 0) {
        audioEngine.syncNativeQueue(mapped, mappedIndex, s.repeat);
      }
    },

    reconcileAndroidNativePlayback: () => {
      const s = get();
      if (s.bootstrap?.platform !== "android") return;
      if (
        s.ynisonControlTargetId &&
        s.bootstrap?.deviceId &&
        s.ynisonControlTargetId !== s.bootstrap.deviceId
      ) {
        return;
      }
      const snap = audioEngine.getNativePlaybackSnapshot(true);
      if (!snap) return;

      if (Array.isArray(snap.completedPlays) && snap.completedPlays.length > 0 && s.account) {
        for (const entry of snap.completedPlays) {
          if (!entry || !entry.trackId || entry.playedSec < 5) continue;
          recordLocalPlayStat(
            {
              id: entry.trackId,
              title: entry.title || "",
              artist: entry.artist || "",
              album: entry.album || "",
              durationSec: entry.playedSec,
              qualityLabel: s.currentTrack.qualityLabel,
            },
            entry.coverUrl || null,
            entry.playedSec,
            { dayKey: entry.dayKey, hour: entry.hour },
          );
        }
      }

      if (!snap.hasMedia) return;

      const posSec = Math.max(0, (snap.positionMs ?? 0) / 1000);
      const isPlaying = Boolean(snap.isPlaying);
      const trackId = snap.trackId ?? "";

      const applyRestoredPalette = (trId: string, coverUrl: string | null) => {
        if (!coverUrl) return;
        void extractCoverPalette(coverUrl, get().developerConfig.coverPalette).then((pal) => {
          if (!pal) return;
          const cur = get();
          if (cur.currentTrack.id !== trId) return;
          const pStr = `${pal.primary[0]}, ${pal.primary[1]}, ${pal.primary[2]}`;
          const sStr = `${pal.secondary[0]}, ${pal.secondary[1]}, ${pal.secondary[2]}`;
          applyAccentCss(
            cur.accentMode,
            pStr,
            !cur.hasPlayedTrack || !cur.isPlaying,
            sStr,
            cur.customAccentRgb,
          );
          set({
            activeCoverRgb: pStr,
            activeSecondaryRgb: sStr,
          });
        });
      };

      if (trackId && trackId !== s.currentTrack.id) {
        const idx = s.queue.findIndex((t) => t.id === trackId);
        if (idx >= 0) {
          const tr = s.queue[idx];
          const durSec =
            snap.durationMs && snap.durationMs > 0
              ? snap.durationMs / 1000
              : Math.max(0, (tr.durationMs || 0) / 1000);
          playSessionTracker.syncTrack(tr.id, durSec, isPlaying, Date.now());
          syncState.playbackActivity = isPlaying ? "active_playing" : "user_paused";
          syncState.activeAudioOrigin = "local_user";
          set({
            queueIndex: idx,
            currentTrack: {
              id: tr.id,
              title: tr.title,
              artist: tr.artist,
              album: tr.album,
              durationSec: durSec,
              qualityLabel: s.currentTrack.qualityLabel,
            },
            currentTrackRaw: tr,
            currentCoverUrl: tr.coverUrl ?? null,
            currentAlbumId: tr.albumId ?? null,
            isPlaying,
            positionSec: posSec,
            playbackAnchor: createPlaybackAnchor(
              posSec * 1000,
              !isPlaying,
              1,
              durSec * 1000,
              monotonicNowMs(),
            ),
            hasPlayedTrack: true,
          });
          audioEngine.syncNativePlaybackState({
            isPlaying,
            positionSec: posSec,
            durationSec: durSec,
            meta: {
              title: tr.title,
              artist: tr.artist,
              album: tr.album,
              coverUrl: tr.coverUrl ?? null,
              durationSec: durSec,
            },
          });
          applyRestoredPalette(tr.id, tr.coverUrl ?? null);
          return;
        }
      }

      if (
        s.queue.length === 0 ||
        !s.hasPlayedTrack ||
        (trackId && s.queue.findIndex((t) => t.id === trackId) < 0)
      ) {
        const nativeQueueSnap = audioEngine.getNativeQueueSnapshot();
        const restored = buildRestoredAndroidPlaybackState({
          playbackSnap: snap,
          nativeQueueSnap,
          savedSession: loadSession(),
        });
        if (restored) {
          const tr = restored.currentTrackRaw;
          playSessionTracker.syncTrack(
            tr.id,
            restored.durationSec,
            restored.isPlaying,
            Date.now(),
          );
          syncState.playbackActivity = restored.isPlaying
            ? "active_playing"
            : "user_paused";
          syncState.activeAudioOrigin = "local_user";
          if (restored.waveActive) {
            const playedSlice = restored.queue.slice(0, restored.queueIndex + 1);
            wavePlayedIds = new Set(playedSlice.map((t) => t.id));
            wavePlayedKeys = new Set(playedSlice.map((t) => normalizeTrackKey(t)));
            wavePlayedIds.add(tr.id);
            wavePlayedKeys.add(normalizeTrackKey(tr));
            waveSourceTrackIds = new Set();
          }
          set({
            queue: restored.queue,
            queueIndex: restored.queueIndex,
            currentTrack: {
              id: tr.id,
              title: tr.title,
              artist: tr.artist,
              album: tr.album,
              durationSec: restored.durationSec,
              qualityLabel: s.currentTrack.qualityLabel,
            },
            currentTrackRaw: tr,
            currentCoverUrl: tr.coverUrl ?? null,
            currentAlbumId: tr.albumId ?? null,
            isPlaying: restored.isPlaying,
            positionSec: restored.positionSec,
            playbackAnchor: createPlaybackAnchor(
              restored.positionSec * 1000,
              !restored.isPlaying,
              1,
              restored.durationSec * 1000,
              monotonicNowMs(),
            ),
            hasPlayedTrack: true,
            ...(restored.repeat ? { repeat: restored.repeat } : {}),
            ...(restored.waveActive
              ? {
                  waveActive: true,
                  ...(restored.waveStationId
                    ? { waveStationId: restored.waveStationId }
                    : {}),
                }
              : {}),
          });
          audioEngine.syncNativePlaybackState({
            isPlaying: restored.isPlaying,
            positionSec: restored.positionSec,
            durationSec: restored.durationSec,
            streamUrl: restored.streamUrl,
            meta: {
              title: tr.title,
              artist: tr.artist,
              album: tr.album,
              coverUrl: tr.coverUrl ?? null,
              durationSec: restored.durationSec,
            },
            ...(restored.isLiked !== null ? { isLiked: restored.isLiked } : {}),
            ...(restored.isDisliked !== null
              ? { isDisliked: restored.isDisliked }
              : {}),
          });
          applyRestoredPalette(tr.id, tr.coverUrl ?? null);
          return;
        }
      }

      if (trackId && trackId === s.currentTrack.id) {
        playSessionTracker.syncTrack(
          trackId,
          s.currentTrack.durationSec,
          isPlaying,
          Date.now(),
        );
      }

      if (
        isPlaying !== s.isPlaying ||
        Math.abs(posSec - s.positionSec) > 1.0
      ) {
        audioEngine.syncNativePlaybackState({
          isPlaying,
          positionSec: posSec,
          durationSec:
            snap.durationMs && snap.durationMs > 0
              ? snap.durationMs / 1000
              : s.currentTrack.durationSec,
        });
        set({ isPlaying, positionSec: posSec });
      }
    },

    movePlaylistTrack: async (pl, from, to) => {
      if (!isTauriRuntime() || !get().account || from === to) return;
      const updated = await tauriApi.movePlaylistTrack(pl.kind, from, to);
      const key = playlistKey(updated);
      set((s) => ({
        playlists: s.playlists.map((p) =>
          playlistKey(p) === key ? updated : p,
        ),
        playlistVersion: s.playlistVersion + 1,
      }));
    },

    removePlaylistDuplicates: async (pl) => {
      if (!isTauriRuntime() || !get().account) return 0;
      const [updated, removed] = await tauriApi.removePlaylistDuplicates(pl.kind);
      const key = playlistKey(updated);
      set((s) => ({
        playlists: s.playlists.map((p) =>
          playlistKey(p) === key ? updated : p,
        ),
        playlistVersion: s.playlistVersion + 1,
      }));
      return removed;
    },

    toggleArtistReaction: async (artistId, reaction) => {
      const state = get();
      const liked = new Set(state.likedArtistIds);
      const disliked = new Set(state.dislikedArtistIds);
      const target = reaction === "like" ? liked : disliked;
      const other = reaction === "like" ? disliked : liked;
      const enable = !target.has(artistId);
      const hadOther = other.has(artistId);

      if (enable) {
        target.add(artistId);
        other.delete(artistId);
      } else {
        target.delete(artistId);
      }
      set({ likedArtistIds: liked, dislikedArtistIds: disliked });

      if (!isTauriRuntime() || !state.account) return;
      try {
        await tauriApi.setArtistReaction(artistId, reaction, enable);
        if (enable && hadOther) {
          await tauriApi.setArtistReaction(
            artistId,
            reaction === "like" ? "dislike" : "like",
            false,
          );
        }
      } catch (err) {
        set({
          likedArtistIds: state.likedArtistIds,
          dislikedArtistIds: state.dislikedArtistIds,
          playbackError: i18n.t("store.ne_udalos_obnovit_reaktsiyu_na", { arg0: String(err) }),
        });
      }
    },

    loadForYouFeed: async (force = false) => {
      const state = get();
      if (!isTauriRuntime() || !state.account || state.forYouLoading) return;
      if (state.forYouFeed && !force) return;
      set({ forYouLoading: true });
      try {
        const feed = await tauriApi.getForYouFeed();
        set({
          forYouFeed: feed,
          chartTrackIds: new Set(feed.chartTracks.map((t) => t.id)),
        });
      } catch (err) {
        console.error("Failed to load For You feed:", err);
      } finally {
        set({ forYouLoading: false });
      }
    },
  };
});

i18n.on("languageChanged", () => {
  const s = useAppStore.getState();
  const nextCurrentTrack = s.currentTrack?.id === "idle" ? getIdleTrack() : s.currentTrack;
  let pinsChanged = false;
  const nextPinned = s.pinnedItems.map((item) => {
    if (item.kind === "section") {
      const nextTitle = getCollectionSectionTitle(item.section);
      if (nextTitle !== item.title) {
        pinsChanged = true;
        return { ...item, title: nextTitle };
      }
    }
    return item;
  });
  if (nextCurrentTrack !== s.currentTrack || pinsChanged) {
    useAppStore.setState({
      ...(nextCurrentTrack !== s.currentTrack ? { currentTrack: nextCurrentTrack } : {}),
      ...(pinsChanged ? { pinnedItems: nextPinned } : {}),
    });
  }
});
