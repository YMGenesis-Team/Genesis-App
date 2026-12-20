import { create } from "zustand";
import {
  audioEngine,
  EQ_FREQUENCIES,
  type VolumeCurveMode,
} from "../audio/audioEngine";
import { extractCoverPalette } from "../utils/coverPalette";
import { isMobilePlatform } from "../utils/isMobile";
import type { AnimationFpsMode, RenderQuality } from "../utils/animationPerf";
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
  type TrackItem,
  type UpdateChannel,
  type UpdateState,
  type WaveSettingsInput,
  type YnisonPlayerState,
  type YnisonRepeatMode,
  type YnisonSnapshot,
} from "../api/tauriApi";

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

export interface TrackContextMenuState {
  track: TrackItem;
  x: number;
  y: number;
  contextTracks?: TrackItem[];
  playbackSource?: PlaybackSource;
}

export type RightDrawerTab = "closed" | "queue" | "lyrics";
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
export type PlayerBarStyle = "classic" | "fill";
export type PlayerFillEdgeEffect = "off" | "cloud";
export type NowPlayingFocusMode = "standard" | "modern";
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
  | "gradient"
  | "cover_float"
  | "cover_static"
  | "off";
export type BackdropScope = "everywhere" | "wave_and_np" | "np_only";
export type WaveVisualStyle = "orb" | "original" | "rings" | "none";
export type QualityMode = "auto" | "lossless" | "high";
export type LyricsProviderId = "better_lyrics" | "lrcmux" | "lrclib" | "yandex";
export type SleepTimerMode = "off" | "end_of_track" | "countdown";

export interface LyricsProviderConfig {
  id: LyricsProviderId;
  enabled: boolean;
}

export const DEFAULT_LYRICS_PROVIDERS: LyricsProviderConfig[] = [
  { id: "better_lyrics", enabled: true },
  { id: "lrcmux", enabled: true },
  { id: "lrclib", enabled: true },
  { id: "yandex", enabled: true },
];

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
    o.providerId === "better_lyrics" ||
    o.providerId === "lrcmux" ||
    o.providerId === "lrclib" ||
    o.providerId === "yandex"
      ? o.providerId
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
  timelineAccentColor: boolean;
  playerBarStyle: PlayerBarStyle;
  playerFillEdgeEffect: PlayerFillEdgeEffect;
  playerBarInset: boolean;
  animationFps: AnimationFpsMode;
  renderQuality: RenderQuality;
  reducedMotion: boolean;
  volumeDisplayMode: VolumeDisplayMode;
  volumeCurve: VolumeCurveMode;
  npFocusDelaySec: number;
  npFocusExitByGesture: boolean;
  npFocusExitByButtonOnly: boolean;
  npFocusMode: NowPlayingFocusMode;
  npStandardCleanLyrics: boolean;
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
  waveVisualStyle: WaveVisualStyle;
  waveTitleInvert: boolean;
  waveTitleInvertMode: WaveTitleInvertMode;
  waveTitleInvertStrength: number;
  wideLayout: boolean;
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
  waveHistoryWindow: number;
  waveNoRepeat: boolean;
  uiScale: UiScaleSettings;
  autoDownloadLiked: boolean;
  lyricsProviders: LyricsProviderConfig[];
  preferWordSync: boolean;
  simulateWordSync: boolean;
  lyricsOffsetSec: number;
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
  preferLossless: boolean;
  volume: number;
  eqEnabled: boolean;
  eqBands: number[];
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

