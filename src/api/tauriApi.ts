import { invoke } from "@tauri-apps/api/core";
import type {
  AddonBootStartResponse,
  AddonBundle,
  AddonCatalogResponse,
  AddonCreateTemplateRequest,
  AddonHttpResponse,
  AddonHudInit,
  AddonHudOpenOptions,
  AddonHudUpdatePatch,
  AddonListResponse,
  AddonNetFetchRequest,
  AddonNetFetchResponse,
  AddonPackResult,
  AddonServerInfo,
  AddonServerStartOptions,
  AddonUpdateInfo,
  InstalledAddon,
} from "../addons/types";

export interface BootstrapInfo {
  version: string;
  platform: string;
  deviceId: string;
  clientHeader: string;
  cacheDir: string;
  themesDir: string;
  streamProxyPort: number;
  authenticated: boolean;
  windowHidden?: boolean;
}

export interface PreparedTrackStream {
  trackId: string;
  streamUrl: string;
  codec: string;
  bitrate: number;
  qualityBadge: string;
  fromCache: boolean;
}

export interface AccountStatus {
  account: {
    uid: number;
    login: string;
    displayName: string;
    fullName: string;
    avatarUrl?: string | null;
  };
  plus: {
    hasPlus: boolean;
  };
}

export interface ArtistRef {
  id: string;
  name: string;
  coverUrl: string | null;
}

export interface TrackItem {
  id: string;
  albumId: number | null;
  title: string;
  artist: string;
  artists?: ArtistRef[];
  album: string;
  durationMs: number;
  coverUrl: string | null;
  available: boolean;
  explicit?: boolean;
  accentColor: string | null;
}

export interface AlbumSummary {
  id: number;
  title: string;
  artist: string;
  artists: ArtistRef[];
  year: number | null;
  releaseDate?: string | null;
  releaseType: string | null;
  coverUrl: string | null;
  trackCount: number | null;
  recent?: boolean | null;
}

export interface AlbumDetails {
  id: number;
  title: string;
  artist: string;
  artists: ArtistRef[];
  year: number | null;
  releaseDate?: string | null;
  genre: string | null;
  description?: string | null;
  coverUrl: string | null;
  tracks: TrackItem[];
}

export interface UpcomingAlbum {
  id: number;
  title: string;
  releaseType: string | null;
  releaseDate?: string | null;
  millisecondsUntilRelease?: number | null;
  coverUrl: string | null;
  presaved?: boolean | null;
  artists: ArtistRef[];
}

export interface ArtistProfile {
  id: string;
  name: string;
  description?: string | null;
  coverUrl: string | null;
  likesCount: number | null;
  lastMonthListeners?: number | null;
  lastMonthListenersDelta?: number | null;
  covers?: string[];
  lastReleaseIds?: number[];
  lastReleases?: AlbumSummary[];
  upcomingAlbum?: UpcomingAlbum | null;
  tracksTotal: number | null;
  albumsTotal: number | null;
  popularTracks: TrackItem[];
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  similarArtists: ArtistRef[];
}

