import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  isTauriRuntime,
  tauriApi,
  type TrackItem,
  type TrackLyrics,
  type YnisonRemoteCommand,
} from "../api/tauriApi";
import { audioEngine, EQ_PRESETS } from "../audio/audioEngine";
import i18n from "../i18n";
import { useAppStore, type RepeatMode } from "../store/appStore";
import { useAddonStore } from "./addonStore";
import { isNewerAddonVersion } from "./addonVersion";
import { sanitizeAddonCss } from "./cssSanitizer";
import { AddonRateLimiter, type RateLimitCheckResult } from "./rateLimiter";
import { buildSandboxedSrcdoc } from "./sdkBootstrap";
import type {
  AddonBundle,
  AddonEntityKind,
  AddonNetFetchRequest,
  AddonPermission,
  InstalledAddon,
} from "./types";

const RESERVED_SHORTCUTS = new Set([
  "ctrl+shift+alt+a",
  "f12",
  "f5",
  "ctrl+r",
  "ctrl+u",
  "ctrl+p",
  "ctrl+s",
  "ctrl+shift+i",
  "ctrl+shift+j",
  "ctrl+shift+c",
  "ctrl+shift+r",
]);

function normalizeShortcut(raw: string): string {
  const parts = raw
    .toLowerCase()
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  let ctrl = false;
  let alt = false;
  let shift = false;
  let key = "";
  for (const p of parts) {
    if (p === "ctrl" || p === "control" || p === "cmd" || p === "meta" || p === "mod") {
      ctrl = true;
    } else if (p === "alt" || p === "option") {
      alt = true;
    } else if (p === "shift") {
      shift = true;
    } else {
      key = p;
    }
  }
  const mods: string[] = [];
  if (ctrl) mods.push("ctrl");
  if (alt) mods.push("alt");
  if (shift) mods.push("shift");
  if (key) mods.push(key);
  return mods.join("+");
}

interface PendingLyricsRequest {
  addonId: string;
  timer: number;
  resolve: (res: TrackLyrics | null) => void;
}

interface ViewRegistration {
  viewId: string;
  iframe: HTMLIFrameElement;
  token: string;
  visualizerSubscribed: boolean;
}

interface HudRegistration {
  hudId: string;
  label: string;
  token: string;
  visualizerSubscribed: boolean;
}

interface RunningAddon {
  id: string;
  bundle: AddonBundle;
  token: string;
  iframe: HTMLIFrameElement;
  styleEl: HTMLStyleElement | null;
  dynamicStyleEl: HTMLStyleElement | null;
  storageData: Record<string, unknown>;
  views: Map<string, ViewRegistration>;
  hudViews: Map<string, HudRegistration>;
  visualizerSubscribed: boolean;
  bgReady: boolean;
}

interface DeepLinkPayload {
  url: string;
  path: string;
  params: Record<string, string>;
}

interface PendingDeepLinkEntry {
  payload: DeepLinkPayload;
  queuedAt: number;
}

const MAX_PENDING_DEEP_LINKS_PER_ADDON = 16;
const PENDING_DEEP_LINK_TTL_MS = 60_000;

const THEME_CSS_VAR_KEYS = [
  "--bg",
  "--surface",
  "--surface-2",
  "--hover",
  "--active",
  "--border",
  "--border-strong",
  "--fg",
  "--muted",
  "--subtle",
  "--accent",
  "--accent-rgb",
  "--accent-fg",
  "--cover-rgb",
  "--cover-rgb-2",
  "--hifi",
  "--danger",
];

