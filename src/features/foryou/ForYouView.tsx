import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Disc,
  DotsThreeVertical,
  Heart,
  ListPlus,
  Play,
  Playlist,
  StationIcon,
  User,
} from "../../icons";
import { WaveIcon } from "../../components/GenesisIcons";
import { HorizontalShelf } from "../../components/HorizontalShelf";
import { MarqueeText } from "../../components/MarqueeText";
import {
  isTauriRuntime,
  tauriApi,
  type AlbumSummary,
  type ArtistRef,
  type PlaylistItem,
  type TrackItem,
} from "../../api/tauriApi";
import { useAppStore, type ForYouSectionId } from "../../store/appStore";
import { formatNumber } from "../../utils/formatLocale";
import { useIsMobile } from "../../utils/isMobile";
import { SectionHeader } from "../common/Section";
import { useTranslation } from "react-i18next";
import { useAddonStore } from "../../addons/addonStore";
import { AddonIframeView } from "../../addons/components/AddonIframeView";

const STATION_FILTERS = [
  { id: "all", labelKey: "foryou.top" },
  { id: "genre", labelKey: "foryou.po_zhanru" },
  { id: "mood", labelKey: "foryou.pod_nastroenie" },
  { id: "activity", labelKey: "foryou.pod_zanyatie" },
  { id: "epoch", labelKey: "foryou.po_epokhe" },
  { id: "language", labelKey: "foryou.po_yazyku" },
] as const;

interface ForYouViewProps {
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}

function chunkChart(tracks: TrackItem[], rows: number): TrackItem[][] {
  const cols: TrackItem[][] = [];
  for (let i = 0; i < tracks.length; i += rows) {
    cols.push(tracks.slice(i, i + rows));
  }
  return cols;
}