export interface ArtistTracksPage {
  tracks: TrackItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LyricWord {
  startSec: number;
  endSec: number;
  text: string;
}

export interface LyricLine {
  timeSec: number;
  endSec?: number | null;
  text: string;
  words: LyricWord[];
}

export interface TrackLyrics {
  trackId: string;
  hasSync: boolean;
  hasWordSync: boolean;
  lines: LyricLine[];
  plainText: string;
  writers: string[];
  source: string | null;
  providerId: string;
}

export type AudioQuality = "low" | "high" | "lossless";

export type TranslateProviderId = "yandex" | "google" | "bing";

export interface TranslatedLyricsDto {
  targetLang: string;
  detectedLang: string | null;
  sameLanguage: boolean;
  lines: string[];
  providerId: TranslateProviderId;
}

export interface YnisonDevice {
  deviceId: string;
  title: string;
  deviceType: string;
  rawDeviceType?: string;
  appName: string;
  isCurrent: boolean;
  isActive: boolean;
  canBePlayer: boolean;
  canBeRemoteController: boolean;
  volume: number;
  isOffline: boolean;
  volumeTimestampMs?: number;
  volumeFromDeviceId?: string | null;
}

export type YnisonConnectionState = "disconnected" | "connecting" | "connected";

export type YnisonRepeatMode = "NONE" | "ALL" | "ONE";

export interface YnisonPlayerState {
  trackId: string | null;
  durationMs: number;
  progressMs: number;
  paused: boolean;
  playbackSpeed: number;
  entityId: string;
  entityType: string;
  currentIndex: number;
  trackIds: string[];
  repeatMode?: YnisonRepeatMode;
  timestampMs: number;
  fromDeviceId: string | null;
  statusTimestampMs?: number;
  queueTimestampMs?: number;
  volumeTimestampMs?: number;
  statusDeviceId?: string | null;
  queueDeviceId?: string | null;
}

export interface YnisonSnapshot {
  connectionState: YnisonConnectionState;
  activeDeviceId: string | null;
  devices: YnisonDevice[];
  playerState: YnisonPlayerState | null;
  lastError: string | null;
  snapshotSeq?: number;
  selfDeviceId?: string;
  receivedAtMonotonicMs?: number;
}

export interface YnisonLocalStateUpdate {
  trackIds: string[];
  currentIndex: number;
  entityId: string;
  entityType: string;
  paused: boolean;
  progressMs: number;
  durationMs: number;
  volume: number;
  repeatMode?: YnisonRepeatMode;
  statusTimestampMs?: number;
  queueTimestampMs?: number;
  volumeTimestampMs?: number;
  isCurrentlyActive?: boolean;
}

export type YnisonRemoteCommand =
  | { type: "set_active_device"; deviceId: string }
  | {
      type: "set_playing_status";
      paused: boolean;
      progressMs: number;
      durationMs: number;
    }
  | {
      type: "play_queue";
      trackIds: string[];
      currentIndex: number;
      entityId: string;
      entityType: string;
      paused: boolean;
      progressMs: number;
      durationMs?: number;
      repeatMode?: YnisonRepeatMode;
    }
  | {
      type: "update_queue";
      trackIds: string[];
      currentIndex: number;
      entityId: string;
      entityType: string;
      repeatMode?: YnisonRepeatMode;
    }
  | { type: "set_repeat_mode"; repeatMode: YnisonRepeatMode }
  | { type: "set_volume"; deviceId: string; volume: number }
  | { type: "next" }
  | { type: "prev" };

export interface DiscoveredPeer {
  deviceId: string;
  deviceName: string;
  platform: string;
  address: string;
  lastSeenAt: number;
}

export interface SyncPeerRecord {
  peerDeviceId: string;
  peerName: string;
  peerPlatform: string;
  lastAddr: string;
  lastSyncAt: number;
  lastSentLocalId: number;
  lastReceivedRemoteId: number;
  totalSyncedIn: number;
  totalSyncedOut: number;
}

export interface StatsSyncStatus {
  deviceId: string;
  deviceName: string;
  platform: string;
  localAddr: string;
  localPort: number;
  accountLinked: boolean;
  lastSyncAt: number | null;
  discoveredPeers: DiscoveredPeer[];
  syncedPeers: SyncPeerRecord[];
}

export interface StatsSyncResult {
  peerDeviceId: string;
  peerName: string;
  address: string;
  importedCount: number;
  sentCount: number;
  syncedAt: number;
}

export interface LibraryIds {
  dislikedTrackIds: string[];
  likedArtistIds: string[];
  dislikedArtistIds: string[];
}

export interface PlaylistItem {
  uid: number;
  kind: number;
  title: string;
  description?: string | null;
  trackCount: number;
  likesCount?: number | null;
  coverUrl: string | null;
}

export interface WaveStation {
  id: string;
  name: string;
  category: string;
  subtitle: string;
  iconUrl: string | null;
  bgColor: string | null;
}

export interface ForYouFeed {
  personalPlaylists: PlaylistItem[];
  newReleases: AlbumSummary[];
  stations: WaveStation[];
  chartTracks: TrackItem[];
  editorialPlaylists: PlaylistItem[];
}

export interface WaveBatch {
  batchId: string | null;
  radioSessionId: string | null;
  stationId: string;
  tracks: TrackItem[];
}

export interface WaveSettingsInput {
  language: string | null;
  moodEnergy: string | null;
  diversity: string | null;
  activity: string | null;
}

export interface SearchResult {
  tracks: TrackItem[];
  albums: AlbumSummary[];
  artists: ArtistRef[];
  playlists: PlaylistItem[];
}

export interface DeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_url: string;
  interval: number;
  expires_in: number;
}