const VALID_LYRICS_PROVIDERS = new Set<LyricsProviderId>([
  "better_lyrics",
  "lrcmux",
  "lrclib",
  "yandex",
]);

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
    timelineAccentColor: true,
    playerBarStyle: "classic",
    playerFillEdgeEffect: "off",
    playerBarInset: false,
    animationFps: mobile ? "60" : "max",
    renderQuality: mobile ? "medium" : "high",
    reducedMotion: false,
    volumeDisplayMode: "hover_beside_slider",
    volumeCurve: "logarithmic",
    npFocusDelaySec: 5,
    npFocusExitByGesture: true,
    npFocusExitByButtonOnly: false,
    npFocusMode: "standard",
    npStandardCleanLyrics: false,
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
    waveVisualStyle: mobile ? "rings" : "orb",
    waveTitleInvert: true,
    waveTitleInvertMode: "difference",
    waveTitleInvertStrength: 1,
    wideLayout: false,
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
    waveHistoryWindow: DEFAULT_WAVE_HISTORY_WINDOW,
    waveNoRepeat: false,
    uiScale: DEFAULT_UI_SCALE,
    autoDownloadLiked: false,
    lyricsProviders: DEFAULT_LYRICS_PROVIDERS,
    preferWordSync: true,
    simulateWordSync: false,
    lyricsOffsetSec: 0,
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
    qualityMode: mobile ? "auto" : "lossless",
    preferLossless: true,
    volume: 0.78,
    eqEnabled: true,
    eqBands: Array(EQ_FREQUENCIES.length).fill(0),
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    const qualityMode: QualityMode =
      parsed.qualityMode === "auto" ||
      parsed.qualityMode === "lossless" ||
      parsed.qualityMode === "high"
        ? parsed.qualityMode
        : parsed.preferLossless === false
          ? "high"
          : defaults.qualityMode;
    return {
      ...defaults,
      ...parsed,
      language:
        typeof parsed.language === "string" && parsed.language.trim()
          ? parsed.language.trim()
          : defaults.language,
      qualityMode,
      accentColorSource: normalizeAccentColorSource(parsed.accentColorSource),
      timelineAccentColor:
        parsed.timelineAccentColor !== undefined
          ? Boolean(parsed.timelineAccentColor)
          : defaults.timelineAccentColor,
      playerBarInset: Boolean(parsed.playerBarInset),
      playerFillEdgeEffect: normalizePlayerFillEdgeEffect(
        parsed.playerFillEdgeEffect,
      ),
      animationFps: normalizeAnimationFps(parsed.animationFps, defaults.animationFps),
      renderQuality: normalizeRenderQuality(parsed.renderQuality, defaults.renderQuality),
      reducedMotion: Boolean(parsed.reducedMotion),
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
      lyricsOffsetSec: roundLyricsOffset(Number(parsed.lyricsOffsetSec ?? 0)),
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
  nowPlayingOpen: boolean;
  nowPlayingSideMode: NowPlayingSideMode;
  authModalOpen: boolean;
  waveSettingsOpen: boolean;
  eqPopoverOpen: boolean;
  devicesPopoverOpen: boolean;
  appInBackground: boolean;
  contextMenu: TrackContextMenuState | null;

  // Appearance & Preferences
  language: string;
  accentMode: AccentMode;
  accentColorSource: AccentColorSource;
  customAccentRgb: string;
  customAccentSourceLabel: string | null;
  fckCensorEnabled: boolean;
  fckCensorIds: Set<string>;
  timelineWaveMode: TimelineWaveMode;
  timelineAccentColor: boolean;
  playerBarStyle: PlayerBarStyle;
  playerFillEdgeEffect: PlayerFillEdgeEffect;
  playerBarInset: boolean;
  animationFps: AnimationFpsMode;
  renderQuality: RenderQuality;
  reducedMotion: boolean;
  volumeDisplayMode: VolumeDisplayMode;
  volumeCurve: VolumeCurveMode;
  npFocusDelaySec: number;
  npFocusExitByGesture: boolean;
  npFocusExitByButtonOnly: boolean;
  npFocusMode: NowPlayingFocusMode;
  npStandardCleanLyrics: boolean;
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
  waveHistoryWindow: number;
  waveNoRepeat: boolean;
  uiScale: UiScaleSettings;
  autoDownloadLiked: boolean;
  lyricsProviders: LyricsProviderConfig[];
  preferWordSync: boolean;
  simulateWordSync: boolean;
  lyricsOffsetSec: number;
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
  preferLossless: boolean;
  positionSec: number;
  volume: number;
  hotkeyHudVisible: boolean;
  hotkeyHudPayload: HotkeyHudPayload | null;
  shuffle: boolean;
  repeat: RepeatMode;
  eqEnabled: boolean;
  eqBands: number[];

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
  ynisonState: YnisonSnapshot | null;
  ynisonControlTargetId: string | null;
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
  setNowPlayingOpen: (open: boolean) => void;
  setNowPlayingSideMode: (mode: NowPlayingSideMode) => void;
  setAuthModalOpen: (open: boolean) => void;
  setWaveSettingsOpen: (open: boolean) => void;
  setEqPopoverOpen: (open: boolean) => void;
  setDevicesPopoverOpen: (open: boolean) => void;
  setAppInBackground: (bg: boolean) => void;
  openTrackMenu: (
    track: TrackItem,
    x: number,
    y: number,
    contextTracks?: TrackItem[],
    playbackSource?: PlaybackSource,
  ) => void;
  closeTrackMenu: () => void;

  // Actions — Appearance & Startup
  setAccentMode: (mode: AccentMode) => void;
  setAccentColorSource: (source: AccentColorSource) => void;
  setCustomAccentColor: (rgb: string, sourceLabel?: string | null) => void;
  setAccentFromTrack: (track: TrackItem) => Promise<void>;
  setFckCensorEnabled: (enabled: boolean) => void;
  refreshFckCensorIds: () => Promise<number>;
  setTimelineWaveMode: (mode: TimelineWaveMode) => void;
  setTimelineAccentColor: (enabled: boolean) => void;
  setPlayerBarStyle: (style: PlayerBarStyle) => void;
  setPlayerFillEdgeEffect: (effect: PlayerFillEdgeEffect) => void;
  setPlayerBarInset: (inset: boolean) => void;
  setAnimationFps: (fps: AnimationFpsMode) => void;
  setRenderQuality: (quality: RenderQuality) => void;
  setReducedMotion: (reduced: boolean) => void;
  setVolumeDisplayMode: (mode: VolumeDisplayMode) => void;
  setVolumeCurve: (mode: VolumeCurveMode) => void;
  setNpFocusDelaySec: (sec: number) => void;
  setNpFocusExitByGesture: (enabled: boolean) => void;
  setNpFocusExitByButtonOnly: (enabled: boolean) => void;
  setNpFocusMode: (mode: NowPlayingFocusMode) => void;
  setNpStandardCleanLyrics: (enabled: boolean) => void;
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
  moveLyricsProvider: (id: LyricsProviderId, dir: -1 | 1) => void;
  toggleLyricsProvider: (id: LyricsProviderId) => void;
  setPreferWordSync: (prefer: boolean) => void;
  setSimulateWordSync: (simulate: boolean) => void;
  setLyricsOffsetSec: (offsetSec: number) => void;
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
  setPreferLossless: (prefer: boolean) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setEqEnabled: (enabled: boolean) => void;
  setEqBand: (index: number, gainDb: number) => void;
  setEqPreset: (gains: number[]) => void;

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
  refreshYnisonState: () => Promise<void>;
  reconcileYnisonSync: () => Promise<void>;
  selectYnisonDevice: (deviceId: string) => Promise<void>;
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
  downloadTrackOffline: (track: TrackItem) => Promise<void>;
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
let lastRemoteAppliedTs = 0;
let lastRemoteVolumeTs = 0;
export interface BatchDownloadState {
  key: string;
  total: number;
  completed: number;
}

let batchDownloadRunId = 0;

let lastFetchedRemoteTrackId: string | null = null;
let suppressingYnisonReport = false;
let pendingTargetSwitch: { deviceId: string; until: number } | null = null;
let pendingQueuePush: {
  deviceId: string;
  trackId: string;
  queueSig: string;
  until: number;
} | null = null;
let pendingRepeatSync: { mode: RepeatMode; until: number } | null = null;
let remoteQueueFetchSeq = 0;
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
let ynisonStartupHandled = false;
let lastRemoteProgressSig: {
  deviceId: string;
  trackId: string;
  progressMs: number;
  timestampMs: number;
  paused: boolean;
} | null = null;

function toYnisonRepeatMode(r: RepeatMode): YnisonRepeatMode {
  if (r === "one") return "ONE";
  if (r === "all") return "ALL";
  return "NONE";
}

function fromYnisonRepeatMode(r?: string | null): RepeatMode {
  const up = (r ?? "").trim().toUpperCase();
  if (up === "ONE") return "one";
  if (up === "ALL") return "all";
  return "off";
}

function isCastDeviceId(deviceId?: string | null): boolean {
  return Boolean(
    deviceId?.startsWith("dlna:") || deviceId?.startsWith("chromecast:"),
  );
}

function buildRemoteQueueSlice(
  queue: TrackItem[],
  queueIndex: number,
  currentTrackId: string,
  allowLocal: boolean,
): { trackIds: string[]; currentIndex: number } {
  const filtered: string[] = [];
  let mappedIdx = -1;
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]?.id;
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
    const fallbackIdx = filtered.indexOf(currentTrackId);
    mappedIdx = fallbackIdx >= 0 ? fallbackIdx : 0;
  }
  const MAX_BACK = 50;
  const MAX_TOTAL = 200;
  const start = Math.max(
    0,
    Math.min(mappedIdx - MAX_BACK, filtered.length - MAX_TOTAL),
  );
  const end = Math.min(filtered.length, start + MAX_TOTAL);
  return {
    trackIds: filtered.slice(start, end),
    currentIndex: mappedIdx - start,
  };
}

function syncRemoteQueue(s: AppStore) {
  if (!isTauriRuntime() || !isRemoteControlActive(s)) return;
  const targetId = s.ynisonControlTargetId;
  if (!targetId || !s.hasPlayedTrack || s.currentTrack.id === "idle") return;
  const allowLocal = isCastDeviceId(targetId);
  const { trackIds, currentIndex } = buildRemoteQueueSlice(
    s.queue,
    s.queueIndex,
    s.currentTrack.id,
    allowLocal,
  );
  if (trackIds.length === 0) return;
  const { entityId, entityType } = buildLocalYnisonEntity(s);
  pendingQueuePush = {
    deviceId: targetId,
    trackId: trackIds[currentIndex] ?? s.currentTrack.id,
    queueSig: trackIds.join(","),
    until: Date.now() + 4000,
  };
  void tauriApi
    .ynisonRemoteControl({
      type: "update_queue",
      trackIds,
      currentIndex,
      entityId,
      entityType,
      repeatMode: toYnisonRepeatMode(s.repeat),
    })
    .catch(() => {});
}

