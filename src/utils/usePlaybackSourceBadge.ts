import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import {
  Disc,
  DownloadSimple,
  FolderSimple,
  Heart,
  MusicNote,
  Playlist,
  User,
} from "@phosphor-icons/react";
import { WaveIcon } from "../components/GenesisIcons";
import { playlistKey, useAppStore } from "../store/appStore";

export interface PlaybackSourceBadge {
  label: string;
  Icon: ComponentType<{
    size?: number;
    weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
    className?: string;
  }>;
  isWave: boolean;
  onClick: () => void;
}

export function usePlaybackSourceBadge(
  onBeforeNavigate?: () => void,
): PlaybackSourceBadge | null {
  const { t } = useTranslation();
  const {
    waveActive,
    waveStationId,
    waveStationLabel,
    wavePinnedTitle,
    waveSettings,
    playbackSource,
    pinnedItems,
    playlists,
    likedPlaylists,
    currentAlbumId,
    navigate,
  } = useAppStore(
    useShallow((s) => ({
      waveActive: s.waveActive,
      waveStationId: s.waveStationId,
      waveStationLabel: s.waveStationLabel,
      wavePinnedTitle: s.wavePinnedTitle,
      waveSettings: s.waveSettings,
      playbackSource: s.playbackSource,
      pinnedItems: s.pinnedItems,
      playlists: s.playlists,
      likedPlaylists: s.likedPlaylists,
      currentAlbumId: s.currentAlbumId,
      navigate: s.navigate,
    })),
  );

  const runNav = (fn: () => void) => {
    onBeforeNavigate?.();
    fn();
  };

  const cleanPrefix = (raw: string | null | undefined, prefixes: string[]) => {
    let s = (raw ?? "").trim();
    for (const p of prefixes) {
      if (s.toLowerCase().startsWith(p.toLowerCase())) {
        s = s.slice(p.length).trim();
      }
    }
    return s.replace(/^«|»$/g, "").trim();
  };

  if (waveActive) {
    const matchingPin = pinnedItems.find((p) => {
      if (p.kind !== "wave") return false;
      if (p.stationId !== waveStationId) return false;
      if (!p.waveSettings) return true;
      return (
        (p.waveSettings.activity ?? null) === (waveSettings.activity ?? null) &&
        (p.waveSettings.moodEnergy ?? null) === (waveSettings.moodEnergy ?? null) &&
        (p.waveSettings.diversity ?? null) === (waveSettings.diversity ?? null) &&
        (p.waveSettings.language ?? null) === (waveSettings.language ?? null)
      );
    });

    const pinnedNameRaw = wavePinnedTitle || matchingPin?.title || null;
    const pinnedClean = pinnedNameRaw
      ? cleanPrefix(pinnedNameRaw, [t("player.volna_bfb7f"), t("player.volna")])
      : "";

    let label = t("player.moya_volna");
    let onClick = () => runNav(() => navigate({ view: "wave" }));

    if (pinnedClean) {
      label = t("player.volna_arg0", { arg0: pinnedClean });
    } else if (waveStationId.startsWith("playlist:")) {
      const name = cleanPrefix(waveStationLabel, [t("player.po_pleylistu")]);
      label = name
        ? t("player.volna_po_pleylistu_arg0", { arg0: name })
        : t("player.volna_po_pleylistu");
      const plKey = waveStationId.slice("playlist:".length);
      const foundPl = [...playlists, ...likedPlaylists].find(
        (p) => playlistKey(p) === plKey,
      );
      if (foundPl) {
        onClick = () =>
          runNav(() => navigate({ view: "playlist", playlist: foundPl }));
      }
    } else if (waveStationId.startsWith("artist:")) {
      const name = cleanPrefix(waveStationLabel, [
        t("player.po_ispolnitelyu"),
        t("player.po_artistu"),
      ]);
      label = name
        ? t("player.volna_po_artistu_arg0", { arg0: name })
        : t("player.volna_po_artistu");
      const artId = waveStationId.slice("artist:".length);
      if (artId) {
        onClick = () => runNav(() => navigate({ view: "artist", artistId: artId }));
      }
    } else if (waveStationId.startsWith("album:")) {
      const name = cleanPrefix(waveStationLabel, [t("player.po_albomu")]);
      label = name
        ? t("player.volna_po_albomu_arg0", { arg0: name })
        : t("player.volna_po_albomu");
      const albId = Number(waveStationId.slice("album:".length));
      if (Number.isFinite(albId) && albId > 0) {
        onClick = () => runNav(() => navigate({ view: "album", albumId: albId }));
      }
    } else if (waveStationId.startsWith("track:")) {
      const name = cleanPrefix(waveStationLabel, [t("player.po_treku")]);
      label = name
        ? t("player.volna_po_treku_arg0", { arg0: name })
        : t("player.volna_po_treku");
    } else if (waveStationLabel?.trim()) {
      label = t("player.moya_volna_arg0", { arg0: waveStationLabel.trim() });
    }

    return { label, Icon: WaveIcon, isWave: true, onClick };
  }

  if (!playbackSource) return null;

  switch (playbackSource.kind) {
    case "playlist": {
      const foundPl = playbackSource.id
        ? [...playlists, ...likedPlaylists].find(
            (p) => playlistKey(p) === playbackSource.id,
          )
        : undefined;
      return {
        label: playbackSource.title
          ? t("player.pleylist_arg0", { arg0: playbackSource.title })
          : t("player.pleylist"),
        Icon: Playlist,
        isWave: false,
        onClick: () =>
          runNav(() =>
            foundPl
              ? navigate({ view: "playlist", playlist: foundPl })
              : navigate({ view: "playlists" }),
          ),
      };
    }
    case "album": {
      const albId = playbackSource.id ? Number(playbackSource.id) : currentAlbumId;
      return {
        label: playbackSource.title
          ? t("player.albom_arg0", { arg0: playbackSource.title })
          : t("player.albom"),
        Icon: Disc,
        isWave: false,
        onClick: () => {
          if (albId && Number.isFinite(albId) && albId > 0) {
            runNav(() => navigate({ view: "album", albumId: albId }));
          }
        },
      };
    }
    case "artist":
      return {
        label: playbackSource.title
          ? t("player.artist_arg0", { arg0: playbackSource.title })
          : t("player.artist"),
        Icon: User,
        isWave: false,
        onClick: () => {
          if (playbackSource.id) {
            runNav(() =>
              navigate({ view: "artist", artistId: playbackSource.id! }),
            );
          }
        },
      };
    case "likes":
      return {
        label: playbackSource.title || t("player.mne_nravitsya"),
        Icon: Heart,
        isWave: false,
        onClick: () =>
          runNav(() =>
            navigate({
              view:
                playbackSource.title === t("player.lyubimye_treki")
                  ? "favorites"
                  : "likes",
            }),
          ),
      };
    case "offline":
      return {
        label: t("player.skachannye"),
        Icon: DownloadSimple,
        isWave: false,
        onClick: () => runNav(() => navigate({ view: "offline" })),
      };
    case "local":
      return {
        label: t("player.lokalnye"),
        Icon: FolderSimple,
        isWave: false,
        onClick: () => runNav(() => navigate({ view: "local" })),
      };
    case "track":
      return {
        label: playbackSource.title || t("player.trek"),
        Icon: MusicNote,
        isWave: false,
        onClick: () => {
          if (currentAlbumId) {
            runNav(() => navigate({ view: "album", albumId: currentAlbumId }));
          }
        },
      };
    default:
      return null;
  }
}