export type DevicePollUiResult =
  | { status: "pending" }
  | { status: "slow_down" }
  | { status: "expired" }
  | { status: "denied" }
  | { status: "authorized"; account: AccountStatus };

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const tauriApi = {
  getBootstrapInfo: () => invoke<BootstrapInfo>("get_bootstrap_info"),
  authOpenOAuthWindow: () => invoke<void>("auth_open_oauth_window"),
  authStartDeviceFlow: () =>
    invoke<DeviceCodeResponse>("auth_start_device_flow"),
  authPollDeviceFlow: (deviceCode: string) =>
    invoke<DevicePollUiResult>("auth_poll_device_flow", { deviceCode }),
  authLoginWithToken: (token: string) =>
    invoke<AccountStatus>("auth_login_with_token", { token }),
  authLogout: () => invoke<void>("auth_logout"),
  getAccountStatus: () => invoke<AccountStatus>("get_account_status"),
  getWaveTracks: (
    stationId?: string | null,
    lastTrackId?: string | null,
    opts?: {
      sessionId?: string | null;
      queueIds?: string[];
      settings?: WaveSettingsInput | null;
      createSession?: boolean;
    },
  ) =>
    invoke<WaveBatch>("get_wave_tracks", {
      stationId: stationId ?? null,
      lastTrackId: lastTrackId ?? null,
      sessionId: opts?.sessionId ?? null,
      queueIds: opts?.queueIds ?? null,
      settings: opts?.settings ?? null,
      createSession: opts?.createSession ?? false,
    }),
  updateWaveSettings: (settings: WaveSettingsInput) =>
    invoke<string>("update_wave_settings", { settings }),
  getLikedTracks: (limit?: number | null) =>
    invoke<TrackItem[]>("get_liked_tracks", { limit: limit ?? null }),
  getUserPlaylists: () => invoke<PlaylistItem[]>("get_user_playlists"),
  getPlaylistTracks: (uid: number, kind: number) =>
    invoke<TrackItem[]>("get_playlist_tracks", { uid, kind }),
  createPlaylist: (title: string, visibility: "private" | "public" = "private") =>
    invoke<PlaylistItem>("create_playlist", { title, visibility }),
  deletePlaylist: (kind: number) => invoke<void>("delete_playlist", { kind }),
  addTrackToPlaylist: (kind: number, trackId: string, albumId: number | null) =>
    invoke<PlaylistItem>("add_track_to_playlist", { kind, trackId, albumId }),
  removeTrackFromPlaylist: (
    kind: number,
    trackId: string,
    positionHint?: number,
  ) =>
    invoke<PlaylistItem>("remove_track_from_playlist", {
      kind,
      trackId,
      positionHint,
    }),
  renamePlaylist: (kind: number, title: string) =>
    invoke<PlaylistItem>("rename_playlist", { kind, title }),
  uploadPlaylistCover: (kind: number, imageBase64: string, mimeType?: string) =>
    invoke<PlaylistItem>("upload_playlist_cover", {
      kind,
      imageBase64,
      mimeType: mimeType ?? "image/jpeg",
    }),
  clearPlaylistCover: (kind: number) =>
    invoke<PlaylistItem>("clear_playlist_cover", { kind }),
  movePlaylistTrack: (kind: number, from: number, to: number) =>
    invoke<PlaylistItem>("move_playlist_track", { kind, from, to }),
  removePlaylistDuplicates: (kind: number) =>
    invoke<[PlaylistItem, number]>("remove_playlist_duplicates", { kind }),
  recordPlayStat: (params: {
    trackId: string;
    title: string;
    artist: string;
    album: string;
    coverUrl: string | null;
    playedSec: number;
    dayKey: string;
    hour: number;
  }) => invoke<void>("record_play_stat", params),
  getListeningStats: (
    period: StatsPeriod,
    options?: {
      sort?: StatsSortBy;
      todayStartUnix?: number;
      startUnix?: number;
      endUnix?: number;
    },
  ) =>
    invoke<ListeningStats>("get_listening_stats", {
      period,
      sort: options?.sort,
      todayStartUnix: options?.todayStartUnix,
      startUnix: options?.startUnix,
      endUnix: options?.endUnix,
    }),
  clearListeningStats: () => invoke<void>("clear_listening_stats"),
  uploadLocalTrackToPlaylist: (
    kind: number,
    filename: string,
    bytes: number[],
  ) =>
    invoke<string>("upload_local_track_to_playlist", {
      kind,
      filename,
      bytes,
    }),
  uploadLocalIdToPlaylist: (kind: number, localTrackId: string) =>
    invoke<string>("upload_local_id_to_playlist", { kind, localTrackId }),
  searchCatalog: (query: string) =>
    invoke<SearchResult>("search_catalog", { query }),
  getAlbumDetails: (albumId: number) =>
    invoke<AlbumDetails>("get_album_details", { albumId }),
  getArtistProfile: (artistId: string) =>
    invoke<ArtistProfile>("get_artist_profile", { artistId }),
  setAlbumPresave: (albumId: number, presaved: boolean) =>
    invoke<void>("set_album_presave", { albumId, presaved }),
  getForYouFeed: () => invoke<ForYouFeed>("get_for_you_feed"),
  getInStyleAlbums: (artistId: string) =>
    invoke<AlbumSummary[]>("get_in_style_albums", { artistId }),
  toggleTrackLike: (trackId: string, liked: boolean) =>
    invoke<void>("toggle_track_like", { trackId, liked }),
  dislikeTrack: (trackId: string) =>
    invoke<void>("dislike_track", { trackId }),
  setTrackDislike: (trackId: string, disliked: boolean) =>
    invoke<void>("set_track_dislike", { trackId, disliked }),
  getDislikedTracks: () => invoke<TrackItem[]>("get_disliked_tracks"),
  getLibraryIds: () => invoke<LibraryIds>("get_library_ids"),
  setArtistReaction: (
    artistId: string,
    reaction: "like" | "dislike",
    enabled: boolean,
  ) => invoke<void>("set_artist_reaction", { artistId, reaction, enabled }),
  getLikedPlaylists: () => invoke<PlaylistItem[]>("get_liked_playlists"),
  getLikedAlbums: () => invoke<AlbumSummary[]>("get_liked_albums"),
  getArtistTracks: (artistId: string, page: number, pageSize: number) =>
    invoke<ArtistTracksPage>("get_artist_tracks", { artistId, page, pageSize }),
  getArtistAlbums: (artistId: string) =>
    invoke<AlbumSummary[]>("get_artist_albums", { artistId }),
  getSimilarArtists: (artistId: string) =>
    invoke<ArtistRef[]>("get_similar_artists", { artistId }),
  getTrackLyrics: (params: {
    trackId: string;
    title?: string;
    artist?: string;
    album?: string;
    durationSec?: number;
    providers?: string[];
    preferWordSync?: boolean;
    forceRefresh?: boolean;
  }) => invoke<TrackLyrics>("get_track_lyrics", params),
  translateLyrics: (params: {
    trackId: string;
    lines: string[];
    targetLang: string;
    provider?: TranslateProviderId;
    forceRefresh?: boolean;
  }) => invoke<TranslatedLyricsDto>("translate_lyrics", params),
  geniusSearch: (params: { query: string; apiToken?: string | null }) =>
    invoke<GeniusSearchResult>("genius_search", params),
  geniusGetSong: (params: {
    songId: number;
    forceRefresh?: boolean;
    includeLyrics?: boolean;
    apiToken?: string | null;
  }) => invoke<GeniusSongDetails>("genius_get_song", params),
  geniusResolveTrack: (params: {
    title: string;
    artist: string;
    album?: string;
    forceRefresh?: boolean;
    includeLyrics?: boolean;
    apiToken?: string | null;
  }) => invoke<GeniusSongDetails>("genius_resolve_track", params),
  geniusGetArtist: (params: {
    artistId: number;
    forceRefresh?: boolean;
    apiToken?: string | null;
  }) => invoke<GeniusArtistDetails>("genius_get_artist", params),
  geniusResolveArtist: (params: {
    name: string;
    forceRefresh?: boolean;
    apiToken?: string | null;
  }) => invoke<GeniusArtistDetails>("genius_resolve_artist", params),
  geniusGetAlbum: (params: { albumId: number; forceRefresh?: boolean }) =>
    invoke<GeniusAlbumDetails>("genius_get_album", params),
  geniusResolveAlbum: (params: {
    title: string;
    artist: string;
    forceRefresh?: boolean;
    apiToken?: string | null;
  }) => invoke<GeniusAlbumDetails>("genius_resolve_album", params),
  genesisProAuthYandex: (relayUrl: string) =>
    invoke<{
      token: string;
      user: {
        id: string;
        yandexUid?: string | null;
        email?: string | null;
        displayName: string;
        isPro: boolean;
        proUntilMs: number;
      };
    }>("genesis_pro_auth_yandex", { relayUrl }),
  getOfflineTracks: () => invoke<TrackItem[]>("get_offline_tracks"),
  getOfflineTrackSizes: () =>
    invoke<Record<string, number>>("get_offline_track_sizes"),
  downloadTrackOffline: (track: TrackItem, quality: AudioQuality = "lossless") =>
    invoke<PreparedTrackStream>("download_track_offline", {
      track,
      quality,
      preferLossless: quality === "lossless",
    }),
  removeOfflineTrack: (trackId: string) =>
    invoke<void>("remove_offline_track", { trackId }),
  saveAppSettings: (settings: unknown) =>
    invoke<void>("save_app_settings", { settings }),
  loadAppSettings: () => invoke<unknown>("load_app_settings"),
  setWindowDecorations: (native: boolean) =>
    invoke<void>("set_window_decorations", { native }),
  setRememberWindowState: (enabled: boolean) =>
    invoke<void>("set_remember_window_state", { enabled }),
  setAppBackgroundState: (inBackground: boolean) =>
    invoke<void>("set_app_background_state", { inBackground }),
  scanLocalFolder: (folderPath: string) =>
    invoke<TrackItem[]>("scan_local_folder", { folderPath }),
  getLocalLibrary: () => invoke<[string[], TrackItem[]]>("get_local_library"),
  removeLocalFolder: (folderPath: string) =>
    invoke<[string[], TrackItem[]]>("remove_local_folder", { folderPath }),
  getYnisonDevices: () => invoke<YnisonDevice[]>("get_ynison_devices"),
  getYnisonState: () => invoke<YnisonSnapshot>("get_ynison_state"),
  refreshDevices: () => invoke<YnisonSnapshot>("refresh_devices"),
  ynisonSyncNow: () => invoke<YnisonSnapshot>("ynison_sync_now"),
  ynisonDisconnect: () => invoke<void>("ynison_disconnect"),
  ynisonReconnect: () => invoke<void>("ynison_reconnect"),
  ynisonSetActiveDevice: (deviceId: string) =>
    invoke<void>("ynison_set_active_device", { deviceId }),
  ynisonRemoteControl: (command: YnisonRemoteCommand) =>
    invoke<void>("ynison_remote_control", { command }),
  ynisonSetVolume: (deviceId: string, volume: number) =>
    invoke<void>("ynison_set_volume", { deviceId, volume }),
  ynisonReportLocalState: (update: YnisonLocalStateUpdate) =>
    invoke<void>("ynison_report_local_state", { update }),
  getStatsSyncStatus: () => invoke<StatsSyncStatus>("get_stats_sync_status"),
  syncStatsNow: () => invoke<StatsSyncResult[]>("sync_stats_now"),
  syncStatsWithAddress: (address: string) =>
    invoke<StatsSyncResult>("sync_stats_with_address", { address }),
  removeStatsSyncPeer: (peerDeviceId: string) =>
    invoke<void>("remove_stats_sync_peer", { peerDeviceId }),
  getSyncPreferences: () => invoke<SyncPreferences>("get_sync_preferences"),
  setSyncPreferences: (prefs: SyncPreferences) =>
    invoke<void>("set_sync_preferences", { prefs }),
  loadLyricsOverridesSync: () =>
    invoke<LyricsOverridesSyncDoc>("load_lyrics_overrides_sync"),
  saveLyricsOverridesSync: (doc: LyricsOverridesSyncDoc) =>
    invoke<void>("save_lyrics_overrides_sync", { doc }),
  loadPinnedItemsSync: () => invoke<PinsSyncDoc>("load_pinned_items_sync"),
  savePinnedItemsSync: (doc: PinsSyncDoc) =>
    invoke<void>("save_pinned_items_sync", { doc }),
  getUpdateState: () => invoke<UpdateState>("get_update_state"),
  checkForUpdates: (autoDownload?: boolean) =>
    invoke<UpdateState>("check_for_updates", { autoDownload }),
  installDownloadedUpdate: (relaunch = true) =>
    invoke<void>("install_downloaded_update", { relaunch }),
  setAutoUpdateEnabled: (enabled: boolean) =>
    invoke<UpdateState>("set_auto_update_enabled", { enabled }),
  setUpdateChannel: (channel: UpdateChannel) =>
    invoke<UpdateState>("set_update_channel", { channel }),
  getReleaseNotes: (version?: string | null, fromVersion?: string | null) =>
    invoke<string | null>("get_release_notes", {
      version: version ?? null,
      fromVersion: fromVersion ?? null,
    }),
  prepareTrackStream: (trackId: string, quality: AudioQuality = "lossless") =>
    invoke<PreparedTrackStream>("prepare_track_stream", {
      trackId,
      quality,
      preferLossless: quality === "lossless",
    }),
  pruneStreamCache: (keepTrackIds: string[]) =>
    invoke<void>("prune_stream_cache", { keepTrackIds }),
  pruneLyricsCache: (keepTrackIds: string[]) =>
    invoke<void>("prune_lyrics_cache", { keepTrackIds }),
  getTopPlayedTracks: (
    period: "week" | "month" | "year" | "all",
    limit?: number,
  ) => invoke<StatTopTrack[]>("get_top_played_tracks", { period, limit }),
  setFckCensorEnabled: (enabled: boolean) =>
    invoke<void>("set_fck_censor_enabled", { enabled }),
  getFckCensorTrackIds: () => invoke<string[]>("get_fck_censor_track_ids"),
  refreshFckCensorList: () => invoke<number>("refresh_fck_censor_list"),
  getTrackById: (trackId: string) =>
    invoke<TrackItem>("get_track_by_id", { trackId }),
  getTracksByIds: (trackIds: string[]) =>
    invoke<TrackItem[]>("get_tracks_by_ids", { trackIds }),
  getPlaylistByOwnerKind: (owner: string, kind: number) =>
    invoke<PlaylistItem>("get_playlist_by_owner_kind", { owner, kind }),
  reportPlayAudio: (params: {
    trackId: string;
    albumId: number | null;
    playedSeconds: number;
    totalSeconds: number;
    endPositionSeconds: number;
  }) => invoke<void>("report_play_audio", params),
  sendWaveFeedback: (params: {
    stationId?: string | null;
    sessionId?: string | null;
    kind: string;
    batchId: string | null;
    trackId: string | null;
    albumId?: number | null;
    totalPlayedSeconds: number | null;
  }) => invoke<void>("send_wave_feedback", params),
  hotkeyHudReady: () => invoke<HotkeyHudShowEvent | null>("hotkey_hud_ready"),
  showGlobalHotkeyHud: (payload: HotkeyHudPayload) =>
    invoke<boolean>("show_global_hotkey_hud", { payload }),
  hideGlobalHotkeyHud: () => invoke<void>("hide_global_hotkey_hud"),
  listMonitors: () => invoke<MonitorInfo[]>("list_monitors"),
  syncGlobalHotkeys: (bindings: GlobalHotkeyBinding[]) =>
    invoke<HotkeyError[]>("sync_global_hotkeys", { bindings }),
  setGlobalHotkeysSuspended: (suspended: boolean) =>
    invoke<void>("set_global_hotkeys_suspended", { suspended }),
  updateWindowsMediaState: (update: WindowsMediaUpdate) =>
    invoke<void>("update_windows_media_state", { update }),
  setTrayBehavior: (closeToTray: boolean) =>
    invoke<void>("set_tray_behavior", { closeToTray }),
  getAutostartStatus: () => invoke<AutostartStatus>("get_autostart_status"),
  setAutostartStatus: (enabled: boolean, minimized: boolean) =>
    invoke<AutostartStatus>("set_autostart_status", { enabled, minimized }),
  setAppLanguage: (language: string, labels: LocalizedSystemLabels) =>
    invoke<void>("set_app_language", { language, labels }),
  getPriorityStatus: () => invoke<PriorityStatus>("get_priority_status"),
  setHighPriorityBackground: (enabled: boolean) =>
    invoke<PriorityStatus>("set_high_priority_background", { enabled }),
  relaunchApp: () => invoke<void>("relaunch_app"),
  updateDiscordRpc: (update: DiscordRpcUpdate) =>
    invoke<void>("update_discord_rpc", { update }),
  addonList: () => invoke<AddonListResponse>("addon_list"),
  addonGetBundle: (id: string) => invoke<AddonBundle>("addon_get_bundle", { id }),
  addonSetGlobalEnabled: (enabled: boolean) =>
    invoke<void>("addon_set_global_enabled", { enabled }),
  addonMarkBootStart: () =>
    invoke<AddonBootStartResponse>("addon_mark_boot_start"),
  addonMarkBootHealthy: () => invoke<void>("addon_mark_boot_healthy"),
  addonSetDevMode: (enabled: boolean) =>
    invoke<void>("addon_set_dev_mode", { enabled }),
  addonPackGaddon: (id: string) =>
    invoke<AddonPackResult>("addon_pack_gaddon", { id }),
  addonCreateTemplate: (req: AddonCreateTemplateRequest) =>
    invoke<InstalledAddon>("addon_create_template", { req }),
  addonSetEnabled: (
    id: string,
    enabled: boolean,
    approvePermissions: boolean,
  ) =>
    invoke<void>("addon_set_enabled", {
      id,
      enabled,
      approvePermissions,
    }),
  addonInstallZip: (base64Data: string) =>
    invoke<InstalledAddon>("addon_install_zip", { base64Data }),
  addonInstallFromUrl: (
    url: string,
    expectedSha256?: string | null,
    registryUrl?: string | null,
  ) =>
    invoke<InstalledAddon>("addon_install_from_url", {
      url,
      expectedSha256: expectedSha256 ?? null,
      registryUrl: registryUrl ?? null,
    }),
  addonFetchCatalog: () =>
    invoke<AddonCatalogResponse>("addon_fetch_catalog"),
  addonAddRegistry: (url: string) =>
    invoke<string[]>("addon_add_registry", { url }),
  addonRemoveRegistry: (url: string) =>
    invoke<string[]>("addon_remove_registry", { url }),
  addonCheckUpdates: () => invoke<AddonUpdateInfo[]>("addon_check_updates"),
  addonUninstall: (id: string) => invoke<void>("addon_uninstall", { id }),
  addonOpenFolder: () => invoke<void>("addon_open_folder"),
  addonStorageGet: (id: string) =>
    invoke<string>("addon_storage_get", { id }),
  addonStorageSet: (id: string, dataJson: string) =>
    invoke<void>("addon_storage_set", { id, dataJson }),
  addonNetFetch: (id: string, req: AddonNetFetchRequest) =>
    invoke<AddonNetFetchResponse>("addon_net_fetch", { id, req }),
  addonWsConnect: (id: string, url: string) =>
    invoke<string>("addon_ws_connect", { id, url }),
  addonWsSend: (id: string, wsId: string, data: string) =>
    invoke<void>("addon_ws_send", { id, wsId, data }),
  addonWsClose: (id: string, wsId: string) =>
    invoke<void>("addon_ws_close", { id, wsId }),
  addonWsCloseAll: (id: string) =>
    invoke<void>("addon_ws_close_all", { id }),
  addonServerStart: (id: string, opts: AddonServerStartOptions) =>
    invoke<AddonServerInfo>("addon_server_start", { id, opts }),
  addonServerStop: (id: string, serverId: string) =>
    invoke<void>("addon_server_stop", { id, serverId }),
  addonServerStopAll: (id: string) =>
    invoke<void>("addon_server_stop_all", { id }),
  addonServerSetState: (
    id: string,
    serverId: string,
    path: string,
    valueJson: unknown,
  ) => invoke<void>("addon_server_set_state", { id, serverId, path, valueJson }),
  addonServerPublish: (
    id: string,
    serverId: string,
    event: string,
    dataJson: string,
  ) => invoke<void>("addon_server_publish", { id, serverId, event, dataJson }),
  addonServerRespond: (
    id: string,
    serverId: string,
    requestId: string,
    response: AddonHttpResponse,
  ) => invoke<void>("addon_server_respond", { id, serverId, requestId, response }),
  addonHudOpen: (id: string, opts: AddonHudOpenOptions) =>
    invoke<string>("addon_hud_open", { id, opts }),
  addonHudGetInit: (label: string) =>
    invoke<AddonHudInit | null>("addon_hud_get_init", { label }),
  addonHudUpdate: (id: string, hudId: string, patch: AddonHudUpdatePatch) =>
    invoke<void>("addon_hud_update", { id, hudId, patch }),
  addonHudClose: (id: string, hudId: string) =>
    invoke<void>("addon_hud_close", { id, hudId }),
  addonHudCloseAll: (id: string) =>
    invoke<void>("addon_hud_close_all", { id }),
  addonHudRelayToMain: (payload: unknown) =>
    invoke<void>("addon_hud_relay_to_main", { payload }),
  addonHudSendToHud: (label: string, payload: unknown) =>
    invoke<void>("addon_hud_send_to_hud", { label, payload }),
};

