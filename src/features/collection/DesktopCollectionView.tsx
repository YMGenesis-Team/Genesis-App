import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowDown,
  CaretRight,
  ChartBar,
  Crown,
  Disc,
  DotsThreeVertical,
  Fire,
  FolderOpen,
  Heart,
  HeartBreak,
  Play,
  Playlist,
  PushPin,
  Record,
  User,
} from "@phosphor-icons/react";
import {
  isTauriRuntime,
  tauriApi,
  type StatTopTrack,
  type TrackItem,
} from "../../api/tauriApi";
import { WaveIcon } from "../../components/GenesisIcons";
import { HorizontalShelf } from "../../components/HorizontalShelf";
import { MarqueeText } from "../../components/MarqueeText";
import {
  sectionToQuickAccess,
  useAppStore,
  type CollectionSectionId,
} from "../../store/appStore";
import { formatPlayCount } from "../tracks/FavoriteTracksView";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";

function chunkTracks(
  list: TrackItem[],
  size: number,
  maxCols: number,
): TrackItem[][] {
  const cols: TrackItem[][] = [];
  for (let i = 0; i < list.length && cols.length < maxCols; i += size) {
    cols.push(list.slice(i, i + size));
  }
  return cols;
}

function formatHours(sec: number): string {
  const hours = sec / 3600;
  if (hours >= 1) {
    return i18n.t("collection.arg0_ch", { arg0: hours.toFixed(1).replace(".", ",") });
  }
  const mins = Math.max(1, Math.round(sec / 60));
  return i18n.t("collection.arg0_min", { arg0: mins });
}

