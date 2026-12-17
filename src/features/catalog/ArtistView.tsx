import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  BellSimple,
  CalendarBlank,
  Check,
  Disc,
  Heart,
  HeartBreak,
  Images,
  Play,
  PushPin,
  Sparkle,
  User,
} from "@phosphor-icons/react";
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
import {
  formatReleaseDate,
  releaseDateSortValue,
} from "../../utils/formatReleaseDate";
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
const FRESH_RELEASE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const COMPACT_COUNT_FORMAT = new Intl.NumberFormat("ru-RU", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function pluralizeListeners(count: number): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 19) return "слушателей";
  const mod10 = abs % 10;
  if (mod10 === 1) return "слушатель";
  if (mod10 >= 2 && mod10 <= 4) return "слушателя";
  return "слушателей";
}

function releaseTypeLabel(releaseType?: string | null): string {
  if (releaseType === "single") return "Сингл";
  if (releaseType === "compilation") return "Сборник";
  return "Альбом";
}

function isFreshRelease(
  album: AlbumSummary,
  lastReleaseIds: ReadonlySet<number>,
  nowMs: number,
): boolean {
  if (album.recent === true || lastReleaseIds.has(album.id)) {
    return true;
  }
  const raw = album.releaseDate?.trim();
  if (!raw) return false;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return false;
  return parsed <= nowMs && nowMs - parsed <= FRESH_RELEASE_WINDOW_MS;
}