export type HotkeyDisplayMode = "app" | "global" | "none";

export type HotkeyHudLayout = "center_horizontal" | "edge_vertical";
export type HotkeyHudEdge = "left" | "right";

export type HotkeyHudKind =
  | "volume"
  | "track_next"
  | "track_prev"
  | "play"
  | "pause"
  | "stop"
  | "like"
  | "unlike"
  | "dislike"
  | "undislike";

export interface HotkeyHudPayload {
  kind: HotkeyHudKind;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  progress?: number | null;
  coverUrl?: string | null;
  accentRgb?: string | null;
  theme?: string | null;
  layout?: HotkeyHudLayout | null;
  edge?: HotkeyHudEdge | null;
  monitor?: string | null;
  forceShow?: boolean;
}

export interface MonitorInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scaleFactor: number;
  isPrimary: boolean;
}

export interface HotkeyHudShowEvent {
  seq: number;
  payload: HotkeyHudPayload;
}

export type GlobalHotkeyAction =
  | "volume_up"
  | "volume_down"
  | "volume_set"
  | "next_track"
  | "prev_track"
  | "stop"
  | "play_pause"
  | "like"
  | "dislike";

export interface GlobalHotkeyBinding {
  id: string;
  enabled: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  code: string;
  action: GlobalHotkeyAction;
  value?: number;
  displayMode?: HotkeyDisplayMode;
}

