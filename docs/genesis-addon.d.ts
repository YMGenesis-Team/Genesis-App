// TypeScript definitions for YandexMusicGenesis Addon SDK (API v1)
// Place `/// <reference path="./genesis-addon.d.ts" />` at the top of your file
// or include it in tsconfig.json for full IDE & AI autocompletion.

export type AddonPermission =
  // Safe
  | "player.read"
  | "queue.read"
  | "library.read"
  | "catalog.read"
  | "lyrics.read"
  | "stats.read"
  | "account.read"
  | "storage"
  | "ui.toast"
  | "ui.settings"
  // Standard
  | "player.control"
  | "queue.write"
  | "wave.control"
  | "ui.slots"
  | "audio.visualizer"
  | "eq.control"
  | "clipboard.write"
  // Elevated
  | "library.write"
  | "ui.css"
  | "network"
  | "devices.control"
  | "lyrics.write"
  | "system.openUrl"
  | "server.local"
  | "hud.window"
  // Dangerous
  | "library.delete"
  | "stats.clear"
  | "network.any"
  | "offline.manage";

export type AddonIconName =
  | "puzzle"
  | "music"
  | "heart"
  | "star"
  | "sparkles"
  | "sparkle"
  | "search"
  | "settings"
  | "info"
  | "globe"
  | "link"
  | "copy"
  | "download"
  | "upload"
  | "play"
  | "pause"
  | "queue"
  | "playlist"
  | "lyrics"
  | "waveform"
  | "sliders"
  | "radio"
  | "compass"
  | "clock"
  | "chart"
  | "terminal"
  | "code"
  | "bolt"
  | "lightning"
  | "bell"
  | "eye"
  | "filter"
  | "folder"
  | "image"
  | "palette"
  | "share"
  | "trash"
  | "edit"
  | "plus"
  | "check"
  | "x"
  | "external";

export interface AddonArtistRef {
  id: string;
  name: string;
  coverUrl: string | null;
}

export interface AddonTrackItem {
  id: string;
  albumId: number | null;
  title: string;
  artist: string;
  artists?: AddonArtistRef[];
  album: string;
  durationMs: number;
  coverUrl: string | null;
  available: boolean;
  explicit?: boolean;
  accentColor: string | null;
}

export interface AddonTrackSummary {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  qualityLabel: string;
}

export interface AddonPlaylistItem {
  ownerUid: number;
  kind: number;
  title: string;
  trackCount: number;
  coverUrl: string | null;
  visibility?: string;
}

export type AddonRepeatMode = "off" | "all" | "one";

export interface AddonPlayerState {
  hasTrack: boolean;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  repeatMode: AddonRepeatMode;
  shuffle: boolean;
  coverUrl: string | null;
  track: AddonTrackItem | null;
  summary: AddonTrackSummary;
}

export interface AddonAccountInfo {
  authenticated: boolean;
  uid: number | null;
  login: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  hasPlus: boolean;
}

export interface AddonAudioEnergy {
  bass: number;
  mid: number;
  treble: number;
  level: number;
}

export interface AddonAudioFrameEvent {
  bins: number[];
  energy: AddonAudioEnergy;
}

export interface AddonUiActionEvent {
  kind: "playerBar" | "contextMenu";
  id: string;
  track?: AddonTrackItem;
}

export interface AddonMessageEvent<T = unknown> {
  from: "background" | "view";
  viewId: string | null;
  source: string;
  payload: T;
}

export interface AddonServerRequestEvent {
  serverId: string;
  requestId: string;
  method: string;
  path: string;
  query: string;
  headers: Record<string, string>;
  body: string;
}

export interface AddonEventMap {
  "track:change": {
    track: AddonTrackItem | null;
    summary: AddonTrackSummary;
    coverUrl: string | null;
  };
  "playback:state": {
    isPlaying: boolean;
    positionSec: number;
    durationSec: number;
    volume: number;
    repeatMode: AddonRepeatMode;
    shuffle: boolean;
  };
  "queue:change": {
    queue: AddonTrackItem[];
    index: number;
  };
  "theme:change": Record<string, string>;
  "settings:change": Record<string, unknown>;
  "settings:action": { key: string };
  "track:end": { track: AddonTrackItem; playedSec: number; durationSec: number; completed: boolean };
  "track:scrobble": { track: AddonTrackItem; playedSec: number; durationSec: number };
  "library:like": { trackId: string; liked: boolean };
  "lyrics:change": { trackId: string; hasLyrics: boolean; synced: boolean; source: string | null };
  "lyrics:request": { requestId: string; providerId: string; track: { id: string; title: string; artist: string; album: string; durationSec: number } };
  "route:change": { view: string; params: Record<string, unknown> };
  "eq:change": { enabled: boolean; bands: number[] };
  "hotkey:trigger": { id: string };
  "ws:open": { wsId: string };
  "ws:message": { wsId: string; data: string; isBase64?: boolean };
  "ws:close": { wsId: string; code?: number | null; reason?: string };
  "ws:error": { wsId: string; error: string };
  "ui:action": AddonUiActionEvent;
  "audio:frame": AddonAudioFrameEvent;
  "server:request": AddonServerRequestEvent;
  message: AddonMessageEvent;
}

