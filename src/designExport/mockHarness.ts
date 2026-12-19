import type { AppRoute } from "../store/appStore";
import { useAppStore } from "../store/appStore";
import { useAddonStore } from "../addons/addonStore";
import {
  COVERS,
  createMockBootstrap,
  mockAccount,
  mockAddonCatalog,
  mockAddonHudInit,
  mockAddonListResponse,
  mockAlbumDetails,
  mockAlbums,
  mockArtistProfile,
  mockArtists,
  mockForYouFeed,
  mockLibraryIds,
  mockLocalLibrary,
  mockLyrics,
  mockPlaylists,
  mockSearchResult,
  mockStats,
  mockStatsSyncStatus,
  mockTracks,
  mockUpdateState,
  mockWaveBatch,
  mockYnisonDevices,
  mockYnisonSnapshot,
} from "./mockData";

export interface GenesisDesignApi {
  ready: boolean;
  setPlatform: (platform: "windows" | "android") => Promise<void>;
  setRoute: (route: AppRoute) => Promise<void>;
  openOverlay: (name: string) => Promise<void>;
  closeOverlays: () => Promise<void>;
  waitFrames: (count?: number) => Promise<void>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: Record<string, unknown>;
    __GENESIS_DESIGN__?: GenesisDesignApi;
  }
}

let currentPlatform: "windows" | "android" = "windows";
const eventListeners = new Map<string, Set<(event: unknown) => void>>();