export interface HotkeyError {
  id: string;
  error: string;
}

export interface HotkeyTriggeredEvent {
  id: string;
  action: GlobalHotkeyAction;
  value?: number | null;
  displayMode?: HotkeyDisplayMode | null;
}

export interface WindowsMediaUpdate {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string | null;
  isPlaying: boolean;
  isLiked: boolean;
  isDisliked: boolean;
  positionSec: number;
  durationSec: number;
  showCoverPreview?: boolean;
}

export interface WindowsMediaActionEvent {
  action: string;
  seekSec?: number | null;
}

export interface AutostartStatus {
  enabled: boolean;
  minimized: boolean;
}

export interface LocalizedSystemLabels {
  trayPlayPause: string;
  trayNext: string;
  trayPrev: string;
  trayLike: string;
  trayShow: string;
  trayQuit: string;
  thumbDislike: string;
  thumbUndislike: string;
  thumbPrev: string;
  thumbPlay: string;
  thumbPause: string;
  thumbNext: string;
  thumbLike: string;
  thumbUnlike: string;
}

export interface PriorityStatus {
  enabled: boolean;
  bootFlagsEnabled: boolean;
  restartRequired: boolean;
  supported: boolean;
}

export interface DiscordRpcUpdate {
  enabled: boolean;
  clientId: string | null;
  showButton: boolean;
  trackId: string;
  albumId: number | null;
  title: string;
  artist: string;
  album: string;
  coverUrl: string | null;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  showCoverPreview?: boolean;
}

