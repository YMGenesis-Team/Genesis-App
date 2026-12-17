import { tauriApi } from "../api/tauriApi";
import { useAppStore } from "../store/appStore";
import i18n from "../i18n";

export type ParsedYandexMusicLink =
  | { kind: "track"; trackId: string; albumId?: number }
  | { kind: "album"; albumId: number }
  | { kind: "artist"; artistId: string }
  | { kind: "playlist"; owner: string; kindNum: number };

/**
 * Parses Yandex Music web or `yandexmusic://` URLs into typed app destinations.
 */
export function parseYandexMusicUrl(raw: string): ParsedYandexMusicLink | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let path = "";
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("yandexmusic://")) {
    path = "/" + trimmed.slice("yandexmusic://".length).replace(/^\/+/, "");
  } else {
    let candidate = trimmed;
    if (/^(www\.)?music\.yandex\./i.test(candidate)) {
      candidate = `https://${candidate}`;
    }
    try {
      const u = new URL(candidate);
      if (!/^(www\.)?music\.yandex\.(ru|com|by|kz|uz)$/i.test(u.hostname)) {
        return null;
      }
      path = u.pathname;
    } catch {
      return null;
    }
  }

  path = path.split("?")[0].split("#")[0];

  const albumTrackMatch = path.match(/\/album\/(\d+)\/track\/(\d+)/i);
  if (albumTrackMatch) {
    return {
      kind: "track",
      albumId: Number(albumTrackMatch[1]),
      trackId: albumTrackMatch[2],
    };
  }

  const trackMatch = path.match(/\/track\/(\d+)/i);
  if (trackMatch) {
    return { kind: "track", trackId: trackMatch[1] };
  }

  const albumMatch = path.match(/\/album\/(\d+)/i);
  if (albumMatch) {
    return { kind: "album", albumId: Number(albumMatch[1]) };
  }

  const artistMatch = path.match(/\/artist\/(\d+)/i);
  if (artistMatch) {
    return { kind: "artist", artistId: artistMatch[1] };
  }

  const playlistMatch = path.match(/\/users\/([^/]+)\/playlists\/(\d+)/i);
  if (playlistMatch) {
    return {
      kind: "playlist",
      owner: decodeURIComponent(playlistMatch[1]),
      kindNum: Number(playlistMatch[2]),
    };
  }

  return null;
}

/**
 * Resolves a Yandex Music link inside Genesis (navigates or starts track playback).
 * Returns `true` if `rawUrl` was a recognized Yandex Music URL.
 */
export async function openYandexMusicUrl(rawUrl: string): Promise<boolean> {
  const parsed = parseYandexMusicUrl(rawUrl);
  if (!parsed) return false;

  const store = useAppStore.getState();

  try {
    if (parsed.kind === "album") {
      store.navigate({ view: "album", albumId: parsed.albumId });
      return true;
    }

    if (parsed.kind === "artist") {
      store.navigate({ view: "artist", artistId: parsed.artistId });
      return true;
    }

    if (parsed.kind === "playlist") {
      const pl = await tauriApi.getPlaylistByOwnerKind(
        parsed.owner,
        parsed.kindNum,
      );
      store.navigate({ view: "playlist", playlist: pl });
      return true;
    }

    if (parsed.kind === "track") {
      if (parsed.albumId) {
        try {
          const alb = await tauriApi.getAlbumDetails(parsed.albumId);
          const found = alb.tracks.find((t) => t.id === parsed.trackId);
          store.navigate({
            view: "album",
            albumId: parsed.albumId,
            highlightTrackId: parsed.trackId,
          });
          if (found) {
            await store.playTrack(found, alb.tracks, {
              fromWave: false,
              source: {
                kind: "album",
                id: String(alb.id),
                title: alb.title,
              },
            });
            return true;
          }
        } catch {
          // fallback to single track lookup below
        }
      }
      const tr = await tauriApi.getTrackById(parsed.trackId);
      await store.playTrack(tr, [tr], {
        fromWave: false,
        source: { kind: "track", id: tr.id, title: tr.title },
      });
      store.setNowPlayingOpen(true);
      return true;
    }
  } catch (err) {
    useAppStore.setState({
      playbackError: i18n.t("utils.ne_udalos_otkryt_ssylku_yandeks", { arg0: String(err) }),
    });
    return true;
  }

  return false;
}
