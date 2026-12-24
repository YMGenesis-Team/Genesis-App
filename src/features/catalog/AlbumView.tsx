import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Disc, Play, PushPin, Shuffle, SquaresFour } from "../../icons";
import { hasAndroidWidgets, pinEntityToHomeScreen } from "../../utils/androidWidgets";
import { isTauriRuntime, tauriApi, type AlbumDetails } from "../../api/tauriApi";
import { ExpandableDescription } from "../../components/ExpandableDescription";
import { ImageLightbox } from "../../components/ImageLightbox";
import { MarqueeText } from "../../components/MarqueeText";
import { useAppStore } from "../../store/appStore";
import { formatReleaseDate } from "../../utils/formatReleaseDate";
import { useIsMobile } from "../../utils/isMobile";
import { BatchDownloadButton } from "../common/BatchDownloadButton";
import { TrackList } from "../tracks/TrackList";
import { useTranslation } from "react-i18next";
import { AddonEntityActions } from "../../addons/components/AddonEntityActions";
import { GeniusBadge } from "../genius/GeniusBadge";

interface AlbumViewProps {
  albumId: number;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}

export function AlbumView({ albumId, scrollContainerRef }: AlbumViewProps) {
  const { t } = useTranslation();
  const { playList, navigate, pushRecentItem, pinnedItems, togglePinItem, wideLayout, openGeniusModal } = useAppStore(
    useShallow((s) => ({
      playList: s.playList,
      navigate: s.navigate,
      pushRecentItem: s.pushRecentItem,
      pinnedItems: s.pinnedItems,
      togglePinItem: s.togglePinItem,
      wideLayout: s.wideLayout,
      openGeniusModal: s.openGeniusModal,
    })),
  );
  const isMobile = useIsMobile();
  const containerMax = wideLayout ? "max-w-none" : "max-w-6xl";
  const [album, setAlbum] = useState<AlbumDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [coverZoomOpen, setCoverZoomOpen] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getAlbumDetails(albumId)
      .then((res) => {
        if (!cancelled) {
          setAlbum(res);
          pushRecentItem({
            kind: "album",
            id: `album:${res.id}`,
            title: res.title,
            subtitle: res.artist,
            coverUrl: res.coverUrl,
            albumId: res.id,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [albumId]);

  if (loading && !album) {
    return (
      <div className="py-20 text-center text-sm text-muted">
        {t("catalog.zagruzhaem_albom")}
      </div>
    );
  }

  if (!album) {
    return (
      <div className="py-20 text-center text-sm text-muted">
        {t("catalog.ne_udalos_zagruzit_albom")}
      </div>
    );
  }

  function playShuffled() {
    if (!album || album.tracks.length === 0) return;
    void playList(album.tracks, {
      shuffle: true,
      source: { kind: "album", id: String(album.id), title: album.title },
    });
  }

  const releaseDateText = formatReleaseDate(album.releaseDate, album.year);

  return (
    <div className="pb-14">
      <section className="relative overflow-hidden px-8 pb-8 pt-10 lg:px-12">
        {album.coverUrl && (
          <img
            src={album.coverUrl}
            alt=""
            aria-hidden="true"
            style={{
              maskImage:
                "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 55%, transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 55%, transparent 100%)",
            }}
            className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-3xl"
          />
        )}

        <div className={`relative mx-auto flex ${containerMax} flex-col gap-6 sm:flex-row sm:items-end`}>
          <div
            role={isMobile && album.coverUrl ? "button" : undefined}
            tabIndex={isMobile && album.coverUrl ? 0 : undefined}
            onClick={() => {
              if (isMobile && album.coverUrl) setCoverZoomOpen(true);
            }}
            className={`h-44 w-44 shrink-0 overflow-hidden rounded-2xl bg-surface shadow-2xl ${
              isMobile && album.coverUrl ? "cursor-zoom-in active:scale-[0.98] transition-transform" : ""
            }`}
          >
            {album.coverUrl ? (
              <img
                src={album.coverUrl}
                alt={album.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-subtle">
                <Disc size={56} weight="duotone" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">
              <MarqueeText>{album.title}</MarqueeText>
            </h1>

            <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
              {album.artists.length > 0 ? (
                album.artists.map((art, i) => (
                  <span key={art.id}>
                    <button
                      onClick={() =>
                        navigate({ view: "artist", artistId: art.id })
                      }
                      className="font-semibold text-fg transition-colors hover:text-accent hover:underline"
                    >
                      {art.name}
                    </button>
                    {i < album.artists.length - 1 ? ", " : ""}
                  </span>
                ))
              ) : (
                <span>{album.artist}</span>
              )}
              {releaseDateText && <span>· {releaseDateText}</span>}
              {album.genre && <span>· {album.genre}</span>}
              <span>· {album.tracks.length} {t("catalog.trekov")}</span>
            </div>
            <ExpandableDescription text={album.description} />

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                disabled={album.tracks.length === 0}
                onClick={() =>
                  void playList(album.tracks, {
                    source: { kind: "album", id: String(album.id), title: album.title },
                  })
                }
                className="flex items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
              >
                <Play size={14} weight="fill" />
                {t("catalog.slushat")}
              </button>
              <button
                disabled={album.tracks.length === 0}
                onClick={playShuffled}
                className="flex items-center gap-2 rounded-full bg-surface/85 px-5 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
              >
                <Shuffle size={15} weight="bold" />
                {t("catalog.peremeshat")}
              </button>
              <BatchDownloadButton
                batchKey={`album:${album.id}`}
                tracks={album.tracks}
              />
              {(() => {
                const pinId = `album:${album.id}`;
                const isPinned = pinnedItems.some((p) => p.id === pinId);
                return (
                  <button
                    aria-label={
                      isPinned ? t("catalog.otkrepit_albom") : t("catalog.zakrepit_albom")
                    }
                    title={
                      isPinned
                        ? t("catalog.otkrepit_iz_bystrogo_dostupa")
                        : t("catalog.zakrepit_v_bystrom_dostupe")
                    }
                    onClick={() =>
                      togglePinItem({
                        kind: "album",
                        id: pinId,
                        title: album.title,
                        subtitle: album.artist,
                        coverUrl: album.coverUrl,
                        albumId: album.id,
                      })
                    }
                    className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition-colors ${
                      isPinned
                        ? "bg-accent/20 text-accent"
                        : "bg-surface/85 text-muted hover:bg-surface-2 hover:text-fg"
                    }`}
                  >
                    <PushPin
                      size={15}
                      weight={isPinned ? "fill" : "regular"}
                    />
                    {isPinned ? t("catalog.zakreplyon") : t("catalog.zakrepit")}
                  </button>
                );
              })()}
              <AddonEntityActions entity="album" item={album} />
              <GeniusBadge
                onClick={() =>
                  openGeniusModal({
                    kind: "album",
                    title: album.title,
                    artist: album.artist,
                  })
                }
                title={t("genius.open_album_info", { defaultValue: "Информация об альбоме на Genius" })}
                className="px-4 py-2.5 text-xs"
              />
              {hasAndroidWidgets() && (
                <button
                  type="button"
                  onClick={() =>
                    pinEntityToHomeScreen({
                      type: "album",
                      id: String(album.id),
                      title: album.title,
                      subtitle: album.artist,
                      coverUrl: album.coverUrl,
                    })
                  }
                  className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2.5 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  <SquaresFour size={15} weight="duotone" />
                  {t("widgets.add_to_home", { defaultValue: "На рабочий стол" })}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className={`mx-auto ${containerMax} px-8 lg:px-12`}>
        <TrackList
          tracks={album.tracks}
          scrollContainerRef={scrollContainerRef}
          playbackSource={{ kind: "album", id: String(album.id), title: album.title }}
          emptyText={t("catalog.v_etom_albome_net_dostupnykh")}
        />
      </div>

      <ImageLightbox
        open={coverZoomOpen}
        src={album.coverUrl}
        alt={album.title}
        onClose={() => setCoverZoomOpen(false)}
      />
    </div>
  );
}
