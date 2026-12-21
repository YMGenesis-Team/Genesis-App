import { tauriApi, type TrackItem } from "../api/tauriApi";
import { useAppStore } from "../store/appStore";

export type AndroidWidgetKind =
  | "player_compact"
  | "player_large"
  | "my_wave"
  | "stats"
  | "pinned_item";

export type WidgetEntityType = "track" | "album" | "artist";

export interface WidgetPinnedEntity {
  type: WidgetEntityType;
  id: string;
  albumId?: string;
  title: string;
  subtitle: string;
  coverUrl?: string | null;
}

interface AndroidWidgetsBridge {
  isSupported?: () => boolean;
  canPinWidgets?: () => boolean;
  setLanguage?: (lang: string) => void;
  updateWaveState?: (isWave: boolean, waveLabel: string) => void;
  updateStatsSnapshot?: (json: string) => void;
  updatePickerCatalog?: (json: string) => void;
  requestPinWidget?: (kind: string) => boolean;
  pinEntityWidget?: (
    type: string,
    id: string,
    albumId: string,
    title: string,
    subtitle: string,
    coverUrl: string,
  ) => boolean;
  consumePendingCommand?: () => string | null;
}

declare global {
  interface Window {
    AndroidWidgets?: AndroidWidgetsBridge;
    __genesisWidgetCommand?: (commandJson: string) => void;
  }
}

function getBridge(): AndroidWidgetsBridge | null {
  if (typeof window === "undefined") return null;
  const b = window.AndroidWidgets;
  if (!b || (typeof b.isSupported === "function" && !b.isSupported())) {
    return null;
  }
  return b;
}

export function hasAndroidWidgets(): boolean {
  return getBridge() !== null;
}

export function canPinAndroidWidgets(): boolean {
  const b = getBridge();
  if (!b || typeof b.canPinWidgets !== "function") return false;
  try {
    return Boolean(b.canPinWidgets());
  } catch {
    return false;
  }
}

export function syncWidgetLanguage(lang: string): void {
  const b = getBridge();
  if (!b?.setLanguage) return;
  try {
    b.setLanguage(lang.toLowerCase().startsWith("en") ? "en" : "ru");
  } catch {
    // ignore bridge failure
  }
}

export function syncWidgetWaveState(isWave: boolean, waveLabel?: string | null): void {
  const b = getBridge();
  if (!b?.updateWaveState) return;
  try {
    b.updateWaveState(Boolean(isWave), waveLabel ?? "");
  } catch {
    // ignore bridge failure
  }
}

export function requestPinWidget(kind: AndroidWidgetKind): boolean {
  const b = getBridge();
  if (!b?.requestPinWidget) return false;
  try {
    return Boolean(b.requestPinWidget(kind));
  } catch {
    return false;
  }
}

export function pinEntityToHomeScreen(entity: WidgetPinnedEntity): boolean {
  const b = getBridge();
  if (!b?.pinEntityWidget) return false;
  try {
    return Boolean(
      b.pinEntityWidget(
        entity.type,
        String(entity.id),
        String(entity.albumId ?? ""),
        entity.title,
        entity.subtitle,
        entity.coverUrl ?? "",
      ),
    );
  } catch {
    return false;
  }
}

let lastStatsSyncMs = 0;

export async function refreshAndroidWidgetStats(force = false): Promise<void> {
  const b = getBridge();
  if (!b?.updateStatsSnapshot) return;
  const now = Date.now();
  if (!force && now - lastStatsSyncMs < 30_000) return;
  lastStatsSyncMs = now;

  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todayStartUnix = Math.floor(startOfDay.getTime() / 1000);

    const periods = ["today", "week", "month", "all"] as const;
    const payload: Record<
      string,
      {
        totalSeconds: number;
        totalPlays: number;
        streakDays: number;
        topArtist: string;
        topTrackTitle: string;
        topTrackArtist: string;
        updatedAt: number;
      }
    > = {};

    await Promise.all(
      periods.map(async (period) => {
        try {
          const stats = await tauriApi.getListeningStats(period, {
            todayStartUnix,
          });
          payload[period] = {
            totalSeconds: Math.round(stats.totalSeconds ?? 0),
            totalPlays: Math.round(stats.totalPlays ?? 0),
            streakDays: Math.round(stats.streakDays ?? 0),
            topArtist: stats.topArtists?.[0]?.artist ?? "",
            topTrackTitle: stats.topTracks?.[0]?.title ?? "",
            topTrackArtist: stats.topTracks?.[0]?.artist ?? "",
            updatedAt: now,
          };
        } catch {
          // skip failed period
        }
      }),
    );

    if (Object.keys(payload).length > 0) {
      b.updateStatsSnapshot(JSON.stringify(payload));
    }
  } catch {
    // ignore stats sync failure
  }
}