function waitFrames(count = 4): Promise<void> {
  return new Promise((resolve) => {
    let left = count;
    const tick = () => {
      if (--left <= 0) {
        setTimeout(resolve, 60);
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });
}

function emitMockEvent(event: string, payload: unknown): void {
  const handlers = eventListeners.get(event);
  if (!handlers) return;
  for (const fn of handlers) {
    try {
      fn({ event, id: 0, payload });
    } catch {
      // ignore mock event errors
    }
  }
}

async function mockInvoke(cmd: string, args: Record<string, unknown> = {}): Promise<unknown> {
  switch (cmd) {
    // Core bootstrap & auth
    case "get_bootstrap_info":
      return createMockBootstrap(currentPlatform);
    case "get_account_status":
      return mockAccount;
    case "auth_open_oauth_window":
    case "auth_logout":
    case "auth_login_with_token":
      return mockAccount;
    case "auth_start_device_flow":
      return {
        device_code: "mock-device-code",
        user_code: "GEN-742",
        verification_url: "https://oauth.yandex.ru/device",
        interval: 5,
        expires_in: 300,
      };
    case "auth_poll_device_flow":
      return { status: "pending" };

    // Wave & For You
    case "get_wave_tracks":
      return mockWaveBatch;
    case "get_for_you_feed":
      return mockForYouFeed;
    case "get_in_style_albums":
      return mockAlbums;
    case "send_wave_feedback":
    case "update_wave_settings":
      return null;

    // Catalog
    case "get_album_details": {
      const id = Number(args.albumId);
      const summary = mockAlbums.find((a) => a.id === id) ?? mockAlbums[0];
      return { ...mockAlbumDetails, ...summary, tracks: mockAlbumDetails.tracks };
    }
    case "get_artist_profile":
      return mockArtistProfile;
    case "get_artist_tracks":
      return {
        tracks: mockTracks,
        total: mockTracks.length,
        page: 0,
        pageSize: 20,
      };
    case "get_artist_albums":
      return args.kind === "singles" ? mockArtistProfile.singles : mockArtistProfile.albums;
    case "get_similar_artists":
      return mockArtists;
    case "search_catalog":
      return mockSearchResult;
    case "get_track_by_id": {
      const id = String(args.trackId ?? "");
      return mockTracks.find((t) => t.id === id) ?? mockTracks[0];
    }
    case "get_track_lyrics":
      return mockLyrics;

    // Library
    case "get_liked_tracks":
      return mockTracks.slice(0, 9);
    case "get_disliked_tracks":
      return mockTracks.slice(9, 11);
    case "get_user_playlists":
      return mockPlaylists.slice(0, 4);
    case "get_liked_playlists":
      return mockPlaylists.slice(3, 6);
    case "get_liked_albums":
      return mockAlbums.slice(0, 5);
    case "get_offline_tracks":
      return mockTracks.slice(0, 6);
    case "get_library_ids":
      return mockLibraryIds;
    case "get_playlist_tracks":
      return mockTracks.slice(0, 8);
    case "get_playlist_by_owner_kind":
      return mockPlaylists[0];
    case "get_local_library":
    case "remove_local_folder":
      return mockLocalLibrary;
    case "scan_local_folder":
      return mockLocalLibrary[1];
    case "toggle_track_like":
    case "set_track_dislike":
    case "dislike_track":
    case "set_album_presave":
    case "set_artist_reaction":
      return true;

    // Ynison / Devices
    case "get_ynison_devices":
      return mockYnisonDevices;
    case "get_ynison_state":
    case "refresh_devices":
    case "ynison_sync_now":
    case "ynison_reconnect":
      return mockYnisonSnapshot;

    // Stats & Sync
    case "get_listening_stats":
      return mockStats;
    case "get_top_played_tracks":
      return mockTracks.slice(0, 8);
    case "get_stats_sync_status":
      return mockStatsSyncStatus;
    case "get_sync_preferences":
      return { syncStats: true, syncLyrics: true, syncPins: true };
    case "load_lyrics_overrides_sync":
      return { entries: {} };
    case "load_pinned_items_sync":
      return { items: [], updatedAtMs: Date.now() };

    // System / Settings / Updates
    case "load_app_settings":
      return null;
    case "get_autostart_status":
      return { enabled: true, minimized: false };
    case "get_priority_status":
      return {
        enabled: true,
        bootFlagsEnabled: false,
        restartRequired: false,
        supported: true,
      };
    case "list_monitors":
      return [{ name: "DISPLAY1 (1920×1080)", isPrimary: true }];
    case "get_update_state":
    case "check_for_updates":
      return mockUpdateState;
    case "get_release_notes":
      return mockUpdateState.currentReleaseNotes;
    case "get_fck_censor_track_ids":
      return [];
    case "refresh_fck_censor_list":
      return 0;

    // Addons
    case "addon_list":
      return mockAddonListResponse;
    case "addon_fetch_catalog":
      return mockAddonCatalog;
    case "addon_check_updates":
      return [];
    case "addon_hud_get_init":
      return mockAddonHudInit;
    case "addon_storage_get":
      return null;

    // Tauri window / event plugin internals
    case "plugin:event|listen": {
      const ev = String(args.event ?? "");
      const handlerId = Number(args.handler ?? 0);
      const set = eventListeners.get(ev) ?? new Set();
      const cb = (e: unknown) => {
        const fn = (window as unknown as Record<string, ((ev: unknown) => void) | undefined>)[
          `_${handlerId}`
        ];
        if (typeof fn === "function") fn(e);
      };
      set.add(cb);
      eventListeners.set(ev, set);
      return handlerId;
    }
    case "plugin:event|unlisten":
      return null;
    case "plugin:window|is_maximized":
      return false;
    case "plugin:window|is_fullscreen":
      return false;
    case "plugin:window|is_minimized":
      return false;
    case "plugin:window|is_focused":
      return true;
    case "plugin:window|title":
      return "Yandex Music Genesis";
    case "plugin:window|scale_factor":
      return 1;
    case "plugin:window|inner_size":
      return currentPlatform === "android"
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 };

    default:
      return null;
  }
}

function installTauriMocks(): void {
  const callbacks = new Map<number, (data: unknown) => void>();
  let nextId = 1;

  (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: () => {},
  };

  window.__TAURI_INTERNALS__ = {
    invoke: mockInvoke,
    transformCallback: (cb: (data: unknown) => void, once = false) => {
      const id = nextId++;
      const wrapped = (data: unknown) => {
        if (once) callbacks.delete(id);
        cb(data);
      };
      callbacks.set(id, wrapped);
      (window as unknown as Record<string, unknown>)[`_${id}`] = wrapped;
      return id;
    },
    unregisterCallback: (id: number) => {
      callbacks.delete(id);
      delete (window as unknown as Record<string, unknown>)[`_${id}`];
    },
    convertFileSrc: (filePath: string) => filePath,
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main", windowLabel: "main" },
      windows: [{ label: "main" }],
      webviews: [{ label: "main", windowLabel: "main" }],
    },
  };
}