export function ArtistView({ artistId, scrollContainerRef }: ArtistViewProps) {
  const {
    playList,
    startStationWave,
    navigate,
    likedArtistIds,
    dislikedArtistIds,
    pinnedItems,
    wideLayout,
    highlightNewReleases,
    toggleArtistReaction,
    togglePinItem,
    pushRecentItem,
  } = useAppStore(
    useShallow((s) => ({
      playList: s.playList,
      startStationWave: s.startStationWave,
      navigate: s.navigate,
      likedArtistIds: s.likedArtistIds,
      dislikedArtistIds: s.dislikedArtistIds,
      pinnedItems: s.pinnedItems,
      wideLayout: s.wideLayout,
      highlightNewReleases: s.highlightNewReleases,
      toggleArtistReaction: s.toggleArtistReaction,
      togglePinItem: s.togglePinItem,
      pushRecentItem: s.pushRecentItem,
    })),
  );
  const containerMax = wideLayout ? "max-w-none" : "max-w-6xl";
  const [profile, setProfile] = useState<ArtistProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [avatarZoomOpen, setAvatarZoomOpen] = useState(false);
  const [initialLiked, setInitialLiked] = useState(false);
  const [presaved, setPresaved] = useState(false);
  const [presaveBusy, setPresaveBusy] = useState(false);
  const [presaveError, setPresaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    setLoading(true);
    setPresaveError(null);
    tauriApi
      .getArtistProfile(artistId)
      .then((res) => {
        if (!cancelled) {
          setProfile(res);
          setInitialLiked(useAppStore.getState().likedArtistIds.has(res.id));
          setPresaved(Boolean(res.upcomingAlbum?.presaved));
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

  const photos = useMemo(() => {
    if (!profile) return [];
    const out: string[] = [];
    const add = (url?: string | null) => {
      if (url && !out.includes(url)) out.push(url);
    };
    add(profile.coverUrl);
    for (const c of profile.covers ?? []) add(c);
    return out;
  }, [profile]);

  const freshLatestRelease = useMemo(() => {
    if (!profile || !highlightNewReleases) return null;
    const lastIds = new Set(profile.lastReleaseIds ?? []);
    const byId = new Map<number, AlbumSummary>();
    for (const item of [
      ...(profile.lastReleases ?? []),
      ...profile.albums,
      ...profile.singles,
    ]) {
      const existing = byId.get(item.id);
      if (!existing || (item.recent && !existing.recent)) {
        byId.set(item.id, item);
      }
    }
    const nowMs = Date.now();
    const candidates = Array.from(byId.values()).filter((alb) =>
      isFreshRelease(alb, lastIds, nowMs),
    );
    if (candidates.length === 0) return null;
    candidates.sort(
      (a, b) =>
        releaseDateSortValue(b.releaseDate, b.year) -
        releaseDateSortValue(a.releaseDate, a.year),
    );
    return candidates[0];
  }, [profile, highlightNewReleases]);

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
  const displayedLikes =
    profile.likesCount != null
      ? Math.max(
          0,
          profile.likesCount + (isLiked ? 1 : 0) - (initialLiked ? 1 : 0),
        )
      : null;

  const upcomingAlbum = profile.upcomingAlbum ?? null;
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

  async function quickPlayAlbum(e: React.MouseEvent, album: AlbumSummary) {
    e.stopPropagation();
    try {
      const details = await tauriApi.getAlbumDetails(album.id);
      if (details.tracks.length > 0) {
        await playList(details.tracks, {
          source: { kind: "album", id: String(album.id), title: album.title },
        });
      }
    } catch (err) {
      console.error("Failed to quick play latest release:", err);
    }
  }

  async function handleTogglePresave() {
    if (!upcomingAlbum || presaveBusy || !isTauriRuntime()) return;
    const next = !presaved;
    setPresaved(next);
    setPresaveBusy(true);
    setPresaveError(null);
    try {
      await tauriApi.setAlbumPresave(upcomingAlbum.id, next);
    } catch (err) {
      setPresaved(!next);
      setPresaveError(`Не удалось обновить пресейв: ${String(err)}`);
    } finally {
      setPresaveBusy(false);
    }
  }

  const hasFeaturedRow = Boolean(freshLatestRelease || upcomingAlbum);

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

        <div
          className={`relative mx-auto flex ${containerMax} flex-col gap-6 sm:flex-row sm:items-end`}
        >
          <div
            role={photos.length > 0 ? "button" : undefined}
            tabIndex={photos.length > 0 ? 0 : undefined}
            aria-label={
              photos.length > 1
                ? `Открыть галерею фото (${photos.length})`
                : photos.length === 1
                  ? `Открыть фото ${profile.name}`
                  : undefined
            }
            onClick={() => {
              if (photos.length > 0) setAvatarZoomOpen(true);
            }}
            onKeyDown={(e) => {
              if (photos.length > 0 && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                setAvatarZoomOpen(true);
              }
            }}
            className={`group relative h-44 w-44 shrink-0 overflow-hidden rounded-full bg-surface shadow-2xl ${
              photos.length > 0
                ? "cursor-zoom-in transition-transform hover:scale-[1.02] active:scale-[0.98]"
                : ""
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
            {photos.length > 1 && (
              <div className="pointer-events-none absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <Images size={12} weight="bold" />
                <span>{photos.length}</span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">
              <MarqueeText>{profile.name}</MarqueeText>
            </h1>
            {profile.lastMonthListeners != null && (
              <div className="text-sm tabular-nums text-muted">
                {profile.lastMonthListeners.toLocaleString("ru-RU")}{" "}
                {pluralizeListeners(profile.lastMonthListeners)} за месяц
              </div>
            )}
            <ExpandableDescription text={profile.description} />

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                disabled={profile.popularTracks.length === 0}
                onClick={() =>
                  void playList(profile.popularTracks, {
                    source: {
                      kind: "artist",
                      id: profile.id,
                      title: profile.name,
                    },
                  })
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
                title={
                  displayedLikes != null
                    ? `${isLiked ? "Убрать из любимых" : "Нравится исполнитель"} · ${displayedLikes.toLocaleString("ru-RU")}`
                    : isLiked
                      ? "Убрать из любимых"
                      : "Нравится исполнитель"
                }
                onClick={() => void toggleArtistReaction(profile.id, "like")}
                className={`flex h-10 items-center justify-center rounded-full transition-colors ${
                  displayedLikes != null ? "gap-2 px-3.5" : "w-10"
                } ${
                  isLiked
                    ? "bg-accent/20 text-accent"
                    : "bg-surface/85 text-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                <Heart size={18} weight={isLiked ? "fill" : "regular"} />
                {displayedLikes != null && (
                  <span className="text-xs font-semibold tabular-nums">
                    {COMPACT_COUNT_FORMAT.format(displayedLikes)}
                  </span>
                )}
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
        {/* Featured Releases: Fresh Latest Release & Upcoming Release (Presave) */}
        {hasFeaturedRow && (
          <section className="space-y-3">
            <div
              className={
                freshLatestRelease && upcomingAlbum
                  ? "grid grid-cols-1 gap-4 md:grid-cols-2"
                  : "max-w-xl"
              }
            >
              {freshLatestRelease && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    navigate({ view: "album", albumId: freshLatestRelease.id })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      navigate({
                        view: "album",
                        albumId: freshLatestRelease.id,
                      });
                    }
                  }}
                  className="group flex cursor-pointer items-center gap-4 rounded-2xl bg-surface/65 p-3.5 ring-1 ring-accent/35 backdrop-blur-md transition-colors hover:bg-surface/90"
                >
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-surface-2 shadow-md">
                    {freshLatestRelease.coverUrl ? (
                      <img
                        src={freshLatestRelease.coverUrl}
                        alt={freshLatestRelease.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={28} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
                      <Sparkle size={12} weight="fill" />
                      <span>Новый релиз</span>
                    </div>
                    <MarqueeText className="text-base font-bold text-fg group-hover:text-accent">
                      {freshLatestRelease.title}
                    </MarqueeText>
                    <div className="truncate text-xs tabular-nums text-muted">
                      {releaseTypeLabel(freshLatestRelease.releaseType)}
                      {(() => {
                        const dt = formatReleaseDate(
                          freshLatestRelease.releaseDate,
                          freshLatestRelease.year,
                        );
                        return dt ? ` · ${dt}` : "";
                      })()}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Слушать ${freshLatestRelease.title}`}
                    onClick={(e) => void quickPlayAlbum(e, freshLatestRelease)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg shadow-md transition-transform hover:scale-105"
                  >
                    <Play size={16} weight="fill" className="ml-0.5" />
                  </button>
                </div>
              )}

              {upcomingAlbum && (
                <div className="flex items-center gap-4 rounded-2xl bg-surface/65 p-3.5 ring-1 ring-border/55 backdrop-blur-md">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-surface-2 shadow-md">
                    {upcomingAlbum.coverUrl ? (
                      <img
                        src={upcomingAlbum.coverUrl}
                        alt={upcomingAlbum.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <CalendarBlank size={28} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fg/75">
                      <CalendarBlank size={12} weight="bold" />
                      <span>Скоро выйдет</span>
                    </div>
                    <MarqueeText className="text-base font-bold text-fg">
                      {upcomingAlbum.title}
                    </MarqueeText>
                    <div className="truncate text-xs tabular-nums text-muted">
                      {releaseTypeLabel(upcomingAlbum.releaseType)}
                      {(() => {
                        const dt = formatReleaseDate(
                          upcomingAlbum.releaseDate,
                          null,
                        );
                        return dt ? ` · ${dt}` : "";
                      })()}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={presaveBusy}
                    onClick={() => void handleTogglePresave()}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      presaved
                        ? "bg-accent/20 text-accent ring-1 ring-accent/35 hover:bg-accent/25"
                        : "bg-surface-2 text-fg hover:bg-fg/15"
                    }`}
                  >
                    {presaved ? (
                      <>
                        <Check size={14} weight="bold" />
                        <span>В пресейве</span>
                      </>
                    ) : (
                      <>
                        <BellSimple size={14} weight="bold" />
                        <span>Пресейв</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
            {presaveError && (
              <div className="rounded-xl bg-danger/12 px-4 py-2 text-xs text-danger">
                {presaveError}
              </div>
            )}
          </section>
        )}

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
        images={photos}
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