export function syncWidgetPickerCatalog(): void {
  const b = getBridge();
  if (!b?.updatePickerCatalog) return;

  try {
    const state = useAppStore.getState();
    const seen = new Set<string>();
    const items: WidgetPinnedEntity[] = [];

    const push = (item: WidgetPinnedEntity) => {
      if (!item.id || !item.title) return;
      const key = `${item.type}:${item.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };

    // 1. Current track first
    if (state.currentTrack) {
      push({
        type: "track",
        id: state.currentTrack.id,
        albumId: state.currentAlbumId ? String(state.currentAlbumId) : "",
        title: state.currentTrack.title,
        subtitle: state.currentTrack.artist,
        coverUrl: state.currentCoverUrl,
      });
    }

    // 2. Liked albums
    for (const album of state.likedAlbums.slice(0, 60)) {
      push({
        type: "album",
        id: String(album.id),
        title: album.title,
        subtitle: album.artists.map((a) => a.name).join(", "),
        coverUrl: album.coverUrl,
      });
    }

    // 3. Collect artists from liked tracks & albums
    for (const album of state.likedAlbums.slice(0, 40)) {
      for (const artist of album.artists) {
        push({
          type: "artist",
          id: String(artist.id),
          title: artist.name,
          subtitle: "",
          coverUrl: artist.coverUrl ?? album.coverUrl,
        });
      }
    }

    for (const tr of state.likedTracks.slice(0, 120)) {
      push({
        type: "track",
        id: tr.id,
        albumId: tr.albumId ? String(tr.albumId) : "",
        title: tr.title,
        subtitle: tr.artist,
        coverUrl: tr.coverUrl,
      });
      if (tr.artists && tr.artists.length > 0) {
        const a = tr.artists[0];
        push({
          type: "artist",
          id: String(a.id),
          title: a.name,
          subtitle: "",
          coverUrl: a.coverUrl ?? tr.coverUrl,
        });
      }
    }

    b.updatePickerCatalog(JSON.stringify(items.slice(0, 260)));
  } catch {
    // ignore catalog sync failure
  }
}

export function syncAndroidAutoCatalog(
  likedTracks: TrackItem[],
  playlists: { uid?: number; ownerUid?: number; kind: number; title: string; trackCount?: number }[],
): void {
  if (typeof window === "undefined" || !window.AndroidMedia?.syncAutoCatalog) return;
  try {
    const payload = {
      liked: likedTracks.slice(0, 40).map((t) => ({
        id: String(t.id),
        title: t.title || "",
        artist: t.artist || "",
        coverUrl: t.coverUrl || "",
      })),
      playlists: playlists.slice(0, 30).map((p) => ({
        ownerUid: String(p.ownerUid ?? p.uid ?? ""),
        kind: String(p.kind),
        title: p.title || "",
        trackCount: p.trackCount ?? 0,
      })),
    };
    window.AndroidMedia.syncAutoCatalog(JSON.stringify(payload));
  } catch {
    // ignore bridge failure
  }
}

export function consumePendingWidgetCommand(): string | null {
  const b = getBridge();
  if (!b?.consumePendingCommand) return null;
  try {
    return b.consumePendingCommand() ?? null;
  } catch {
    return null;
  }
}

interface WidgetCommandPayload {
  type:
    | "resume_or_wave"
    | "start_wave"
    | "play_liked"
    | "play_playlist"
    | "media"
    | "open_stats"
    | "open_now_playing"
    | "play_entity";
  action?: string;
  entityType?: WidgetEntityType;
  id?: string;
  ownerUid?: string;
  kind?: string;
  albumId?: string;
  title?: string;
  subtitle?: string;
  coverUrl?: string;
}

export async function handleWidgetCommand(rawJson: string): Promise<void> {
  if (!rawJson) return;
  let cmd: WidgetCommandPayload;
  try {
    cmd = JSON.parse(rawJson) as WidgetCommandPayload;
  } catch {
    return;
  }

  const state = useAppStore.getState();

  switch (cmd.type) {
    case "resume_or_wave": {
      if (state.currentTrack && state.currentTrack.id !== "idle") {
        if (!state.isPlaying) {
          state.togglePlay();
        }
      } else {
        await state.startWave(false, "user:onyourwave", null);
      }
      break;
    }
    case "start_wave": {
      await state.startWave(false, "user:onyourwave", null);
      break;
    }
    case "play_liked": {
      if (state.likedTracks.length > 0) {
        await state.playTrack(state.likedTracks[0], state.likedTracks, {
          autoplay: true,
        });
      }
      break;
    }
    case "play_playlist": {
      const ownerUid = cmd.ownerUid ? Number(cmd.ownerUid) : NaN;
      const kind = cmd.kind ? Number(cmd.kind) : NaN;
      if (Number.isFinite(ownerUid) && Number.isFinite(kind) && kind > 0) {
        try {
          const tracks = await tauriApi.getPlaylistTracks(kind, ownerUid);
          if (tracks.length > 0) {
            await state.playTrack(tracks[0], tracks, { autoplay: true });
          }
        } catch {
          // ignore load failure
        }
      }
      break;
    }
    case "media": {
      if (cmd.action === "play" && !state.isPlaying) {
        state.togglePlay();
      } else if (cmd.action === "pause" && state.isPlaying) {
        state.togglePlay();
      } else if (cmd.action === "next") {
        await state.playNext();
      } else if (cmd.action === "prev") {
        await state.playPrev();
      } else if (cmd.action === "like" && state.currentTrack) {
        const liked = state.likedIds.has(state.currentTrack.id);
        await state.markTrackLiked(state.currentTrack.id, !liked);
      } else if (cmd.action === "dislike" && state.currentTrack) {
        await state.dislikeTrack(state.currentTrack.id);
      }
      break;
    }
    case "open_stats": {
      state.navigate({ view: "stats" });
      break;
    }
    case "open_now_playing": {
      if (state.currentTrack && state.currentTrack.id !== "idle") {
        state.setNowPlayingOpen(true);
      }
      break;
    }
    case "play_entity": {
      if (!cmd.entityType || !cmd.id) break;
      if (cmd.entityType === "album") {
        const albumIdNum = Number(cmd.id);
        if (Number.isFinite(albumIdNum) && albumIdNum > 0) {
          const details = await tauriApi.getAlbumDetails(albumIdNum);
          if (details.tracks.length > 0) {
            await state.playTrack(details.tracks[0], details.tracks, {
              autoplay: true,
            });
          }
        }
      } else if (cmd.entityType === "artist") {
        const profile = await tauriApi.getArtistProfile(cmd.id);
        if (profile.popularTracks.length > 0) {
          await state.playTrack(profile.popularTracks[0], profile.popularTracks, {
            autoplay: true,
          });
        }
      } else if (cmd.entityType === "track") {
        const cached =
          state.likedTracks.find((t) => t.id === cmd.id) ??
          state.offlineTracks.find((t) => t.id === cmd.id) ??
          state.queue.find((t) => t.id === cmd.id);
        if (cached) {
          await state.playTrack(cached, undefined, { autoplay: true });
          break;
        }
        const albumIdNum = cmd.albumId ? Number(cmd.albumId) : null;
        if (albumIdNum && Number.isFinite(albumIdNum) && albumIdNum > 0) {
          try {
            const details = await tauriApi.getAlbumDetails(albumIdNum);
            const found = details.tracks.find((t) => t.id === cmd.id);
            if (found) {
              await state.playTrack(found, details.tracks, { autoplay: true });
              break;
            }
          } catch {
            // fallback below
          }
        }
        const minimalTrack: TrackItem = {
          id: cmd.id,
          title: cmd.title || "Track",
          artist: cmd.subtitle || "",
          album: "",
          albumId: albumIdNum && Number.isFinite(albumIdNum) ? albumIdNum : null,
          durationMs: 0,
          coverUrl: cmd.coverUrl || null,
          available: true,
          explicit: false,
          accentColor: null,
          artists: [],
        };
        await state.playTrack(minimalTrack, [minimalTrack], { autoplay: true });
      }
      break;
    }
  }
}
