import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowDown,
  BookmarkSimple,
  CaretRight,
  ChartBar,
  Crown,
  Disc,
  DotsThreeVertical,
  DownloadSimple,
  FolderSimple,
  HeartBreak,
  Playlist,
  PushPin,
  User,
  VinylRecord,
} from "../../icons";
import {
  isTauriRuntime,
  tauriApi,
  type StatTopTrack,
  type TrackItem,
} from "../../api/tauriApi";
import { SectionIcon, WaveIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import { useAppStore, type QuickAccessItem } from "../../store/appStore";
import { usePinnedReorder } from "../../utils/usePinnedReorder";
import { formatPlayCount } from "../tracks/FavoriteTracksView";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";
import { useAddonStore } from "../../addons/addonStore";
import { AddonIcon } from "../../addons/icons";

function chunkTracks(list: TrackItem[], size: number, maxCols: number): TrackItem[][] {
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

function TrackColumnsCarousel({
  tracks,
  sourceKind,
  playCounts,
}: {
  tracks: TrackItem[];
  sourceKind: "likes" | "offline";
  playCounts?: Record<string, number>;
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

  const columns = useMemo(() => chunkTracks(tracks, 3, 6), [tracks]);

  return (
    <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {columns.map((col, colIdx) => (
        <div
          key={`col-${colIdx}`}
          className="w-[84vw] max-w-[336px] shrink-0 snap-start space-y-1.5"
        >
          {col.map((tr) => {
            const active = tr.id === currentTrackId;
            const isOffline = offlineIds.has(tr.id);
            return (
              <div
                key={`mc-${colIdx}-${tr.id}`}
                style={{ minHeight: "calc(54px * var(--scale-tracks, 1))" }}
                className={`flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition-colors ${
                  active ? "bg-active" : "active:bg-hover"
                }`}
              >
                <button
                  onClick={() =>
                    void playTrack(tr, tracks, {
                      fromWave: false,
                      source: { kind: sourceKind },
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
                    data-genesis-track-downloaded=""
                    aria-label={t("collection.skachano")}
                    className="flex h-5 w-5 shrink-0 items-center justify-center text-accent"
                  >
                    <ArrowDown size={14} weight="bold" />
                  </span>
                )}
                <button
                  aria-label={t("collection.deystviya_arg0", { arg0: tr.title })}
                  onClick={(e) => openTrackMenu(tr, e.clientX, e.clientY)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-hover active:text-fg"
                >
                  <DotsThreeVertical size={18} weight="bold" />
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function MobileCollectionView() {
  const { t } = useTranslation();
  const addonPages = useAddonStore((s) => s.pages);
  const {
    account,
    likedTracks,
    offlineTracks,
    playlists,
    pinnedItems,
    likedPlaylists,
    likedAlbums,
    dislikedIds,
    startStationWave,
    applyWaveSettings,
    reorderPinnedItems,
    navigate,
    setAuthModalOpen,
  } = useAppStore(
    useShallow((s) => ({
      account: s.account,
      likedTracks: s.likedTracks,
      offlineTracks: s.offlineTracks,
      playlists: s.playlists,
      pinnedItems: s.pinnedItems,
      likedPlaylists: s.likedPlaylists,
      likedAlbums: s.likedAlbums,
      dislikedIds: s.dislikedIds,
      startStationWave: s.startStationWave,
      applyWaveSettings: s.applyWaveSettings,
      reorderPinnedItems: s.reorderPinnedItems,
      navigate: s.navigate,
      setAuthModalOpen: s.setAuthModalOpen,
    })),
  );

  const {
    draggingId,
    dragOverId,
    touchDraggingId,
    getItemProps,
    consumeClickIfDragged,
  } = usePinnedReorder({
    onReorder: reorderPinnedItems,
  });

  const mediaPins = useMemo(
    () => pinnedItems.filter((i) => i.kind !== "section"),
    [pinnedItems],
  );

  function openPinnedItem(item: QuickAccessItem) {
    if (consumeClickIfDragged()) return;
    if (item.kind === "playlist") {
      navigate({ view: "playlist", playlist: item.playlist });
    } else if (item.kind === "album") {
      navigate({ view: "album", albumId: item.albumId });
    } else if (item.kind === "artist") {
      navigate({ view: "artist", artistId: item.artistId });
    } else if (item.kind === "wave") {
      if (
        item.waveSettings &&
        (item.stationId === "user:onyourwave" ||
          item.stationId.startsWith("activity:"))
      ) {
        void applyWaveSettings(item.waveSettings, item.title);
      } else {
        if (item.waveSettings) {
          useAppStore.setState({ waveSettings: item.waveSettings });
        }
        void startStationWave(item.stationId, item.title, {
          pinnedTitle: item.title,
        });
      }
    }
  }

  const [topArtistStats, setTopArtistStats] = useState<
    Record<string, { seconds: number; coverUrl: string | null }>
  >({});
  const [topPlayedRows, setTopPlayedRows] = useState<StatTopTrack[]>([]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    tauriApi
      .getListeningStats("month")
      .then((stats) => {
        const map: Record<string, { seconds: number; coverUrl: string | null }> = {};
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
      { id: string; name: string; coverUrl: string | null; count: number; seconds: number }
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
      .sort((a, b) => (b.seconds !== a.seconds ? b.seconds - a.seconds : b.count - a.count))
      .slice(0, 10);
  }, [likedTracks, topArtistStats]);

  if (!account) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-8 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-fg">{t("collection.kollektsiya")}</h1>
        <p className="text-sm text-muted">
          {t("collection.voydi_v_yandeks_id_chtoby")}
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg"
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

  const gridItems = [
    {
      id: "playlists",
      label: t("collection.pleylisty"),
      sub: `${playlists.length}`,
      Icon: Playlist,
      onClick: () => navigate({ view: "collectionPlaylists" }),
    },
    {
      id: "albums",
      label: t("collection.albomy"),
      sub: `${likedAlbums.length}`,
      Icon: VinylRecord,
      onClick: () => navigate({ view: "likedAlbums" }),
    },
    {
      id: "offline",
      label: t("collection.skachannoe"),
      sub: `${offlineTracks.length}`,
      Icon: DownloadSimple,
      onClick: () => navigate({ view: "offline" }),
    },
    {
      id: "likedPlaylists",
      label: t("collection.podborki"),
      sub: `${likedPlaylists.length}`,
      Icon: BookmarkSimple,
      onClick: () => navigate({ view: "collectionPlaylists" }),
    },
    {
      id: "stats",
      label: t("collection.statistika"),
      sub: t("collection.za_30_dney"),
      Icon: ChartBar,
      onClick: () => navigate({ view: "stats" }),
    },
    {
      id: "local",
      label: t("collection.fayly"),
      sub: t("collection.lokalnye"),
      Icon: FolderSimple,
      onClick: () => navigate({ view: "local" }),
    },
  ];

  return (
    <div className="space-y-7 pb-10 pt-2">
      {/* 1. Top "Моя волна по коллекции" Banner */}
      <div className="px-4">
        <button
          onClick={() =>
            void startStationWave("user:onyourwave", t("collection.po_kollektsii"))
          }
          style={{
            background:
              "linear-gradient(100deg, rgba(var(--cover-rgb), 0.78) 0%, rgba(var(--cover-rgb-2), 0.55) 100%)",
          }}
          className="flex w-full items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-bold text-fg shadow-md active:scale-[0.99]"
        >
          <WaveIcon size={18} weight="fill" />
          <span>{t("collection.moya_volna_po_kollektsii")}</span>
        </button>
      </div>

      {/* 1b. "Закреплённые" horizontal shelf */}
      {mediaPins.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-4">
            <PushPin size={17} weight="fill" className="text-accent" />
            <h2 className="font-display text-lg font-extrabold tracking-tight text-fg">
              {t("collection.zakreplyonnye")}
            </h2>
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted">
              {mediaPins.length}
            </span>
          </div>

          <div className="flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {mediaPins.map((item) => {
              const isDragged =
                draggingId === item.id || touchDraggingId === item.id;
              const isTarget = dragOverId === item.id;
              const itemHandlers = getItemProps(item.id, true);
              return (
                <button
                  key={`pin-${item.id}`}
                  {...itemHandlers}
                  onClick={() => openPinnedItem(item)}
                  style={{ width: "calc(132px * var(--scale-cards, 1))" }}
                  className={`flex shrink-0 snap-start flex-col space-y-2 text-left transition-all active:opacity-80 ${
                    isDragged ? "scale-105 opacity-75" : ""
                  }`}
                >
                  <div
                    className={`relative aspect-square w-full overflow-hidden bg-surface shadow-md ${
                      item.kind === "artist" ? "rounded-full" : "rounded-xl"
                    } ${isDragged || isTarget ? "ring-2 ring-accent" : ""}`}
                  >
                    {item.kind === "wave" ? (
                      <div
                        className="flex h-full w-full items-center justify-center"
                        style={{
                          background:
                            "linear-gradient(135deg, rgba(var(--cover-rgb), 0.55), rgba(var(--cover-rgb-2), 0.35))",
                        }}
                      >
                        <WaveIcon size={28} weight="duotone" className="text-fg" />
                      </div>
                    ) : item.coverUrl ? (
                      <img
                        src={item.coverUrl}
                        alt={item.title}
                        draggable={false}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : item.kind === "artist" ? (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <User size={28} weight="duotone" />
                      </div>
                    ) : item.kind === "album" ? (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={28} weight="duotone" />
                      </div>
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Playlist size={28} weight="duotone" />
                      </div>
                    )}
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-bg/75 text-accent backdrop-blur-sm"
                    >
                      <PushPin size={12} weight="fill" />
                    </span>
                  </div>
                  <MarqueeText className="text-xs font-semibold text-fg">
                    {item.title}
                  </MarqueeText>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. "Мне нравится >" 3-row columns carousel */}
      <section className="space-y-3">
        <button
          onClick={() => navigate({ view: "likes" })}
          className="flex w-full items-center gap-3.5 px-4 text-left active:opacity-80"
        >
          <div
            data-genesis-liked-cover="tile"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-accent shadow"
          >
            <SectionIcon section="likes" size={22} weight="duotone" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 font-display text-lg font-extrabold tracking-tight text-fg">
              <span>{t("collection.mne_nravitsya")}</span>
              <CaretRight size={17} weight="bold" className="text-muted" />
            </div>
            <div className="text-xs tabular-nums text-muted">
              {likedTracks.length} {t("collection.trekov")}
            </div>
          </div>
        </button>

        {likedTracks.length > 0 ? (
          <TrackColumnsCarousel tracks={likedTracks} sourceKind="likes" />
        ) : (
          <p className="px-4 text-xs text-muted">
            {t("collection.stav_layki_trekam_chtoby_oni")}
          </p>
        )}
      </section>

      {/* 3. Secondary 3-row columns carousel ("Любимые треки" or "Скачанное") */}
      {secondaryTracks.length > 0 && (
        <section className="space-y-3">
          <button
            onClick={() =>
              navigate({
                view: secondaryHasFavorites ? "favorites" : "offline",
              })
            }
            className="flex w-full items-center gap-3.5 px-4 text-left active:opacity-80"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-accent shadow">
              <SectionIcon
                section={secondaryHasFavorites ? "favorites" : "offline"}
                size={22}
                weight="duotone"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 font-display text-lg font-extrabold tracking-tight text-fg">
                <span>
                  {secondaryHasFavorites ? t("collection.lyubimye_treki") : t("collection.skachannoe")}
                </span>
                <CaretRight size={17} weight="bold" className="text-muted" />
              </div>
              <div className="text-xs text-muted">
                {secondaryHasFavorites
                  ? t("collection.samye_proslushivaemye_treki")
                  : t("collection.arg0_trekov_v_pamyati", { arg0: offlineTracks.length })}
              </div>
            </div>
          </button>

          <TrackColumnsCarousel
            tracks={secondaryTracks}
            sourceKind={secondaryHasFavorites ? "likes" : "offline"}
            playCounts={secondaryHasFavorites ? favoritePlayCounts : undefined}
          />
        </section>
      )}

      {/* 4. "Любимые исполнители >" horizontal circular showcase */}
      {favoriteArtists.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-1 px-4 font-display text-lg font-extrabold tracking-tight text-fg">
            <span>{t("collection.lyubimye_ispolniteli")}</span>
            <CaretRight size={17} weight="bold" className="text-muted" />
          </div>

          <div className="flex snap-x gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {favoriteArtists.map((art, index) => (
              <button
                key={`fav-art-${art.id}`}
                onClick={() => navigate({ view: "artist", artistId: art.id })}
                style={{ width: "calc(124px * var(--scale-cards, 1))" }}
                className="flex shrink-0 snap-start flex-col items-center text-center"
              >
                <div
                  style={{
                    width: "calc(124px * var(--scale-cards, 1))",
                    height: "calc(124px * var(--scale-cards, 1))",
                  }}
                  className="overflow-hidden rounded-full bg-surface shadow-lg"
                >
                  {art.coverUrl ? (
                    <img
                      src={art.coverUrl}
                      alt={art.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-subtle">
                      <User size={34} />
                    </div>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-1 text-xs font-bold tabular-nums text-fg">
                  <span>{index + 1}</span>
                  {index === 0 ? (
                    <Crown size={13} weight="fill" className="text-hifi" />
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </div>
                <div className="w-full truncate text-xs font-semibold text-fg">
                  {art.name}
                </div>
                <div className="text-xs tabular-nums text-muted">
                  {art.seconds > 0
                    ? formatHours(art.seconds)
                    : t("collection.arg0_trekov", { arg0: art.count })}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 5. "Ещё у вас в Коллекции" 2-column grid */}
      <section className="space-y-3 px-4">
        <h2 className="font-display text-lg font-extrabold tracking-tight text-fg">
          {t("collection.eshchyo_u_vas_v_kollektsii")}
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          {gridItems.map(({ id, label, sub, Icon, onClick }) => (
            <button
              key={id}
              onClick={onClick}
              className="flex min-h-[56px] items-center gap-3 rounded-xl bg-surface/90 p-2.5 text-left transition-colors active:bg-surface-2"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg/85">
                <Icon size={19} weight="duotone" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-fg">
                  {label}
                </div>
                <div className="truncate text-xs tabular-nums text-muted">
                  {sub}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {addonPages.length > 0 && (
        <section className="space-y-3 px-4">
          <h2 className="font-display text-lg font-extrabold tracking-tight text-fg">
            {t("addons.title", { defaultValue: "Аддоны" })}
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {addonPages.map((pg) => (
              <button
                key={`${pg.addonId}:${pg.id}`}
                type="button"
                onClick={() =>
                  navigate({
                    view: "addon",
                    addonId: pg.addonId,
                    pageId: pg.id,
                  })
                }
                className="flex min-h-[56px] items-center gap-3 rounded-xl bg-surface/90 p-2.5 text-left transition-colors active:bg-surface-2"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-accent">
                  <AddonIcon name={pg.icon} size={19} weight="duotone" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-fg">
                    {pg.title}
                  </div>
                  <div className="truncate text-xs text-muted">{pg.addonId}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 6. Bottom "Ваши дизлайки" button */}
      <div className="px-4 pt-1">
        <button
          onClick={() => navigate({ view: "dislikes" })}
          className="flex min-h-[52px] w-full items-center justify-between rounded-2xl bg-surface/90 px-4 py-3 text-left transition-colors active:bg-surface-2"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-danger/15 text-danger">
              <HeartBreak size={18} weight="fill" />
            </div>
            <span className="text-sm font-bold text-fg">{t("collection.vashi_dizlayki")}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs tabular-nums text-muted">
            {dislikedIds.size > 0 && <span>{dislikedIds.size}</span>}
            <CaretRight size={16} weight="bold" />
          </div>
        </button>
      </div>
    </div>
  );
}