function hydrateMockStores(platform: "windows" | "android"): void {
  const bootstrap = createMockBootstrap(platform);
  const currentTrack = mockTracks[0];

  useAppStore.setState({
    bootstrap,
    account: mockAccount,
    route: { view: "wave" },
    currentTrack: {
      id: currentTrack.id,
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      durationSec: Math.round(currentTrack.durationMs / 1000),
      qualityLabel: "FLAC",
    },
    currentCoverUrl: currentTrack.coverUrl,
    currentAlbumId: currentTrack.albumId,
    isPlaying: true,
    hasPlayedTrack: true,
    positionSec: 64,
    volume: 0.72,
    queue: mockTracks,
    queueIndex: 0,
    playHistory: mockTracks.slice(1, 6),
    likedTracks: mockTracks.slice(0, 9),
    likedIds: new Set(mockTracks.slice(0, 9).map((t) => t.id)),
    dislikedIds: new Set(mockLibraryIds.dislikedTrackIds),
    playlists: mockPlaylists.slice(0, 4),
    likedPlaylists: mockPlaylists.slice(3, 6),
    likedAlbums: mockAlbums.slice(0, 5),
    offlineTracks: mockTracks.slice(0, 6),
    offlineIds: new Set(mockTracks.slice(0, 6).map((t) => t.id)),
    forYouFeed: mockForYouFeed,
    searchQuery: "Ночной",
    searchResult: mockSearchResult,
    searchLoading: false,
    ynisonState: mockYnisonSnapshot,
    activeCoverRgb: "110, 168, 254",
    activeSecondaryRgb: "62, 92, 186",
    updateState: mockUpdateState,
    waveActive: true,
    nowPlayingOpen: false,
    nowPlayingSideMode: "none",
    drawer: "closed",
    authModalOpen: false,
    waveSettingsOpen: false,
    eqPopoverOpen: false,
    devicesPopoverOpen: false,
    contextMenu: null,
    whatsNewModal: null,
  });

  const addonStore = useAddonStore.getState();
  addonStore.setListData(mockAddonListResponse);
  addonStore.setCatalog(mockAddonCatalog);
  addonStore.registerPage({
    addonId: "genesis-visualizer-pro",
    id: "dashboard",
    title: "Визуализатор Pro",
    icon: "sparkles",
    file: "page.html",
  });
}

async function closeOverlays(): Promise<void> {
  useAppStore.setState({
    nowPlayingOpen: false,
    nowPlayingSideMode: "none",
    drawer: "closed",
    authModalOpen: false,
    waveSettingsOpen: false,
    eqPopoverOpen: false,
    devicesPopoverOpen: false,
    contextMenu: null,
    whatsNewModal: null,
  });
  await waitFrames(4);
}

async function openOverlay(name: string): Promise<void> {
  await closeOverlays();
  const s = useAppStore.getState();

  switch (name) {
    case "now-playing":
      useAppStore.setState({ nowPlayingOpen: true, nowPlayingSideMode: "none" });
      break;
    case "now-playing-lyrics":
      useAppStore.setState({ nowPlayingOpen: true, nowPlayingSideMode: "lyrics" });
      break;
    case "now-playing-queue":
      useAppStore.setState({ nowPlayingOpen: true, nowPlayingSideMode: "queue" });
      break;
    case "drawer-queue":
      useAppStore.setState({ drawer: "queue" });
      break;
    case "drawer-lyrics":
      useAppStore.setState({ drawer: "lyrics" });
      break;
    case "devices":
      useAppStore.setState({ devicesPopoverOpen: true });
      break;
    case "equalizer":
      useAppStore.setState({ eqPopoverOpen: true });
      break;
    case "wave-settings":
      useAppStore.setState({ waveSettingsOpen: true });
      break;
    case "auth":
      useAppStore.setState({ authModalOpen: true });
      break;
    case "whats-new":
      s.openWhatsNew("available");
      break;
    case "track-context-menu":
      useAppStore.setState({
        route: { view: "likes" },
        contextMenu: {
          track: mockTracks[0],
          x: currentPlatform === "android" ? 48 : 540,
          y: currentPlatform === "android" ? 220 : 260,
          contextTracks: mockTracks.slice(0, 8),
        },
      });
      break;
    case "stats-sync": {
      useAppStore.setState({ route: { view: "stats" } });
      await waitFrames(6);
      const syncBtn = Array.from(document.querySelectorAll("button")).find((btn) =>
        /синхрон/i.test(btn.textContent ?? ""),
      );
      if (syncBtn) syncBtn.click();
      break;
    }
    default:
      break;
  }

  await waitFrames(6);
}

export async function initDesignExportHarness(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const platformParam = params.get("platform") === "android" ? "android" : "windows";
  currentPlatform = platformParam;

  installTauriMocks();
  hydrateMockStores(platformParam);

  // Trigger mock hotkey HUD payload when viewing ?window=hotkey-hud
  if (params.get("window") === "hotkey-hud") {
    setTimeout(() => {
      emitMockEvent("hotkey-hud-show", {
        title: "Громкость 72%",
        subtitle: "Огни ночной трассы · КИНОПЛЁНКА",
        icon: "volume",
        progress: 0.72,
        coverUrl: COVERS.midnight,
        layout: "center_horizontal",
        edge: "right",
      });
    }, 120);
  }

  window.__GENESIS_DESIGN__ = {
    ready: true,
    setPlatform: async (platform: "windows" | "android") => {
      currentPlatform = platform;
      useAppStore.setState({
        bootstrap: createMockBootstrap(platform),
      });
      window.dispatchEvent(new Event("resize"));
      await waitFrames(8);
    },
    setRoute: async (route: AppRoute) => {
      await closeOverlays();
      useAppStore.setState({ route });
      await waitFrames(8);
    },
    openOverlay,
    closeOverlays,
    waitFrames,
  };
}
