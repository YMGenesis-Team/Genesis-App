import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Heart, HeartBreak, Play, PushPin, User } from "@phosphor-icons/react";
import { ExpandableDescription } from "../../components/ExpandableDescription";
import { WaveIcon } from "../../components/GenesisIcons";
import { ImageLightbox } from "../../components/ImageLightbox";
import { MarqueeText } from "../../components/MarqueeText";
import {
  isTauriRuntime,
  tauriApi,
  type AlbumSummary,
  type ArtistProfile,
} from "../../api/tauriApi";
import { useAppStore } from "../../store/appStore";
import { useIsMobile } from "../../utils/isMobile";
import { ALBUM_GRID, AlbumCard, ARTIST_GRID, ArtistCard } from "../common/Cards";
import { SectionHeader, ShowAllButton } from "../common/Section";
import { TrackList } from "../tracks/TrackList";

interface ArtistViewProps {
  artistId: string;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}

const POPULAR_PREVIEW_LIMIT = 10;
const ALBUMS_PREVIEW_LIMIT = 10;
const SIMILAR_PREVIEW_LIMIT = 6;

export function ArtistView({ artistId, scrollContainerRef }: ArtistViewProps) {
  const {
    playTrack,
    startStationWave,
    navigate,
    likedArtistIds,
    dislikedArtistIds,
    pinnedItems,
    wideLayout,
    toggleArtistReaction,
    togglePinItem,
    pushRecentItem,
  } = useAppStore(
    useShallow((s) => ({
      playTrack: s.playTrack,
      startStationWave: s.startStationWave,
      navigate: s.navigate,
      likedArtistIds: s.likedArtistIds,
      dislikedArtistIds: s.dislikedArtistIds,
      pinnedItems: s.pinnedItems,
      wideLayout: s.wideLayout,
      toggleArtistReaction: s.toggleArtistReaction,
      togglePinItem: s.togglePinItem,
      pushRecentItem: s.pushRecentItem,
    })),
  );
  const isMobile = useIsMobile();
  const containerMax = wideLayout ? "max-w-none" : "max-w-6xl";
  const [profile, setProfile] = useState<ArtistProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [avatarZoomOpen, setAvatarZoomOpen] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getArtistProfile(artistId)
      .then((res) => {
        if (!cancelled) {
          setProfile(res);
          pushRecentItem({
            kind: "artist",
            id: `artist:${res.id}`,
            title: res.name,
            coverUrl: res.coverUrl,
            artistId: res.id,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [artistId]);

  if (loading && !profile) {
    return (
      <div className="py-20 text-center text-sm text-muted">
        Загружаем профиль исполнителя...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="py-20 text-center text-sm text-muted">
        Не удалось загрузить профиль исполнителя.
      </div>
    );
  }

  const isLiked = likedArtistIds.has(profile.id);
  const isDisliked = dislikedArtistIds.has(profile.id);
  const totalTracks = profile.tracksTotal ?? profile.popularTracks.length;
  const hasMoreTracks =
    totalTracks > POPULAR_PREVIEW_LIMIT ||
    profile.popularTracks.length >= POPULAR_PREVIEW_LIMIT;

  const openAllTracks = () =>
    navigate({
      view: "artistTracks",
      artistId: profile.id,
      artistName: profile.name,
    });

  const openAllAlbums = (kind: "albums" | "singles") =>
    navigate({
      view: "artistAlbums",
      artistId: profile.id,
      artistName: profile.name,
      kind,
    });

  const openAllSimilar = () =>
    navigate({
      view: "similarArtists",
      artistId: profile.id,
      artistName: profile.name,
    });

  return (
    <div className="pb-14">
      {/* Seamless atmospheric header faded via mask-image — no opaque seam over AudioBackdrop3D */}
      <section className="relative overflow-hidden px-8 pb-8 pt-10 lg:px-12">
        {profile.coverUrl && (
          <img
            src={profile.coverUrl}
            alt=""
            aria-hidden="true"
            style={{
              maskImage:
                "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 55%, transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.35) 55%, transparent 100%)",
            }}
            className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-35 blur-2xl"
          />
        )}

        <div className={`relative mx-auto flex ${containerMax} flex-col gap-6 sm:flex-row sm:items-end`}>
          <div
            role={isMobile && profile.coverUrl ? "button" : undefined}
            tabIndex={isMobile && profile.coverUrl ? 0 : undefined}
            onClick={() => {
              if (isMobile && profile.coverUrl) setAvatarZoomOpen(true);
            }}
            className={`h-44 w-44 shrink-0 overflow-hidden rounded-full bg-surface shadow-2xl ${
              isMobile && profile.coverUrl ? "cursor-zoom-in active:scale-[0.98] transition-transform" : ""
            }`}
          >
            {profile.coverUrl ? (
              <img
                src={profile.coverUrl}
                alt={profile.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-subtle">
                <User size={56} weight="duotone" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">
              <MarqueeText>{profile.name}</MarqueeText>
            </h1>
            {profile.likesCount != null && (
              <div className="text-sm tabular-nums text-muted">
                {profile.likesCount.toLocaleString("ru-RU")} лайков на Яндекс
                Музыке
              </div>
            )}
            <ExpandableDescription text={profile.description} />

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                disabled={profile.popularTracks.length === 0}
                onClick={() =>
                  profile.popularTracks[0] &&
                  void playTrack(
                    profile.popularTracks[0],
                    profile.popularTracks,
                    {
                      fromWave: false,
                      source: { kind: "artist", id: profile.id, title: profile.name },
                    },
                  )
                }
                className="flex items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
              >
                <Play size={14} weight="fill" />
                Слушать популярное
              </button>

              <button
                onClick={() =>
                  void startStationWave(
                    `artist:${profile.id}`,
                    `По исполнителю ${profile.name}`,
                  )
                }
                className="flex items-center gap-2 rounded-full bg-surface/85 px-5 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2"
              >
                <WaveIcon size={15} weight="duotone" />
                Волна по артисту
              </button>

              <button
                aria-label={isLiked ? "Убрать лайк артиста" : "Нравится артист"}
                title={isLiked ? "Убрать из любимых" : "Нравится исполнитель"}
                onClick={() => void toggleArtistReaction(profile.id, "like")}
                className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                  isLiked
                    ? "bg-accent/20 text-accent"
                    : "bg-surface/85 text-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                <Heart size={18} weight={isLiked ? "fill" : "regular"} />
              </button>

              <button
                aria-label={
                  isDisliked ? "Снять дизлайк артиста" : "Не нравится артист"
                }
                title={
                  isDisliked
                    ? "Убрать из нелюбимых"
                    : "Не рекомендовать исполнителя"
                }
                onClick={() => void toggleArtistReaction(profile.id, "dislike")}
                className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                  isDisliked
                    ? "bg-danger/20 text-danger"
                    : "bg-surface/85 text-muted hover:bg-surface-2 hover:text-danger"
                }`}
              >
                <HeartBreak size={18} weight={isDisliked ? "fill" : "regular"} />
              </button>

              {(() => {
                const pinId = `artist:${profile.id}`;
                const isPinned = pinnedItems.some((p) => p.id === pinId);
                return (
                  <button
                    aria-label={
                      isPinned
                        ? "Открепить исполнителя"
                        : "Закрепить исполнителя"
                    }
                    title={
                      isPinned
                        ? "Открепить из быстрого доступа"
                        : "Закрепить в быстром доступе"
                    }
                    onClick={() =>
                      togglePinItem({
                        kind: "artist",
                        id: pinId,
                        title: profile.name,
                        coverUrl: profile.coverUrl,
                        artistId: profile.id,
                      })
                    }
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                      isPinned
                        ? "bg-accent/20 text-accent"
                        : "bg-surface/85 text-muted hover:bg-surface-2 hover:text-fg"
                    }`}
                  >
                    <PushPin size={18} weight={isPinned ? "fill" : "regular"} />
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      <div className={`mx-auto ${containerMax} space-y-12 px-8 lg:px-12`}>
        {/* Popular Tracks */}
        {profile.popularTracks.length > 0 && (
          <section className="space-y-4">
            <SectionHeader
              title="Популярные треки"
              onShowAll={openAllTracks}
            />
            <TrackList
              tracks={profile.popularTracks.slice(0, POPULAR_PREVIEW_LIMIT)}
              scrollContainerRef={scrollContainerRef}
            />
            {hasMoreTracks && (
              <ShowAllButton
                onClick={openAllTracks}
                count={totalTracks}
                label="Показать все треки"
              />
            )}
          </section>
        )}

        {/* Albums */}
        {profile.albums.length > 0 && (
          <AlbumShelf
            title="Альбомы"
            items={profile.albums}
            totalCount={
              profile.albumsTotal && profile.albumsTotal > profile.albums.length
                ? profile.albumsTotal
                : profile.albums.length
            }
            onShowAll={() => openAllAlbums("albums")}
          />
        )}

        {/* Singles */}
        {profile.singles.length > 0 && (
          <AlbumShelf
            title="Синглы и EP"
            items={profile.singles}
            totalCount={profile.singles.length}
            onShowAll={() => openAllAlbums("singles")}
          />
        )}

        {/* Similar Artists */}
        {profile.similarArtists.length > 0 && (
          <section className="space-y-4">
            <SectionHeader
              title="Похожие исполнители"
              onShowAll={openAllSimilar}
            />
            <div className={ARTIST_GRID}>
              {profile.similarArtists.slice(0, SIMILAR_PREVIEW_LIMIT).map((art) => (
                <ArtistCard key={art.id} artist={art} />
              ))}
            </div>
            {profile.similarArtists.length > SIMILAR_PREVIEW_LIMIT && (
              <ShowAllButton
                onClick={openAllSimilar}
                count={profile.similarArtists.length}
              />
            )}
          </section>
        )}
      </div>
      <ImageLightbox
        open={avatarZoomOpen}
        src={profile.coverUrl}
        alt={profile.name}
        onClose={() => setAvatarZoomOpen(false)}
      />
    </div>
  );
}

function AlbumShelf({
  title,
  items,
  totalCount,
  onShowAll,
}: {
  title: string;
  items: AlbumSummary[];
  totalCount: number;
  onShowAll: () => void;
}) {
  const hasMore = items.length > ALBUMS_PREVIEW_LIMIT || totalCount > items.length;
  return (
    <section className="space-y-4">
      <SectionHeader title={title} onShowAll={hasMore ? onShowAll : undefined} />
      <div className={ALBUM_GRID}>
        {items.slice(0, ALBUMS_PREVIEW_LIMIT).map((alb) => (
          <AlbumCard key={alb.id} album={alb} subtitle="year" />
        ))}
      </div>
      {hasMore && <ShowAllButton onClick={onShowAll} count={totalCount} />}
    </section>
  );
}