function generateSessionToken(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function getThemeVars(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const cs = getComputedStyle(document.documentElement);
  const out: Record<string, string> = {};
  for (const key of THEME_CSS_VAR_KEYS) {
    const val = cs.getPropertyValue(key).trim();
    if (val) out[key] = val;
  }
  const scheme = cs.colorScheme?.trim();
  if (scheme) out["color-scheme"] = scheme;
  return out;
}

function trackItemFromCurrent(s: ReturnType<typeof useAppStore.getState>): TrackItem | null {
  if (s.currentTrackRaw) return s.currentTrackRaw;
  if (!s.hasPlayedTrack || s.currentTrack.id === "idle") return null;
  return {
    id: s.currentTrack.id,
    albumId: s.currentAlbumId,
    title: s.currentTrack.title,
    artist: s.currentTrack.artist,
    album: s.currentTrack.album,
    durationMs: Math.round(s.currentTrack.durationSec * 1000),
    coverUrl: s.currentCoverUrl,
    available: true,
    accentColor: null,
  };
}

export interface AddonUpdateCheckSummary {
  checked: boolean;
  foundCount: number;
  autoUpdatedIds: string[];
  pendingCount: number;
}

class AddonRuntimeManager {
  private hostContainer: HTMLDivElement | null = null;
  private running = new Map<string, RunningAddon>();
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private unsubStore: (() => void) | null = null;
  private themeObserver: MutationObserver | null = null;
  private visualizerRaf: number | null = null;
  private lastPositionEmitMs = 0;
  private lastVisualizerEmitMs = 0;
  private authPaused = false;
  private rateLimiter = new AddonRateLimiter();
  private bootHealthyTimer: number | null = null;
  private autoUpdateInterval: number | null = null;
  private updateCheckInFlight: Promise<AddonUpdateCheckSummary> | null = null;
  private installingFilesInFlight = new Set<string>();
  private pendingLyricsRequests = new Map<string, PendingLyricsRequest>();
  private nextLyricsReqId = 1;
  private pendingDeepLinks = new Map<string, PendingDeepLinkEntry[]>();

  private dismissActiveModal(): void {
    const active = useAddonStore.getState().activeModal;
    if (!active) return;
    if (active.kind === "confirm") {
      active.resolve(false);
    } else {
      active.resolve();
    }
    if (useAddonStore.getState().activeModal === active) {
      useAddonStore.getState().setActiveModal(null);
    }
  }

  private prunePendingDeepLinks(
    addonId: string,
    now = Date.now(),
  ): PendingDeepLinkEntry[] {
    const list = this.pendingDeepLinks.get(addonId);
    if (!list || list.length === 0) return [];
    const fresh = list.filter(
      (entry) => now - entry.queuedAt < PENDING_DEEP_LINK_TTL_MS,
    );
    if (fresh.length === 0) {
      this.pendingDeepLinks.delete(addonId);
      return [];
    }
    if (fresh.length !== list.length) {
      this.pendingDeepLinks.set(addonId, fresh);
    }
    return fresh;
  }

  private flushPendingDeepLinks(inst: RunningAddon): void {
    const queued = this.prunePendingDeepLinks(inst.id);
    this.pendingDeepLinks.delete(inst.id);
    for (const entry of queued) {
      this.broadcastToAddon(inst, "deepLink", entry.payload);
    }
  }

  private ensureHostContainer(): HTMLDivElement {
    if (this.hostContainer && document.body.contains(this.hostContainer)) {
      return this.hostContainer;
    }
    const el = document.createElement("div");
    el.setAttribute("data-genesis-addons-host", "true");
    el.style.cssText =
      "position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;";
    document.body.appendChild(el);
    this.hostContainer = el;
    return el;
  }

  private onWindowMessage = (ev: MessageEvent) => {
    const msg = ev.data;
    if (!msg || typeof msg !== "object" || msg.__genesis !== true) return;
    if (!ev.source) return;

    // Locate target addon + source (either background iframe or registered view iframe)
    let matchedAddon: RunningAddon | null = null;
    let sourceIframe: HTMLIFrameElement | null = null;
    let sourceLabel = "background";
    let viewId: string | undefined;

    for (const inst of this.running.values()) {
      if (ev.source === inst.iframe.contentWindow && msg.token === inst.token) {
        matchedAddon = inst;
        sourceIframe = inst.iframe;
        sourceLabel = "background";
        break;
      }
      for (const view of inst.views.values()) {
        if (ev.source === view.iframe.contentWindow && msg.token === view.token) {
          matchedAddon = inst;
          sourceIframe = view.iframe;
          sourceLabel = `view:${view.viewId}`;
          viewId = view.viewId;
          break;
        }
      }
      if (matchedAddon) break;
    }

    if (!matchedAddon || !sourceIframe) return;

    if (msg.type === "ready") {
      if (!viewId && !matchedAddon.bgReady) {
        matchedAddon.bgReady = true;
        this.flushPendingDeepLinks(matchedAddon);
      }
      return;
    }

    if (msg.type === "log") {
      const lvl =
        msg.level === "warn" || msg.level === "error" || msg.level === "info"
          ? msg.level
          : "log";
      useAddonStore
        .getState()
        .pushLog(
          matchedAddon.id,
          lvl,
          typeof msg.source === "string" ? msg.source : sourceLabel,
          String(msg.message ?? ""),
        );
      return;
    }

    if (msg.type === "rpc") {
      const id = msg.id;
      const method = String(msg.method ?? "");
      const params = (msg.params && typeof msg.params === "object"
        ? msg.params
        : {}) as Record<string, unknown>;

      void this.handleRpc(matchedAddon, sourceLabel, viewId, method, params)
        .then((result) => {
          sourceIframe?.contentWindow?.postMessage(
            {
              __genesis: true,
              token: msg.token,
              type: "rpc-res",
              id,
              ok: true,
              result,
            },
            "*",
          );
        })
        .catch((err) => {
          const errMsg = err instanceof Error ? err.message : String(err);
          sourceIframe?.contentWindow?.postMessage(
            {
              __genesis: true,
              token: msg.token,
              type: "rpc-res",
              id,
              ok: false,
              error: errMsg,
            },
            "*",
          );
        });
    }
  };

  private requirePerm(inst: RunningAddon, perm: AddonPermission) {
    if (!inst.bundle.approvedPermissions.includes(perm)) {
      throw new Error(`Permission denied: "${perm}" is required`);
    }
  }

  private async saveAddonStorage(inst: RunningAddon): Promise<void> {
    const json = JSON.stringify(inst.storageData);
    await tauriApi.addonStorageSet(inst.id, json);
  }

  private enforceRateLimit(inst: RunningAddon, res: RateLimitCheckResult) {
    if (res.allowed) return;
    if (this.rateLimiter.shouldLogWarning(inst.id, res.bucket)) {
      useAddonStore
        .getState()
        .pushLog(inst.id, "warn", "runtime", res.message);
    }
    throw new Error(res.message);
  }

  private async handleRpc(
    inst: RunningAddon,
    sourceLabel: string,
    viewId: string | undefined,
    method: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    this.enforceRateLimit(inst, this.rateLimiter.checkGeneral(inst.id, method));

    const app = useAppStore.getState();

    switch (method) {
      // ---- Player ----
      case "player.getState": {
        this.requirePerm(inst, "player.read");
        return {
          hasTrack: app.hasPlayedTrack,
          isPlaying: app.isPlaying,
          positionSec: app.positionSec,
          durationSec: app.currentTrack.durationSec,
          volume: app.volume,
          repeatMode: app.repeat,
          shuffle: app.shuffle,
          coverUrl: app.currentCoverUrl,
          track: trackItemFromCurrent(app),
          summary: app.currentTrack,
        };
      }
      case "player.play": {
        this.requirePerm(inst, "player.control");
        if (!app.isPlaying) app.togglePlay();
        return true;
      }
      case "player.pause": {
        this.requirePerm(inst, "player.control");
        if (app.isPlaying) app.togglePlay();
        return true;
      }
      case "player.togglePlay": {
        this.requirePerm(inst, "player.control");
        app.togglePlay();
        return !app.isPlaying;
      }
      case "player.next": {
        this.requirePerm(inst, "player.control");
        await app.playNext();
        return true;
      }
      case "player.prev": {
        this.requirePerm(inst, "player.control");
        await app.playPrev();
        return true;
      }
      case "player.seek": {
        this.requirePerm(inst, "player.control");
        const sec = Number(params.sec ?? 0);
        if (!Number.isFinite(sec) || sec < 0) {
          throw new Error("Invalid seek position");
        }
        app.seekTo(sec, { userInitiated: true });
        return true;
      }
      case "player.setVolume": {
        this.requirePerm(inst, "player.control");
        const vol = Number(params.volume);
        if (!Number.isFinite(vol)) throw new Error("Invalid volume");
        app.setVolume(Math.max(0, Math.min(1, vol)));
        return true;
      }
      case "player.setRepeat": {
        this.requirePerm(inst, "player.control");
        const mode = String(params.mode ?? "off") as RepeatMode;
        if (mode !== "off" && mode !== "all" && mode !== "one") {
          throw new Error("Repeat mode must be 'off', 'all', or 'one'");
        }
        useAppStore.getState().setRepeatMode(mode);
        return useAppStore.getState().repeat;
      }
      case "player.setShuffle": {
        this.requirePerm(inst, "player.control");
        const ourId = app.bootstrap?.deviceId;
        const isRemote = Boolean(
          app.ynisonControlTargetId && ourId && app.ynisonControlTargetId !== ourId,
        );
        if (isRemote) {
          return app.shuffle;
        }
        const enabled = Boolean(params.enabled);
        useAppStore.setState({ shuffle: enabled });
        return enabled;
      }

      // ---- Queue ----
      case "queue.get": {
        this.requirePerm(inst, "queue.read");
        return {
          queue: app.queue,
          index: app.queueIndex,
          history: app.playHistory,
        };
      }
      case "queue.playTrack": {
        this.requirePerm(inst, "queue.write");
        const track = params.track as TrackItem | undefined;
        if (!track || !track.id) throw new Error("track object with id is required");
        const list = Array.isArray(params.queue)
          ? (params.queue as TrackItem[])
          : undefined;
        await app.playTrack(track, list);
        return true;
      }
      case "queue.playNext": {
        this.requirePerm(inst, "queue.write");
        const track = params.track as TrackItem | undefined;
        if (!track || !track.id) throw new Error("track object with id is required");
        app.playNextInQueue(track);
        return true;
      }
      case "queue.addToEnd": {
        this.requirePerm(inst, "queue.write");
        const track = params.track as TrackItem | undefined;
        if (!track || !track.id) throw new Error("track object with id is required");
        app.addToQueueEnd(track);
        return true;
      }

      // ---- Wave ----
      case "wave.getSettings": {
        this.requirePerm(inst, "player.read");
        return {
          active: app.waveActive,
          stationId: app.waveStationId,
          settings: app.waveSettings,
        };
      }
      case "wave.start": {
        this.requirePerm(inst, "wave.control");
        const stationId =
          typeof params.stationId === "string" && params.stationId.trim()
            ? params.stationId.trim()
            : "user:onyourwave";
        const label =
          typeof params.label === "string" ? params.label : undefined;
        await app.startStationWave(stationId, label);
        return true;
      }
      case "wave.updateSettings": {
        this.requirePerm(inst, "wave.control");
        const settings = (params.settings ?? {}) as Parameters<
          typeof app.applyWaveSettings
        >[0];
        await app.applyWaveSettings(settings);
        return true;
      }

      // ---- Library ----
      case "library.getLikedIds": {
        this.requirePerm(inst, "library.read");
        return Array.from(app.likedIds);
      }
      case "library.getDislikedIds": {
        this.requirePerm(inst, "library.read");
        return Array.from(app.dislikedIds);
      }
      case "library.getLikedTracks": {
        this.requirePerm(inst, "library.read");
        return app.likedTracks;
      }
      case "library.getPlaylists": {
        this.requirePerm(inst, "library.read");
        return app.playlists;
      }
      case "library.getPlaylistTracks": {
        this.requirePerm(inst, "library.read");
        const uid = Number(params.ownerUid);
        const kind = Number(params.kind);
        if (!Number.isFinite(uid) || !Number.isFinite(kind)) {
          throw new Error("ownerUid and kind are required");
        }
        return await tauriApi.getPlaylistTracks(uid, kind);
      }
      case "library.toggleLike": {
        this.requirePerm(inst, "library.write");
        const trackId = String(params.trackId ?? "");
        if (!trackId) throw new Error("trackId is required");
        const targetLiked =
          typeof params.liked === "boolean"
            ? params.liked
            : !app.likedIds.has(trackId);
        if (isTauriRuntime() && app.account) {
          await tauriApi.toggleTrackLike(trackId, targetLiked);
        }
        app.markTrackLiked(trackId, targetLiked);
        return targetLiked;
      }
      case "library.setDislike": {
        this.requirePerm(inst, "library.write");
        const trackId = String(params.trackId ?? "");
        if (!trackId) throw new Error("trackId is required");
        const disliked = Boolean(params.disliked);
        await tauriApi.setTrackDislike(trackId, disliked);
        const next = new Set(useAppStore.getState().dislikedIds);
        if (disliked) next.add(trackId);
        else next.delete(trackId);
        useAppStore.setState({ dislikedIds: next });
        return disliked;
      }
      case "library.createPlaylist": {
        this.requirePerm(inst, "library.write");
        const title = String(params.title ?? "").trim();
        if (!title) throw new Error("Playlist title is required");
        const vis = params.visibility === "public" ? "public" : "private";
        return await app.createPlaylist(title, vis);
      }
      case "library.renamePlaylist": {
        this.requirePerm(inst, "library.write");
        const kind = Number(params.kind);
        const title = String(params.title ?? "").trim();
        if (!Number.isFinite(kind) || !title) {
          throw new Error("kind and title are required");
        }
        const pl = app.playlists.find((p) => p.kind === kind);
        if (!pl) throw new Error(`Playlist kind ${kind} not found`);
        return await app.renamePlaylist(pl, title);
      }
      case "library.deletePlaylist": {
        this.requirePerm(inst, "library.delete");
        const kind = Number(params.kind);
        const pl = app.playlists.find((p) => p.kind === kind);
        if (!pl) throw new Error(`Playlist kind ${kind} not found`);
        await app.deletePlaylist(pl);
        return true;
      }
      case "library.addTrackToPlaylist": {
        this.requirePerm(inst, "library.write");
        const kind = Number(params.kind);
        const trackId = String(params.trackId ?? "");
        const albumId =
          params.albumId !== undefined && params.albumId !== null
            ? Number(params.albumId)
            : null;
        if (!Number.isFinite(kind) || !trackId) {
          throw new Error("kind and trackId are required");
        }
        const updated = await tauriApi.addTrackToPlaylist(kind, trackId, albumId);
        useAppStore.setState((s) => ({
          playlists: s.playlists.map((p) => (p.kind === updated.kind ? updated : p)),
          playlistVersion: s.playlistVersion + 1,
        }));
        return updated;
      }
      case "library.removeTrackFromPlaylist": {
        this.requirePerm(inst, "library.write");
        const kind = Number(params.kind);
        const trackId = String(params.trackId ?? "");
        const positionHint =
          typeof params.positionHint === "number"
            ? params.positionHint
            : undefined;
        if (!Number.isFinite(kind) || !trackId) {
          throw new Error("kind and trackId are required");
        }
        const updated = await tauriApi.removeTrackFromPlaylist(
          kind,
          trackId,
          positionHint,
        );
        useAppStore.setState((s) => ({
          playlists: s.playlists.map((p) => (p.kind === updated.kind ? updated : p)),
          playlistVersion: s.playlistVersion + 1,
        }));
        return updated;
      }

      // ---- Catalog ----
      case "catalog.search": {
        this.requirePerm(inst, "catalog.read");
        return await tauriApi.searchCatalog(String(params.query ?? ""));
      }
      case "catalog.getTrack": {
        this.requirePerm(inst, "catalog.read");
        return await tauriApi.getTrackById(String(params.trackId ?? ""));
      }
      case "catalog.getAlbum": {
        this.requirePerm(inst, "catalog.read");
        return await tauriApi.getAlbumDetails(Number(params.albumId));
      }
      case "catalog.getArtist": {
        this.requirePerm(inst, "catalog.read");
        return await tauriApi.getArtistProfile(String(params.artistId ?? ""));
      }
      case "catalog.getForYou": {
        this.requirePerm(inst, "catalog.read");
        return await tauriApi.getForYouFeed();
      }

      // ---- Lyrics ----
      case "lyrics.get": {
        this.requirePerm(inst, "lyrics.read");
        const trackId = String(params.trackId ?? "");
        if (!trackId) throw new Error("trackId is required");
        return await tauriApi.getTrackLyrics({
          trackId,
          title: typeof params.title === "string" ? params.title : undefined,
          artist: typeof params.artist === "string" ? params.artist : undefined,
          album: typeof params.album === "string" ? params.album : undefined,
          durationSec:
            typeof params.durationSec === "number" ? params.durationSec : undefined,
          preferWordSync:
            typeof params.preferWordSync === "boolean"
              ? params.preferWordSync
              : undefined,
        });
      }
      case "lyrics.getOverrides": {
        this.requirePerm(inst, "lyrics.read");
        return app.trackLyricsOverrides;
      }
      case "lyrics.saveOverrides": {
        this.requirePerm(inst, "lyrics.write");
        const track = params.track as {
          id: string;
          title: string;
          artist: string;
          coverUrl?: string | null;
        };
        const patch = (params.patch ?? {}) as {
          offsetSec?: number;
          syncMode?: "default" | "word" | "line";
        };
        if (!track || !track.id) throw new Error("track object with id is required");
        app.setTrackLyricsOverride(track, patch);
        return true;
      }

      // ---- Stats ----
      case "stats.get": {
        this.requirePerm(inst, "stats.read");
        const period = String(params.period ?? "month") as
          | "today"
          | "week"
          | "month"
          | "year"
          | "all";
        return await tauriApi.getListeningStats(period);
      }
      case "stats.getTopTracks": {
        this.requirePerm(inst, "stats.read");
        const period = String(params.period ?? "all") as
          | "week"
          | "month"
          | "year"
          | "all";
        const limit = Number(params.limit ?? 50);
        return await tauriApi.getTopPlayedTracks(period, limit);
      }
      case "stats.clear": {
        this.requirePerm(inst, "stats.clear");
        await tauriApi.clearListeningStats();
        return true;
      }

      // ---- Account (safe public profile ONLY — NEVER token) ----
      case "account.get": {
        this.requirePerm(inst, "account.read");
        const acc = app.account;
        if (!acc) {
          return {
            authenticated: false,
            uid: null,
            login: null,
            displayName: null,
            avatarUrl: null,
            hasPlus: false,
          };
        }
        return {
          authenticated: true,
          uid: acc.account.uid,
          login: acc.account.login,
          displayName: acc.account.displayName || acc.account.fullName,
          avatarUrl: acc.account.avatarUrl ?? null,
          hasPlus: Boolean(acc.plus?.hasPlus),
        };
      }

      // ---- Devices ----
      case "devices.getState": {
        this.requirePerm(inst, "devices.control");
        return app.ynisonState ?? (await tauriApi.getYnisonState());
      }
      case "devices.setActive": {
        this.requirePerm(inst, "devices.control");
        const deviceId = String(params.deviceId ?? "");
        if (!deviceId) throw new Error("deviceId is required");
        await app.selectYnisonDevice(deviceId);
        return true;
      }
      case "devices.remoteControl": {
        this.requirePerm(inst, "devices.control");
        const command = params.command as YnisonRemoteCommand;
        if (!command || !command.type) throw new Error("command is required");
        await tauriApi.ynisonRemoteControl(command);
        return true;
      }

      // ---- Equalizer ----
      case "eq.get": {
        this.requirePerm(inst, "eq.control");
        return {
          enabled: app.eqEnabled,
          bands: app.eqBands,
          presets: Object.keys(EQ_PRESETS),
        };
      }
      case "eq.setEnabled": {
        this.requirePerm(inst, "eq.control");
        app.setEqEnabled(Boolean(params.enabled));
        return true;
      }
      case "eq.setBand": {
        this.requirePerm(inst, "eq.control");
        app.setEqBand(Number(params.index), Number(params.gainDb));
        return true;
      }
      case "eq.setPreset": {
        this.requirePerm(inst, "eq.control");
        const p = params.preset;
        if (typeof p === "string") {
          const gains = EQ_PRESETS[p];
          if (!gains) throw new Error(`Unknown EQ preset '${p}'`);
          app.setEqPreset(gains);
          return gains;
        }
        if (Array.isArray(p)) {
          app.setEqPreset(p.map((n) => Number(n)));
          return p;
        }
        throw new Error("preset must be a preset name or array of 10 numbers");
      }

      // ---- Offline ----
      case "offline.getTracks": {
        this.requirePerm(inst, "offline.manage");
        return app.offlineTracks;
      }
      case "offline.download": {
        this.requirePerm(inst, "offline.manage");
        const track = params.track as TrackItem | undefined;
        if (!track || !track.id) throw new Error("track object with id is required");
        await app.downloadTrackOffline(track);
        return true;
      }
      case "offline.remove": {
        this.requirePerm(inst, "offline.manage");
        const trackId = String(params.trackId ?? "");
        if (!trackId) throw new Error("trackId is required");
        await app.removeOfflineTrack(trackId);
        return true;
      }

      // ---- Storage ----
      case "storage.get": {
        this.requirePerm(inst, "storage");
        const key = String(params.key ?? "");
        if (!key || key === "__settings__") {
          throw new Error("Invalid storage key");
        }
        return key in inst.storageData
          ? inst.storageData[key]
          : params.defaultValue ?? null;
      }
      case "storage.set": {
        this.requirePerm(inst, "storage");
        this.enforceRateLimit(inst, this.rateLimiter.checkStorageWrite(inst.id));
        const key = String(params.key ?? "");
        if (!key || key === "__settings__") {
          throw new Error("Invalid storage key");
        }
        inst.storageData[key] = params.value ?? null;
        await this.saveAddonStorage(inst);
        return true;
      }
      case "storage.remove": {
        this.requirePerm(inst, "storage");
        this.enforceRateLimit(inst, this.rateLimiter.checkStorageWrite(inst.id));
        const key = String(params.key ?? "");
        if (!key || key === "__settings__") {
          throw new Error("Invalid storage key");
        }
        delete inst.storageData[key];
        await this.saveAddonStorage(inst);
        return true;
      }
      case "storage.getAll": {
        this.requirePerm(inst, "storage");
        const clone: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(inst.storageData)) {
          if (k !== "__settings__") clone[k] = v;
        }
        return clone;
      }
      case "storage.clear": {
        this.requirePerm(inst, "storage");
        this.enforceRateLimit(inst, this.rateLimiter.checkStorageWrite(inst.id));
        const keptSettings = inst.storageData.__settings__;
        inst.storageData =
          keptSettings !== undefined ? { __settings__: keptSettings } : {};
        await this.saveAddonStorage(inst);
        return true;
      }

      // ---- Settings ----
      case "settings.getAll": {
        this.requirePerm(inst, "ui.settings");
        return this.getEffectiveSettings(inst);
      }
      case "settings.get": {
        this.requirePerm(inst, "ui.settings");
        const key = String(params.key ?? "");
        const all = this.getEffectiveSettings(inst);
        return key in all ? all[key] : params.defaultValue ?? null;
      }
      case "settings.set": {
        this.requirePerm(inst, "ui.settings");
        this.enforceRateLimit(inst, this.rateLimiter.checkStorageWrite(inst.id));
        const key = String(params.key ?? "");
        if (!key) throw new Error("Setting key is required");
        await this.updateAddonSettings(inst.id, { [key]: params.value });
        return true;
      }

      // ---- UI ----
      case "ui.toast": {
        this.requirePerm(inst, "ui.toast");
        this.enforceRateLimit(inst, this.rateLimiter.checkToast(inst.id));
        const message = String(params.message ?? "").trim();
        if (!message) return null;
        const kind =
          params.kind === "success" ||
          params.kind === "warning" ||
          params.kind === "error"
            ? params.kind
            : "info";
        const toastId = useAddonStore.getState().pushToast({
          addonId: inst.id,
          addonName: inst.bundle.manifest.name,
          message,
          kind,
        });
        window.setTimeout(() => {
          useAddonStore.getState().dismissToast(toastId);
        }, 4200);
        return toastId;
      }
      case "ui.alert": {
        this.requirePerm(inst, "ui.toast");
        return await new Promise<void>((resolve) => {
          useAddonStore.getState().setActiveModal({
            kind: "alert",
            requestId: `${Date.now()}`,
            addonId: inst.id,
            addonName: inst.bundle.manifest.name,
            title: String(params.title ?? inst.bundle.manifest.name),
            message: String(params.message ?? ""),
            resolve: () => {
              useAddonStore.getState().setActiveModal(null);
              resolve();
            },
          });
        });
      }
      case "ui.confirm": {
        this.requirePerm(inst, "ui.toast");
        return await new Promise<boolean>((resolve) => {
          useAddonStore.getState().setActiveModal({
            kind: "confirm",
            requestId: `${Date.now()}`,
            addonId: inst.id,
            addonName: inst.bundle.manifest.name,
            title: String(params.title ?? inst.bundle.manifest.name),
            message: String(params.message ?? ""),
            resolve: (ok: boolean) => {
              useAddonStore.getState().setActiveModal(null);
              resolve(ok);
            },
          });
        });
      }
      case "ui.openModal": {
        this.requirePerm(inst, "ui.slots");
        const file = String(params.file ?? "");
        if (!file) throw new Error("Modal file is required");
        return await new Promise<void>((resolve) => {
          useAddonStore.getState().setActiveModal({
            kind: "iframe",
            requestId: `${Date.now()}`,
            addonId: inst.id,
            addonName: inst.bundle.manifest.name,
            title: String(params.title ?? inst.bundle.manifest.name),
            file,
            width: typeof params.width === "number" ? params.width : undefined,
            height: typeof params.height === "number" ? params.height : undefined,
            data: params.data,
            resolve: () => {
              useAddonStore.getState().setActiveModal(null);
              resolve();
            },
          });
        });
      }
      case "ui.closeModal": {
        this.requirePerm(inst, "ui.slots");
        const active = useAddonStore.getState().activeModal;
        if (active && active.addonId === inst.id) {
          if (active.kind === "confirm") active.resolve(false);
          else active.resolve();
        }
        return true;
      }
      case "ui.registerPage": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const title = String(params.title ?? "").trim();
        const file = String(params.file ?? "").trim();
        if (!id || !title || !file) {
          throw new Error("registerPage requires id, title, and file");
        }
        useAddonStore.getState().registerPage({
          addonId: inst.id,
          id,
          title,
          icon: typeof params.icon === "string" ? params.icon : undefined,
          file,
        });
        return true;
      }
      case "ui.unregisterPage": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore.getState().unregisterPage(inst.id, String(params.id ?? ""));
        return true;
      }
      case "ui.registerPlayerBarButton": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const title = String(params.title ?? "").trim();
        const icon = String(params.icon ?? "puzzle").trim();
        if (!id || !title) {
          throw new Error("registerPlayerBarButton requires id and title");
        }
        useAddonStore.getState().registerPlayerBarButton({
          addonId: inst.id,
          id,
          title,
          icon,
          active: typeof params.active === "boolean" ? params.active : false,
          badge: typeof params.badge === "string" ? params.badge : undefined,
        });
        return true;
      }
      case "ui.updatePlayerBarButton": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "");
        const patch = (params.patch ?? {}) as Record<string, unknown>;
        useAddonStore.getState().updatePlayerBarButton(inst.id, id, {
          ...(typeof patch.title === "string" ? { title: patch.title } : {}),
          ...(typeof patch.icon === "string" ? { icon: patch.icon } : {}),
          ...(typeof patch.active === "boolean" ? { active: patch.active } : {}),
          ...(patch.badge === undefined
            ? {}
            : { badge: patch.badge ? String(patch.badge) : undefined }),
        });
        return true;
      }
      case "ui.unregisterPlayerBarButton": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore
          .getState()
          .unregisterPlayerBarButton(inst.id, String(params.id ?? ""));
        return true;
      }
      case "ui.registerContextMenuItem": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const label = String(params.label ?? "").trim();
        if (!id || !label) {
          throw new Error("registerContextMenuItem requires id and label");
        }
        useAddonStore.getState().registerContextMenuItem({
          addonId: inst.id,
          id,
          label,
          icon: typeof params.icon === "string" ? params.icon : undefined,
        });
        return true;
      }
      case "ui.unregisterContextMenuItem": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore
          .getState()
          .unregisterContextMenuItem(inst.id, String(params.id ?? ""));
        return true;
      }
      case "ui.registerNowPlayingWidget": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const title = String(params.title ?? "").trim();
        const file = String(params.file ?? "").trim();
        if (!id || !title || !file) {
          throw new Error("registerNowPlayingWidget requires id, title, and file");
        }
        useAddonStore.getState().registerNowPlayingWidget({
          addonId: inst.id,
          id,
          title,
          icon: typeof params.icon === "string" ? params.icon : undefined,
          file,
          height: typeof params.height === "number" ? params.height : undefined,
        });
        return true;
      }
      case "ui.unregisterNowPlayingWidget": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore
          .getState()
          .unregisterNowPlayingWidget(inst.id, String(params.id ?? ""));
        return true;
      }
      case "ui.registerEntityMenuItem": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const label = String(params.label ?? "").trim();
        const entity = String(params.entity ?? "") as AddonEntityKind;
        if (
          !id ||
          !label ||
          (entity !== "album" && entity !== "artist" && entity !== "playlist")
        ) {
          throw new Error("registerEntityMenuItem requires entity, id, and label");
        }
        useAddonStore.getState().registerEntityMenuItem({
          addonId: inst.id,
          id,
          entity,
          label,
          icon: typeof params.icon === "string" ? params.icon : undefined,
        });
        return true;
      }
      case "ui.unregisterEntityMenuItem": {
        this.requirePerm(inst, "ui.slots");
        const entity = String(params.entity ?? "") as AddonEntityKind;
        useAddonStore
          .getState()
          .unregisterEntityMenuItem(inst.id, entity, String(params.id ?? ""));
        return true;
      }
      case "ui.setTrackBadge": {
        this.requirePerm(inst, "ui.slots");
        const trackId = String(params.trackId ?? "").trim();
        const label = String(params.label ?? "").trim();
        if (!trackId || !label) {
          throw new Error("setTrackBadge requires trackId and label");
        }
        useAddonStore.getState().setTrackBadge({
          addonId: inst.id,
          trackId,
          label,
          icon: typeof params.icon === "string" ? params.icon : undefined,
          tooltip: typeof params.tooltip === "string" ? params.tooltip : undefined,
        });
        return true;
      }
      case "ui.clearTrackBadge": {
        this.requirePerm(inst, "ui.slots");
        const rawTrackId =
          params.trackId !== undefined && params.trackId !== null
            ? String(params.trackId).trim()
            : "";
        const trackId = rawTrackId || undefined;
        useAddonStore.getState().clearTrackBadge(inst.id, trackId);
        return true;
      }
      case "ui.registerLyricsTab": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const label = String(params.label ?? "").trim();
        const file = String(params.file ?? "").trim();
        if (!id || !label || !file) {
          throw new Error("registerLyricsTab requires id, label, and file");
        }
        useAddonStore.getState().registerLyricsTab({
          addonId: inst.id,
          id,
          label,
          icon: typeof params.icon === "string" ? params.icon : undefined,
          file,
        });
        return true;
      }
      case "ui.unregisterLyricsTab": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore
          .getState()
          .unregisterLyricsTab(inst.id, String(params.id ?? "").trim());
        return true;
      }
      case "ui.registerSettingsTab": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const label = String(params.label ?? "").trim();
        if (!id || !label) {
          throw new Error("registerSettingsTab requires id and label");
        }
        useAddonStore.getState().registerSettingsTab({
          addonId: inst.id,
          id,
          label,
          subtitle:
            typeof params.subtitle === "string"
              ? params.subtitle.trim() || undefined
              : undefined,
          icon: typeof params.icon === "string" ? params.icon : undefined,
          file:
            typeof params.file === "string"
              ? params.file.trim() || undefined
              : undefined,
        });
        return true;
      }
      case "ui.unregisterSettingsTab": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore
          .getState()
          .unregisterSettingsTab(inst.id, String(params.id ?? "").trim());
        return true;
      }
      case "ui.setShellConfig": {
        this.requirePerm(inst, "ui.slots");
        const raw = params.config;
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
          useAddonStore.getState().setShellConfig(null);
          return true;
        }
        const cfg = raw as Record<string, unknown>;
        const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
          const n = Number(v);
          if (!Number.isFinite(n)) return fallback;
          return Math.round(Math.min(max, Math.max(min, n)));
        };
        useAddonStore.getState().setShellConfig({
          addonId: inst.id,
          bentoEnabled: Boolean(cfg.bentoEnabled),
          bentoGap: clampNum(cfg.bentoGap, 6, 16, 10),
          bentoRadius: clampNum(cfg.bentoRadius, 12, 24, 16),
          bentoSplitSidebar: Boolean(cfg.bentoSplitSidebar),
          bentoEditMode: Boolean(cfg.bentoEditMode),
          sidebarProfileButton: Boolean(cfg.sidebarProfileButton),
        });
        return true;
      }
      case "ui.setCss": {
        this.requirePerm(inst, "ui.css");
        const raw = typeof params.css === "string" ? params.css : "";
        const sanitized = sanitizeAddonCss(
          raw,
          inst.bundle.approvedPermissions,
          inst.bundle.approvedNetworkDomains,
        );
        if (!sanitized.trim()) {
          inst.dynamicStyleEl?.remove();
          inst.dynamicStyleEl = null;
          return true;
        }
        if (!inst.dynamicStyleEl || !document.head.contains(inst.dynamicStyleEl)) {
          const el = document.createElement("style");
          el.setAttribute("data-genesis-addon-dynamic-css", inst.id);
          document.head.appendChild(el);
          inst.dynamicStyleEl = el;
        }
        inst.dynamicStyleEl.textContent = sanitized;
        return true;
      }
      case "ui.registerStatusBadge": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const text = String(params.text ?? "").trim();
        if (!id || !text) {
          throw new Error("registerStatusBadge requires id and text");
        }
        useAddonStore.getState().registerStatusBadge({
          addonId: inst.id,
          id,
          text,
          icon: typeof params.icon === "string" ? params.icon : undefined,
          tooltip: typeof params.tooltip === "string" ? params.tooltip : undefined,
          clickable: Boolean(params.clickable),
        });
        return true;
      }
      case "ui.updateStatusBadge": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "");
        const patch = (params.patch ?? {}) as Record<string, unknown>;
        useAddonStore.getState().updateStatusBadge(inst.id, id, {
          ...(typeof patch.text === "string" ? { text: patch.text } : {}),
          ...(typeof patch.icon === "string" ? { icon: patch.icon } : {}),
          ...(typeof patch.tooltip === "string" ? { tooltip: patch.tooltip } : {}),
          ...(typeof patch.clickable === "boolean"
            ? { clickable: patch.clickable }
            : {}),
        });
        return true;
      }
      case "ui.unregisterStatusBadge": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore
          .getState()
          .unregisterStatusBadge(inst.id, String(params.id ?? ""));
        return true;
      }
      case "ui.registerHomeSection": {
        this.requirePerm(inst, "ui.slots");
        const id = String(params.id ?? "").trim();
        const title = String(params.title ?? "").trim();
        const file = String(params.file ?? "").trim();
        if (!id || !title || !file) {
          throw new Error("registerHomeSection requires id, title, and file");
        }
        useAddonStore.getState().registerHomeSection({
          addonId: inst.id,
          id,
          title,
          file,
          height: typeof params.height === "number" ? params.height : undefined,
          order: typeof params.order === "number" ? params.order : undefined,
        });
        return true;
      }
      case "ui.unregisterHomeSection": {
        this.requirePerm(inst, "ui.slots");
        useAddonStore
          .getState()
          .unregisterHomeSection(inst.id, String(params.id ?? ""));
        return true;
      }
      case "ui.registerHotkey": {
        this.requirePerm(inst, "ui.hotkeys");
        const id = String(params.id ?? "").trim();
        const rawShortcut = String(params.shortcut ?? "").trim();
        if (!id || !rawShortcut) {
          throw new Error("registerHotkey requires id and shortcut");
        }
        const shortcut = normalizeShortcut(rawShortcut);
        if (!shortcut || RESERVED_SHORTCUTS.has(shortcut)) {
          throw new Error(`Shortcut '${rawShortcut}' is reserved or invalid`);
        }
        useAddonStore.getState().registerHotkey({
          addonId: inst.id,
          id,
          shortcut,
          description:
            typeof params.description === "string"
              ? params.description
              : undefined,
        });
        return true;
      }
      case "ui.unregisterHotkey": {
        this.requirePerm(inst, "ui.hotkeys");
        useAddonStore
          .getState()
          .unregisterHotkey(inst.id, String(params.id ?? ""));
        return true;
      }
      case "lyrics.registerProvider": {
        this.requirePerm(inst, "lyrics.provider");
        const id = String(params.id ?? "").trim();
        const name = String(params.name ?? "").trim();
        if (!id || !name) {
          throw new Error("registerProvider requires id and name");
        }
        useAddonStore.getState().registerLyricsProvider({
          addonId: inst.id,
          id,
          name,
          priority: typeof params.priority === "number" ? params.priority : 0,
          supportsTranslation: Boolean(params.supportsTranslation),
        });
        return true;
      }
      case "lyrics.unregisterProvider": {
        this.requirePerm(inst, "lyrics.provider");
        useAddonStore
          .getState()
          .unregisterLyricsProvider(inst.id, String(params.id ?? ""));
        return true;
      }
      case "lyrics.respondProvider": {
        this.requirePerm(inst, "lyrics.provider");
        const requestId = String(params.requestId ?? "");
        const pending = this.pendingLyricsRequests.get(requestId);
        if (!pending || pending.addonId !== inst.id) {
          return false;
        }
        window.clearTimeout(pending.timer);
        this.pendingLyricsRequests.delete(requestId);
        pending.resolve((params.result as TrackLyrics | null) ?? null);
        return true;
      }
      case "ui.navigate": {
        this.requirePerm(inst, "ui.slots");
        const route = (params.route ?? {}) as Record<string, unknown>;
        const view = String(route.view ?? "");
        switch (view) {
          case "wave":
          case "foryou":
          case "collection":
          case "likes":
          case "playlists":
          case "stats":
            this.dismissActiveModal();
            app.setNowPlayingOpen(false);
            app.navigate({ view });
            break;
          case "search": {
            const q =
              typeof route.query === "string" ? route.query.trim() : "";
            this.dismissActiveModal();
            app.setNowPlayingOpen(false);
            app.navigate({
              view: "search",
              query: q || undefined,
            });
            if (q) {
              void app.runSearch(q);
            }
            break;
          }
          case "album": {
            const albumId = Number(route.albumId);
            if (!Number.isFinite(albumId) || albumId <= 0) {
              throw new Error("album navigation requires a positive albumId");
            }
            this.dismissActiveModal();
            app.setNowPlayingOpen(false);
            app.navigate({ view: "album", albumId });
            break;
          }
          case "artist": {
            const artistId = String(route.artistId ?? "").trim();
            if (!artistId) {
              throw new Error("artist navigation requires artistId");
            }
            this.dismissActiveModal();
            app.setNowPlayingOpen(false);
            app.navigate({ view: "artist", artistId });
            break;
          }
          case "addon": {
            const addonId =
              typeof route.addonId === "string" && route.addonId.trim()
                ? route.addonId.trim()
                : inst.id;
            const pageId = String(route.pageId ?? "").trim();
            if (!pageId) {
              throw new Error("addon navigation requires pageId");
            }
            this.dismissActiveModal();
            app.setNowPlayingOpen(false);
            app.navigate({
              view: "addon",
              addonId,
              pageId,
            });
            break;
          }
          default:
            throw new Error(`Unsupported navigation view '${view}'`);
        }
        return true;
      }

      // ---- Network ----
      case "net.fetch": {
        if (
          !inst.bundle.approvedPermissions.includes("network.any") &&
          !inst.bundle.approvedPermissions.includes("network")
        ) {
          throw new Error(
            'Permission denied: "network" or "network.any" is required',
          );
        }
        this.enforceRateLimit(inst, this.rateLimiter.acquireNetFetch(inst.id));
        try {
          const req: AddonNetFetchRequest = {
            url: String(params.url ?? ""),
            method: typeof params.method === "string" ? params.method : "GET",
            headers:
              params.headers && typeof params.headers === "object"
                ? (params.headers as Record<string, string>)
                : {},
            body: typeof params.body === "string" ? params.body : undefined,
            responseType:
              params.responseType === "base64" || params.responseType === "json"
                ? params.responseType
                : "text",
          };
          return await tauriApi.addonNetFetch(inst.id, req);
        } finally {
          this.rateLimiter.releaseNetFetch(inst.id);
        }
      }
      case "net.wsConnect": {
        if (
          !inst.bundle.approvedPermissions.includes("network.any") &&
          !inst.bundle.approvedPermissions.includes("network")
        ) {
          throw new Error(
            'Permission denied: "network" or "network.any" is required',
          );
        }
        const url = String(params.url ?? "").trim();
        if (!url) throw new Error("WebSocket URL is required");
        const wsId = await tauriApi.addonWsConnect(inst.id, url);
        return { wsId };
      }
      case "net.wsSend": {
        if (
          !inst.bundle.approvedPermissions.includes("network.any") &&
          !inst.bundle.approvedPermissions.includes("network")
        ) {
          throw new Error(
            'Permission denied: "network" or "network.any" is required',
          );
        }
        const wsId = String(params.wsId ?? "");
        const data = String(params.data ?? "");
        await tauriApi.addonWsSend(inst.id, wsId, data);
        return true;
      }
      case "net.wsClose": {
        const wsId = String(params.wsId ?? "");
        await tauriApi.addonWsClose(inst.id, wsId);
        return true;
      }

      // ---- Clipboard & System ----
      case "clipboard.writeText": {
        this.requirePerm(inst, "clipboard.write");
        const text = String(params.text ?? "");
        await navigator.clipboard.writeText(text);
        return true;
      }
      case "system.openUrl": {
        this.requirePerm(inst, "system.openUrl");
        const raw = String(params.url ?? "").trim();
        let parsed: URL;
        try {
          parsed = new URL(raw);
        } catch {
          throw new Error("Invalid URL");
        }
        if (parsed.protocol !== "https:") {
          throw new Error("Only https:// URLs can be opened externally");
        }
        await openUrl(parsed.toString());
        return true;
      }
      case "system.notify": {
        this.requirePerm(inst, "system.notify");
        this.enforceRateLimit(inst, this.rateLimiter.checkToast(inst.id));
        const title = String(params.title ?? inst.bundle.manifest.name).trim();
        const body = String(params.body ?? "").trim();
        if (!title && !body) return false;
        if (
          typeof Notification !== "undefined" &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification(title, { body });
            return true;
          } catch {
            // Fall through to in-app toast
          }
        }
        const toastId = useAddonStore.getState().pushToast({
          addonId: inst.id,
          addonName: title || inst.bundle.manifest.name,
          message: body || title,
          kind: "info",
        });
        window.setTimeout(() => {
          useAddonStore.getState().dismissToast(toastId);
        }, 4200);
        return true;
      }
      case "system.getAppInfo": {
        return {
          version: app.bootstrap?.version ?? "0.0.0",
          platform: app.bootstrap?.platform ?? "unknown",
          language: i18n.language || "ru",
        };
      }

      // ---- Internal addon messaging ----
      case "messaging.send": {
        const eventPayload = {
          from: viewId ? "view" : "background",
          viewId: viewId ?? null,
          source: sourceLabel,
          payload: params.payload ?? null,
        };
        if (viewId) {
          this.postEventToIframe(
            inst.iframe,
            inst.token,
            "message",
            eventPayload,
          );
        }
        for (const v of inst.views.values()) {
          if (v.viewId !== viewId) {
            this.postEventToIframe(v.iframe, v.token, "message", eventPayload);
          }
        }
        for (const hv of inst.hudViews.values()) {
          if (`hud:${hv.hudId}` !== viewId) {
            this.postEventToHud(hv, "message", eventPayload);
          }
        }
        return true;
      }

      // ---- Audio visualizer ----
      case "audio.setVisualizerSubscribed": {
        this.requirePerm(inst, "audio.visualizer");
        const sub = Boolean(params.subscribed);
        if (viewId) {
          const v = inst.views.get(viewId);
          if (v) v.visualizerSubscribed = sub;
          else if (viewId.startsWith("hud:")) {
            const hv = inst.hudViews.get(viewId.slice(4));
            if (hv) hv.visualizerSubscribed = sub;
          }
        } else {
          inst.visualizerSubscribed = sub;
        }
        this.syncVisualizerLoop();
        return sub;
      }

      // ---- Local HTTP server ----
      case "server.start": {
        this.requirePerm(inst, "server.local");
        const serverId = String(params.id ?? params.serverId ?? "default").trim();
        const info = await tauriApi.addonServerStart(inst.id, {
          serverId,
          port: typeof params.port === "number" ? params.port : undefined,
          staticDir:
            typeof params.staticDir === "string" ? params.staticDir : undefined,
          enableRequestHandler: Boolean(params.enableRequestHandler),
        });
        useAddonStore.getState().addServerInfo(inst.id, info);
        return info;
      }
      case "server.stop": {
        this.requirePerm(inst, "server.local");
        const serverId = String(params.id ?? "default").trim();
        await tauriApi.addonServerStop(inst.id, serverId);
        useAddonStore.getState().removeServerInfo(inst.id, serverId);
        return true;
      }
      case "server.setState": {
        this.requirePerm(inst, "server.local");
        const serverId = String(params.id ?? "default").trim();
        const path = String(params.path ?? "/state");
        await tauriApi.addonServerSetState(
          inst.id,
          serverId,
          path,
          params.data ?? null,
        );
        return true;
      }
      case "server.publish": {
        this.requirePerm(inst, "server.local");
        const serverId = String(params.id ?? "default").trim();
        const event = String(params.event ?? "message");
        const dataJson =
          typeof params.data === "string"
            ? params.data
            : JSON.stringify(params.data ?? null);
        await tauriApi.addonServerPublish(inst.id, serverId, event, dataJson);
        return true;
      }
      case "server.respond": {
        this.requirePerm(inst, "server.local");
        const serverId = String(params.id ?? "default").trim();
        const requestId = String(params.requestId ?? "");
        const response = (params.response ?? {}) as {
          status?: number;
          headers?: Record<string, string>;
          body?: string;
        };
        if (!requestId) throw new Error("requestId is required");
        await tauriApi.addonServerRespond(inst.id, serverId, requestId, {
          status: typeof response.status === "number" ? response.status : 200,
          headers: response.headers,
          body:
            typeof response.body === "string"
              ? response.body
              : JSON.stringify(response.body ?? ""),
        });
        return true;
      }

      // ---- External Desktop HUD window ----
      case "hud.open": {
        this.requirePerm(inst, "hud.window");
        const hudId = String(params.id ?? "default").trim();
        const file = String(params.file ?? "").trim();
        if (!hudId || !file) {
          throw new Error("hud.open requires id and file");
        }
        const cleanPath = file.replace(/^\.\//, "").replace(/^\/+/, "");
        const html = inst.bundle.files[cleanPath];
        if (html === undefined) {
          throw new Error(`HUD HTML file '${file}' not found in addon bundle`);
        }
        const token = generateSessionToken();
        const srcdoc = buildSandboxedSrcdoc(
          {
            addonId: inst.id,
            addonName: inst.bundle.manifest.name,
            addonVersion: inst.bundle.manifest.version,
            sessionToken: token,
            approvedPermissions: inst.bundle.approvedPermissions,
            approvedNetworkDomains: inst.bundle.approvedNetworkDomains,
            mode: "hud",
            viewId: `hud:${hudId}`,
            viewData: params.data,
            initialThemeVars: getThemeVars(),
            bodyHtml: html,
          },
          inst.bundle.files,
          cleanPath,
          inst.bundle.assets,
        );
        const label = await tauriApi.addonHudOpen(inst.id, {
          hudId,
          srcdoc,
          token,
          width: typeof params.width === "number" ? params.width : 340,
          height: typeof params.height === "number" ? params.height : 120,
          x: typeof params.x === "number" ? params.x : undefined,
          y: typeof params.y === "number" ? params.y : undefined,
          position:
            typeof params.position === "string"
              ? (params.position as
                  | "top-left"
                  | "top-center"
                  | "top-right"
                  | "bottom-left"
                  | "bottom-center"
                  | "bottom-right"
                  | "center")
              : undefined,
          interactive: Boolean(params.interactive),
          alwaysOnTop:
            typeof params.alwaysOnTop === "boolean" ? params.alwaysOnTop : true,
          skipTaskbar:
            typeof params.skipTaskbar === "boolean" ? params.skipTaskbar : true,
          resizable: Boolean(params.resizable),
          autoHideMs:
            typeof params.autoHideMs === "number" ? params.autoHideMs : undefined,
        });
        inst.hudViews.set(hudId, {
          hudId,
          label,
          token,
          visualizerSubscribed: false,
        });
        return { id: hudId, label };
      }
      case "hud.update": {
        this.requirePerm(inst, "hud.window");
        const hudId = String(params.id ?? "default").trim();
        const patch = (params.patch ?? {}) as Record<string, unknown>;
        await tauriApi.addonHudUpdate(inst.id, hudId, {
          visible: typeof patch.visible === "boolean" ? patch.visible : undefined,
          width: typeof patch.width === "number" ? patch.width : undefined,
          height: typeof patch.height === "number" ? patch.height : undefined,
          x: typeof patch.x === "number" ? patch.x : undefined,
          y: typeof patch.y === "number" ? patch.y : undefined,
          alwaysOnTop:
            typeof patch.alwaysOnTop === "boolean"
              ? patch.alwaysOnTop
              : undefined,
          interactive:
            typeof patch.interactive === "boolean"
              ? patch.interactive
              : undefined,
          autoHideMs:
            typeof patch.autoHideMs === "number" ? patch.autoHideMs : undefined,
        });
        return true;
      }
      case "hud.close": {
        this.requirePerm(inst, "hud.window");
        const hudId = String(params.id ?? "default").trim();
        inst.hudViews.delete(hudId);
        await tauriApi.addonHudClose(inst.id, hudId);
        this.syncVisualizerLoop();
        return true;
      }

      default:
        throw new Error(`Unknown addon RPC method '${method}'`);
    }
  }

  private getEffectiveSettings(inst: RunningAddon): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const field of inst.bundle.manifest.settingsSchema ?? []) {
      if (field.default !== undefined) out[field.key] = field.default;
    }
    const saved = inst.storageData.__settings__;
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      Object.assign(out, saved as Record<string, unknown>);
    }
    return out;
  }

  async getAddonSettings(addonId: string): Promise<Record<string, unknown>> {
    const running = this.running.get(addonId);
    if (running) {
      return this.getEffectiveSettings(running);
    }
    const raw = await tauriApi.addonStorageGet(addonId);
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const saved = parsed.__settings__;
      return saved && typeof saved === "object" && !Array.isArray(saved)
        ? (saved as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  async updateAddonSettings(
    addonId: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    const running = this.running.get(addonId);
    if (running) {
      const cur =
        running.storageData.__settings__ &&
        typeof running.storageData.__settings__ === "object"
          ? (running.storageData.__settings__ as Record<string, unknown>)
          : {};
      running.storageData.__settings__ = { ...cur, ...patch };
      await this.saveAddonStorage(running);
      this.broadcastToAddon(
        running,
        "settings:change",
        this.getEffectiveSettings(running),
      );
      return;
    }

    const raw = await tauriApi.addonStorageGet(addonId);
    let parsed: Record<string, unknown> = {};
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        parsed = obj as Record<string, unknown>;
      }
    } catch {
      parsed = {};
    }
    const cur =
      parsed.__settings__ && typeof parsed.__settings__ === "object"
        ? (parsed.__settings__ as Record<string, unknown>)
        : {};
    parsed.__settings__ = { ...cur, ...patch };
    await tauriApi.addonStorageSet(addonId, JSON.stringify(parsed));
  }

  async resetAddonSettings(addonId: string): Promise<Record<string, unknown>> {
    const running = this.running.get(addonId);
    if (running) {
      delete running.storageData.__settings__;
      await this.saveAddonStorage(running);
      const effective = this.getEffectiveSettings(running);
      this.broadcastToAddon(running, "settings:change", effective);
      return effective;
    }

    const raw = await tauriApi.addonStorageGet(addonId);
    let parsed: Record<string, unknown> = {};
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        parsed = obj as Record<string, unknown>;
      }
    } catch {
      parsed = {};
    }
    delete parsed.__settings__;
    await tauriApi.addonStorageSet(addonId, JSON.stringify(parsed));
    return {};
  }

  dispatchSettingsAction(addonId: string, key: string): void {
    const running = this.running.get(addonId);
    if (!running) return;
    this.broadcastToAddon(running, "settings:action", { key });
  }

  async clearAddonStorage(
    addonId: string,
    preserveSettings = true,
  ): Promise<Record<string, unknown>> {
    const running = this.running.get(addonId);
    if (running) {
      const kept = preserveSettings ? running.storageData.__settings__ : undefined;
      running.storageData = kept !== undefined ? { __settings__: kept } : {};
      await this.saveAddonStorage(running);
      if (!preserveSettings) {
        this.broadcastToAddon(
          running,
          "settings:change",
          this.getEffectiveSettings(running),
        );
      }
      return { ...running.storageData };
    }

    const raw = await tauriApi.addonStorageGet(addonId);
    let kept: unknown = undefined;
    if (preserveSettings) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          kept = parsed.__settings__;
        }
      } catch {
        kept = undefined;
      }
    }
    const next: Record<string, unknown> =
      kept !== undefined ? { __settings__: kept } : {};
    await tauriApi.addonStorageSet(addonId, JSON.stringify(next));
    return next;
  }

  private postEventToIframe(
    iframe: HTMLIFrameElement,
    token: string,
    event: string,
    payload: unknown,
  ) {
    iframe.contentWindow?.postMessage(
      {
        __genesis: true,
        token,
        type: "event",
        event,
        payload,
      },
      "*",
    );
  }

  private postEventToHud(
    hv: HudRegistration,
    event: string,
    payload: unknown,
  ) {
    void tauriApi
      .addonHudSendToHud(hv.label, {
        __genesis: true,
        token: hv.token,
        type: "event",
        event,
        payload,
      })
      .catch(() => {});
  }

  private broadcastToAddon(inst: RunningAddon, event: string, payload: unknown) {
    this.postEventToIframe(inst.iframe, inst.token, event, payload);
    for (const view of inst.views.values()) {
      this.postEventToIframe(view.iframe, view.token, event, payload);
    }
    for (const hv of inst.hudViews.values()) {
      this.postEventToHud(hv, event, payload);
    }
  }

  private broadcastPermissionedEvent(
    perm: AddonPermission | null,
    event: string,
    payload: unknown,
  ) {
    for (const inst of this.running.values()) {
      if (!perm || inst.bundle.approvedPermissions.includes(perm)) {
        this.broadcastToAddon(inst, event, payload);
      }
    }
  }

  private setupHostWatchers() {
    if (!this.unsubStore) {
      const initS = useAppStore.getState();
      let prevTrackId = initS.currentTrack.id;
      let prevTrackItem = trackItemFromCurrent(initS);
      let prevDurationSec = initS.currentTrack.durationSec;
      let prevPositionSec = initS.positionSec;
      let scrobbledTrackId: string | null = null;
      let prevPlaying = initS.isPlaying;
      let prevVolume = initS.volume;
      let prevRepeat = initS.repeat;
      let prevShuffle = initS.shuffle;
      let prevQueueRef = initS.queue;
      let prevQueueIdx = initS.queueIndex;
      let prevLikedIds = new Set(initS.likedIds);
      let prevRouteKey = JSON.stringify(initS.route);
      let prevEqEnabled = initS.eqEnabled;
      let prevEqBandsKey = JSON.stringify(initS.eqBands);

      this.unsubStore = useAppStore.subscribe((state) => {
        if (state.currentTrack.id !== prevTrackId) {
          if (prevTrackItem && prevTrackId !== "idle") {
            const completed =
              prevDurationSec > 0 && prevPositionSec >= prevDurationSec - 2.5;
            this.broadcastPermissionedEvent("player.read", "track:end", {
              track: prevTrackItem,
              playedSec: prevPositionSec,
              durationSec: prevDurationSec,
              completed,
            });
          }
          prevTrackId = state.currentTrack.id;
          prevTrackItem = trackItemFromCurrent(state);
          prevDurationSec = state.currentTrack.durationSec;
          prevPositionSec = state.positionSec;
          scrobbledTrackId = null;
          this.broadcastPermissionedEvent("player.read", "track:change", {
            track: prevTrackItem,
            summary: state.currentTrack,
            coverUrl: state.currentCoverUrl,
          });
        } else {
          prevPositionSec = state.positionSec;
          prevDurationSec = state.currentTrack.durationSec;
          if (
            prevTrackItem &&
            prevTrackId !== "idle" &&
            scrobbledTrackId !== prevTrackId &&
            prevDurationSec >= 30 &&
            state.positionSec >= Math.min(240, prevDurationSec * 0.5)
          ) {
            scrobbledTrackId = prevTrackId;
            this.broadcastPermissionedEvent("player.read", "track:scrobble", {
              track: prevTrackItem,
              playedSec: state.positionSec,
              durationSec: prevDurationSec,
            });
          }
        }

        if (state.likedIds !== prevLikedIds) {
          const added: string[] = [];
          const removed: string[] = [];
          for (const id of state.likedIds) {
            if (!prevLikedIds.has(id)) added.push(id);
          }
          for (const id of prevLikedIds) {
            if (!state.likedIds.has(id)) removed.push(id);
          }
          prevLikedIds = new Set(state.likedIds);
          if (added.length + removed.length <= 5) {
            for (const trackId of added) {
              this.broadcastPermissionedEvent("library.read", "library:like", {
                trackId,
                liked: true,
              });
            }
            for (const trackId of removed) {
              this.broadcastPermissionedEvent("library.read", "library:like", {
                trackId,
                liked: false,
              });
            }
          }
        }

        const routeKey = JSON.stringify(state.route);
        if (routeKey !== prevRouteKey) {
          prevRouteKey = routeKey;
          this.broadcastPermissionedEvent("ui.slots", "route:change", {
            view: state.route.view,
            params: state.route,
          });
        }

        const eqBandsKey = JSON.stringify(state.eqBands);
        if (state.eqEnabled !== prevEqEnabled || eqBandsKey !== prevEqBandsKey) {
          prevEqEnabled = state.eqEnabled;
          prevEqBandsKey = eqBandsKey;
          this.broadcastPermissionedEvent("eq.control", "eq:change", {
            enabled: state.eqEnabled,
            bands: state.eqBands,
          });
        }

        const now = Date.now();
        const stateChanged =
          state.isPlaying !== prevPlaying ||
          state.volume !== prevVolume ||
          state.repeat !== prevRepeat ||
          state.shuffle !== prevShuffle;

        if (stateChanged || now - this.lastPositionEmitMs >= 1000) {
          prevPlaying = state.isPlaying;
          prevVolume = state.volume;
          prevRepeat = state.repeat;
          prevShuffle = state.shuffle;
          this.lastPositionEmitMs = now;
          this.broadcastPermissionedEvent("player.read", "playback:state", {
            isPlaying: state.isPlaying,
            positionSec: state.positionSec,
            durationSec: state.currentTrack.durationSec,
            volume: state.volume,
            repeatMode: state.repeat,
            shuffle: state.shuffle,
          });
          this.syncVisualizerLoop();
        }

        if (state.queue !== prevQueueRef || state.queueIndex !== prevQueueIdx) {
          prevQueueRef = state.queue;
          prevQueueIdx = state.queueIndex;
          this.broadcastPermissionedEvent("queue.read", "queue:change", {
            queue: state.queue,
            index: state.queueIndex,
          });
        }
      });
    }

    if (!this.themeObserver && typeof document !== "undefined") {
      this.themeObserver = new MutationObserver(() => {
        const vars = getThemeVars();
        this.broadcastPermissionedEvent(null, "theme:change", vars);
      });
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "style", "class"],
      });
    }
  }

  private syncVisualizerLoop() {
    const anySubscribed = Array.from(this.running.values()).some(
      (inst) =>
        inst.bundle.approvedPermissions.includes("audio.visualizer") &&
        (inst.visualizerSubscribed ||
          Array.from(inst.views.values()).some((v) => v.visualizerSubscribed) ||
          Array.from(inst.hudViews.values()).some((hv) => hv.visualizerSubscribed)),
    );
    const isPlaying = useAppStore.getState().isPlaying;

    if (anySubscribed && isPlaying) {
      if (this.visualizerRaf === null) {
        const tick = (ts: number) => {
          if (ts - this.lastVisualizerEmitMs >= 33) {
            this.lastVisualizerEmitMs = ts;
            const bins = audioEngine.getFrequencyData();
            const energy = audioEngine.getAudioEnergy();
            const payload = { bins, energy };
            for (const inst of this.running.values()) {
              if (!inst.bundle.approvedPermissions.includes("audio.visualizer")) {
                continue;
              }
              if (inst.visualizerSubscribed) {
                this.postEventToIframe(
                  inst.iframe,
                  inst.token,
                  "audio:frame",
                  payload,
                );
              }
              for (const v of inst.views.values()) {
                if (v.visualizerSubscribed) {
                  this.postEventToIframe(v.iframe, v.token, "audio:frame", payload);
                }
              }
              for (const hv of inst.hudViews.values()) {
                if (hv.visualizerSubscribed) {
                  this.postEventToHud(hv, "audio:frame", payload);
                }
              }
            }
          }
          this.visualizerRaf = window.requestAnimationFrame(tick);
        };
        this.visualizerRaf = window.requestAnimationFrame(tick);
      }
    } else if (this.visualizerRaf !== null) {
      window.cancelAnimationFrame(this.visualizerRaf);
      this.visualizerRaf = null;
    }
  }

  async init(): Promise<void> {
    if (!isTauriRuntime()) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      if (!this.initialized) {
        window.addEventListener("message", this.onWindowMessage);
        this.setupHostWatchers();
        void listen<{ addonId: string }>("addon:dev-changed", (ev) => {
          const id = ev.payload?.addonId;
          if (!id || !useAddonStore.getState().devMode) return;
          const running = this.running.get(id);
          if (running) {
            const name = running.bundle.manifest.name;
            void this.reloadAddon(id).then(() => {
              const toastId = useAddonStore.getState().pushToast({
                addonId: id,
                addonName: "Hot-Reload",
                message: `Reloaded ${name}`,
                kind: "info",
              });
              window.setTimeout(() => {
                useAddonStore.getState().dismissToast(toastId);
              }, 2400);
            });
          } else {
            void this.refresh();
          }
        });

        void listen<{
          addonId: string;
          wsId: string;
          kind: "open" | "message" | "close" | "error";
          data?: string;
          isBase64?: boolean;
          code?: number | null;
          reason?: string;
          error?: string;
        }>("addon-ws:event", (ev) => {
          const p = ev.payload;
          if (!p) return;
          const inst = this.running.get(p.addonId);
          if (!inst) return;
          this.broadcastToAddon(inst, `ws:${p.kind}`, {
            wsId: p.wsId,
            data: p.data,
            isBase64: p.isBase64,
            code: p.code,
            reason: p.reason,
            error: p.error,
          });
        });

        void listen<{
          addonId: string;
          serverId: string;
          requestId: string;
          method: string;
          path: string;
          query: string;
          headers: Record<string, string>;
          body: string;
        }>("addon-server:request", (ev) => {
          const p = ev.payload;
          if (!p) return;
          const inst = this.running.get(p.addonId);
          if (!inst || !inst.bundle.approvedPermissions.includes("server.local")) {
            return;
          }
          this.broadcastToAddon(inst, "server:request", {
            serverId: p.serverId,
            requestId: p.requestId,
            method: p.method,
            path: p.path,
            query: p.query,
            headers: p.headers,
            body: p.body,
          });
        });

        void listen<{
          addonId: string;
          hudId: string;
          label: string;
          token: string;
          msg: Record<string, unknown>;
        }>("addon-hud:from-hud", (ev) => {
          const p = ev.payload;
          if (!p || !p.msg) return;
          const inst = this.running.get(p.addonId);
          const hv = inst?.hudViews.get(p.hudId);
          if (!inst || !hv || hv.token !== p.token) return;
          const msg = p.msg;
          if (msg.type === "log") {
            const lvl =
              msg.level === "warn" || msg.level === "error" || msg.level === "info"
                ? msg.level
                : "log";
            useAddonStore
              .getState()
              .pushLog(
                inst.id,
                lvl,
                `hud:${p.hudId}`,
                String(msg.message ?? ""),
              );
          } else if (msg.type === "rpc") {
            const id = msg.id;
            const method = String(msg.method ?? "");
            const params = (msg.params && typeof msg.params === "object"
              ? msg.params
              : {}) as Record<string, unknown>;
            void this.handleRpc(
              inst,
              `hud:${p.hudId}`,
              `hud:${p.hudId}`,
              method,
              params,
            )
              .then((result) => {
                void tauriApi.addonHudSendToHud(hv.label, {
                  __genesis: true,
                  token: hv.token,
                  type: "rpc-res",
                  id,
                  ok: true,
                  result,
                });
              })
              .catch((err) => {
                void tauriApi.addonHudSendToHud(hv.label, {
                  __genesis: true,
                  token: hv.token,
                  type: "rpc-res",
                  id,
                  ok: false,
                  error: err instanceof Error ? err.message : String(err),
                });
              });
          }
        });
        this.initialized = true;
      }
      let bootSafeMode = false;
      try {
        const boot = await tauriApi.addonMarkBootStart();
        bootSafeMode = boot.safeMode;
        if (boot.safeMode) {
          useAddonStore.getState().setSafeMode(true, boot.reason);
        }
      } catch {
        // Proceed without blocking startup if boot guard call fails
      }
      await this.refresh();
      if (!bootSafeMode) {
        if (this.bootHealthyTimer !== null) {
          window.clearTimeout(this.bootHealthyTimer);
        }
        this.bootHealthyTimer = window.setTimeout(() => {
          this.bootHealthyTimer = null;
          void tauriApi.addonMarkBootHealthy().catch(() => {});
        }, 5000);
      }
      void this.checkUpdates(true, { silent: true }).catch(() => {});
      if (this.autoUpdateInterval === null) {
        this.autoUpdateInterval = window.setInterval(() => {
          void this.checkUpdates(false, { silent: true }).catch(() => {});
        }, 60 * 60 * 1000);
      }
    })();

    return this.initPromise;
  }

  setAuthPaused(paused: boolean) {
    if (this.authPaused === paused) return;
    this.authPaused = paused;
    if (paused) {
      this.stopAll();
    } else if (this.initialized) {
      void this.reconcileRunningAddons();
    }
  }

  async refresh(): Promise<void> {
    if (!isTauriRuntime()) return;
    useAddonStore.getState().setLoading(true);
    try {
      const list = await tauriApi.addonList();
      useAddonStore.getState().setListData(list);
      await this.reconcileRunningAddons();
    } finally {
      useAddonStore.getState().setLoading(false);
    }
  }

  private async reconcileRunningAddons(): Promise<void> {
    const { globalEnabled, addons } = useAddonStore.getState();
    if (!globalEnabled || this.authPaused) {
      this.stopAll();
      return;
    }

    const shouldRunIds = new Set(
      addons
        .filter(
          (a) =>
            a.valid && a.compatible && a.enabled && !a.needsPermissionApproval,
        )
        .map((a) => a.id),
    );

    for (const id of Array.from(this.running.keys())) {
      if (!shouldRunIds.has(id)) {
        this.stopAddon(id);
      }
    }

    for (const addon of addons) {
      if (shouldRunIds.has(addon.id) && !this.running.has(addon.id)) {
        await this.startAddon(addon.id);
      }
    }
  }

  async startAddon(addonId: string): Promise<void> {
    if (!isTauriRuntime() || this.authPaused) return;
    this.stopAddon(addonId);

    try {
      const bundle = await tauriApi.addonGetBundle(addonId);
      if (this.authPaused) return;
      const rawStorage = await tauriApi.addonStorageGet(addonId);
      if (this.authPaused) return;
      let storageData: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(rawStorage);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          storageData = parsed as Record<string, unknown>;
        }
      } catch {
        storageData = {};
      }

      let styleEl: HTMLStyleElement | null = null;
      if (
        bundle.styles.length > 0 &&
        bundle.approvedPermissions.includes("ui.css")
      ) {
        const combinedCss = bundle.styles
          .map((s) =>
            sanitizeAddonCss(
              s.css,
              bundle.approvedPermissions,
              bundle.approvedNetworkDomains,
            ),
          )
          .join("\n\n");
        if (combinedCss.trim()) {
          styleEl = document.createElement("style");
          styleEl.setAttribute("data-genesis-addon-css", addonId);
          styleEl.textContent = combinedCss;
          document.head.appendChild(styleEl);
        }
      }

      const token = generateSessionToken();
      const iframe = document.createElement("iframe");
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.setAttribute("data-genesis-addon-bg", addonId);
      iframe.srcdoc = buildSandboxedSrcdoc({
        addonId,
        addonName: bundle.manifest.name,
        addonVersion: bundle.manifest.version,
        sessionToken: token,
        approvedPermissions: bundle.approvedPermissions,
        approvedNetworkDomains: bundle.approvedNetworkDomains,
        mode: "background",
        initialThemeVars: getThemeVars(),
        scriptCode: bundle.mainCode,
      });

      const container = this.ensureHostContainer();
      this.running.set(addonId, {
        id: addonId,
        bundle,
        token,
        iframe,
        styleEl,
        dynamicStyleEl: null,
        storageData,
        views: new Map(),
        hudViews: new Map(),
        visualizerSubscribed: false,
        bgReady: false,
      });
      container.appendChild(iframe);

      useAddonStore.getState().setAddonStatus(addonId, "running");
      useAddonStore
        .getState()
        .pushLog(
          addonId,
          "info",
          "runtime",
          `Started ${bundle.manifest.name} v${bundle.manifest.version}`,
        );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useAddonStore.getState().setAddonStatus(addonId, "error", msg);
      useAddonStore.getState().pushLog(addonId, "error", "runtime", msg);
    }
  }

  stopAddon(addonId: string): void {
    const inst = this.running.get(addonId);
    if (inst) {
      inst.iframe.remove();
      inst.styleEl?.remove();
      inst.dynamicStyleEl?.remove();
      inst.views.clear();
      inst.hudViews.clear();
      this.running.delete(addonId);
    }
    for (const [reqId, pending] of this.pendingLyricsRequests.entries()) {
      if (pending.addonId === addonId) {
        window.clearTimeout(pending.timer);
        this.pendingLyricsRequests.delete(reqId);
        pending.resolve(null);
      }
    }
    this.rateLimiter.reset(addonId);
    if (isTauriRuntime()) {
      void tauriApi.addonServerStopAll(addonId).catch(() => {});
      void tauriApi.addonHudCloseAll(addonId).catch(() => {});
      void tauriApi.addonWsCloseAll(addonId).catch(() => {});
    }
    const activeModal = useAddonStore.getState().activeModal;
    if (activeModal && activeModal.addonId === addonId) {
      if (activeModal.kind === "confirm") activeModal.resolve(false);
      else activeModal.resolve();
    }
    useAddonStore.getState().clearAddonSlots(addonId);
    useAddonStore.getState().setAddonStatus(addonId, "stopped");
    this.syncVisualizerLoop();
  }

  stopAll(): void {
    for (const id of Array.from(this.running.keys())) {
      this.stopAddon(id);
    }
  }

  async reloadAddon(addonId: string): Promise<void> {
    this.stopAddon(addonId);
    await this.refresh();
  }

  async reloadAll(): Promise<void> {
    this.stopAll();
    await this.refresh();
  }

  async setGlobalEnabled(enabled: boolean): Promise<void> {
    await tauriApi.addonSetGlobalEnabled(enabled);
    await this.refresh();
  }

  async setDevMode(enabled: boolean): Promise<void> {
    await tauriApi.addonSetDevMode(enabled);
    await this.refresh();
  }

  async setAutoUpdate(enabled: boolean): Promise<void> {
    await tauriApi.addonSetAutoUpdate(enabled);
    await this.refresh();
    if (enabled) {
      void this.checkUpdates(true, { silent: true }).catch(() => {});
    }
  }

  async triggerEmergencySafeMode(): Promise<void> {
    if (this.bootHealthyTimer !== null) {
      window.clearTimeout(this.bootHealthyTimer);
      this.bootHealthyTimer = null;
    }
    if (isTauriRuntime()) {
      try {
        await this.setGlobalEnabled(false);
      } catch {
        this.stopAll();
      }
    } else {
      this.stopAll();
    }
    const toastId = useAddonStore.getState().pushToast({
      addonId: "__system__",
      addonName: "Safe Mode",
      message: i18n.t("addons.safe_mode_hotkey_toast", {
        defaultValue:
          "All addons disabled (Safe Mode). Re-enable in Settings → Addons.",
      }),
      kind: "warning",
    });
    window.setTimeout(() => {
      useAddonStore.getState().dismissToast(toastId);
    }, 6000);
  }

  async setAddonEnabled(
    addonId: string,
    enabled: boolean,
    approvePermissions: boolean,
  ): Promise<void> {
    await tauriApi.addonSetEnabled(addonId, enabled, approvePermissions);
    await this.refresh();
  }

  async installZip(base64Data: string): Promise<InstalledAddon> {
    const installed = await tauriApi.addonInstallZip(base64Data);
    useAddonStore.getState().removeUpdate(installed.id);
    this.stopAddon(installed.id);
    await this.refresh();
    return installed;
  }

  private handleOpenedAddonResult(installed: InstalledAddon): void {
    const addonTitle = i18n.t("addons.title", { defaultValue: "Аддоны" });
    const name = installed.manifest?.name ?? installed.id;
    const version = installed.manifest?.version ?? "";
    if (installed.valid && installed.compatible && !installed.enabled) {
      useAddonStore.getState().setPendingPermissionAddon(installed);
      return;
    }
    if (installed.valid && installed.compatible && installed.enabled) {
      const label = version ? `${name} v${version}` : name;
      this.pushSystemToast(
        addonTitle,
        i18n.t("addons.file_updated_toast", {
          name: label,
          defaultValue: `Аддон обновлён: ${label}`,
        }),
        "success",
        4500,
      );
      return;
    }
    const reason =
      installed.incompatibleReason ??
      installed.error ??
      i18n.t("addons.file_install_error_toast", {
        error: "Несовместимый или повреждённый пакет аддона",
        defaultValue: "Не удалось установить аддон: несовместимый или повреждённый пакет",
      });
    this.pushSystemToast(addonTitle, reason, "warning", 5500);
  }

  async installFromFile(
    filePath: string,
    deleteAfterInstall = true,
  ): Promise<InstalledAddon | null> {
    if (!isTauriRuntime()) return null;
    const normalizedKey = filePath.trim().replace(/^"+|"+$/g, "").toLowerCase();
    if (!normalizedKey || this.installingFilesInFlight.has(normalizedKey)) {
      return null;
    }
    this.installingFilesInFlight.add(normalizedKey);
    try {
      const installed = await tauriApi.addonInstallFromFile(
        filePath,
        deleteAfterInstall,
      );
      useAddonStore.getState().removeUpdate(installed.id);
      this.stopAddon(installed.id);
      await this.refresh();
      this.handleOpenedAddonResult(installed);
      return installed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.pushSystemToast(
        i18n.t("addons.title", { defaultValue: "Аддоны" }),
        i18n.t("addons.file_install_error_toast", {
          error: msg,
          defaultValue: `Не удалось установить аддон: ${msg}`,
        }),
        "error",
        5500,
      );
      return null;
    } finally {
      this.installingFilesInFlight.delete(normalizedKey);
    }
  }

  async installFromBase64Package(
    base64Data: string,
  ): Promise<InstalledAddon | null> {
    if (!isTauriRuntime() || !base64Data.trim()) return null;
    try {
      const installed = await this.installZip(base64Data);
      this.handleOpenedAddonResult(installed);
      return installed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.pushSystemToast(
        i18n.t("addons.title", { defaultValue: "Аддоны" }),
        i18n.t("addons.file_install_error_toast", {
          error: msg,
          defaultValue: `Не удалось установить аддон: ${msg}`,
        }),
        "error",
        5500,
      );
      return null;
    }
  }

  async installFromUrl(
    url: string,
    expectedSha256?: string | null,
    registryUrl?: string | null,
  ): Promise<InstalledAddon> {
    const installed = await tauriApi.addonInstallFromUrl(
      url,
      expectedSha256,
      registryUrl,
    );
    useAddonStore.getState().removeUpdate(installed.id);
    this.stopAddon(installed.id);
    await this.refresh();
    return installed;
  }

  async fetchCatalog(force = false): Promise<void> {
    if (!isTauriRuntime()) return;
    useAddonStore.getState().setCatalogLoading(true);
    try {
      const catalog = await tauriApi.addonFetchCatalog(force);
      useAddonStore.getState().setCatalog(catalog);

      const { addons, updates, autoUpdate, safeMode } = useAddonStore.getState();
      const installedById = new Map<string, InstalledAddon>();
      for (const a of addons) installedById.set(a.id, a);

      let hasOutdated = false;
      const mergedUpdates = { ...updates };
      for (const cat of catalog.addons) {
        if (!cat.compatible) continue;
        const inst = installedById.get(cat.id);
        const curVer = inst?.manifest?.version;
        if (!curVer) continue;
        if (isNewerAddonVersion(curVer, cat.version)) {
          hasOutdated = true;
          const existing = mergedUpdates[cat.id];
          if (!existing || isNewerAddonVersion(existing.latestVersion, cat.version)) {
            mergedUpdates[cat.id] = {
              addonId: cat.id,
              currentVersion: curVer,
              latestVersion: cat.version,
              downloadUrl: cat.downloadUrl,
              sha256: cat.sha256 ?? null,
              registryUrl: cat.registryUrl,
              notes: existing?.notes ?? null,
              requiresPermissionApproval: existing?.requiresPermissionApproval,
            };
          }
        }
      }
      if (hasOutdated) {
        useAddonStore.getState().setUpdates(Object.values(mergedUpdates));
        if (autoUpdate && !safeMode) {
          void this.checkUpdates(force, { silent: true }).catch(() => {});
        }
      }
    } finally {
      useAddonStore.getState().setCatalogLoading(false);
    }
  }

  async addRegistry(url: string): Promise<void> {
    await tauriApi.addonAddRegistry(url);
    await this.refresh();
    await this.fetchCatalog(true);
  }

  async removeRegistry(url: string): Promise<void> {
    await tauriApi.addonRemoveRegistry(url);
    await this.refresh();
    await this.fetchCatalog(true);
  }

  private pushSystemToast(
    addonName: string,
    message: string,
    kind: "info" | "success" | "warning" | "error",
    durationMs = 4500,
  ): void {
    const toastId = useAddonStore.getState().pushToast({
      addonId: "__system__",
      addonName,
      message,
      kind,
    });
    window.setTimeout(() => {
      useAddonStore.getState().dismissToast(toastId);
    }, durationMs);
  }

  async checkUpdates(
    force = false,
    opts?: { silent?: boolean },
  ): Promise<AddonUpdateCheckSummary> {
    if (!isTauriRuntime()) {
      return { checked: false, foundCount: 0, autoUpdatedIds: [], pendingCount: 0 };
    }

    if (this.updateCheckInFlight) {
      if (!force) {
        return this.updateCheckInFlight;
      }
      await this.updateCheckInFlight.catch(() => {});
    }

    const LAST_KEY = "genesis_addons_last_update_check";
    const THIRTY_MIN_MS = 30 * 60 * 1000;
    if (!force) {
      try {
        const last = Number(localStorage.getItem(LAST_KEY) ?? "0");
        if (last > 0 && Date.now() - last < THIRTY_MIN_MS) {
          const pendingCount = Object.keys(useAddonStore.getState().updates).length;
          return {
            checked: false,
            foundCount: pendingCount,
            autoUpdatedIds: [],
            pendingCount,
          };
        }
      } catch {
        // ignore storage errors
      }
    }

    const run = (async (): Promise<AddonUpdateCheckSummary> => {
      useAddonStore.getState().setCheckingUpdates(true);
      const autoUpdatedIds: string[] = [];
      const autoUpdatedLabels: string[] = [];
      try {
        const list = await tauriApi.addonCheckUpdates(force);
        useAddonStore.getState().setUpdates(list);
        try {
          localStorage.setItem(LAST_KEY, String(Date.now()));
        } catch {
          // ignore
        }

        const { autoUpdate, safeMode, addons } = useAddonStore.getState();
        const addonNameById = new Map<string, string>();
        for (const a of addons) {
          addonNameById.set(a.id, a.manifest?.name ?? a.id);
        }

        if (autoUpdate && !safeMode && list.length > 0) {
          for (const upd of list) {
            if (upd.requiresPermissionApproval) continue;
            useAddonStore.getState().setAddonUpdating(upd.addonId, true);
            try {
              const res = await tauriApi.addonAutoInstallUpdate(
                upd.addonId,
                upd.downloadUrl,
                upd.sha256,
                upd.registryUrl,
              );
              if (res.status === "updated") {
                useAddonStore.getState().removeUpdate(upd.addonId);
                this.stopAddon(upd.addonId);
                autoUpdatedIds.push(upd.addonId);
                const label =
                  res.addon?.manifest?.name ??
                  addonNameById.get(upd.addonId) ??
                  upd.addonId;
                const ver = res.addon?.manifest?.version ?? upd.latestVersion;
                autoUpdatedLabels.push(`${label} v${ver}`);
              } else if (res.status === "needs_permission_approval") {
                useAddonStore.getState().markUpdateRequiresApproval(upd.addonId);
              } else if (
                res.status === "incompatible" ||
                res.status === "already_up_to_date" ||
                res.status === "uninstalled"
              ) {
                useAddonStore.getState().removeUpdate(upd.addonId);
              }
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              useAddonStore
                .getState()
                .pushLog(
                  upd.addonId,
                  "warn",
                  "updater",
                  `Auto-update failed: ${msg}`,
                );
            } finally {
              useAddonStore.getState().setAddonUpdating(upd.addonId, false);
            }
          }

          if (autoUpdatedIds.length > 0) {
            await this.refresh();
            if (useAddonStore.getState().catalog !== null) {
              void this.fetchCatalog(false).catch(() => {});
            }
            const toastMsg =
              autoUpdatedLabels.length === 1
                ? i18n.t("addons.auto_updated_single_toast", {
                    name: autoUpdatedLabels[0],
                    defaultValue: `Обновлён аддон: ${autoUpdatedLabels[0]}`,
                  })
                : i18n.t("addons.auto_updated_many_toast", {
                    count: autoUpdatedLabels.length,
                    defaultValue: `Автоматически обновлено аддонов: ${autoUpdatedLabels.length}`,
                  });
            this.pushSystemToast(
              i18n.t("addons.title", { defaultValue: "Аддоны" }),
              toastMsg,
              "success",
              4500,
            );
          }
        }

        const pendingCount = Object.keys(useAddonStore.getState().updates).length;
        if (!opts?.silent) {
          if (list.length === 0 && autoUpdatedIds.length === 0) {
            this.pushSystemToast(
              i18n.t("addons.title", { defaultValue: "Аддоны" }),
              i18n.t("addons.up_to_date_toast", {
                defaultValue: "Все установленные аддоны актуальны",
              }),
              "info",
              3500,
            );
          } else if (pendingCount > 0) {
            this.pushSystemToast(
              i18n.t("addons.title", { defaultValue: "Аддоны" }),
              i18n.t("addons.updates_available_toast", {
                count: pendingCount,
                defaultValue: `Доступно обновлений аддонов: ${pendingCount}`,
              }),
              "info",
              4500,
            );
          }
        }

        return {
          checked: true,
          foundCount: list.length,
          autoUpdatedIds,
          pendingCount,
        };
      } finally {
        useAddonStore.getState().setCheckingUpdates(false);
      }
    })();

    this.updateCheckInFlight = run;
    try {
      return await run;
    } finally {
      if (this.updateCheckInFlight === run) {
        this.updateCheckInFlight = null;
      }
    }
  }

  async uninstallAddon(addonId: string): Promise<void> {
    this.pendingDeepLinks.delete(addonId);
    this.stopAddon(addonId);
    await tauriApi.addonUninstall(addonId);
    await this.refresh();
  }

  getRunningBundle(addonId: string): AddonBundle | null {
    return this.running.get(addonId)?.bundle ?? null;
  }

  buildViewSrcdoc(
    addonId: string,
    filePath: string,
    viewId: string,
    viewData?: unknown,
  ): { srcdoc: string; token: string } | null {
    const inst = this.running.get(addonId);
    if (!inst) return null;
    const cleanPath = filePath.replace(/^\.\//, "").replace(/^\/+/, "");
    const html = inst.bundle.files[cleanPath];
    if (html === undefined) return null;
    const token = generateSessionToken();
    const srcdoc = buildSandboxedSrcdoc(
      {
        addonId,
        addonName: inst.bundle.manifest.name,
        addonVersion: inst.bundle.manifest.version,
        sessionToken: token,
        approvedPermissions: inst.bundle.approvedPermissions,
        approvedNetworkDomains: inst.bundle.approvedNetworkDomains,
        mode: "view",
        viewId,
        viewData,
        initialThemeVars: getThemeVars(),
        bodyHtml: html,
      },
      inst.bundle.files,
      cleanPath,
      inst.bundle.assets,
    );
    return { srcdoc, token };
  }

  registerViewIframe(
    addonId: string,
    viewId: string,
    iframe: HTMLIFrameElement,
    token: string,
  ): () => void {
    const inst = this.running.get(addonId);
    if (!inst) return () => {};
    inst.views.set(viewId, {
      viewId,
      iframe,
      token,
      visualizerSubscribed: false,
    });
    return () => {
      const cur = this.running.get(addonId);
      if (cur && cur.views.get(viewId)?.iframe === iframe) {
        cur.views.delete(viewId);
        this.syncVisualizerLoop();
      }
    };
  }

  dispatchUiAction(
    addonId: string,
    payload: {
      kind:
        | "playerBar"
        | "contextMenu"
        | "albumContextMenu"
        | "artistContextMenu"
        | "playlistContextMenu"
        | "statusBadge"
        | "trackBadge";
      id: string;
      track?: TrackItem;
      item?: unknown;
    },
  ) {
    const inst = this.running.get(addonId);
    if (!inst || !inst.bundle.approvedPermissions.includes("ui.slots")) return;
    this.broadcastToAddon(inst, "ui:action", payload);
  }

  dispatchDeepLink(
    addonId: string,
    payload: DeepLinkPayload,
  ): boolean {
    const inst = this.running.get(addonId);
    if (inst && inst.bgReady) {
      this.broadcastToAddon(inst, "deepLink", payload);
      return true;
    }
    const now = Date.now();
    if (this.pendingDeepLinks.size > 32) {
      for (const id of Array.from(this.pendingDeepLinks.keys())) {
        this.prunePendingDeepLinks(id, now);
      }
    }
    const queue = this.prunePendingDeepLinks(addonId, now);
    queue.push({ payload, queuedAt: now });
    while (queue.length > MAX_PENDING_DEEP_LINKS_PER_ADDON) {
      queue.shift();
    }
    this.pendingDeepLinks.set(addonId, queue);
    return true;
  }

  dispatchHotkey(addonId: string, id: string) {
    const inst = this.running.get(addonId);
    if (!inst || !inst.bundle.approvedPermissions.includes("ui.hotkeys")) return;
    this.broadcastToAddon(inst, "hotkey:trigger", { id });
  }

  notifyLyricsChanged(payload: {
    trackId: string;
    hasLyrics: boolean;
    synced: boolean;
    source: string | null;
  }) {
    this.broadcastPermissionedEvent("lyrics.read", "lyrics:change", payload);
  }

  getAddonSvgIcon(addonId: string, iconPath: string): string | null {
    const inst = this.running.get(addonId);
    if (!inst) return null;
    const clean = iconPath.replace(/^\.\//, "").replace(/^\/+/, "");
    return inst.bundle.files[clean] ?? null;
  }

  requestAddonLyrics(
    addonId: string,
    providerId: string,
    track: {
      id: string;
      title: string;
      artist: string;
      album: string;
      durationSec: number;
    },
    timeoutMs = 4000,
  ): Promise<TrackLyrics | null> {
    const inst = this.running.get(addonId);
    if (!inst || !inst.bundle.approvedPermissions.includes("lyrics.provider")) {
      return Promise.resolve(null);
    }
    const requestId = `lyr-${this.nextLyricsReqId++}`;
    return new Promise<TrackLyrics | null>((resolve) => {
      const timer = window.setTimeout(() => {
        this.pendingLyricsRequests.delete(requestId);
        resolve(null);
      }, timeoutMs);
      this.pendingLyricsRequests.set(requestId, { addonId, timer, resolve });
      this.broadcastToAddon(inst, "lyrics:request", {
        requestId,
        providerId,
        track,
      });
    });
  }
}

export const addonRuntime = new AddonRuntimeManager();