function DesktopTrackColumns({
  tracks,
  sourceKind,
  sourceTitle,
  playCounts,
  headerContent,
}: {
  tracks: TrackItem[];
  sourceKind: "likes" | "offline";
  sourceTitle?: string;
  playCounts?: Record<string, number>;
  headerContent: (controls: React.ReactNode) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const {
    currentTrackId,
    isPlaying,
    offlineIds,
    playTrack,
    openTrackMenu,
  } = useAppStore(
    useShallow((s) => ({
      currentTrackId: s.currentTrack.id,
      isPlaying: s.isPlaying,
      offlineIds: s.offlineIds,
      playTrack: s.playTrack,
      openTrackMenu: s.openTrackMenu,
    })),
  );

  const columns = useMemo(() => chunkTracks(tracks, 3, 10), [tracks]);
  const source = useMemo(
    () => ({ kind: sourceKind, title: sourceTitle }),
    [sourceKind, sourceTitle],
  );

  return (
    <HorizontalShelf
      stepPx={360}
      className="flex snap-x snap-mandatory gap-4 pb-1"
      renderHeader={headerContent}
    >
      {columns.map((col, colIdx) => (
        <div
          key={`dcol-${colIdx}`}
          className="w-[20.625rem] shrink-0 snap-start space-y-1.5 lg:w-[21.75rem]"
        >
          {col.map((tr) => {
            const active = tr.id === currentTrackId;
            const isOffline = offlineIds.has(tr.id);
            return (
              <div
                key={`dc-${colIdx}-${tr.id}`}
                style={{ minHeight: "calc(54px * var(--scale-tracks, 1))" }}
                className={`group flex items-center gap-2 rounded-xl px-2 py-1 transition-colors ${
                  active ? "bg-active" : "hover:bg-hover"
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    void playTrack(tr, tracks, {
                      fromWave: false,
                      source,
                    })
                  }
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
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
                    {active && isPlaying ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-bg/55">
                        <div className="flex h-3 items-end gap-0.5">
                          <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                          <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                          <span className="eq-bar h-full w-[2.5px] rounded-full bg-accent" />
                        </div>
                      </div>
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-bg/45 opacity-0 transition-opacity group-hover:opacity-100">
                        <Play size={14} weight="fill" className="text-fg" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <MarqueeText
                      className={`text-sm font-semibold ${
                        active ? "text-accent" : "text-fg"
                      }`}
                    >
                      {tr.title}
                    </MarqueeText>
                    <MarqueeText className="text-xs text-muted">
                      {playCounts && playCounts[tr.id]
                        ? `${tr.artist} · ${formatPlayCount(playCounts[tr.id])}`
                        : tr.artist}
                    </MarqueeText>
                  </div>
                </button>

                {isOffline && (
                  <span
                    title={t("collection.skachano_offlayn")}
                    aria-label={t("collection.skachano")}
                    className="flex h-5 w-5 shrink-0 items-center justify-center text-accent"
                  >
                    <ArrowDown size={13} weight="bold" />
                  </span>
                )}
                <button
                  type="button"
                  aria-label={t("collection.deystviya_arg0", { arg0: tr.title })}
                  onClick={(e) =>
                    openTrackMenu(tr, e.clientX, e.clientY, tracks, source)
                  }
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted opacity-0 transition-opacity hover:bg-surface-2 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <DotsThreeVertical size={17} weight="bold" />
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </HorizontalShelf>
  );
}

export function DesktopCollectionView() {
  const { t } = useTranslation();
  const {
    account,
    wideLayout,
    likedTracks,
    offlineTracks,
    playlists,
    likedPlaylists,
    likedAlbums,
    dislikedIds,
    pinnedItems,
    startStationWave,
    togglePinItem,
    navigate,
    setAuthModalOpen,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      wideLayout: s.wideLayout,
      likedTracks: s.likedTracks,
      offlineTracks: s.offlineTracks,
      playlists: s.playlists,
      likedPlaylists: s.likedPlaylists,
      likedAlbums: s.likedAlbums,
      dislikedIds: s.dislikedIds,
      pinnedItems: s.pinnedItems,
      startStationWave: s.startStationWave,
      togglePinItem: s.togglePinItem,
      navigate: s.navigate,
      setAuthModalOpen: s.setAuthModalOpen,
    })),
  );

  const [topArtistStats, setTopArtistStats] = useState<
    Record<string, { seconds: number; coverUrl: string | null }>
  >({});
  const [topPlayedRows, setTopPlayedRows] = useState<StatTopTrack[]>([]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    tauriApi
      .getListeningStats("month")
      .then((stats) => {
        const map: Record<string, { seconds: number; coverUrl: string | null }> =
          {};
        for (const a of stats.topArtists) {
          map[a.artist.toLowerCase()] = {
            seconds: a.seconds,
            coverUrl: a.coverUrl,
          };
        }
        setTopArtistStats(map);
      })
      .catch(() => {});
    tauriApi
      .getTopPlayedTracks("all", 30)
      .then((rows) => setTopPlayedRows(rows))
      .catch(() => {});
  }, []);

  const pinnedIdSet = useMemo(
    () => new Set(pinnedItems.map((p) => p.id)),
    [pinnedItems],
  );

  const { topFavoriteTracks, favoritePlayCounts } = useMemo(() => {
    const known = new Map<string, TrackItem>();
    for (const t of offlineTracks) known.set(t.id, t);
    for (const t of likedTracks) known.set(t.id, t);
    const counts: Record<string, number> = {};
    const list: TrackItem[] = topPlayedRows.map((row) => {
      counts[row.trackId] = row.plays;
      const existing = known.get(row.trackId);
      if (existing) return existing;
      return {
        id: row.trackId,
        albumId: null,
        title: row.title,
        artist: row.artist,
        album: "",
        durationMs: 0,
        coverUrl: row.coverUrl,
        available: true,
        accentColor: null,
      };
    });
    return { topFavoriteTracks: list, favoritePlayCounts: counts };
  }, [topPlayedRows, likedTracks, offlineTracks]);

  const favoriteArtists = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        coverUrl: string | null;
        count: number;
        seconds: number;
      }
    >();
    for (const tr of likedTracks) {
      for (const art of tr.artists ?? []) {
        if (!art.id || !art.name) continue;
        const stat = topArtistStats[art.name.toLowerCase()];
        const existing = map.get(art.id);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(art.id, {
            id: art.id,
            name: art.name,
            coverUrl: art.coverUrl || stat?.coverUrl || null,
            count: 1,
            seconds: stat?.seconds ?? 0,
          });
        }
      }
    }
    return Array.from(map.values())
      .sort((a, b) =>
        b.seconds !== a.seconds ? b.seconds - a.seconds : b.count - a.count,
      )
      .slice(0, 14);
  }, [likedTracks, topArtistStats]);

  if (!account) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-8 py-16 text-center">
        <h1 className="font-display text-3xl font-extrabold text-fg">
          {t("collection.kollektsiya")}
        </h1>
        <p className="max-w-md text-sm text-muted">
          {t("collection.voydi_v_yandeks_id_chtoby_a3b66")}
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg transition-transform hover:scale-105"
        >
          {t("collection.voyti_v_yandeks_id")}
        </button>
      </div>
    );
  }

  const secondaryHasFavorites = topFavoriteTracks.length > 0;
  const secondaryTracks = secondaryHasFavorites
    ? topFavoriteTracks
    : offlineTracks;
  const secondarySectionId: CollectionSectionId = secondaryHasFavorites
    ? "favorites"
    : "offline";

  const gridItems: {
    id: string;
    label: string;
    sub: string;
    Icon: typeof Playlist;
    pinSection?: CollectionSectionId;
    onClick: () => void;
  }[] = [
    {
      id: "playlists",
      label: t("collection.pleylisty"),
      sub: `${playlists.length}`,
      Icon: Playlist,
      pinSection: "playlists",
      onClick: () => navigate({ view: "collectionPlaylists" }),
    },
    {
      id: "albums",
      label: t("collection.albomy"),
      sub: `${likedAlbums.length}`,
      Icon: Record,
      onClick: () => navigate({ view: "likedAlbums" }),
    },
    {
      id: "offline",
      label: t("collection.skachannoe"),
      sub: t("collection.arg0_trekov", { arg0: offlineTracks.length }),
      Icon: ArrowDown,
      pinSection: "offline",
      onClick: () => navigate({ view: "offline" }),
    },
    {
      id: "likedPlaylists",
      label: t("collection.podborki"),
      sub: `${likedPlaylists.length}`,
      Icon: Heart,
      onClick: () => navigate({ view: "collectionPlaylists" }),
    },
    {
      id: "stats",
      label: t("collection.statistika"),
      sub: t("collection.za_30_dney"),
      Icon: ChartBar,
      pinSection: "stats",
      onClick: () => navigate({ view: "stats" }),
    },
    {
      id: "local",
      label: t("collection.fayly"),
      sub: t("collection.lokalnye"),
      Icon: FolderOpen,
      pinSection: "local",
      onClick: () => navigate({ view: "local" }),
    },
    {
      id: "dislikes",
      label: t("collection.ne_nravitsya"),
      sub: t("collection.arg0_skrytykh", { arg0: dislikedIds.size }),
      Icon: HeartBreak,
      pinSection: "dislikes",
      onClick: () => navigate({ view: "dislikes" }),
    },
  ];

  const renderPinToggle = (sectionId: CollectionSectionId, label: string) => {
    const pinItem = sectionToQuickAccess(sectionId);
    const isPinned = pinnedIdSet.has(pinItem.id);
    return (
      <button
        type="button"
        aria-label={
          isPinned ? t("collection.otkrepit_arg0", { arg0: label }) : t("collection.zakrepit_arg0", { arg0: label })
        }
        title={
          isPinned
            ? t("collection.otkrepit_iz_bokovoy_paneli")
            : t("collection.zakrepit_v_bokovoy_paneli")
        }
        onClick={() => togglePinItem(pinItem)}
        className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
          isPinned
            ? "bg-accent/15 text-accent"
            : "bg-surface/65 text-subtle hover:bg-surface-2 hover:text-fg"
        }`}
      >
        <PushPin size={13} weight={isPinned ? "fill" : "regular"} />
      </button>
    );
  };

  return (
    <div
      className={`mx-auto ${
        wideLayout ? "max-w-none" : "max-w-6xl"
      } space-y-10 px-8 py-8 pb-16 lg:px-12`}
    >
      {/* 1. Top "Моя волна по коллекции" Banner */}
      <button
        type="button"
        onClick={() => void startStationWave("user:onyourwave", t("collection.po_kollektsii"))}
        style={{
          background:
            "linear-gradient(100deg, rgba(var(--cover-rgb), 0.72) 0%, rgba(var(--cover-rgb-2), 0.45) 100%)",
        }}
        className="group flex w-full items-center justify-between gap-4 rounded-2xl px-6 py-4 text-left shadow-lg ring-1 ring-white/10 transition-transform hover:scale-[1.005] active:scale-[0.995]"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-bg/30 backdrop-blur-sm">
            <WaveIcon size={22} weight="fill" className="text-fg" />
          </div>
          <div>
            <div className="font-display text-base font-extrabold tracking-tight text-fg">
              {t("collection.moya_volna_po_kollektsii")}
            </div>
            <div className="text-xs text-fg/75">
              {t("collection.beskonechnyy_potok_na_osnove_vashikh")}
            </div>
          </div>
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-bg/35 text-fg transition-transform group-hover:scale-105">
          <Play size={16} weight="fill" className="ml-0.5" />
        </div>
      </button>

      {/* 2. "Мне нравится >" 3-row columns carousel */}
      <section className="space-y-3.5">
        {likedTracks.length > 0 ? (
          <DesktopTrackColumns
            tracks={likedTracks}
            sourceKind="likes"
            sourceTitle={t("collection.mne_nravitsya")}
            headerContent={(controls) => (
              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => navigate({ view: "likes" })}
                  className="group flex items-center gap-3.5 text-left"
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow"
                    style={{
                      background:
                        "linear-gradient(135deg, rgba(var(--cover-rgb), 0.9), rgba(var(--cover-rgb-2), 0.5))",
                    }}
                  >
                    <Heart size={22} weight="fill" className="text-fg" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1 font-display text-xl font-extrabold tracking-tight text-fg group-hover:text-accent">
                      <span>{t("collection.mne_nravitsya")}</span>
                      <CaretRight
                        size={17}
                        weight="bold"
                        className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                      />
                    </div>
                    <div className="text-xs tabular-nums text-muted">
                      {likedTracks.length} {t("collection.trekov")}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-2">
                  {renderPinToggle("likes", t("collection.mne_nravitsya"))}
                  {controls}
                </div>
              </div>
            )}
          />
        ) : (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow"
                style={{
                  background:
                    "linear-gradient(135deg, rgba(var(--cover-rgb), 0.9), rgba(var(--cover-rgb-2), 0.5))",
                }}
              >
                <Heart size={22} weight="fill" className="text-fg" />
              </div>
              <div>
                <div className="font-display text-xl font-extrabold tracking-tight text-fg">
                  {t("collection.mne_nravitsya")}
                </div>
                <div className="text-xs text-muted">
                  {t("collection.stav_layki_trekam_chtoby_oni")}
                </div>
              </div>
            </div>
            {renderPinToggle("likes", t("collection.mne_nravitsya"))}
          </div>
        )}
      </section>

      {/* 3. Secondary 3-row columns carousel ("Любимые треки" or "Скачанное") */}
      {secondaryTracks.length > 0 && (
        <section className="space-y-3.5">
          <DesktopTrackColumns
            tracks={secondaryTracks}
            sourceKind={secondaryHasFavorites ? "likes" : "offline"}
            sourceTitle={secondaryHasFavorites ? t("collection.lyubimye_treki") : t("collection.skachannye")}
            playCounts={secondaryHasFavorites ? favoritePlayCounts : undefined}
            headerContent={(controls) => (
              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      view: secondaryHasFavorites ? "favorites" : "offline",
                    })
                  }
                  className="group flex items-center gap-3.5 text-left"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-accent shadow">
                    {secondaryHasFavorites ? (
                      <Fire size={22} weight="fill" />
                    ) : (
                      <ArrowDown size={20} weight="bold" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1 font-display text-xl font-extrabold tracking-tight text-fg group-hover:text-accent">
                      <span>
                        {secondaryHasFavorites ? t("collection.lyubimye_treki") : t("collection.skachannoe")}
                      </span>
                      <CaretRight
                        size={17}
                        weight="bold"
                        className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                      />
                    </div>
                    <div className="text-xs text-muted">
                      {secondaryHasFavorites
                        ? t("collection.samye_proslushivaemye_treki")
                        : t("collection.arg0_trekov_v_pamyati", { arg0: offlineTracks.length })}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-2">
                  {renderPinToggle(
                    secondarySectionId,
                    secondaryHasFavorites ? t("collection.lyubimye_treki") : t("collection.skachannoe"),
                  )}
                  {controls}
                </div>
              </div>
            )}
          />
        </section>
      )}

      {/* 4. "Любимые исполнители >" horizontal circular showcase */}
      {favoriteArtists.length > 0 && (
        <section className="space-y-3.5">
          <HorizontalShelf
            stepPx={360}
            className="flex snap-x gap-5 pb-1"
            renderHeader={(controls) => (
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-1 font-display text-xl font-extrabold tracking-tight text-fg">
                  <span>{t("collection.lyubimye_ispolniteli")}</span>
                  <CaretRight size={17} weight="bold" className="text-muted" />
                </div>
                {controls}
              </div>
            )}
          >
            {favoriteArtists.map((art, index) => (
              <button
                key={`dfav-art-${art.id}`}
                type="button"
                onClick={() => navigate({ view: "artist", artistId: art.id })}
                style={{ width: "calc(132px * var(--scale-cards, 1))" }}
                className="group flex shrink-0 snap-start flex-col items-center text-center"
              >
                <div
                  style={{
                    width: "calc(132px * var(--scale-cards, 1))",
                    height: "calc(132px * var(--scale-cards, 1))",
                  }}
                  className="overflow-hidden rounded-full bg-surface shadow-lg"
                >
                  {art.coverUrl ? (
                    <img
                      src={art.coverUrl}
                      alt={art.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-subtle">
                      <User size={34} />
                    </div>
                  )}
                </div>
                <div className="mt-2.5 flex items-center gap-1 text-xs font-bold tabular-nums text-fg">
                  <span>{index + 1}</span>
                  {index === 0 ? (
                    <Crown size={13} weight="fill" className="text-hifi" />
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </div>
                <div className="w-full truncate text-xs font-semibold text-fg group-hover:text-accent">
                  {art.name}
                </div>
                <div className="text-xs tabular-nums text-muted">
                  {art.seconds > 0
                    ? formatHours(art.seconds)
                    : t("collection.arg0_trekov", { arg0: art.count })}
                </div>
              </button>
            ))}
          </HorizontalShelf>
        </section>
      )}

      {/* 5. "Ещё у вас в Коллекции" desktop grid with pin actions */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-xl font-extrabold tracking-tight text-fg">
            {t("collection.eshchyo_u_vas_v_kollektsii")}
          </h2>
          <span className="text-xs text-subtle">
            {t("collection.zakreplyay_nuzhnye_razdely_v_menyu")}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {gridItems.map(({ id, label, sub, Icon, pinSection, onClick }) => {
            const pinItem = pinSection ? sectionToQuickAccess(pinSection) : null;
            const isPinned = pinItem ? pinnedIdSet.has(pinItem.id) : false;
            return (
              <div
                key={id}
                className="group flex min-h-[64px] items-center gap-2 rounded-2xl bg-surface/75 p-2.5 transition-colors hover:bg-surface-2/85"
              >
                <button
                  type="button"
                  onClick={onClick}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg/85">
                    <Icon size={20} weight="duotone" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-fg group-hover:text-accent">
                      {label}
                    </div>
                    <div className="truncate text-xs tabular-nums text-muted">
                      {sub}
                    </div>
                  </div>
                </button>
                {pinItem && (
                  <button
                    type="button"
                    aria-label={
                      isPinned
                        ? t("collection.otkrepit_arg0", { arg0: label })
                        : t("collection.zakrepit_arg0", { arg0: label })
                    }
                    title={
                      isPinned
                        ? t("collection.otkrepit_iz_bokovoy_paneli")
                        : t("collection.zakrepit_v_bokovoy_paneli")
                    }
                    onClick={() => togglePinItem(pinItem)}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isPinned
                        ? "bg-accent/15 text-accent"
                        : "text-subtle opacity-0 hover:bg-fg/10 hover:text-fg group-hover:opacity-100"
                    }`}
                  >
                    <PushPin
                      size={14}
                      weight={isPinned ? "fill" : "regular"}
                    />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