export interface AddonNetFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  responseType?: "text" | "json" | "base64";
}

export interface AddonNetFetchResponse<T = unknown> {
  status: number;
  statusText: string;
  ok: boolean;
  url: string;
  headers: Record<string, string>;
  body: string;
  isBase64: boolean;
  data?: T;
}

export type AddonNavigationRoute =
  | { view: "wave" | "foryou" | "collection" | "likes" | "playlists" | "stats" }
  | { view: "search"; query?: string }
  | { view: "album"; albumId: number }
  | { view: "artist"; artistId: string }
  | { view: "addon"; addonId?: string; pageId: string };

export interface AddonServerInfo {
  serverId: string;
  host: string;
  port: number;
  url: string;
}

export type AddonHudPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"
  | "center";

export interface GenesisAddonApi {
  readonly meta: {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly mode: "background" | "view" | "hud";
    readonly viewId: string | null;
    readonly data: unknown;
  };

  on<K extends keyof AddonEventMap>(
    event: K,
    handler: (payload: AddonEventMap[K]) => void,
  ): () => void;
  off<K extends keyof AddonEventMap>(
    event: K,
    handler: (payload: AddonEventMap[K]) => void,
  ): void;
  once<K extends keyof AddonEventMap>(
    event: K,
    handler: (payload: AddonEventMap[K]) => void,
  ): () => void;

  readonly player: {
    getState(): Promise<AddonPlayerState>;
    play(): Promise<boolean>;
    pause(): Promise<boolean>;
    togglePlay(): Promise<boolean>;
    next(): Promise<boolean>;
    prev(): Promise<boolean>;
    seek(sec: number): Promise<boolean>;
    setVolume(volume: number): Promise<boolean>;
    setRepeat(mode: AddonRepeatMode): Promise<AddonRepeatMode>;
    setShuffle(enabled: boolean): Promise<boolean>;
  };

  readonly queue: {
    get(): Promise<{
      queue: AddonTrackItem[];
      index: number;
      history: AddonTrackItem[];
    }>;
    playTrack(track: AddonTrackItem, queue?: AddonTrackItem[]): Promise<boolean>;
    playNext(track: AddonTrackItem): Promise<boolean>;
    addToEnd(track: AddonTrackItem): Promise<boolean>;
  };

  readonly wave: {
    getSettings(): Promise<{
      active: boolean;
      stationId: string;
      settings: Record<string, unknown>;
    }>;
    start(stationId?: string, label?: string): Promise<boolean>;
    updateSettings(settings: Record<string, unknown>): Promise<boolean>;
  };

  readonly library: {
    getLikedIds(): Promise<string[]>;
    getDislikedIds(): Promise<string[]>;
    getLikedTracks(): Promise<AddonTrackItem[]>;
    getPlaylists(): Promise<AddonPlaylistItem[]>;
    getPlaylistTracks(ownerUid: number, kind: number): Promise<AddonTrackItem[]>;
    toggleLike(trackId: string, liked?: boolean): Promise<boolean>;
    setDislike(trackId: string, disliked: boolean): Promise<boolean>;
    createPlaylist(
      title: string,
      visibility?: "private" | "public",
    ): Promise<AddonPlaylistItem | null>;
    renamePlaylist(
      kind: number,
      title: string,
    ): Promise<AddonPlaylistItem | null>;
    deletePlaylist(kind: number): Promise<boolean>;
    addTrackToPlaylist(
      kind: number,
      trackId: string,
      albumId?: number | null,
    ): Promise<AddonPlaylistItem>;
    removeTrackFromPlaylist(
      kind: number,
      trackId: string,
      positionHint?: number,
    ): Promise<AddonPlaylistItem>;
  };

  readonly catalog: {
    search(query: string): Promise<unknown>;
    getTrack(trackId: string): Promise<AddonTrackItem>;
    getAlbum(albumId: number): Promise<unknown>;
    getArtist(artistId: string): Promise<unknown>;
    getForYou(): Promise<unknown>;
  };

  readonly lyrics: {
    get(
      params:
        | string
        | {
            trackId: string;
            title?: string;
            artist?: string;
            album?: string;
            durationSec?: number;
            preferWordSync?: boolean;
          },
    ): Promise<unknown>;
    getOverrides(): Promise<Record<string, unknown>>;
    saveOverrides(
      track: {
        id: string;
        title: string;
        artist: string;
        coverUrl?: string | null;
      },
      patch: {
        offsetSec?: number;
        syncMode?: "default" | "word" | "line";
      },
    ): Promise<boolean>;
  };

  readonly stats: {
    get(period?: "today" | "week" | "month" | "year" | "all"): Promise<unknown>;
    getTopTracks(
      period?: "week" | "month" | "year" | "all",
      limit?: number,
    ): Promise<unknown[]>;
    clear(): Promise<boolean>;
  };

  readonly account: {
    get(): Promise<AddonAccountInfo>;
  };