function computeEffectiveRemotePosSec(
  ps: YnisonPlayerState,
  fallbackDurationSec: number,
): number {
  const baseSec = Math.max(0, ps.progressMs / 1000);
  let posSec = baseSec;
  if (!ps.paused && ps.timestampMs > 0) {
    const elapsedSec = (Date.now() - ps.timestampMs) / 1000;
    if (elapsedSec > 0 && elapsedSec < 3600) {
      const speed = ps.playbackSpeed > 0 ? ps.playbackSpeed : 1;
      posSec += elapsedSec * speed;
    }
  }
  const maxDur =
    ps.durationMs > 0
      ? ps.durationMs / 1000
      : fallbackDurationSec > 0
        ? fallbackDurationSec
        : Infinity;
  return Math.max(0, Math.min(maxDur, posSec));
}

function isRemoteControlActive(s: AppStore): boolean {
  const ourId = s.bootstrap?.deviceId;
  return Boolean(
    s.ynisonControlTargetId && ourId && s.ynisonControlTargetId !== ourId,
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
  overrides?: { paused?: boolean; progressMs?: number },
) {
  if (
    !isTauriRuntime() ||
    !s.account ||
    isRemoteControlActive(s) ||
    suppressingYnisonReport
  ) {
    return;
  }
  if (
    !s.hasPlayedTrack ||
    s.currentTrack.id === "idle" ||
    s.currentTrack.id.startsWith("local:")
  ) {
    return;
  }
  const ourId = s.bootstrap?.deviceId;
  if (
    s.ynisonState?.activeDeviceId &&
    ourId &&
    s.ynisonState.activeDeviceId !== ourId &&
    s.ynisonControlTargetId !== ourId
  ) {
    return;
  }
  const { trackIds, currentIndex } = buildRemoteQueueSlice(
    s.queue,
    s.queueIndex,
    s.currentTrack.id,
    false,
  );
  if (trackIds.length === 0) {
    return;
  }
  const { entityId, entityType } = buildLocalYnisonEntity(s);
  void tauriApi
    .ynisonReportLocalState({
      trackIds,
      currentIndex,
      entityId,
      entityType,
      paused: overrides?.paused ?? !s.isPlaying,
      progressMs: overrides?.progressMs ?? Math.round(s.positionSec * 1000),
      durationMs: Math.round(s.currentTrack.durationSec * 1000),
      volume: s.volume,
      repeatMode: toYnisonRepeatMode(s.repeat),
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

function resolvePreferLossless(
  mode: QualityMode,
  fallbackPreferLossless: boolean,
): boolean {
  if (mode === "lossless") return true;
  if (mode === "high") return false;
  if (typeof window !== "undefined" && window.AndroidNetwork?.isWifi) {
    try {
      return window.AndroidNetwork.isWifi();
    } catch {
      return fallbackPreferLossless;
    }
  }
  return fallbackPreferLossless;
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

  function recordLocalPlayStat(
    track: GenesisTrackSummary,
    coverUrl: string | null,
    playedSec: number,
  ) {
    if (!isTauriRuntime() || track.id === "idle" || playedSec < 5) return;
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    void tauriApi
      .recordPlayStat({
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        coverUrl,
        playedSec: Math.round(playedSec),
        dayKey: `${y}-${m}-${d}`,
        hour: now.getHours(),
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
      timelineAccentColor: s.timelineAccentColor,
      playerBarStyle: s.playerBarStyle,
      playerFillEdgeEffect: s.playerFillEdgeEffect,
      playerBarInset: s.playerBarInset,
      animationFps: s.animationFps,
      renderQuality: s.renderQuality,
      reducedMotion: s.reducedMotion,
      volumeDisplayMode: s.volumeDisplayMode,
      volumeCurve: s.volumeCurve,
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusExitByGesture: s.npFocusExitByGesture,
      npFocusExitByButtonOnly: s.npFocusExitByButtonOnly,
      npFocusMode: s.npFocusMode,
      npStandardCleanLyrics: s.npStandardCleanLyrics,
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
      waveVisualStyle: s.waveVisualStyle,
      waveTitleInvert: s.waveTitleInvert,
      waveTitleInvertMode: s.waveTitleInvertMode,
      waveTitleInvertStrength: s.waveTitleInvertStrength,
      wideLayout: s.wideLayout,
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
      waveHistoryWindow: s.waveHistoryWindow,
      waveNoRepeat: s.waveNoRepeat,
      uiScale: s.uiScale,
      autoDownloadLiked: s.autoDownloadLiked,
      lyricsProviders: s.lyricsProviders,
      preferWordSync: s.preferWordSync,
      simulateWordSync: s.simulateWordSync,
      lyricsOffsetSec: s.lyricsOffsetSec,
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
      preferLossless: s.preferLossless,
      volume: s.volume,
      eqEnabled: s.eqEnabled,
      eqBands: s.eqBands,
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
      void extractCoverPalette(track.coverUrl).then((pal) => {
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
      lyricsProviders:
        Array.isArray(saved.lyricsProviders) &&
        saved.lyricsProviders.length > 0
          ? saved.lyricsProviders
          : cur.lyricsProviders,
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
        saved.qualityMode === "auto" ||
        saved.qualityMode === "lossless" ||
        saved.qualityMode === "high"
          ? saved.qualityMode
          : typeof saved.preferLossless === "boolean"
            ? saved.preferLossless
              ? "lossless"
              : "high"
            : cur.qualityMode,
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

  audioEngine.bindCallbacks({
    onTimeUpdate: (currentSec, durationSec) => {
      if (isRemoteControlActive(get())) return;
      if (
        playbackStartedSeq !== playTrackSeq &&
        currentSec > lastRequestedStartSec + 0.1
      ) {
        markPlaybackStarted();
      }
      set((state) => ({
        positionSec: currentSec,
        currentTrack:
          durationSec > 0 && Math.abs(state.currentTrack.durationSec - durationSec) > 1
            ? { ...state.currentTrack, durationSec: Math.round(durationSec) }
            : state.currentTrack,
      }));
    },
    onPlaying: () => {
      if (isRemoteControlActive(get())) return;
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

      set({ isPlaying: playing });
      reportLocalStateToYnison(get(), {
        paused: !playing,
        progressMs: Math.round(audioEngine.currentTime() * 1000),
      });
    },
    onEnded: () => {
      const state = get();
      if (isTauriRuntime() && state.account && state.currentTrack.id !== "idle") {
        // Auto-save liked track to offline cache after finishing it
        if (
          state.autoDownloadLiked &&
          state.currentTrackRaw &&
          state.likedIds.has(state.currentTrackRaw.id) &&
          !state.offlineIds.has(state.currentTrackRaw.id)
        ) {
          void get().downloadTrackOffline(state.currentTrackRaw);
        }
        void tauriApi.reportPlayAudio({
          trackId: state.currentTrack.id,
          albumId: state.currentAlbumId,
          playedSeconds: state.currentTrack.durationSec,
          totalSeconds: state.currentTrack.durationSec,
          endPositionSeconds: state.currentTrack.durationSec,
        });
        recordLocalPlayStat(
          state.currentTrack,
          state.currentCoverUrl,
          state.currentTrack.durationSec,
        );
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

      if (state.repeat === "one") {
        audioEngine.seek(0);
        void audioEngine.play();
        return;
      }
      void get().playNext();
    },
    onError: (message) => {
      const cur = get();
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
      if (isRemoteControlActive(s)) {
        if (!s.isPlaying) s.togglePlay();
      } else {
        void audioEngine.play();
      }
    },
    onRemotePause: () => {
      const s = get();
      if (isRemoteControlActive(s)) {
        if (s.isPlaying) s.togglePlay();
      } else {
        audioEngine.pause();
      }
    },
    onRemoteSeek: (sec) => {
      const s = get();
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
      set({ appInBackground: hidden });
      if (hidden) persistSnapshot();
    });
    (
      window as unknown as { __genesisSetBackground?: (bg: boolean) => void }
    ).__genesisSetBackground = (bg: boolean) => {
      set({ appInBackground: bg });
      if (bg) persistSnapshot();
    };
  }

  return {
    route: { view: "wave" },
    history: [{ view: "wave" }],
    historyIndex: 0,
    sidebarCollapsed: false,
    drawer: "closed",
    nowPlayingOpen: false,
    nowPlayingSideMode: initialSettings.nowPlayingLyricsOpen ? "lyrics" : "none",
    authModalOpen: false,
    waveSettingsOpen: false,
    eqPopoverOpen: false,
    devicesPopoverOpen: false,
    appInBackground: false,
    contextMenu: null,

    language: initialSettings.language ?? "auto",
    accentMode: initialSettings.accentMode,
    accentColorSource: normalizeAccentColorSource(initialSettings.accentColorSource),
    customAccentRgb: initialSettings.customAccentRgb ?? "124, 92, 255",
    customAccentSourceLabel: initialSettings.customAccentSourceLabel ?? null,
    fckCensorEnabled: initialSettings.fckCensorEnabled ?? true,
    fckCensorIds: new Set<string>(),
    timelineWaveMode: initialSettings.timelineWaveMode,
    timelineAccentColor: initialSettings.timelineAccentColor ?? true,
    playerBarStyle: initialSettings.playerBarStyle ?? "classic",
    playerFillEdgeEffect: normalizePlayerFillEdgeEffect(
      initialSettings.playerFillEdgeEffect,
    ),
    playerBarInset: initialSettings.playerBarInset ?? false,
    animationFps: normalizeAnimationFps(initialSettings.animationFps),
    renderQuality: normalizeRenderQuality(initialSettings.renderQuality),
    reducedMotion: Boolean(initialSettings.reducedMotion),
    volumeDisplayMode: initialSettings.volumeDisplayMode ?? "hover_beside_slider",
    volumeCurve: initialSettings.volumeCurve ?? "logarithmic",
    npFocusDelaySec: initialSettings.npFocusDelaySec ?? 5,
    npFocusExitByButtonOnly: initialSettings.npFocusExitByButtonOnly ?? false,
    npFocusExitByGesture: initialSettings.npFocusExitByButtonOnly
      ? false
      : (initialSettings.npFocusExitByGesture ?? true),
    npFocusMode: initialSettings.npFocusMode ?? "standard",
    npStandardCleanLyrics: initialSettings.npStandardCleanLyrics ?? false,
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
    waveHistoryWindow: initialSettings.waveHistoryWindow,
    waveNoRepeat: initialSettings.waveNoRepeat,
    uiScale: initialSettings.uiScale,
    autoDownloadLiked: initialSettings.autoDownloadLiked,
    lyricsProviders:
      Array.isArray(initialSettings.lyricsProviders) &&
      initialSettings.lyricsProviders.length > 0
        ? initialSettings.lyricsProviders
        : DEFAULT_LYRICS_PROVIDERS,
    preferWordSync: initialSettings.preferWordSync ?? true,
    simulateWordSync: initialSettings.simulateWordSync ?? false,
    lyricsOffsetSec: initialSettings.lyricsOffsetSec ?? 0,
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
    preferLossless: initialSettings.preferLossless,
    positionSec: 0,
    volume: initialSettings.volume,
    hotkeyHudVisible: false,
    hotkeyHudPayload: null,
    shuffle: false,
    repeat: "off",
    eqEnabled: initialSettings.eqEnabled,
    eqBands: initialSettings.eqBands,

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
    account: null,
    ynisonState: null,
    ynisonControlTargetId: null,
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

    setNowPlayingOpen: (nowPlayingOpen) => set({ nowPlayingOpen }),
    setNowPlayingSideMode: (nowPlayingSideMode) => {
      set({ nowPlayingSideMode });
      persistCurrentSettings();
    },
    setAuthModalOpen: (authModalOpen) => set({ authModalOpen }),
    setWaveSettingsOpen: (waveSettingsOpen) => set({ waveSettingsOpen }),
    setEqPopoverOpen: (eqPopoverOpen) => set({ eqPopoverOpen }),
    setDevicesPopoverOpen: (devicesPopoverOpen) => set({ devicesPopoverOpen }),
    setAppInBackground: (appInBackground) => set({ appInBackground }),
    openTrackMenu: (track, x, y, contextTracks, playbackSource) =>
      set({ contextMenu: { track, x, y, contextTracks, playbackSource } }),
    closeTrackMenu: () => set({ contextMenu: null }),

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
            const pal = await extractCoverPalette(track.coverUrl);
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
            const pal = await extractCoverPalette(track.coverUrl);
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
      set({ npFocusMode: normalizeNpFocusMode(mode) });
      persistCurrentSettings();
    },

    setNpStandardCleanLyrics: (npStandardCleanLyrics) => {
      set({ npStandardCleanLyrics });
      persistCurrentSettings();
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
      if (state.startupMode === "none" || state.hasPlayedTrack) return;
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
      });
    },

    setQualityMode: (qualityMode) => {
      const prev = get();
      const nextPreferLossless = qualityMode !== "high";
      if (
        prev.qualityMode === qualityMode &&
        prev.preferLossless === nextPreferLossless
      ) {
        return;
      }
      set({ qualityMode, preferLossless: nextPreferLossless });
      persistCurrentSettings();

      const effectiveLossless = resolvePreferLossless(
        qualityMode,
        nextPreferLossless,
      );
      // Immediately reload the active track stream with the newly selected quality
      if (isTauriRuntime() && prev.hasPlayedTrack && prev.currentTrackRaw) {
        const track = prev.currentTrackRaw;
        const resumeAt = audioEngine.currentTime() || prev.positionSec;
        const wasPlaying = prev.isPlaying;
        set({ isBuffering: true, playbackError: null });
        void tauriApi
          .prepareTrackStream(track.id, effectiveLossless)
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

    toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
    cycleRepeat: () => {
      const prev = get();
      const nextRepeat: RepeatMode = prev.waveActive
        ? prev.repeat === "one"
          ? "off"
          : "one"
        : prev.repeat === "off"
          ? "all"
          : prev.repeat === "all"
            ? "one"
            : "off";
      set({ repeat: nextRepeat });
      const cur = get();
      if (isRemoteControlActive(cur) && isTauriRuntime()) {
        pendingRepeatSync = { mode: nextRepeat, until: Date.now() + 3000 };
        void tauriApi
          .ynisonRemoteControl({
            type: "set_repeat_mode",
            repeatMode: toYnisonRepeatMode(nextRepeat),
          })
          .catch(() => {});
      } else {
        reportLocalStateToYnison(cur);
      }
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

    togglePlay: () => {
      const state = get();
      if (isRemoteControlActive(state)) {
        const nextPaused = state.isPlaying;
        set({ isPlaying: !nextPaused });
        void tauriApi
          .ynisonRemoteControl({
            type: "set_playing_status",
            paused: nextPaused,
            progressMs: Math.round(state.positionSec * 1000),
            durationMs: Math.round(state.currentTrack.durationSec * 1000),
          })
          .catch(() => {});
        return;
      }
      if (!state.hasPlayedTrack) {
        restoreVolumeIfNeededForPlay(state);
        void state.startWave(false);
        return;
      }
      if (state.isPlaying) {
        clearOfflineStartTimer();
        audioEngine.pause();
      } else {
        restoreVolumeIfNeededForPlay(state);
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
      lastRequestedStartSec = startSec;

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

      if (
        autoplay &&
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
        recordLocalPlayStat(
          prevState.currentTrack,
          prevState.currentCoverUrl,
          prevState.positionSec,
        );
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

      const effectiveLossless = resolvePreferLossless(
        prevState.qualityMode,
        prevState.preferLossless,
      );
      const summary: GenesisTrackSummary = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        durationSec: Math.max(1, Math.round(track.durationMs / 1000)),
        qualityLabel: effectiveLossless ? "FLAC" : "MP3",
      };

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
          isBuffering: autoplay,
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
        set({ isBuffering: false });
        return;
      }

      const isCastTarget = isCastDeviceId(prevState.ynisonControlTargetId);
      if (
        isRemoteControlActive(prevState) &&
        (isCastTarget || !track.id.startsWith("local:"))
      ) {
        const st = get();
        const { trackIds, currentIndex: qIdx } = buildRemoteQueueSlice(
          st.queue,
          st.queueIndex,
          track.id,
          isCastTarget,
        );
        const safeIds = trackIds.length > 0 ? trackIds : [track.id];
        const { entityId, entityType } = buildLocalYnisonEntity(st);
        if (prevState.ynisonControlTargetId) {
          pendingQueuePush = {
            deviceId: prevState.ynisonControlTargetId,
            trackId: track.id,
            queueSig: safeIds.join(","),
            until: Date.now() + 4000,
          };
        }
        set({ isBuffering: false, isPlaying: autoplay });
        void tauriApi
          .ynisonRemoteControl({
            type: "play_queue",
            trackIds: safeIds,
            currentIndex: qIdx,
            entityId,
            entityType,
            paused: !autoplay,
            progressMs: Math.round(startSec * 1000),
            durationMs: Math.max(0, Math.round(track.durationMs)),
            repeatMode: toYnisonRepeatMode(st.repeat),
          })
          .catch(() => {});
        return;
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
        const wantLossless = resolvePreferLossless(
          curState.qualityMode,
          curState.preferLossless,
        );
        const prepared = await tauriApi.prepareTrackStream(
          track.id,
          wantLossless,
        );
        if (reqSeq !== playTrackSeq) return;
        set((state) => ({
          currentTrack: {
            ...state.currentTrack,
            qualityLabel: prepared.qualityBadge,
          },
          isBuffering: false,
        }));

        await audioEngine.loadSource(
          prepared.streamUrl,
          startSec,
          autoplay,
          {
            title: track.title,
            artist: track.artist,
            album: track.album,
            coverUrl: track.coverUrl,
            durationSec: summary.durationSec,
          },
        );
        if (reqSeq !== playTrackSeq) return;

        if (autoplay) {
          const cur = get();
          // Immediately auto-download liked track as soon as it starts playing
          if (
            cur.autoDownloadLiked &&
            !track.id.startsWith("local:") &&
            cur.likedIds.has(track.id) &&
            !cur.offlineIds.has(track.id)
          ) {
            void cur.downloadTrackOffline(track);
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
        reportLocalStateToYnison(curAfter, {
          paused: !autoplay,
          progressMs: Math.round(startSec * 1000),
        });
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
            const nextLossless = resolvePreferLossless(
              curAfter.qualityMode,
              curAfter.preferLossless,
            );
            void tauriApi.prepareTrackStream(nextTrack.id, nextLossless);
          }
        }
      } catch (err) {
        const msg = String(err);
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
      if (isRemoteControlActive(state)) {
        const allowLocal = isCastDeviceId(state.ynisonControlTargetId);
        if (state.queue.length > 0) {
          const curIdx = Math.max(0, state.queueIndex);
          const nextIdx =
            curIdx + 1 < state.queue.length
              ? curIdx + 1
              : state.repeat === "all"
                ? 0
                : -1;
          if (nextIdx >= 0) {
            const targetTrack = state.queue[nextIdx];
            const { trackIds, currentIndex } = buildRemoteQueueSlice(
              state.queue,
              nextIdx,
              targetTrack.id,
              allowLocal,
            );
            if (trackIds.length > 0) {
              const { entityId, entityType } = buildLocalYnisonEntity(state);
              if (state.ynisonControlTargetId) {
                pendingQueuePush = {
                  deviceId: state.ynisonControlTargetId,
                  trackId: targetTrack.id,
                  queueSig: trackIds.join(","),
                  until: Date.now() + 4000,
                };
              }
              set({ queueIndex: nextIdx });
              void tauriApi
                .ynisonRemoteControl({
                  type: "play_queue",
                  trackIds,
                  currentIndex,
                  entityId,
                  entityType,
                  paused: false,
                  progressMs: 0,
                  durationMs: Math.max(0, Math.round(targetTrack.durationMs)),
                  repeatMode: toYnisonRepeatMode(state.repeat),
                })
                .catch(() => {});
            }
          }
          return;
        }
        const ps = state.ynisonState?.playerState;
        const remoteIds = ps?.trackIds ?? [];
        if (remoteIds.length > 0) {
          const curIdx = ps ? Math.max(0, ps.currentIndex) : 0;
          const nextIdx =
            curIdx + 1 < remoteIds.length
              ? curIdx + 1
              : state.repeat === "all"
                ? 0
                : -1;
          if (nextIdx >= 0) {
            if (state.ynisonControlTargetId) {
              pendingQueuePush = {
                deviceId: state.ynisonControlTargetId,
                trackId: remoteIds[nextIdx],
                queueSig: remoteIds.join(","),
                until: Date.now() + 4000,
              };
            }
            void tauriApi
              .ynisonRemoteControl({
                type: "play_queue",
                trackIds: remoteIds,
                currentIndex: nextIdx,
                entityId: ps?.entityId || remoteIds[nextIdx],
                entityType: ps?.entityType || "VARIOUS",
                paused: false,
                progressMs: 0,
                durationMs: 0,
                repeatMode: toYnisonRepeatMode(state.repeat),
              })
              .catch(() => {});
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
      const { queue, queueIndex, positionSec, repeat, waveActive, playTrack } =
        state;
      if (isRemoteControlActive(state)) {
        if (positionSec >= 10) {
          state.seekTo(0);
          return;
        }
        const allowLocal = isCastDeviceId(state.ynisonControlTargetId);
        if (state.queue.length > 0) {
          const curIdx = Math.max(0, state.queueIndex);
          const prevIdx =
            curIdx - 1 >= 0
              ? curIdx - 1
              : repeat === "all" && state.queue.length > 1
                ? state.queue.length - 1
                : -1;
          if (prevIdx >= 0) {
            const targetTrack = state.queue[prevIdx];
            const { trackIds, currentIndex } = buildRemoteQueueSlice(
              state.queue,
              prevIdx,
              targetTrack.id,
              allowLocal,
            );
            if (trackIds.length > 0) {
              const { entityId, entityType } = buildLocalYnisonEntity(state);
              if (state.ynisonControlTargetId) {
                pendingQueuePush = {
                  deviceId: state.ynisonControlTargetId,
                  trackId: targetTrack.id,
                  queueSig: trackIds.join(","),
                  until: Date.now() + 4000,
                };
              }
              set({ queueIndex: prevIdx });
              void tauriApi
                .ynisonRemoteControl({
                  type: "play_queue",
                  trackIds,
                  currentIndex,
                  entityId,
                  entityType,
                  paused: false,
                  progressMs: 0,
                  durationMs: Math.max(0, Math.round(targetTrack.durationMs)),
                  repeatMode: toYnisonRepeatMode(repeat),
                })
                .catch(() => {});
            }
          } else {
            state.seekTo(0);
          }
          return;
        }
        const ps = state.ynisonState?.playerState;
        const remoteIds = ps?.trackIds ?? [];
        if (remoteIds.length > 0) {
          const curIdx = ps ? Math.max(0, ps.currentIndex) : 0;
          const prevIdx =
            curIdx - 1 >= 0
              ? curIdx - 1
              : repeat === "all" && remoteIds.length > 1
                ? remoteIds.length - 1
                : -1;
          if (prevIdx >= 0) {
            if (state.ynisonControlTargetId) {
              pendingQueuePush = {
                deviceId: state.ynisonControlTargetId,
                trackId: remoteIds[prevIdx],
                queueSig: remoteIds.join(","),
                until: Date.now() + 4000,
              };
            }
            void tauriApi
              .ynisonRemoteControl({
                type: "play_queue",
                trackIds: remoteIds,
                currentIndex: prevIdx,
                entityId: ps?.entityId || remoteIds[prevIdx],
                entityType: ps?.entityType || "VARIOUS",
                paused: false,
                progressMs: 0,
                durationMs: 0,
                repeatMode: toYnisonRepeatMode(repeat),
              })
              .catch(() => {});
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
      const isRemote = isRemoteControlActive(state);
      const shouldResume =
        Boolean(opts?.userInitiated) &&
        state.smartPauseEnabled &&
        state.smartPauseResumeOnSeek &&
        !state.isPlaying &&
        (isRemote ? state.currentTrack.id !== "idle" : state.hasPlayedTrack);
      if (isRemote) {
        const nextIsPlaying = shouldResume ? true : state.isPlaying;
        set({
          positionSec: sec,
          ...(shouldResume ? { isPlaying: true } : {}),
        });
        void tauriApi
          .ynisonRemoteControl({
            type: "set_playing_status",
            paused: !nextIsPlaying,
            progressMs: Math.round(sec * 1000),
            durationMs: Math.round(state.currentTrack.durationSec * 1000),
          })
          .catch(() => {});
        return;
      }
      audioEngine.seek(sec);
      set({ positionSec: sec });
      reportLocalStateToYnison(get(), { progressMs: Math.round(sec * 1000) });
      if (shouldResume) {
        restoreVolumeIfNeededForPlay(get());
        void audioEngine.play().catch((err) => {
          set({ playbackError: String(err) });
        });
      }
    },

    setVolume: (volume, opts) => {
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

      audioEngine.setVolume(clamped);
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
        if (localVolSyncTimer !== null) {
          window.clearTimeout(localVolSyncTimer);
        }
        localVolSyncTimer = window.setTimeout(() => {
          localVolSyncTimer = null;
          void tauriApi.ynisonSetVolume(ourId, clamped).catch(() => {});
        }, 120);
      }
    },

    setYnisonState: (snapshot) => {
      const prev = get();
      const ourId = prev.bootstrap?.deviceId;
      const wasActiveLocal = !isRemoteControlActive(prev);

      let nextTarget: string | null;
      const isInitialConnect =
        snapshot.connectionState === "connected" &&
        Boolean(ourId) &&
        !ynisonStartupHandled;

      if (isInitialConnect && ourId) {
        ynisonStartupHandled = true;
        pendingTargetSwitch = null;
        if (prev.ynisonStartupMode === "off") {
          nextTarget = ourId;
        } else if (prev.ynisonStartupMode === "follow_remote") {
          nextTarget = snapshot.activeDeviceId ?? ourId;
        } else {
          nextTarget = ourId;
          if (snapshot.activeDeviceId && snapshot.activeDeviceId !== ourId) {
            pendingTargetSwitch = { deviceId: ourId, until: Date.now() + 3000 };
            if (isTauriRuntime()) {
              void tauriApi.ynisonSetActiveDevice(ourId).catch(() => {});
              const ps = snapshot.playerState;
              if (ps?.trackId) {
                void tauriApi
                  .getTrackById(ps.trackId)
                  .then((track) => {
                    void get().playTrack(track, undefined, {
                      autoplay: !ps.paused,
                      startSec: computeEffectiveRemotePosSec(ps, track.durationMs / 1000),
                    });
                  })
                  .catch(() => {});
              }
            }
          }
        }
      } else if (pendingTargetSwitch) {
        if (
          snapshot.activeDeviceId === pendingTargetSwitch.deviceId ||
          Date.now() >= pendingTargetSwitch.until
        ) {
          pendingTargetSwitch = null;
          nextTarget =
            snapshot.activeDeviceId ?? prev.ynisonControlTargetId ?? ourId ?? null;
        } else {
          nextTarget = pendingTargetSwitch.deviceId;
        }
      } else if (snapshot.activeDeviceId === ourId) {
        nextTarget = ourId ?? null;
      } else if (
        prev.ynisonControlTargetId &&
        ourId &&
        prev.ynisonControlTargetId !== ourId
      ) {
        nextTarget = snapshot.activeDeviceId ?? prev.ynisonControlTargetId;
      } else if (
        prev.ynisonControlTargetId === ourId &&
        !prev.isPlaying &&
        !prev.hasPlayedTrack &&
        prev.ynisonStartupMode === "off"
      ) {
        nextTarget = ourId ?? null;
      } else {
        nextTarget =
          snapshot.activeDeviceId ?? prev.ynisonControlTargetId ?? ourId ?? null;
      }

      set({
        ynisonState: snapshot,
        ynisonControlTargetId: nextTarget,
      });

      const controllingRemote = Boolean(
        nextTarget && ourId && nextTarget !== ourId,
      );

      if (controllingRemote) {
        if (wasActiveLocal && prev.isPlaying) {
          audioEngine.pause();
        }
        const ps = snapshot.playerState;
        if (!ps) return;
        const targetKey = nextTarget ?? "";
        const remoteIds = ps.trackIds ?? [];

        if (pendingQueuePush) {
          const expired = Date.now() >= pendingQueuePush.until;
          const wrongDevice = pendingQueuePush.deviceId !== targetKey;
          const confirmed =
            ps.trackId === pendingQueuePush.trackId &&
            remoteIds.join(",") === pendingQueuePush.queueSig;
          if (expired || wrongDevice || confirmed) {
            pendingQueuePush = null;
          }
        }

        if (pendingRepeatSync && Date.now() >= pendingRepeatSync.until) {
          pendingRepeatSync = null;
        }
        let nextRepeat = prev.repeat;
        if (ps.repeatMode) {
          const mappedRepeat = fromYnisonRepeatMode(ps.repeatMode);
          const clampedRepeat =
            prev.waveActive && mappedRepeat === "all" ? "off" : mappedRepeat;
          if (pendingRepeatSync) {
            if (clampedRepeat === pendingRepeatSync.mode) {
              pendingRepeatSync = null;
            }
          } else if (clampedRepeat !== prev.repeat) {
            nextRepeat = clampedRepeat;
          }
        }

        const waitingDifferentTrack = Boolean(
          pendingQueuePush && ps.trackId !== pendingQueuePush.trackId,
        );
        if (waitingDifferentTrack) {
          if (nextRepeat !== prev.repeat) {
            set({ repeat: nextRepeat });
          }
          return;
        }

        const ignoreStaleRemoteQueue = Boolean(pendingQueuePush);
        const nextPlaying = !ps.paused;
        const sigTrackId = ps.trackId ?? "";
        const prevSig = lastRemoteProgressSig;
        const isDuplicateSnapshot = Boolean(
          prevSig &&
            prevSig.deviceId === targetKey &&
            prevSig.trackId === sigTrackId &&
            prevSig.progressMs === ps.progressMs &&
            prevSig.timestampMs === ps.timestampMs &&
            prevSig.paused === ps.paused,
        );
        const isOlderOutOfOrder = Boolean(
          prevSig &&
            prevSig.deviceId === targetKey &&
            prevSig.trackId === sigTrackId &&
            !prevSig.paused &&
            !ps.paused &&
            ps.timestampMs > 0 &&
            ps.timestampMs < prevSig.timestampMs,
        );

        const trackChanged = Boolean(ps.trackId && ps.trackId !== prev.currentTrack.id);
        const playStateChanged = nextPlaying !== prev.isPlaying;
        const nextPos = computeEffectiveRemotePosSec(ps, prev.currentTrack.durationSec);
        const posDrift = Math.abs(nextPos - prev.positionSec);

        let shouldSnapPos = false;
        if (trackChanged || playStateChanged) {
          shouldSnapPos = true;
        } else if (!isDuplicateSnapshot && !isOlderOutOfOrder) {
          shouldSnapPos = !nextPlaying ? posDrift > 0.25 : posDrift > 1.8;
        }

        if (!isOlderOutOfOrder) {
          lastRemoteProgressSig = {
            deviceId: targetKey,
            trackId: sigTrackId,
            progressMs: ps.progressMs,
            timestampMs: ps.timestampMs,
            paused: ps.paused,
          };
        }

        let nextRemoteQueue = prev.queue;
        let nextRemoteIdx = prev.queueIndex;
        if (!ignoreStaleRemoteQueue) {
          if (
            remoteIds.length > 0 &&
            (remoteIds.length !== prev.queue.length ||
              remoteIds.some((id, i) => prev.queue[i]?.id !== id))
          ) {
            const byId = new Map(prev.queue.map((t) => [t.id, t]));
            const knownTracks: TrackItem[] = [];
            for (const id of remoteIds) {
              const found = byId.get(id);
              if (found) knownTracks.push(found);
            }
            if (knownTracks.length > 0) {
              nextRemoteQueue = knownTracks;
              const tid = ps.trackId || remoteIds[ps.currentIndex] || "";
              const mappedIdx = knownTracks.findIndex((t) => t.id === tid);
              if (mappedIdx >= 0) nextRemoteIdx = mappedIdx;
            }
            if (remoteIds.some((id) => !byId.has(id)) && isTauriRuntime()) {
              const center = Math.max(
                0,
                Math.min(
                  remoteIds.length - 1,
                  ps.currentIndex >= 0 ? ps.currentIndex : 0,
                ),
              );
              const start = Math.max(0, center - 15);
              const end = Math.min(remoteIds.length, start + 50);
              const windowIds = remoteIds.slice(start, end);
              const fetchSeq = ++remoteQueueFetchSeq;
              void Promise.all(
                windowIds.map((id) =>
                  byId.has(id)
                    ? Promise.resolve(byId.get(id)!)
                    : tauriApi.getTrackById(id).catch(() => null),
                ),
              ).then((loaded) => {
                if (fetchSeq !== remoteQueueFetchSeq || pendingQueuePush) return;
                const cur = get();
                if (!isRemoteControlActive(cur)) return;
                const clean = loaded.filter((t): t is TrackItem => t !== null);
                if (clean.length === 0) return;
                const activeTid =
                  cur.ynisonState?.playerState?.trackId || cur.currentTrack.id;
                const activeIdx = Math.max(
                  0,
                  clean.findIndex((t) => t.id === activeTid),
                );
                set({ queue: clean, queueIndex: activeIdx });
              });
            }
          } else if (ps.trackId) {
            const curAtIdx = prev.queue[prev.queueIndex];
            if (curAtIdx?.id === ps.trackId) {
              nextRemoteIdx = prev.queueIndex;
            } else {
              const foundIdx = prev.queue.findIndex((t) => t.id === ps.trackId);
              if (foundIdx >= 0) nextRemoteIdx = foundIdx;
            }
          }
        }

        set((cur) => ({
          isPlaying: nextPlaying,
          repeat: nextRepeat,
          positionSec: shouldSnapPos ? nextPos : cur.positionSec,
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

        if (
          ps.trackId &&
          ps.trackId !== prev.currentTrack.id &&
          ps.trackId !== lastFetchedRemoteTrackId &&
          isTauriRuntime()
        ) {
          lastFetchedRemoteTrackId = ps.trackId;
          const targetTrackId = ps.trackId;
          void tauriApi
            .getTrackById(targetTrackId)
            .then((track) => {
              const cur = get();
              if (!isRemoteControlActive(cur)) return;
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
            .catch(() => {});
        }
        return;
      }

      // Apply incoming volume changes directed at our own device
      if (ourId) {
        const selfDev = snapshot.devices.find((d) => d.deviceId === ourId);
        if (
          selfDev &&
          selfDev.volumeFromDeviceId &&
          selfDev.volumeFromDeviceId !== ourId &&
          (selfDev.volumeTimestampMs ?? 0) > lastRemoteVolumeTs
        ) {
          lastRemoteVolumeTs = selfDev.volumeTimestampMs ?? 0;
          const remoteVol = Math.max(0, Math.min(1, selfDev.volume));
          audioEngine.setVolume(remoteVol);
          set({ volume: remoteVol });
          persistCurrentSettings();
          if (prev.bootstrap?.platform === "android") {
            (
              window as unknown as {
                AndroidMedia?: { setSystemVolume?: (v: number) => void };
              }
            ).AndroidMedia?.setSystemVolume?.(remoteVol);
          }
        }
      }

      const ps = snapshot.playerState;
      if (!ps) return;

      const transferredToUs =
        Boolean(ourId) &&
        !wasActiveLocal &&
        snapshot.activeDeviceId === ourId;
      const remoteCommandForUs =
        Boolean(ourId) &&
        snapshot.activeDeviceId === ourId &&
        Boolean(ps.fromDeviceId) &&
        ps.fromDeviceId !== ourId &&
        ps.timestampMs > lastRemoteAppliedTs;

      if (transferredToUs || remoteCommandForUs) {
        lastRemoteAppliedTs = Math.max(lastRemoteAppliedTs, ps.timestampMs);
        suppressingYnisonReport = true;
        window.setTimeout(() => {
          suppressingYnisonReport = false;
        }, 900);

        if (
          ps.trackId &&
          (ps.trackId !== prev.currentTrack.id || !prev.hasPlayedTrack) &&
          isTauriRuntime()
        ) {
          void tauriApi
            .getTrackById(ps.trackId)
            .then((track) => {
              void get().playTrack(track, undefined, {
                autoplay: !ps.paused,
                startSec: computeEffectiveRemotePosSec(ps, track.durationMs / 1000),
              });
            })
            .catch(() => {});
        } else {
          const targetSec = computeEffectiveRemotePosSec(ps, prev.currentTrack.durationSec);
          if (Math.abs(targetSec - prev.positionSec) > 2.0) {
            audioEngine.seek(targetSec);
            set({ positionSec: targetSec });
          }
          if (ps.paused && prev.isPlaying) {
            audioEngine.pause();
          } else if (!ps.paused && !prev.isPlaying && prev.hasPlayedTrack) {
            void audioEngine.play().catch(() => {});
          }
        }
      }
    },

    refreshYnisonState: async () => {
      if (!isTauriRuntime()) return;
      try {
        const snap = await tauriApi.refreshDevices();
        get().setYnisonState(snap);
      } catch {
        // ignore
      }
    },

    reconcileYnisonSync: async () => {
      if (!isTauriRuntime()) return;
      const state = get();
      if (!state.account) return;
      if (isRemoteControlActive(state)) {
        try {
          const snap = await tauriApi.ynisonSyncNow();
          get().setYnisonState(snap);
        } catch {
          // ignore
        }
      } else if (
        state.ynisonState?.connectionState === "connected" &&
        state.hasPlayedTrack &&
        state.currentTrack.id !== "idle"
      ) {
        reportLocalStateToYnison(state);
      }
    },

    disconnectYnison: async () => {
      const ourId = get().bootstrap?.deviceId ?? null;
      pendingTargetSwitch = null;
      pendingQueuePush = null;
      pendingRepeatSync = null;
      lastRemoteProgressSig = null;
      set({ ynisonControlTargetId: ourId });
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
        const snap = await tauriApi.refreshDevices();
        get().setYnisonState(snap);
      } catch {
        // ignore
      }
    },

    selectYnisonDevice: async (deviceId) => {
      const state = get();
      const ourId = state.bootstrap?.deviceId;
      const wasRemote = isRemoteControlActive(state);
      const isNowLocal = Boolean(ourId && deviceId === ourId);
      const wasPlaying = state.isPlaying;
      const curPosMs = Math.round(state.positionSec * 1000);
      const allowLocal = isCastDeviceId(deviceId);
      const shouldPushQueue = Boolean(
        !isNowLocal &&
          deviceId !== state.ynisonControlTargetId &&
          state.hasPlayedTrack &&
          state.currentTrack.id !== "idle" &&
          (allowLocal || !state.currentTrack.id.startsWith("local:")),
      );
      const pushSlice = shouldPushQueue
        ? buildRemoteQueueSlice(
            state.queue,
            state.queueIndex,
            state.currentTrack.id,
            allowLocal,
          )
        : null;
      const pushEntity = shouldPushQueue ? buildLocalYnisonEntity(state) : null;

      pendingTargetSwitch = { deviceId, until: Date.now() + 3000 };
      if (shouldPushQueue && pushSlice && pushSlice.trackIds.length > 0) {
        pendingQueuePush = {
          deviceId,
          trackId: pushSlice.trackIds[pushSlice.currentIndex] ?? state.currentTrack.id,
          queueSig: pushSlice.trackIds.join(","),
          until: Date.now() + 4000,
        };
      } else {
        pendingQueuePush = null;
      }
      lastRemoteProgressSig = null;
      set({ ynisonControlTargetId: deviceId });

      if (!isNowLocal && wasPlaying) {
        audioEngine.pause();
      }

      if (isTauriRuntime()) {
        await tauriApi.ynisonSetActiveDevice(deviceId).catch(() => {});
      }

      if (isNowLocal && wasRemote) {
        pendingQueuePush = null;
        pendingRepeatSync = null;
        const ps = state.ynisonState?.playerState;
        if (ps?.trackId && isTauriRuntime()) {
          try {
            const track = await tauriApi.getTrackById(ps.trackId);
            const preservedQueue = state.queue.some((t) => t.id === track.id)
              ? state.queue
              : undefined;
            await get().playTrack(track, preservedQueue, {
              autoplay: !ps.paused,
              startSec: computeEffectiveRemotePosSec(ps, track.durationMs / 1000),
            });
          } catch {
            // ignore
          }
        }
      } else if (
        shouldPushQueue &&
        pushSlice &&
        pushSlice.trackIds.length > 0 &&
        pushEntity &&
        isTauriRuntime()
      ) {
        await tauriApi
          .ynisonRemoteControl({
            type: "play_queue",
            trackIds: pushSlice.trackIds,
            currentIndex: pushSlice.currentIndex,
            entityId: pushEntity.entityId,
            entityType: pushEntity.entityType,
            paused: !wasPlaying,
            progressMs: curPosMs,
            durationMs: Math.max(0, Math.round(state.currentTrack.durationSec * 1000)),
            repeatMode: toYnisonRepeatMode(state.repeat),
          })
          .catch(() => {});
      }
    },

    setRemoteDeviceVolume: (deviceId, volume) => {
      const clamped = Math.max(0, Math.min(1, volume));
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
        void tauriApi.ynisonSetVolume(deviceId, clamped).catch(() => {});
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
          : `https://github.com/ikuza47/Genesis/releases/tag/v${version}`;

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
          releaseUrl: `https://github.com/ikuza47/Genesis/releases/tag/v${currentVer}`,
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
      set({
        isBuffering: true,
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
          repeat: cur.repeat === "all" ? "off" : cur.repeat,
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
      if (!account) {
        ynisonStartupHandled = false;
        pendingTargetSwitch = null;
      }
      set({ account });
    },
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
          void get().downloadTrackOffline(curTrack);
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

    setOfflineTracks: (offlineTracks) =>
      set({
        offlineTracks,
        offlineIds: new Set(offlineTracks.map((t) => t.id)),
      }),

    downloadTrackOffline: async (track) => {
      if (!isTauriRuntime()) return;
      const state = get();
      if (state.downloadingIds.has(track.id) || state.offlineIds.has(track.id)) {
        return;
      }
      const nextDl = new Set(state.downloadingIds);
      nextDl.add(track.id);
      set({ downloadingIds: nextDl });
      try {
        await tauriApi.downloadTrackOffline(
          track,
          resolvePreferLossless(state.qualityMode, state.preferLossless),
        );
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