export interface StatTopTrack {
  trackId: string;
  title: string;
  artist: string;
  coverUrl: string | null;
  plays: number;
  seconds: number;
}

export interface StatTopArtist {
  artist: string;
  coverUrl: string | null;
  plays: number;
  seconds: number;
}

export type StatsPeriod = "today" | "week" | "month" | "year" | "all" | "custom";
export type StatsSortBy = "seconds" | "plays";

export interface StatTopAlbum {
  album: string;
  artist: string;
  coverUrl: string | null;
  plays: number;
  seconds: number;
}

export interface StatRecentPlay {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string | null;
  playedSec: number;
  playedAt: number;
}

export interface StatDayBucket {
  dayKey: string;
  seconds: number;
  plays: number;
}

export interface StatHourBucket {
  hour: number;
  seconds: number;
}

export interface ListeningStats {
  totalSeconds: number;
  previousSeconds: number | null;
  totalPlays: number;
  previousPlays: number | null;
  uniqueTracks: number;
  uniqueArtists: number;
  uniqueAlbums: number;
  streakDays: number;
  bestStreakDays: number;
  activeDays: number;
  earliestPlayedAt?: number | null;
  topTracks: StatTopTrack[];
  topArtists: StatTopArtist[];
  topAlbums: StatTopAlbum[];
  dailyActivity: StatDayBucket[];
  hourlyActivity: StatHourBucket[];
  heatmapActivity: StatDayBucket[];
  recentPlays: StatRecentPlay[];
}