export function ForYouView({ scrollContainerRef: _ }: ForYouViewProps) {
  const { t } = useTranslation();
  const addonHomeSections = useAddonStore((s) => s.homeSections);
  const {
    account,
    likedTracks,
    forYouFeed: feed,
    forYouLoading: loading,
    wideLayout,
    currentTrackId,
    isPlaying,
    loadForYouFeed,
    navigate,
    playTrack,
    playList,
    addTracksToQueue,
    startStationWave,
    setAuthModalOpen,
    openTrackMenu,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      likedTracks: s.likedTracks,
      forYouFeed: s.forYouFeed,
      forYouLoading: s.forYouLoading,
      wideLayout: s.wideLayout,
      currentTrackId: s.currentTrack.id,
      isPlaying: s.isPlaying,
      loadForYouFeed: s.loadForYouFeed,
      navigate: s.navigate,
      playTrack: s.playTrack,
      playList: s.playList,
      addTracksToQueue: s.addTracksToQueue,
      startStationWave: s.startStationWave,
      setAuthModalOpen: s.setAuthModalOpen,
      openTrackMenu: s.openTrackMenu,
    })),
  );

  const isMobile = useIsMobile();
  const [stationFilter, setStationFilter] = useState<string>("all");

  const topArtists = useMemo<ArtistRef[]>(() => {
    const counts = new Map<string, { artist: ArtistRef; count: number }>();
    for (const tr of likedTracks) {
      for (const art of tr.artists ?? []) {
        if (!art.id) continue;
        const cur = counts.get(art.id);
        if (cur) cur.count += 1;
        else counts.set(art.id, { artist: art, count: 1 });
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((x) => x.artist);
  }, [likedTracks]);

  const [selectedStyleArtistId, setSelectedStyleArtistId] = useState<string | null>(
    null,
  );
  const [inStyleCache, setInStyleCache] = useState<
    Record<string, AlbumSummary[]>
  >({});
  const [inStyleLoading, setInStyleLoading] = useState(false);

  const selectedStyleArtist = useMemo(
    () => topArtists.find((a) => a.id === selectedStyleArtistId) ?? null,
    [topArtists, selectedStyleArtistId],
  );

  useEffect(() => {
    if (topArtists.length > 0 && !selectedStyleArtistId) {
      setSelectedStyleArtistId(topArtists[0].id);
    }
  }, [topArtists, selectedStyleArtistId]);

  useEffect(() => {
    if (!selectedStyleArtistId || !isTauriRuntime()) return;
    if (inStyleCache[selectedStyleArtistId]) return;
    let cancelled = false;
    setInStyleLoading(true);
    tauriApi
      .getInStyleAlbums(selectedStyleArtistId)
      .then((albums) => {
        if (!cancelled) {
          setInStyleCache((prev) => ({
            ...prev,
            [selectedStyleArtistId]: albums,
          }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInStyleCache((prev) => ({
            ...prev,
            [selectedStyleArtistId]: [],
          }));
        }
      })
      .finally(() => {
        if (!cancelled) setInStyleLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedStyleArtistId, inStyleCache]);

  const inStyleAlbums = selectedStyleArtistId
    ? (inStyleCache[selectedStyleArtistId] ?? null)
    : null;

  useEffect(() => {
    if (!account) return;
    void loadForYouFeed();
  }, [account, loadForYouFeed]);

  const filteredStationsAll = useMemo(() => {
    const list = feed?.stations ?? [];
    if (stationFilter === "all") return list;
    return list.filter((s) => s.category === stationFilter);
  }, [feed?.stations, stationFilter]);

  const chartColumns = useMemo(
    () => chunkChart((feed?.chartTracks ?? []).slice(0, 20), 4),
    [feed?.chartTracks],
  );

  if (!account) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-fg">
          {t("foryou.personalnye_rekomendatsii_dlya_vas")}
        </h1>
        <p className="max-w-md text-sm text-muted">
          {t("foryou.voydi_v_akkaunt_yandeks_id")}
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="min-h-[44px] rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg"
        >
          {t("foryou.voyti_v_akkaunt")}
        </button>
      </div>
    );
  }

  async function quickPlayAlbum(e: React.MouseEvent, alb: AlbumSummary) {
    e.stopPropagation();
    try {
      const details = await tauriApi.getAlbumDetails(alb.id);
      if (details.tracks.length > 0) {
        await playList(details.tracks, {
          source: { kind: "album", id: String(alb.id), title: alb.title },
        });
      }
    } catch (err) {
      console.error("Failed to quick play album:", err);
    }
  }

  async function quickPlayPlaylist(e: React.MouseEvent, pl: PlaylistItem) {
    e.stopPropagation();
    try {
      const tracks = await tauriApi.getPlaylistTracks(pl.uid, pl.kind);
      if (tracks.length > 0) {
        await playList(tracks, {
          source: {
            kind: "playlist",
            id: `${pl.uid}_${pl.kind}`,
            title: pl.title,
          },
        });
      }
    } catch (err) {
      console.error("Failed to quick play playlist:", err);
    }
  }

  async function quickQueuePlaylist(e: React.MouseEvent, pl: PlaylistItem) {
    e.stopPropagation();
    try {
      const tracks = await tauriApi.getPlaylistTracks(pl.uid, pl.kind);
      if (tracks.length > 0) {
        addTracksToQueue(tracks);
      }
    } catch (err) {
      console.error("Failed to queue playlist:", err);
    }
  }

  const openSection = (section: ForYouSectionId) =>
    navigate({ view: "foryouSection", section });

  const cardWidthStyle = {
    width: isMobile
      ? "calc(146px * var(--scale-cards, 1))"
      : "calc(176px * var(--scale-cards, 1))",
  };

  return (
    <div
      className={`mx-auto ${
        wideLayout ? "max-w-none" : "max-w-6xl"
      } space-y-9 pb-14 pt-2 ${isMobile ? "" : "px-8 py-8 lg:px-12"}`}
    >
      {loading && !feed && (
        <div className="py-16 text-center text-sm text-muted">
          {t("foryou.sobiraem_personalnuyu_vitrinu")}
        </div>
      )}

      {!loading && !feed && (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="text-sm text-muted">
            {t("foryou.ne_udalos_zagruzit_personalnuyu_vitrinu")}
          </div>
          <button
            type="button"
            onClick={() => void loadForYouFeed(true)}
            className="min-h-[40px] rounded-full bg-fg/10 px-5 py-2 text-xs font-semibold text-fg ring-1 ring-border/60 transition-colors hover:bg-fg/15"
          >
            {t("foryou.obnovit")}
          </button>
        </div>
      )}

      {feed && (
        <>
          {/* 1. Настроили для вас (Horizontal Spotify Shelf) */}
          {feed.personalPlaylists.length > 0 && (
            <section className="space-y-3.5">
              <HorizontalShelf
                isMobile={isMobile}
                className={`flex snap-x gap-3.5 pb-1 ${isMobile ? "px-4" : ""}`}
                renderHeader={(controls) => (
                  <div className={isMobile ? "px-4" : ""}>
                    <SectionHeader
                      title={t("foryou.nastroili_dlya_vas")}
                      size="lg"
                      onShowAll={
                        feed.personalPlaylists.length > 3
                          ? () => openSection("personal")
                          : undefined
                      }
                      right={controls}
                    />
                  </div>
                )}
              >
                {feed.personalPlaylists.map((pl) => (
                  <div
                    key={`pers-${pl.uid}-${pl.kind}`}
                    onClick={() => navigate({ view: "playlist", playlist: pl })}
                    style={cardWidthStyle}
                    className="group shrink-0 snap-start cursor-pointer space-y-2"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-xl bg-surface shadow-lg">
                      {pl.coverUrl ? (
                        <img
                          src={pl.coverUrl}
                          alt={pl.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-subtle">
                          <Playlist size={34} weight="duotone" />
                        </div>
                      )}
                      {!isMobile && (
                        <div className="absolute bottom-3 right-3 flex translate-y-1.5 items-center gap-1.5 opacity-0 transition-[opacity,transform] group-hover:translate-y-0 group-hover:opacity-100">
                          <button
                            aria-label={t("foryou.dobavit_arg0_v_ochered", { arg0: pl.title })}
                            title={t("foryou.dobavit_v_ochered")}
                            onClick={(e) => void quickQueuePlaylist(e, pl)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2/95 text-fg shadow-xl transition-colors hover:bg-surface hover:text-accent"
                          >
                            <ListPlus size={15} weight="bold" />
                          </button>
                          <button
                            aria-label={t("foryou.slushat_arg0", { arg0: pl.title })}
                            title={t("foryou.slushat")}
                            onClick={(e) => void quickPlayPlaylist(e, pl)}
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xl"
                          >
                            <Play size={16} weight="fill" className="ml-0.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div>
                      <MarqueeText className="text-sm font-bold text-fg">
                        {pl.title}
                      </MarqueeText>
                      {pl.description && (
                        <div className="line-clamp-2 text-xs text-muted">
                          {pl.description}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </HorizontalShelf>
            </section>
          )}

          {/* 2. Новые релизы (Horizontal Spotify Shelf) */}
          {feed.newReleases.length > 0 && (
            <section className="space-y-3.5">
              <HorizontalShelf
                isMobile={isMobile}
                className={`flex snap-x gap-3.5 pb-1 ${isMobile ? "px-4" : ""}`}
                renderHeader={(controls) => (
                  <div className={isMobile ? "px-4" : ""}>
                    <SectionHeader
                      title={t("foryou.novye_relizy")}
                      size="lg"
                      onShowAll={
                        feed.newReleases.length > 5
                          ? () => openSection("newReleases")
                          : undefined
                      }
                      right={controls}
                    />
                  </div>
                )}
              >
                {feed.newReleases.slice(0, 16).map((alb) => (
                  <div
                    key={alb.id}
                    onClick={() => navigate({ view: "album", albumId: alb.id })}
                    style={cardWidthStyle}
                    className="group shrink-0 snap-start cursor-pointer space-y-2"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-xl bg-surface shadow-lg">
                      {alb.coverUrl ? (
                        <img
                          src={alb.coverUrl}
                          alt={alb.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-subtle">
                          <Disc size={34} weight="duotone" />
                        </div>
                      )}
                      {!isMobile && (
                        <button
                          aria-label={t("foryou.slushat_arg0", { arg0: alb.title })}
                          onClick={(e) => void quickPlayAlbum(e, alb)}
                          className="absolute bottom-3 right-3 flex h-10 w-10 translate-y-1.5 items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 shadow-xl transition-[opacity,transform] group-hover:translate-y-0 group-hover:opacity-100"
                        >
                          <Play size={16} weight="fill" className="ml-0.5" />
                        </button>
                      )}
                    </div>
                    <div>
                      <div className="truncate text-sm font-semibold text-fg group-hover:text-accent">
                        {alb.title}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {alb.artist}
                        {alb.releaseType === "single" ? t("foryou.singl") : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </HorizontalShelf>
            </section>
          )}

          {/* 3. Тренды · Чарт (Separate Category — Horizontal 4-row Track Columns) */}
          {feed.chartTracks.length > 0 && (
            <section className="space-y-3.5">
              <HorizontalShelf
                isMobile={isMobile}
                stepPx={360}
                className={`flex snap-x snap-mandatory gap-3 pb-1 ${
                  isMobile ? "px-4" : ""
                }`}
                renderHeader={(controls) => (
                  <div className={isMobile ? "px-4" : ""}>
                    <SectionHeader
                      title={t("foryou.trendy_chart")}
                      size="lg"
                      onShowAll={() => openSection("chart")}
                      right={controls}
                    />
                  </div>
                )}
              >
                {chartColumns.map((col, colIdx) => (
                  <div
                    key={`chart-col-${colIdx}`}
                    className="w-[84vw] max-w-[21rem] shrink-0 snap-start space-y-1.5"
                  >
                    {col.map((tr, rowIdx) => {
                      const rank = colIdx * 4 + rowIdx + 1;
                      const active = tr.id === currentTrackId;
                      return (
                        <div
                          key={`ch-${rank}-${tr.id}`}
                          style={{ minHeight: "calc(54px * var(--scale-tracks, 1))" }}
                          className={`flex items-center gap-2 rounded-xl px-1.5 py-1 transition-colors ${
                            active ? "bg-active" : "hover:bg-hover active:bg-hover"
                          }`}
                        >
                          <span className="w-6 shrink-0 text-center font-mono text-xs font-bold tabular-nums text-subtle">
                            {rank}
                          </span>
                          <button
                            onClick={() =>
                              void playTrack(tr, feed.chartTracks, {
                                fromWave: false,
                                source: { kind: "track", title: tr.title },
                              })
                            }
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                              {tr.coverUrl ? (
                                <img
                                  src={tr.coverUrl}
                                  alt={tr.title}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-subtle">
                                  <Disc size={18} weight="duotone" />
                                </div>
                              )}
                              {active && isPlaying && (
                                <div className="absolute inset-0 flex items-center justify-center bg-bg/55">
                                  <div className="flex h-3 items-end gap-0.5">
                                    <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                                    <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                                    <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div
                                className={`truncate text-sm font-semibold ${
                                  active ? "text-accent" : "text-fg"
                                }`}
                              >
                                {tr.title}
                              </div>
                              <div className="truncate text-xs text-muted">
                                {tr.artist}
                              </div>
                            </div>
                          </button>
                          <button
                            aria-label={t("foryou.deystviya_arg0", { arg0: tr.title })}
                            onClick={(e) => openTrackMenu(tr, e.clientX, e.clientY)}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:text-fg active:bg-hover"
                          >
                            <DotsThreeVertical size={18} weight="bold" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </HorizontalShelf>
            </section>
          )}

          {/* 4. Больше открытий (Horizontal Spotify Shelf) */}
          {feed.stations.length > 0 && (
            <section className="space-y-3.5">
              <HorizontalShelf
                isMobile={isMobile}
                className={`flex snap-x gap-3 pb-1 ${isMobile ? "px-4" : ""}`}
                renderHeader={(controls) => (
                  <div className={`space-y-3 ${isMobile ? "px-4" : ""}`}>
                    <SectionHeader
                      title={t("foryou.bolshe_otkrytiy")}
                      size="lg"
                      onShowAll={
                        feed.stations.length > 6
                          ? () => openSection("stations")
                          : undefined
                      }
                      right={controls}
                    />
                    <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                      {STATION_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setStationFilter(f.id)}
                          className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                            stationFilter === f.id
                              ? "bg-accent text-accent-fg"
                              : "bg-surface text-muted hover:bg-surface-2 hover:text-fg"
                          }`}
                        >
                          {t(f.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              >
                {filteredStationsAll.slice(0, 14).map((st) => (
                  <button
                    key={st.id}
                    onClick={() => void startStationWave(st.id, st.name)}
                    style={{
                      width: isMobile
                        ? "calc(184px * var(--scale-cards, 1))"
                        : "calc(210px * var(--scale-cards, 1))",
                      background: st.bgColor
                        ? `linear-gradient(135deg, ${st.bgColor}cc, ${st.bgColor}44)`
                        : undefined,
                    }}
                    className="group relative flex h-24 shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl bg-surface p-4 text-left shadow-md transition-transform hover:scale-[1.02]"
                  >
                    <div className="text-xs font-medium text-fg/75">
                      {st.subtitle}
                    </div>
                    <div className="flex items-center gap-2">
                      <Play size={14} weight="fill" className="shrink-0 text-fg" />
                      <span className="truncate font-display text-sm font-bold text-fg">
                        {st.name}
                      </span>
                    </div>
                    <StationIcon
                      stationId={st.id}
                      fallbackUrl={st.iconUrl}
                      size={44}
                      className="pointer-events-none absolute -bottom-2 -right-2 text-fg/25 opacity-80 transition-transform group-hover:scale-110"
                      fallback={
                        <WaveIcon
                          size={44}
                          weight="duotone"
                          className="pointer-events-none absolute -bottom-2 -right-2 text-fg/15 transition-transform group-hover:scale-110"
                        />
                      }
                    />
                  </button>
                ))}
              </HorizontalShelf>
            </section>
          )}

          {/* 5. В стиле (Horizontal Spotify Shelf — albums by similar artists) */}
          {topArtists.length > 0 && (
            <section className="space-y-3.5">
              {inStyleAlbums && inStyleAlbums.length > 0 ? (
                <HorizontalShelf
                  isMobile={isMobile}
                  className={`flex snap-x gap-3.5 pb-1 ${
                    isMobile ? "px-4" : ""
                  }`}
                  renderHeader={(controls) => (
                    <div className={`space-y-3 ${isMobile ? "px-4" : ""}`}>
                      <SectionHeader
                        title={t("foryou.v_stile")}
                        size="lg"
                        onShowAll={
                          selectedStyleArtist
                            ? () =>
                                navigate({
                                  view: "inStyle",
                                  artistId: selectedStyleArtist.id,
                                  artistName: selectedStyleArtist.name,
                                })
                            : undefined
                        }
                        right={controls}
                      />
                      <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                        {topArtists.map((art) => {
                          const active = selectedStyleArtistId === art.id;
                          return (
                            <button
                              key={art.id}
                              onClick={() => setSelectedStyleArtistId(art.id)}
                              className={`flex shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-xs font-semibold transition-colors ${
                                active
                                  ? "bg-accent text-accent-fg"
                                  : "bg-surface text-muted hover:bg-surface-2 hover:text-fg"
                              }`}
                            >
                              <div className="h-6 w-6 overflow-hidden rounded-full bg-surface-2">
                                {art.coverUrl ? (
                                  <img
                                    src={art.coverUrl}
                                    alt={art.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center">
                                    <User size={13} />
                                  </div>
                                )}
                              </div>
                              {art.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                >
                  {inStyleAlbums.slice(0, 16).map((alb) => (
                    <div
                      key={`st-${alb.id}`}
                      onClick={() =>
                        navigate({ view: "album", albumId: alb.id })
                      }
                      style={cardWidthStyle}
                      className="group shrink-0 snap-start cursor-pointer space-y-2"
                    >
                      <div className="relative aspect-square overflow-hidden rounded-xl bg-surface shadow-md">
                        {alb.coverUrl ? (
                          <img
                            src={alb.coverUrl}
                            alt={alb.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-subtle">
                            <Disc size={32} weight="duotone" />
                          </div>
                        )}
                        {!isMobile && (
                          <button
                            aria-label={t("foryou.slushat_arg0", { arg0: alb.title })}
                            onClick={(e) => void quickPlayAlbum(e, alb)}
                            className="absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-accent-fg opacity-0 shadow-lg transition-opacity group-hover:opacity-100"
                          >
                            <Play size={14} weight="fill" className="ml-0.5" />
                          </button>
                        )}
                      </div>
                      <div>
                        <div className="truncate text-sm font-semibold text-fg group-hover:text-accent">
                          {alb.title}
                        </div>
                        <div className="truncate text-xs text-muted">
                          {alb.artist}
                          {alb.releaseType === "single" ? t("foryou.singl") : ""}
                        </div>
                      </div>
                    </div>
                  ))}
                </HorizontalShelf>
              ) : (
                <div className={`space-y-3 ${isMobile ? "px-4" : ""}`}>
                  <SectionHeader title={t("foryou.v_stile")} size="lg" />
                  <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                    {topArtists.map((art) => {
                      const active = selectedStyleArtistId === art.id;
                      return (
                        <button
                          key={art.id}
                          onClick={() => setSelectedStyleArtistId(art.id)}
                          className={`flex shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-xs font-semibold transition-colors ${
                            active
                              ? "bg-accent text-accent-fg"
                              : "bg-surface text-muted hover:bg-surface-2 hover:text-fg"
                          }`}
                        >
                          <div className="h-6 w-6 overflow-hidden rounded-full bg-surface-2">
                            {art.coverUrl ? (
                              <img
                                src={art.coverUrl}
                                alt={art.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <User size={13} />
                              </div>
                            )}
                          </div>
                          {art.name}
                        </button>
                      );
                    })}
                  </div>
                  {inStyleLoading && (
                    <div className="py-6 text-xs text-muted">
                      {t("foryou.podbiraem_albomy_pokhozhikh_ispolniteley")}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 6. Подборки и жанры (Horizontal Spotify Shelf) */}
          {feed.editorialPlaylists.length > 0 && (
            <section className="space-y-3.5">
              <HorizontalShelf
                isMobile={isMobile}
                className={`flex snap-x gap-3.5 pb-1 ${isMobile ? "px-4" : ""}`}
                renderHeader={(controls) => (
                  <div className={isMobile ? "px-4" : ""}>
                    <SectionHeader
                      title={t("foryou.podborki_i_zhanry")}
                      size="lg"
                      onShowAll={
                        feed.editorialPlaylists.length > 5
                          ? () => openSection("editorial")
                          : undefined
                      }
                      right={controls}
                    />
                  </div>
                )}
              >
                {feed.editorialPlaylists.slice(0, 16).map((pl) => (
                  <div
                    key={`ed-${pl.uid}-${pl.kind}`}
                    onClick={() => navigate({ view: "playlist", playlist: pl })}
                    style={cardWidthStyle}
                    className="group shrink-0 snap-start cursor-pointer space-y-2"
                  >
                    <div className="relative aspect-square overflow-hidden rounded-xl bg-surface shadow-md">
                      {pl.coverUrl ? (
                        <img
                          src={pl.coverUrl}
                          alt={pl.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-subtle">
                          <Playlist size={32} weight="duotone" />
                        </div>
                      )}
                      {!isMobile && (
                        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                          <button
                            aria-label={t("foryou.dobavit_arg0_v_ochered", { arg0: pl.title })}
                            title={t("foryou.dobavit_v_ochered")}
                            onClick={(e) => void quickQueuePlaylist(e, pl)}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2/95 text-fg shadow-lg transition-colors hover:bg-surface hover:text-accent"
                          >
                            <ListPlus size={14} weight="bold" />
                          </button>
                          <button
                            aria-label={t("foryou.slushat_arg0", { arg0: pl.title })}
                            title={t("foryou.slushat")}
                            onClick={(e) => void quickPlayPlaylist(e, pl)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg"
                          >
                            <Play size={14} weight="fill" className="ml-0.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div>
                      <MarqueeText className="text-sm font-semibold text-fg">
                        {pl.title}
                      </MarqueeText>
                      {pl.likesCount != null && (
                        <div className="flex items-center gap-1 text-xs tabular-nums text-muted">
                          <Heart size={11} />
                          {formatNumber(pl.likesCount)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </HorizontalShelf>
            </section>
          )}

          {[...addonHomeSections]
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
            .map((sec) => (
              <section key={`${sec.addonId}:${sec.id}`} className="space-y-4">
                <SectionHeader title={sec.title} />
                <div
                  className="overflow-hidden rounded-2xl bg-surface/40 ring-1 ring-border/40"
                  style={{ height: sec.height ?? 260 }}
                >
                  <AddonIframeView
                    addonId={sec.addonId}
                    file={sec.file}
                    viewId={`home:${sec.addonId}:${sec.id}`}
                    className="h-full w-full"
                  />
                </div>
              </section>
            ))}
        </>
      )}
    </div>
  );
}
