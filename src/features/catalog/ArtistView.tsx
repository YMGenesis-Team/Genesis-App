import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AddonEntityActions } from "../../addons/components/AddonEntityActions";
import { GeniusBadge } from "../genius/GeniusBadge";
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
  SquaresFour,
  User,
} from "../../icons";
import { hasAndroidWidgets, pinEntityToHomeScreen } from "../../utils/androidWidgets";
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
import { formatCompactNumber, formatNumber } from "../../utils/formatLocale";
import {
  formatReleaseDate,
  releaseDateSortValue,
} from "../../utils/formatReleaseDate";
import { ALBUM_GRID, AlbumCard, ARTIST_GRID, ArtistCard } from "../common/Cards";
import { SectionHeader, ShowAllButton } from "../common/Section";
import { TrackList } from "../tracks/TrackList";
import i18n from "../../i18n";

interface ArtistViewProps {
  artistId: string;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}

const POPULAR_PREVIEW_LIMIT = 10;
const ALBUMS_PREVIEW_LIMIT = 10;
const SIMILAR_PREVIEW_LIMIT = 6;
const FRESH_RELEASE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function releaseTypeLabel(releaseType?: string | null): string {
  if (releaseType === "single") return i18n.t("catalog.singl");
  if (releaseType === "compilation") return i18n.t("catalog.sbornik");
  return i18n.t("catalog.albom");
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
  const { t } = useTranslation();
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
    openGeniusModal,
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
      openGeniusModal: s.openGeniusModal,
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
        {t("catalog.zagruzhaem_profil_ispolnitelya")}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="py-20 text-center text-sm text-muted">
        {t("catalog.ne_udalos_zagruzit_profil_ispolnitelya")}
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
      setPresaveError(t("catalog.ne_udalos_obnovit_preseyv_arg0", { arg0: String(err) }));
    } finally {
      setPresaveBusy(false);
    }
  }

  const activeUpcoming = upcomingAlbum;
  const activeLatest = activeUpcoming ? undefined : freshLatestRelease;
  const featuredRelease = activeUpcoming ?? activeLatest;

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
                ? t("catalog.otkryt_galereyu_foto_arg0", { arg0: photos.length })
                : photos.length === 1
                  ? t("catalog.otkryt_foto_arg0", { arg0: profile.name })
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
                {formatNumber(profile.lastMonthListeners)}{" "}
                {t("catalog.slushatel", { count: profile.lastMonthListeners })} {t("catalog.za_mesyats")}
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
                {t("catalog.slushat_populyarnoe")}
              </button>

              <button
                onClick={() =>
                  void startStationWave(
                    `artist:${profile.id}`,
                    t("catalog.po_ispolnitelyu_arg0", { arg0: profile.name }),
                  )
                }
                className="flex items-center gap-2 rounded-full bg-surface/85 px-5 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2"
              >
                <WaveIcon size={15} weight="duotone" />
                {t("catalog.volna_po_artistu")}
              </button>

              <button
                aria-label={isLiked ? t("catalog.ubrat_layk_artista") : t("catalog.nravitsya_artist")}
                title={
                  displayedLikes != null
                    ? `${isLiked ? t("catalog.ubrat_iz_lyubimykh") : t("catalog.nravitsya_ispolnitel")} · ${formatNumber(displayedLikes)}`
                    : isLiked
                      ? t("catalog.ubrat_iz_lyubimykh")
                      : t("catalog.nravitsya_ispolnitel")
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
                    {formatCompactNumber(displayedLikes)}
                  </span>
                )}
              </button>

              <button
                aria-label={
                  isDisliked ? t("catalog.snyat_dizlayk_artista") : t("catalog.ne_nravitsya_artist")
                }
                title={
                  isDisliked
                    ? t("catalog.ubrat_iz_nelyubimykh")
                    : t("catalog.ne_rekomendovat_ispolnitelya")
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
                        ? t("catalog.otkrepit_ispolnitelya")
                        : t("catalog.zakrepit_ispolnitelya")
                    }
                    title={
                      isPinned
                        ? t("catalog.otkrepit_iz_bystrogo_dostupa")
                        : t("catalog.zakrepit_v_bystrom_dostupe")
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
              <AddonEntityActions entity="artist" item={profile} />
              <GeniusBadge
                onClick={() =>
                  openGeniusModal({
                    kind: "artist",
                    name: profile.name,
                  })
                }
                title={t("genius.open_artist_info", { defaultValue: "Информация об исполнителе на Genius" })}
                className="h-10 px-4 text-xs"
              />
              {hasAndroidWidgets() && (
                <button
                  type="button"
                  aria-label={t("widgets.add_to_home", { defaultValue: "На рабочий стол" })}
                  title={t("widgets.add_to_home", { defaultValue: "Виджет на рабочий стол" })}
                  onClick={() =>
                    pinEntityToHomeScreen({
                      type: "artist",
                      id: String(profile.id),
                      title: profile.name,
                      subtitle: "",
                      coverUrl: profile.coverUrl,
                    })
                  }
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-surface/85 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  <SquaresFour size={18} weight="duotone" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className={`mx-auto ${containerMax} space-y-12 px-8 lg:px-12`}>
        {/* Featured Release: Upcoming (priority) or Fresh Latest Release */}
        {featuredRelease && (() => {
          const isUpcoming = Boolean(activeUpcoming);
          const formattedDate = activeUpcoming
            ? formatReleaseDate(activeUpcoming.releaseDate, null)
            : activeLatest
              ? formatReleaseDate(activeLatest.releaseDate, activeLatest.year)
              : "";
          const typeLabel = releaseTypeLabel(featuredRelease.releaseType);
          const openRelease = activeLatest
            ? () => navigate({ view: "album", albumId: activeLatest.id })
            : undefined;

          return (
            <section className="space-y-4">
              <SectionHeader
                title={
                  isUpcoming
                    ? t("catalog.skoro_vyydet")
                    : t("catalog.novyy_reliz")
                }
              />
              <div
                role={openRelease ? "button" : undefined}
                tabIndex={openRelease ? 0 : undefined}
                onClick={openRelease}
                onKeyDown={
                  openRelease
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openRelease();
                        }
                      }
                    : undefined
                }
                className={`group relative flex items-center gap-3 overflow-hidden rounded-xl bg-fg/[0.03] px-3 py-2.5 transition-colors hover:bg-fg/[0.06] sm:grid sm:grid-cols-[36px_minmax(0,1.5fr)_minmax(0,1fr)_104px_54px] ${
                  openRelease ? "cursor-pointer" : ""
                }`}
              >
                {featuredRelease.coverUrl && (
                  <img
                    src={featuredRelease.coverUrl}
                    alt=""
                    aria-hidden="true"
                    style={{
                      maskImage:
                        "linear-gradient(to right, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.35) 50%, transparent 100%)",
                      WebkitMaskImage:
                        "linear-gradient(to right, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.35) 50%, transparent 100%)",
                    }}
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-20 blur-2xl transition-opacity duration-300 group-hover:opacity-30"
                  />
                )}

                <div className="relative z-10 hidden items-center justify-center sm:flex">
                  {isUpcoming ? (
                    <CalendarBlank size={16} weight="bold" className="text-fg/75" />
                  ) : (
                    <Sparkle size={16} weight="fill" className="text-accent" />
                  )}
                </div>

                <div className="relative z-10 flex min-w-0 flex-1 items-center gap-3.5 sm:flex-none">
                  <div className="relative h-[52px] w-[52px] shrink-0 overflow-hidden rounded-lg bg-surface-2 shadow-sm">
                    {featuredRelease.coverUrl ? (
                      <img
                        src={featuredRelease.coverUrl}
                        alt={featuredRelease.title}
                        className={`h-full w-full object-cover ${
                          openRelease
                            ? "transition-transform duration-300 group-hover:scale-105"
                            : ""
                        }`}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        {isUpcoming ? (
                          <CalendarBlank size={22} weight="duotone" />
                        ) : (
                          <Disc size={22} weight="duotone" />
                        )}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <MarqueeText
                      className={`text-sm font-semibold text-fg ${
                        openRelease ? "group-hover:text-accent" : ""
                      }`}
                    >
                      {featuredRelease.title}
                    </MarqueeText>
                    <div className="truncate text-xs tabular-nums text-muted">
                      <span>{typeLabel}</span>
                      {formattedDate && (
                        <span className="sm:hidden"> · {formattedDate}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="relative z-10 hidden truncate text-xs tabular-nums text-muted sm:block">
                  {formattedDate}
                </div>

                <div className="relative z-10 flex shrink-0 items-center justify-end sm:col-span-2">
                  {isUpcoming ? (
                    <button
                      type="button"
                      disabled={presaveBusy}
                      onClick={() => void handleTogglePresave()}
                      className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        presaved
                          ? "bg-accent/20 text-accent hover:bg-accent/25"
                          : "bg-fg/10 text-fg hover:bg-fg/15"
                      }`}
                    >
                      {presaved ? (
                        <>
                          <Check size={14} weight="bold" />
                          <span>{t("catalog.v_preseyve")}</span>
                        </>
                      ) : (
                        <>
                          <BellSimple size={14} weight="bold" />
                          <span>{t("catalog.preseyv")}</span>
                        </>
                      )}
                    </button>
                  ) : activeLatest ? (
                    <button
                      type="button"
                      aria-label={t("catalog.slushat_arg0", {
                        arg0: activeLatest.title,
                      })}
                      onClick={(e) => void quickPlayAlbum(e, activeLatest)}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-accent-fg shadow-md transition-transform hover:scale-105"
                    >
                      <Play size={15} weight="fill" className="ml-0.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {isUpcoming && presaveError && (
                <div className="rounded-xl bg-danger/12 px-4 py-2 text-xs text-danger">
                  {presaveError}
                </div>
              )}
            </section>
          );
        })()}

        {/* Popular Tracks */}
        {profile.popularTracks.length > 0 && (
          <section className="space-y-4">
            <SectionHeader
              title={t("catalog.populyarnye_treki")}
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
                label={t("catalog.pokazat_vse_treki")}
              />
            )}
          </section>
        )}

        {/* Albums */}
        {profile.albums.length > 0 && (
          <AlbumShelf
            title={t("catalog.albomy")}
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
            title={t("catalog.singly_i_ep")}
            items={profile.singles}
            totalCount={profile.singles.length}
            onShowAll={() => openAllAlbums("singles")}
          />
        )}

        {/* Similar Artists */}
        {profile.similarArtists.length > 0 && (
          <section className="space-y-4">
            <SectionHeader
              title={t("catalog.pokhozhie_ispolniteli")}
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
