import { useShallow } from "zustand/react/shallow";
import {
  Disc,
  ListPlus,
  Play,
  Playlist,
  PushPin,
  User,
} from "../../icons";
import {
  tauriApi,
  type AlbumSummary,
  type ArtistRef,
  type PlaylistItem,
} from "../../api/tauriApi";
import { MarqueeText } from "../../components/MarqueeText";
import { useAppStore } from "../../store/appStore";
import { formatReleaseDate } from "../../utils/formatReleaseDate";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";

export const ALBUM_GRID = "grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";
export const ARTIST_GRID = "grid grid-cols-3 gap-6 sm:grid-cols-4 md:grid-cols-6";

function releaseLabel(alb: AlbumSummary): string {
  const kind =
    alb.releaseType === "single"
      ? i18n.t("common.singl")
      : alb.releaseType === "compilation"
        ? i18n.t("common.sbornik")
        : i18n.t("common.albom");
  const dateText = formatReleaseDate(alb.releaseDate, alb.year);
  return dateText ? `${kind} · ${dateText}` : kind;
}

export function AlbumCard({
  album,
  subtitle = "year",
}: {
  album: AlbumSummary;
  subtitle?: "year" | "artist";
}) {
  const { t } = useTranslation();
  const { navigate, playList } = useAppStore(
    useShallow((s) => ({ navigate: s.navigate, playList: s.playList })),
  );

  async function quickPlay(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      const details = await tauriApi.getAlbumDetails(album.id);
      if (details.tracks.length > 0) {
        await playList(details.tracks, {
          source: { kind: "album", id: String(album.id), title: album.title },
        });
      }
    } catch (err) {
      console.error("Failed to quick play album:", err);
    }
  }

  return (
    <div
      data-genesis-card="album"
      role="button"
      tabIndex={0}
      onClick={() => navigate({ view: "album", albumId: album.id })}
      onKeyDown={(e) => {
        if (e.key === "Enter") navigate({ view: "album", albumId: album.id });
      }}
      className="group cursor-pointer space-y-2.5 text-left"
    >
      <div
        data-genesis-card-cover=""
        className="relative aspect-square overflow-hidden rounded-xl bg-surface shadow-lg"
      >
        {album.coverUrl ? (
          <img
            src={album.coverUrl}
            alt={album.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-subtle">
            <Disc size={34} weight="duotone" />
          </div>
        )}
        <button
          aria-label={t("common.slushat_arg0", { arg0: album.title })}
          onClick={(e) => void quickPlay(e)}
          className="absolute bottom-2.5 right-2.5 flex h-10 w-10 translate-y-1.5 items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 shadow-xl transition-[opacity,transform] group-hover:translate-y-0 group-hover:opacity-100"
        >
          <Play size={15} weight="fill" className="ml-0.5" />
        </button>
      </div>
      <div>
        <MarqueeText className="text-sm font-semibold text-fg group-hover:text-accent">
          {album.title}
        </MarqueeText>
        <MarqueeText className="text-xs tabular-nums text-muted">
          {subtitle === "artist" ? album.artist : releaseLabel(album)}
        </MarqueeText>
      </div>
    </div>
  );
}

export function ArtistCard({ artist }: { artist: ArtistRef }) {
  const navigate = useAppStore((s) => s.navigate);
  return (
    <button
      data-genesis-card="artist"
      onClick={() => navigate({ view: "artist", artistId: artist.id })}
      className="group flex flex-col items-center gap-2.5 text-center"
    >
      <div className="aspect-square w-full overflow-hidden rounded-full bg-surface shadow-md">
        {artist.coverUrl ? (
          <img
            src={artist.coverUrl}
            alt={artist.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-subtle">
            <User size={28} weight="duotone" />
          </div>
        )}
      </div>
      <MarqueeText center className="w-full text-xs font-semibold text-fg group-hover:text-accent">
        {artist.name}
      </MarqueeText>
    </button>
  );
}

export function PlaylistCard({
  playlist,
  pinned,
  onTogglePin,
  onContextMenu,
}: {
  playlist: PlaylistItem;
  pinned?: boolean;
  onTogglePin?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const { t } = useTranslation();
  const { navigate, playList, addTracksToQueue } = useAppStore(
    useShallow((s) => ({
      navigate: s.navigate,
      playList: s.playList,
      addTracksToQueue: s.addTracksToQueue,
    })),
  );

  async function quickPlay(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      const tracks = await tauriApi.getPlaylistTracks(playlist.uid, playlist.kind);
      if (tracks.length > 0) {
        await playList(tracks, {
          source: {
            kind: "playlist",
            id: `${playlist.uid}_${playlist.kind}`,
            title: playlist.title,
          },
        });
      }
    } catch (err) {
      console.error("Failed to quick play playlist:", err);
    }
  }

  async function quickQueue(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      const tracks = await tauriApi.getPlaylistTracks(playlist.uid, playlist.kind);
      if (tracks.length > 0) {
        addTracksToQueue(tracks);
      }
    } catch (err) {
      console.error("Failed to queue playlist:", err);
    }
  }

  return (
    <div
      data-genesis-card="playlist"
      role="button"
      tabIndex={0}
      onClick={() => navigate({ view: "playlist", playlist })}
      onKeyDown={(e) => {
        if (e.key === "Enter") navigate({ view: "playlist", playlist });
      }}
      onContextMenu={onContextMenu}
      className="group cursor-pointer space-y-2.5 text-left"
    >
      <div
        data-genesis-card-cover=""
        className="relative aspect-square overflow-hidden rounded-xl bg-surface shadow-lg"
      >
        {playlist.coverUrl ? (
          <img
            src={playlist.coverUrl}
            alt={playlist.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-subtle">
            <Playlist size={34} weight="duotone" />
          </div>
        )}
        {onTogglePin && (
          <button
            aria-label={pinned ? t("common.otkrepit") : t("common.zakrepit")}
            title={pinned ? t("common.otkrepit") : t("common.zakrepit_v_bokovoy_paneli")}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin();
            }}
            className={`absolute left-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-bg/70 backdrop-blur-md transition-opacity ${
              pinned
                ? "text-accent opacity-100"
                : "text-fg opacity-0 hover:text-accent group-hover:opacity-100"
            }`}
          >
            <PushPin size={15} weight={pinned ? "fill" : "regular"} />
          </button>
        )}
        <div className="absolute bottom-2.5 right-2.5 flex translate-y-1.5 items-center gap-1.5 opacity-0 transition-[opacity,transform] group-hover:translate-y-0 group-hover:opacity-100">
          <button
            aria-label={t("common.dobavit_arg0_v_ochered", { arg0: playlist.title })}
            title={t("common.dobavit_v_ochered")}
            onClick={(e) => void quickQueue(e)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2/95 text-fg shadow-xl transition-colors hover:bg-surface hover:text-accent"
          >
            <ListPlus size={15} weight="bold" />
          </button>
          <button
            aria-label={t("common.slushat_arg0", { arg0: playlist.title })}
            title={t("common.slushat")}
            onClick={(e) => void quickPlay(e)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xl"
          >
            <Play size={15} weight="fill" className="ml-0.5" />
          </button>
        </div>
      </div>
      <div>
        <MarqueeText className="text-sm font-semibold text-fg group-hover:text-accent">
          {playlist.title}
        </MarqueeText>
        <div className="truncate text-xs tabular-nums text-muted">
          {playlist.trackCount} {t("common.trekov")}
        </div>
      </div>
    </div>
  );
}