  readonly devices: {
    getState(): Promise<unknown>;
    setActive(deviceId: string): Promise<boolean>;
    remoteControl(command: Record<string, unknown>): Promise<boolean>;
  };

  readonly eq: {
    get(): Promise<{ enabled: boolean; bands: number[]; presets: string[] }>;
    setEnabled(enabled: boolean): Promise<boolean>;
    setBand(index: number, gainDb: number): Promise<boolean>;
    setPreset(gainsOrName: string | number[]): Promise<number[]>;
  };

  readonly offline: {
    getTracks(): Promise<AddonTrackItem[]>;
    download(track: AddonTrackItem): Promise<boolean>;
    remove(trackId: string): Promise<boolean>;
  };

  readonly storage: {
    get<T = unknown>(key: string, defaultValue?: T): Promise<T>;
    set(key: string, value: unknown): Promise<boolean>;
    remove(key: string): Promise<boolean>;
    getAll(): Promise<Record<string, unknown>>;
    clear(): Promise<boolean>;
  };

  readonly settings: {
    getAll(): Promise<Record<string, unknown>>;
    get<T = unknown>(key: string, defaultValue?: T): Promise<T>;
    set(key: string, value: unknown): Promise<boolean>;
  };

  readonly ui: {
    toast(
      message: string,
      kind?: "info" | "success" | "warning" | "error",
    ): Promise<string | null>;
    alert(title: string, message: string): Promise<void>;
    confirm(title: string, message: string): Promise<boolean>;
    openModal(opts: {
      title: string;
      file: string;
      width?: number;
      height?: number;
      data?: unknown;
    }): Promise<void>;
    closeModal(): Promise<boolean>;
    registerPage(opts: {
      id: string;
      title: string;
      icon?: AddonIconName | string;
      file: string;
    }): Promise<boolean>;
    unregisterPage(id: string): Promise<boolean>;
    registerPlayerBarButton(opts: {
      id: string;
      title: string;
      icon: AddonIconName | string;
      active?: boolean;
      badge?: string;
    }): Promise<boolean>;
    updatePlayerBarButton(
      id: string,
      patch: {
        title?: string;
        icon?: AddonIconName | string;
        active?: boolean;
        badge?: string;
      },
    ): Promise<boolean>;
    unregisterPlayerBarButton(id: string): Promise<boolean>;
    registerContextMenuItem(opts: {
      id: string;
      label: string;
      icon?: AddonIconName | string;
    }): Promise<boolean>;
    unregisterContextMenuItem(id: string): Promise<boolean>;
    registerNowPlayingWidget(opts: {
      id: string;
      title: string;
      icon?: AddonIconName | string;
      file: string;
      height?: number;
    }): Promise<boolean>;
    unregisterNowPlayingWidget(id: string): Promise<boolean>;
    navigate(route: AddonNavigationRoute): Promise<boolean>;
    getTheme(): Promise<Record<string, string>>;
  };

  readonly net: {
    fetch<T = unknown>(
      url: string,
      init?: AddonNetFetchOptions,
    ): Promise<AddonNetFetchResponse<T>>;
  };

  readonly clipboard: {
    writeText(text: string): Promise<boolean>;
  };

  readonly system: {
    openUrl(url: string): Promise<boolean>;
    getAppInfo(): Promise<{
      version: string;
      platform: string;
      language: string;
    }>;
  };

  readonly messaging: {
    send(payload: unknown): Promise<boolean>;
  };

  readonly audio: {
    subscribeVisualizer(): Promise<boolean>;
    unsubscribeVisualizer(): Promise<boolean>;
  };

  readonly server: {
    start(opts?: {
      id?: string;
      port?: number;
      staticDir?: string;
      enableRequestHandler?: boolean;
    }): Promise<AddonServerInfo>;
    stop(id?: string): Promise<boolean>;
    setState(id: string, path: string, data: unknown): Promise<boolean>;
    publish(id: string, event: string, data: unknown): Promise<boolean>;
    respond(
      id: string,
      requestId: string,
      response: {
        status?: number;
        headers?: Record<string, string>;
        body?: string;
      },
    ): Promise<boolean>;
  };

  readonly hud: {
    open(opts: {
      id: string;
      file: string;
      width?: number;
      height?: number;
      x?: number;
      y?: number;
      position?: AddonHudPosition;
      interactive?: boolean;
      alwaysOnTop?: boolean;
      skipTaskbar?: boolean;
      resizable?: boolean;
      autoHideMs?: number;
      data?: unknown;
    }): Promise<{ id: string; label: string }>;
    update(
      id: string,
      patch: {
        visible?: boolean;
        width?: number;
        height?: number;
        x?: number;
        y?: number;
        alwaysOnTop?: boolean;
        interactive?: boolean;
        autoHideMs?: number;
      },
    ): Promise<boolean>;
    close(id: string): Promise<boolean>;
    show(id: string, autoHideMs?: number): Promise<boolean>;
    hide(id: string): Promise<boolean>;
    startDragging(): Promise<boolean>;
  };
}

declare global {
  interface Window {
    readonly genesis: GenesisAddonApi;
  }
}