export interface SyncPreferences {
  syncStats: boolean;
  syncLyrics: boolean;
  syncPins: boolean;
}

export interface SyncedLyricsEntry {
  value: unknown | null;
  updatedAtMs: number;
}

export interface LyricsOverridesSyncDoc {
  entries: Record<string, SyncedLyricsEntry>;
}

export interface PinsSyncDoc {
  items: unknown[];
  updatedAtMs: number;
}

export interface AppSyncDataUpdatedEvent {
  lyricsUpdated: boolean;
  pinsUpdated: boolean;
}

export type UpdateChannel = "stable" | "alpha";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "ready"
  | "up_to_date"
  | "error";

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  currentReleaseNotes?: string | null;
  latestVersion: string | null;
  releaseNotes: string | null;
  releaseUrl: string | null;
  downloadProgress: number;
  downloadedPath?: string | null;
  error: string | null;
  autoUpdateEnabled: boolean;
  channel: UpdateChannel;
  isDowngrade?: boolean;
}

export interface GeniusSearchHit {
  id: number;
  kind: "song" | "artist" | "album" | string;
  title: string;
  subtitle: string;
  imageUrl?: string | null;
  url: string;
  path: string;
  pageviews?: number | null;
  verified: boolean;
}

export interface GeniusSearchResult {
  songs: GeniusSearchHit[];
  artists: GeniusSearchHit[];
  albums: GeniusSearchHit[];
}

export interface GeniusAuthor {
  name: string;
  iq?: number | null;
  isVerifiedArtist: boolean;
  avatarUrl?: string | null;
}

export interface GeniusReferent {
  id: number;
  fragment: string;
  url: string;
  classification: string;
  verified: boolean;
  votesTotal: number;
  body: string;
  authors: GeniusAuthor[];
}

export interface GeniusCreditGroup {
  label: string;
  artists: string[];
}

export interface GeniusRelatedSong {
  id: number;
  title: string;
  artist: string;
  coverUrl?: string | null;
  url: string;
}

export interface GeniusRelationship {
  relType: string;
  songs: GeniusRelatedSong[];
}

export interface GeniusMediaLink {
  provider: string;
  url: string;
}

export interface GeniusSongDetails {
  id: number;
  title: string;
  fullTitle: string;
  artist: string;
  artistId?: number | null;
  url: string;
  path: string;
  coverUrl?: string | null;
  headerImageUrl?: string | null;
  releaseDate?: string | null;
  recordingLocation?: string | null;
  description: string;
  lyricsState: string;
  pageviews?: number | null;
  pyongsCount?: number | null;
  hot: boolean;
  verifiedAnnotationsCount: number;
  contributorsCount: number;
  producers: string[];
  writers: string[];
  featuredArtists: string[];
  customPerformances: GeniusCreditGroup[];
  relationships: GeniusRelationship[];
  media: GeniusMediaLink[];
  albumId?: number | null;
  albumName?: string | null;
  albumUrl?: string | null;
  albumCoverUrl?: string | null;
  lyrics?: string | null;
  lyricsError?: string | null;
  referents: GeniusReferent[];
}

export interface GeniusArtistSong {
  id: number;
  title: string;
  fullTitle: string;
  coverUrl?: string | null;
  url: string;
  pageviews?: number | null;
  releaseDate?: string | null;
}

export interface GeniusArtistDetails {
  id: number;
  name: string;
  alternateNames: string[];
  description: string;
  imageUrl?: string | null;
  headerImageUrl?: string | null;
  url: string;
  iq?: number | null;
  followersCount?: number | null;
  isVerified: boolean;
  isMemeVerified: boolean;
  instagramName?: string | null;
  twitterName?: string | null;
  facebookName?: string | null;
  topSongs: GeniusArtistSong[];
}

export interface GeniusAlbumTrack {
  number?: number | null;
  id: number;
  title: string;
  artist: string;
  url: string;
  pageviews?: number | null;
  lyricsState: string;
}

export interface GeniusAlbumDetails {
  id: number;
  name: string;
  fullTitle: string;
  artist: string;
  artistId?: number | null;
  releaseDate?: string | null;
  coverUrl?: string | null;
  url: string;
  description: string;
  songPageviews?: number | null;
  tracks: GeniusAlbumTrack[];
}
