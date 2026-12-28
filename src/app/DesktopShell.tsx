import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  Camera,
  Check,
  CopySimple,
  Disc,
  DownloadSimple,
  ListPlus,
  MagnifyingGlass,
  PencilSimple,
  Play,
  Playlist,
  PushPin,
  Shuffle,
  Trash,
  UploadSimple,
  User,
  X,
} from "../icons";
import {
  isTauriRuntime,
  tauriApi,
  type TrackItem,
} from "../api/tauriApi";
import { AuthModal } from "../features/auth/AuthModal";
import { MarqueeText } from "../components/MarqueeText";
import { useAddonStore } from "../addons/addonStore";
import { AddonIframeView } from "../addons/components/AddonIframeView";
import { AddonIcon } from "../addons/icons";
import {
  DEFAULT_BENTO_LAYOUT,
  DEFAULT_BENTO_SIDEBAR_WIDTH,
  clampBentoSidebarWidth,
  loadBentoLayout,
  reorderBentoList,
  saveBentoLayout,
  type BentoColumnId,
  type BentoLayoutState,
  type BentoSidebarGroupId,
} from "../utils/bentoLayout";
import { AlbumView } from "../features/catalog/AlbumView";
import {
  ArtistAlbumsView,
  ArtistTracksView,
  SimilarArtistsView,
} from "../features/catalog/ArtistAllViews";
import { ArtistView } from "../features/catalog/ArtistView";
import { DesktopCollectionView } from "../features/collection/DesktopCollectionView";
import { BatchDownloadButton } from "../features/common/BatchDownloadButton";
import {
  ForYouSectionView,
  InStyleView,
} from "../features/foryou/ForYouSectionView";
import { ForYouView } from "../features/foryou/ForYouView";
import { HomeView } from "../features/home/HomeView";
import { LocalFilesView } from "../features/local/LocalFilesView";
import { AddonPageView } from "../addons/components/AddonPageView";
import { LyricsView } from "../features/lyrics/LyricsView";
import { JamModal } from "../features/jam/JamModal";
import { JamDrawerContent } from "../features/jam/JamDrawerContent";
import { CarModeOverlay } from "../features/player/CarModeOverlay";
import { NowPlayingOverlay } from "../features/player/NowPlayingOverlay";
import { PlayerBar } from "../features/player/PlayerBar";
import { PlaylistsView } from "../features/playlists/PlaylistsView";
import { SettingsView } from "../features/settings/SettingsView";
import { StatsView } from "../features/stats/StatsView";
import { AudioBackdrop3D } from "../features/three/AudioBackdrop3D";
import { DislikedTracksView } from "../features/tracks/DislikedTracksView";
import { FavoriteTracksView } from "../features/tracks/FavoriteTracksView";
import { LikedTracksView } from "../features/tracks/LikedTracksView";
import { TrackContextMenu } from "../features/tracks/TrackContextMenu";
import { TrackList } from "../features/tracks/TrackList";
import { VirtualizedQueueList } from "../features/tracks/VirtualizedQueueList";
import { WhatsNewModal } from "../features/updates/WhatsNewModal";
import { PlaylistCoverModal } from "../features/playlists/PlaylistCoverModal";
import { WaveSettingsModal } from "../features/wave/WaveSettingsModal";
import {
  DEFAULT_DRAWER_WIDTHS,
  MAX_DRAWER_WIDTH,
  MIN_DRAWER_WIDTHS,
  playlistKey,
  resolveEffectiveVisualColors,
  useAppStore,
  type PlaybackSource,
  type ResizableDrawerTab,
} from "../store/appStore";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";
import { useTranslation } from "react-i18next";
import i18n from "../i18n";

function formatTotalDuration(tracks: TrackItem[]): string {
  const totalSec = Math.floor(
    tracks.reduce((acc, t) => acc + (t.durationMs || 0), 0) / 1000,
  );
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) return i18n.t("app.arg0_ch_arg1_min", { arg0: hours, arg1: mins });
  return i18n.t("app.arg0_min", { arg0: mins });
}

export function DesktopShell() {
  const { t } = useTranslation();
  const {
    route,
    drawer,
    drawerWidths,
    backdropStyle,
    backdropScope,
    wideLayout,
    playerBarInset,
    accentMode,
    customAccentRgb,
    isPlaying,
    activeCoverRgb,
    activeSecondaryRgb,
    currentCoverUrl,
    playbackError,
    waveNotice,
    offlineFallbackActive,
    dismissWaveNotice,
    waveActive,
    nowPlayingOpen,
    carModeOpen,
    queue,
    queueIndex,
    playHistory,
    account,
    offlineTracks,
    likedAlbums,
    pinnedItems,
    playlistVersion,
    updateState,
    updateBannerDismissedVersion,
    installDownloadedUpdate,
    dismissUpdateBanner,
    openWhatsNew,
    searchQuery,
    searchResult,
    searchLoading,
    setLikedTracks,
    setLikedLoading,
    setPlaylists,
    setLikedPlaylists,
    setLikedAlbums,
    setOfflineTracks,
    setLibraryIds,
    togglePinPlaylist,
    deletePlaylist,
    renamePlaylist,
    movePlaylistTrack,
    removePlaylistDuplicates,
    uploadLocalFilesToPlaylist,
    pushRecentItem,
    loadForYouFeed,
    playTrack,
    playList,
    addTracksToQueue,
    navigate,
    refreshLikedTracks,
    refreshPlaylists,
    bumpPlaylistVersion,
    setDrawerWidth,
    resetDrawerWidth,
    openTrackMenu,
  } = useAppStore(
    useShallow((s) => ({
      route: s.route,
      drawer: s.drawer,
      drawerWidths: s.drawerWidths,
      backdropStyle: s.backdropStyle,
      backdropScope: s.backdropScope,
      wideLayout: s.wideLayout,
      playerBarInset: s.playerBarInset,
      accentMode: s.accentMode,
      customAccentRgb: s.customAccentRgb,
      isPlaying: s.isPlaying,
      activeCoverRgb: s.activeCoverRgb,
      activeSecondaryRgb: s.activeSecondaryRgb,
      currentCoverUrl: s.currentCoverUrl,
      playbackError: s.playbackError,
      waveNotice: s.waveNotice,
      offlineFallbackActive: s.offlineFallbackActive,
      dismissWaveNotice: s.dismissWaveNotice,
      waveActive: s.waveActive,
      nowPlayingOpen: s.nowPlayingOpen,
      carModeOpen: s.carModeOpen,
      queue: s.queue,
      queueIndex: s.queueIndex,
      playHistory: s.playHistory,
      account: s.account,
      offlineTracks: s.offlineTracks,
      likedAlbums: s.likedAlbums,
      pinnedItems: s.pinnedItems,
      playlistVersion: s.playlistVersion,
      updateState: s.updateState,
      updateBannerDismissedVersion: s.updateBannerDismissedVersion,
      installDownloadedUpdate: s.installDownloadedUpdate,
      dismissUpdateBanner: s.dismissUpdateBanner,
      openWhatsNew: s.openWhatsNew,
      searchQuery: s.searchQuery,
      searchResult: s.searchResult,
      searchLoading: s.searchLoading,
      setLikedTracks: s.setLikedTracks,
      setLikedLoading: s.setLikedLoading,
      setPlaylists: s.setPlaylists,
      setLikedPlaylists: s.setLikedPlaylists,
      setLikedAlbums: s.setLikedAlbums,
      setOfflineTracks: s.setOfflineTracks,
      setLibraryIds: s.setLibraryIds,
      togglePinPlaylist: s.togglePinPlaylist,
      deletePlaylist: s.deletePlaylist,
      renamePlaylist: s.renamePlaylist,
      movePlaylistTrack: s.movePlaylistTrack,
      removePlaylistDuplicates: s.removePlaylistDuplicates,
      uploadLocalFilesToPlaylist: s.uploadLocalFilesToPlaylist,
      pushRecentItem: s.pushRecentItem,
      loadForYouFeed: s.loadForYouFeed,
      playTrack: s.playTrack,
      playList: s.playList,
      addTracksToQueue: s.addTracksToQueue,
      navigate: s.navigate,
      refreshLikedTracks: s.refreshLikedTracks,
      refreshPlaylists: s.refreshPlaylists,
      bumpPlaylistVersion: s.bumpPlaylistVersion,
      setDrawerWidth: s.setDrawerWidth,
      resetDrawerWidth: s.resetDrawerWidth,
      openTrackMenu: s.openTrackMenu,
    })),
  );

  const mainScrollRef = useRef<HTMLElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const shellConfig = useAddonStore((s) => s.shellConfig);
  const setShellConfig = useAddonStore((s) => s.setShellConfig);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const bentoActive = Boolean(shellConfig?.bentoEnabled);
  const bentoGap = shellConfig?.bentoGap ?? 10;
  const bentoRadius = shellConfig?.bentoRadius ?? 16;
  const bentoSplitSidebar = Boolean(shellConfig?.bentoSplitSidebar);
  const bentoEditMode = Boolean(bentoActive && shellConfig?.bentoEditMode);

  const [bentoLayout, setBentoLayout] = useState<BentoLayoutState>(() =>
    loadBentoLayout(),
  );
  const [draggingBentoCol, setDraggingBentoCol] =
    useState<BentoColumnId | null>(null);
  const [dragOverBentoCol, setDragOverBentoCol] =
    useState<BentoColumnId | null>(null);
  const [resizingSidebar, setResizingSidebar] = useState(false);

  const updateBentoLayout = (
    updater: (prev: BentoLayoutState) => BentoLayoutState,
  ) => {
    setBentoLayout((prev) => {
      const next = updater(prev);
      saveBentoLayout(next);
      return next;
    });
  };

  const handleReorderSidebarGroups = (
    from: BentoSidebarGroupId,
    to: BentoSidebarGroupId,
  ) => {
    updateBentoLayout((prev) => ({
      ...prev,
      sidebarGroupOrder: reorderBentoList(prev.sidebarGroupOrder, from, to),
    }));
  };

  const visibleBentoColumns = bentoLayout.columnOrder.filter(
    (colId) => colId !== "drawer" || drawer !== "closed",
  );

  const moveBentoCol = (colId: BentoColumnId, dir: -1 | 1) => {
    const idx = visibleBentoColumns.indexOf(colId);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= visibleBentoColumns.length) {
      return;
    }
    const targetCol = visibleBentoColumns[targetIdx];
    updateBentoLayout((prev) => ({
      ...prev,
      columnOrder: reorderBentoList(prev.columnOrder, colId, targetCol),
    }));
  };

  const startBentoColDrag = (
    colId: BentoColumnId,
    e: React.PointerEvent<HTMLElement>,
    fromBadge = false,
  ) => {
    if (!bentoEditMode || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("[data-bento-no-drag], [role='separator']")) return;
    if (
      !fromBadge &&
      bentoSplitSidebar &&
      target?.closest("[data-genesis-sidebar-group]")
    ) {
      return;
    }
    if (fromBadge) {
      e.stopPropagation();
    }

    const startX = e.clientX;
    const startY = e.clientY;
    let active = false;
    let overCol: BentoColumnId | null = null;

    const onMove = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 5) {
        return;
      }
      if (!active) {
        active = true;
        setDraggingBentoCol(colId);
      }
      const stack = document.elementsFromPoint(ev.clientX, ev.clientY);
      const hitEl = stack.find((el) => el.hasAttribute("data-bento-col"));
      const nextOver =
        (hitEl?.getAttribute("data-bento-col") as BentoColumnId | null) ?? null;
      overCol = nextOver;
      setDragOverBentoCol((prev) => (prev === nextOver ? prev : nextOver));
    };

    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      setDraggingBentoCol(null);
      setDragOverBentoCol(null);
      if (active && overCol && overCol !== colId) {
        updateBentoLayout((prev) => ({
          ...prev,
          columnOrder: reorderBentoList(prev.columnOrder, colId, overCol!),
        }));
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const startBentoSidebarResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!bentoActive || sidebarCollapsed) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = bentoLayout.sidebarWidth;
    const sidebarIdx = bentoLayout.columnOrder.indexOf("sidebar");
    const mainIdx = bentoLayout.columnOrder.indexOf("main");
    const invert = sidebarIdx > mainIdx;
    setResizingSidebar(true);

    const onMove = (ev: PointerEvent) => {
      const delta = invert ? startX - ev.clientX : ev.clientX - startX;
      const nextW = clampBentoSidebarWidth(startWidth + delta);
      setBentoLayout((prev) => ({ ...prev, sidebarWidth: nextW }));
    };
    const onUp = () => {
      setResizingSidebar(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setBentoLayout((prev) => {
        saveBentoLayout(prev);
        return prev;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };
  const [playlistTracks, setPlaylistTracks] = useState<TrackItem[]>([]);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [listFilter, setListFilter] = useState("");
  const [uploadingLocal, setUploadingLocal] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [confirmDeletePl, setConfirmDeletePl] = useState(false);
  const [renamingPl, setRenamingPl] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [dedupingPl, setDedupingPl] = useState(false);
  const [resizingDrawer, setResizingDrawer] = useState(false);
  const [windowWidth, setWindowWidth] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 1280,
  );
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (drawer === "closed") {
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
    }
  }, [drawer]);

  const activeDrawerTab: ResizableDrawerTab | null =
    drawer === "closed" ? null : drawer;
  const lyricsTabs = useAddonStore((s) => s.lyricsTabs);
  const [activeLyricsTabKey, setActiveLyricsTabKey] = useState<string>("lyrics");

  useEffect(() => {
    if (
      activeLyricsTabKey !== "lyrics" &&
      !lyricsTabs.some((t) => `${t.addonId}:${t.id}` === activeLyricsTabKey)
    ) {
      setActiveLyricsTabKey("lyrics");
    }
  }, [activeLyricsTabKey, lyricsTabs]);
  const activeDrawerMin = activeDrawerTab
    ? MIN_DRAWER_WIDTHS[activeDrawerTab]
    : MIN_DRAWER_WIDTHS.queue;
  const activeDrawerMax = Math.max(
    activeDrawerMin,
    Math.min(MAX_DRAWER_WIDTH, Math.floor(windowWidth * 0.5)),
  );
  const effectiveDrawerWidth = activeDrawerTab
    ? Math.min(
        activeDrawerMax,
        Math.max(
          activeDrawerMin,
          drawerWidths[activeDrawerTab] ?? DEFAULT_DRAWER_WIDTHS[activeDrawerTab],
        ),
      )
    : DEFAULT_DRAWER_WIDTHS.queue;

  function startDrawerResize(e: React.PointerEvent<HTMLDivElement>) {
    if (!activeDrawerTab || e.button !== 0) return;
    e.preventDefault();
    resizeCleanupRef.current?.();

    const tab = activeDrawerTab;
    const startX = e.clientX;
    const startWidth = effectiveDrawerWidth;
    const minW = MIN_DRAWER_WIDTHS[tab];
    const maxW = Math.max(
      minW,
      Math.min(MAX_DRAWER_WIDTH, Math.floor(window.innerWidth * 0.5)),
    );
    let lastWidth = startWidth;

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    setResizingDrawer(true);

    const onMove = (ev: PointerEvent) => {
      const next = Math.min(
        maxW,
        Math.max(minW, Math.round(startWidth + (startX - ev.clientX))),
      );
      lastWidth = next;
      setDrawerWidth(tab, next, false);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      setResizingDrawer(false);
      resizeCleanupRef.current = null;
    };

    const onUp = () => {
      cleanup();
      setDrawerWidth(tab, lastWidth, true);
    };

    resizeCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  useEffect(() => {
    setListFilter("");
    setRenamingPl(false);
    setCoverModalOpen(false);
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [route]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void tauriApi.getOfflineTracks().then(setOfflineTracks).catch(() => {});
  }, [setOfflineTracks]);

  useEffect(() => {
    if (!account || !isTauriRuntime()) return;
    setLikedLoading(true);
    void Promise.allSettled([
      tauriApi.getLikedTracks(null).then(setLikedTracks),
      tauriApi.getUserPlaylists().then(setPlaylists),
      tauriApi.getLikedPlaylists().then(setLikedPlaylists),
      tauriApi.getLikedAlbums().then(setLikedAlbums),
      tauriApi.getLibraryIds().then(setLibraryIds),
      loadForYouFeed(),
    ]).finally(() => setLikedLoading(false));
  }, [
    account,
    setLikedTracks,
    setLikedLoading,
    setPlaylists,
    setLikedPlaylists,
    setLikedAlbums,
    setLibraryIds,
    loadForYouFeed,
  ]);

  // Silently refresh "Для вас" every 10 minutes while the user is NOT on that tab
  useEffect(() => {
    if (!isTauriRuntime()) return;
    void tauriApi.getOfflineTracks().then(setOfflineTracks).catch(() => {});
  }, [setOfflineTracks]);

  useEffect(() => {
    if (!account || !isTauriRuntime()) return;
    const timer = window.setInterval(() => {
      const curView = useAppStore.getState().route.view;
      if (curView !== "foryou" && curView !== "foryouSection" && curView !== "inStyle") {
        void loadForYouFeed(true);
      }
    }, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [account, loadForYouFeed]);

  const accountUid = account?.account.uid ?? null;
  useEffect(() => {
    if (route.view !== "collection" || !accountUid || !isTauriRuntime()) return;
    void Promise.allSettled([refreshLikedTracks(), refreshPlaylists()]);
  }, [route.view, accountUid, refreshLikedTracks, refreshPlaylists]);

  useEffect(() => {
    if (route.view !== "playlist" || !isTauriRuntime()) return;
    pushRecentItem({
      kind: "playlist",
      id: `pl:${playlistKey(route.playlist)}`,
      title: route.playlist.title,
      coverUrl: route.playlist.coverUrl,
      playlist: route.playlist,
    });
    let cancelled = false;
    setPlaylistLoading(true);
    tauriApi
      .getPlaylistTracks(route.playlist.uid, route.playlist.kind)
      .then((tracks) => {
        if (!cancelled) setPlaylistTracks(tracks);
      })
      .finally(() => {
        if (!cancelled) setPlaylistLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [route, playlistVersion]);

  useEffect(() => {
    setConfirmDeletePl(false);
    setRenamingPl(false);
    setUploadStatus(null);
  }, [route]);

  const filteredPlaylistTracks = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return playlistTracks;
    return playlistTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    );
  }, [playlistTracks, listFilter]);

  function playShuffled(tracks: TrackItem[], source?: PlaybackSource) {
    if (tracks.length === 0) return;
    void playList(tracks, { shuffle: true, source });
  }

  const showMainBackdrop =
    backdropStyle !== "off" &&
    (backdropScope === "everywhere" ||
      (backdropScope === "wave_and_np" && route.view === "wave"));

  const containerMax = wideLayout ? "max-w-none" : "max-w-6xl";
  const { primaryRgb: effectiveCoverRgb, secondaryRgb: effectiveSecondaryRgb } =
    resolveEffectiveVisualColors(
      accentMode,
      activeCoverRgb,
      activeSecondaryRgb,
      customAccentRgb,
    );

  const mainNode = (
      <div
        data-genesis-main=""
        style={bentoActive ? { borderRadius: `${bentoRadius}px` } : undefined}
        className={`relative flex min-h-0 min-w-0 flex-1 overflow-hidden ${
          bentoActive
            ? "border border-white/[0.065] bg-bg/35 shadow-[0_8px_24px_rgba(0,0,0,0.28)]"
            : "rounded-tl-2xl bg-bg/25"
        }`}
      >
          <main
            ref={mainScrollRef}
            className={`relative z-10 flex-1 ${
              route.view === "wave"
                ? "overflow-hidden"
                : bentoActive
                  ? "overflow-y-auto pb-8"
                  : "overflow-y-auto pb-24"
            }`}
          >
            {playbackError && (
              <div className="mx-8 mt-4 rounded-xl bg-danger/12 px-4 py-3 text-xs text-danger">
                {playbackError}
              </div>
            )}
            {waveNotice && (
              <div className="mx-8 mt-4 flex items-center justify-between gap-3 rounded-xl bg-accent/12 px-4 py-2.5 text-xs text-fg ring-1 ring-accent/25">
                <span>{waveNotice}</span>
                <button
                  type="button"
                  onClick={dismissWaveNotice}
                  className="shrink-0 text-[11px] font-semibold text-accent hover:underline"
                >
                  {t("app.skryt")}
                </button>
              </div>
            )}
            {offlineFallbackActive && (
              <div className="mx-8 mt-4 flex items-center justify-between gap-3 rounded-xl bg-accent/12 px-4 py-2.5 text-xs text-fg ring-1 ring-accent/25">
                <span>
                  {t("app.oflayn_rezhim_vernyomsya_k_ocheredi")}
                </span>
              </div>
            )}

            <div
              key={
                route.view === "playlist"
                  ? `pl-${playlistKey(route.playlist)}`
                  : route.view === "album"
                    ? `alb-${route.albumId}`
                    : route.view === "artist"
                      ? `art-${route.artistId}`
                      : route.view
              }
              className={`animate-page-enter ${
                route.view === "wave" ? "h-full" : ""
              }`}
            >

            {/* MY WAVE (Full-screen centered 3D orb + scrollable bottom Quick Access) */}
            {route.view === "wave" && <HomeView />}

            {/* FOR YOU & TRENDS */}
            {route.view === "foryou" && (
              <ForYouView scrollContainerRef={mainScrollRef} />
            )}

            {/* COLLECTION */}
            {route.view === "collection" && <DesktopCollectionView />}

            {/* FOR YOU FULL SECTION */}
            {route.view === "foryouSection" && (
              <ForYouSectionView section={route.section} />
            )}

            {/* IN STYLE FULL SECTION */}
            {route.view === "inStyle" && (
              <InStyleView
                artistId={route.artistId}
                artistName={route.artistName}
              />
            )}

            {/* MY PLAYLISTS */}
            {(route.view === "playlists" ||
              route.view === "collectionPlaylists") && <PlaylistsView />}

            {/* LIKED ALBUMS */}
            {route.view === "likedAlbums" && (
              <div
                className={`mx-auto ${containerMax} space-y-8 px-8 py-10 pb-16 lg:px-12`}
              >
                <div className="space-y-1">
                  <h1 className="font-display text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">
                    {t("app.lyubimye_albomy")}
                  </h1>
                  <p className="text-xs text-muted">
                    {likedAlbums.length} {t("app.albomov_v_kollektsii")}
                  </p>
                </div>
                {likedAlbums.length === 0 ? (
                  <p className="text-sm text-muted">
                    {t("app.layknutykh_albomov_poka_net")}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {likedAlbums.map((alb) => (
                      <button
                        key={`alb-page-${alb.id}`}
                        type="button"
                        onClick={() =>
                          navigate({ view: "album", albumId: alb.id })
                        }
                        className="group flex flex-col gap-2.5 text-left"
                      >
                        <div className="aspect-square w-full overflow-hidden rounded-xl bg-surface shadow-md">
                          {alb.coverUrl ? (
                            <img
                              src={alb.coverUrl}
                              alt={alb.title}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-subtle">
                              <Disc size={30} weight="duotone" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-fg group-hover:text-accent">
                            {alb.title}
                          </div>
                          <div className="truncate text-xs text-muted">
                            {alb.artist}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* OFFLINE TRACKS */}
            {route.view === "offline" && (
              <div className={`mx-auto ${containerMax} space-y-8 px-8 py-10 pb-16 lg:px-12`}>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1">
                    <h1 className="font-display text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">
                      {t("app.skachannye_treki")}
                    </h1>
                    <p className="text-xs text-muted">
                      {offlineTracks.length} {t("app.trekov")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      disabled={offlineTracks.length === 0}
                      onClick={() =>
                        void playList(offlineTracks, {
                          source: { kind: "offline", title: t("app.skachannye") },
                        })
                      }
                      className="flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
                    >
                      <Play size={14} weight="fill" />
                      {t("app.slushat")}
                    </button>
                    <button
                      disabled={offlineTracks.length === 0}
                      onClick={() =>
                        playShuffled(offlineTracks, {
                          kind: "offline",
                          title: t("app.skachannye"),
                        })
                      }
                      className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
                    >
                      <Shuffle size={14} weight="bold" />
                      {t("app.peremeshat")}
                    </button>
                  </div>
                </div>
                <TrackList
                  tracks={offlineTracks}
                  playbackSource={{ kind: "offline", title: t("app.skachannye") }}
                  scrollContainerRef={mainScrollRef}
                  emptyText={t("app.net_skachannykh_trekov_nazhmi_pravoy")}
                />
              </div>
            )}

            {/* DISLIKED TRACKS */}
            {route.view === "dislikes" && (
              <DislikedTracksView scrollContainerRef={mainScrollRef} />
            )}

            {/* ALBUM */}
            {route.view === "album" && (
              <AlbumView
                albumId={route.albumId}
                scrollContainerRef={mainScrollRef}
              />
            )}

            {/* ARTIST PROFILE & FULL SUB-VIEWS */}
            {route.view === "artist" && (
              <ArtistView
                artistId={route.artistId}
                scrollContainerRef={mainScrollRef}
              />
            )}
            {route.view === "artistTracks" && (
              <ArtistTracksView
                artistId={route.artistId}
                artistName={route.artistName}
                scrollContainerRef={mainScrollRef}
              />
            )}
            {route.view === "artistAlbums" && (
              <ArtistAlbumsView
                artistId={route.artistId}
                artistName={route.artistName}
                kind={route.kind}
              />
            )}
            {route.view === "similarArtists" && (
              <SimilarArtistsView
                artistId={route.artistId}
                artistName={route.artistName}
              />
            )}

            {/* LIKED TRACKS */}
            {route.view === "likes" && (
              <LikedTracksView scrollContainerRef={mainScrollRef} />
            )}

            {/* PLAYLIST */}
            {route.view === "playlist" && (
              <div className="pb-14">
                <section className="relative overflow-hidden px-8 pb-8 pt-10 lg:px-12">
                  {route.playlist.coverUrl && (
                    <img
                      src={route.playlist.coverUrl}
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

                  <div className="relative mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-end">
                    <div className="group/plcover relative h-44 w-44 shrink-0 overflow-hidden rounded-2xl bg-surface shadow-2xl">
                      {route.playlist.coverUrl ? (
                        <img
                          src={route.playlist.coverUrl}
                          alt={route.playlist.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-subtle">
                          <Playlist size={52} weight="duotone" />
                        </div>
                      )}
                      {account && route.playlist.uid === account.account.uid && (
                        <button
                          type="button"
                          onClick={() => setCoverModalOpen(true)}
                          title={t("playlists.izmenit_oblozhku")}
                          aria-label={t("playlists.izmenit_oblozhku")}
                          className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-bg/60 text-xs font-semibold text-fg opacity-0 backdrop-blur-[2px] transition-opacity group-hover/plcover:opacity-100 focus-visible:opacity-100"
                        >
                          <Camera size={24} weight="duotone" />
                          <span>{t("playlists.izmenit_oblozhku")}</span>
                        </button>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-3">
                      {renamingPl &&
                      account &&
                      route.playlist.uid === account.account.uid ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const trimmed = renameValue.trim();
                            if (!trimmed) return;
                            setRenamingPl(false);
                            void renamePlaylist(route.playlist, trimmed).catch(
                              (err) => setUploadStatus(String(err)),
                            );
                          }}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                setRenamingPl(false);
                              }
                            }}
                            aria-label={t("app.novoe_nazvanie_pleylista")}
                            className="min-w-[220px] rounded-xl bg-surface-2 px-3.5 py-2 font-display text-xl font-bold text-fg focus-visible:ring-2 focus-visible:ring-accent"
                          />
                          <button
                            type="submit"
                            aria-label={t("app.sokhranit_nazvanie")}
                            className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-fg"
                          >
                            <Check size={16} weight="bold" />
                          </button>
                          <button
                            type="button"
                            aria-label={t("app.otmenit_pereimenovanie")}
                            onClick={() => setRenamingPl(false)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-2 text-muted hover:text-fg"
                          >
                            <X size={16} weight="bold" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-3">
                          <h1 className="font-display min-w-0 flex-1 text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">
                            <MarqueeText>{route.playlist.title}</MarqueeText>
                          </h1>
                          {account &&
                            route.playlist.uid === account.account.uid && (
                              <button
                                onClick={() => {
                                  setRenameValue(route.playlist.title);
                                  setRenamingPl(true);
                                }}
                                title={t("app.pereimenovat_pleylist")}
                                aria-label={t("app.pereimenovat_pleylist")}
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface/80 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                              >
                                <PencilSimple size={16} weight="bold" />
                              </button>
                            )}
                        </div>
                      )}
                      {route.playlist.description && (
                        <p className="max-w-2xl line-clamp-2 text-xs leading-relaxed text-muted">
                          {route.playlist.description}
                        </p>
                      )}
                      <div className="text-sm text-muted">
                        {playlistLoading
                          ? t("app.arg0_trekov", { arg0: route.playlist.trackCount })
                          : t("app.arg0_trekov_arg1", { arg0: playlistTracks.length, arg1: formatTotalDuration(playlistTracks) })}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          disabled={filteredPlaylistTracks.length === 0}
                          onClick={() =>
                            void playList(filteredPlaylistTracks, {
                              source: {
                                kind: "playlist",
                                id: playlistKey(route.playlist),
                                title: route.playlist.title,
                              },
                            })
                          }
                          className="flex items-center gap-2 rounded-full bg-accent px-6 py-2.5 text-xs font-bold text-accent-fg transition-transform hover:scale-105 disabled:opacity-40"
                        >
                          <Play size={14} weight="fill" />
                          {t("app.slushat")}
                        </button>
                        <button
                          disabled={filteredPlaylistTracks.length === 0}
                          onClick={() =>
                            playShuffled(filteredPlaylistTracks, {
                              kind: "playlist",
                              id: playlistKey(route.playlist),
                              title: route.playlist.title,
                            })
                          }
                          className="flex items-center gap-2 rounded-full bg-surface/85 px-5 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
                        >
                          <Shuffle size={15} weight="bold" />
                          {t("app.peremeshat")}
                        </button>
                        <button
                          disabled={filteredPlaylistTracks.length === 0}
                          onClick={() => addTracksToQueue(filteredPlaylistTracks)}
                          className="flex items-center gap-2 rounded-full bg-surface/85 px-5 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-40"
                        >
                          <ListPlus size={15} weight="bold" />
                          {t("app.dobavit_v_ochered")}
                        </button>
                        <BatchDownloadButton
                          batchKey={`playlist:${playlistKey(route.playlist)}`}
                          tracks={filteredPlaylistTracks}
                        />
                        <button
                          type="button"
                          disabled={playlistLoading}
                          onClick={() => {
                            bumpPlaylistVersion();
                            void refreshPlaylists();
                          }}
                          aria-label={t("app.obnovit_pleylist")}
                          title={t("app.obnovit_pleylist")}
                          className="flex h-10 w-10 items-center justify-center rounded-full bg-surface/85 text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-45"
                        >
                          <ArrowClockwise
                            size={15}
                            weight="bold"
                            className={playlistLoading ? "animate-spin text-accent" : ""}
                          />
                        </button>
                        {(() => {
                          const pinId = `pl:${playlistKey(route.playlist)}`;
                          const isPinned = pinnedItems.some(
                            (p) => p.id === pinId,
                          );
                          return (
                            <button
                              aria-label={
                                isPinned
                                  ? t("app.otkrepit_pleylist")
                                  : t("app.zakrepit_pleylist")
                              }
                              title={
                                isPinned
                                  ? t("app.otkrepit_iz_bokovoy_paneli")
                                  : t("app.zakrepit_v_bokovoy_paneli")
                              }
                              onClick={() => togglePinPlaylist(route.playlist)}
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
                              {isPinned ? t("app.zakreplyon") : t("app.zakrepit")}
                            </button>
                          );
                        })()}

                        {account &&
                          route.playlist.uid === account.account.uid && (
                            <>
                              <input
                                ref={uploadInputRef}
                                type="file"
                                accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg,.aac,.opus"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                  const files = Array.from(
                                    e.target.files ?? [],
                                  );
                                  e.target.value = "";
                                  if (files.length === 0) return;
                                  setUploadingLocal(true);
                                  setUploadStatus(
                                    t("app.zagruzka_arg0", { arg0: files.length }),
                                  );
                                  void uploadLocalFilesToPlaylist(
                                    route.playlist,
                                    files,
                                  )
                                    .then((res) => {
                                      if (res.failed.length > 0) {
                                        setUploadStatus(
                                          t("app.zagruzheno_arg0_oshibki_arg1", { arg0: res.uploaded, arg1: res.failed[0] }),
                                        );
                                      } else {
                                        setUploadStatus(
                                          t("app.zagruzheno_trekov_arg0", { arg0: res.uploaded }),
                                        );
                                      }
                                    })
                                    .finally(() => setUploadingLocal(false));
                                }}
                              />
                              <button
                                disabled={uploadingLocal}
                                onClick={() => uploadInputRef.current?.click()}
                                className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2 disabled:opacity-50"
                              >
                                <UploadSimple size={15} weight="bold" />
                                {uploadingLocal
                                  ? t("app.zagruzka")
                                  : t("app.zagruzit_lokalnyy_trek")}
                              </button>
                              <button
                                disabled={dedupingPl || playlistTracks.length < 2}
                                onClick={() => {
                                  setDedupingPl(true);
                                  setUploadStatus(t("app.ishchem_dublikaty"));
                                  void removePlaylistDuplicates(route.playlist)
                                    .then((removed) => {
                                      setUploadStatus(
                                        removed > 0
                                          ? t("app.udaleno_dublikatov_arg0", { arg0: removed })
                                          : t("app.dublikatov_ne_naydeno"),
                                      );
                                    })
                                    .catch((err) =>
                                      setUploadStatus(
                                        t("app.oshibka_ochistki_dublikatov_arg0", { arg0: String(err) }),
                                      ),
                                    )
                                    .finally(() => setDedupingPl(false));
                                }}
                                className="flex items-center gap-2 rounded-full bg-surface/85 px-4 py-2.5 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40"
                              >
                                <CopySimple size={15} weight="bold" />
                                {dedupingPl ? t("app.ochistka") : t("app.dublikaty")}
                              </button>
                              <button
                                onClick={() => {
                                  if (!confirmDeletePl) {
                                    setConfirmDeletePl(true);
                                    return;
                                  }
                                  setConfirmDeletePl(false);
                                  void deletePlaylist(route.playlist);
                                }}
                                className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition-colors ${
                                  confirmDeletePl
                                    ? "bg-danger text-white"
                                    : "bg-surface/85 text-muted hover:bg-danger/15 hover:text-danger"
                                }`}
                              >
                                <Trash size={15} weight="bold" />
                                {confirmDeletePl
                                  ? t("app.tochno_udalit")
                                  : t("app.udalit")}
                              </button>
                            </>
                          )}

                        <div className="ml-auto flex w-full items-center gap-2 rounded-full bg-surface/80 px-3.5 py-2 sm:w-64">
                          <MagnifyingGlass
                            size={15}
                            weight="regular"
                            className="text-subtle"
                          />
                          <input
                            aria-label={t("app.filtr_pleylista")}
                            value={listFilter}
                            onChange={(e) => setListFilter(e.target.value)}
                            placeholder={t("app.filtr_v_pleyliste")}
                            className="w-full bg-transparent text-xs text-fg placeholder:text-subtle focus-visible:outline-none"
                          />
                        </div>
                      </div>
                      {uploadStatus && (
                        <div className="pt-1 text-xs text-muted">
                          {uploadStatus}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                <div className={`mx-auto ${containerMax} px-8 lg:px-12`}>
                  <TrackList
                    tracks={filteredPlaylistTracks}
                    playbackSource={{
                      kind: "playlist",
                      id: playlistKey(route.playlist),
                      title: route.playlist.title,
                    }}
                    scrollContainerRef={mainScrollRef}
                    onReorderTrack={
                      account &&
                      route.playlist.uid === account.account.uid &&
                      !listFilter.trim()
                        ? (from, to) => {
                            setPlaylistTracks((prev) => {
                              const next = [...prev];
                              const [moved] = next.splice(from, 1);
                              if (!moved) return prev;
                              next.splice(to, 0, moved);
                              return next;
                            });
                            void movePlaylistTrack(
                              route.playlist,
                              from,
                              to,
                            ).catch((err) => setUploadStatus(String(err)));
                          }
                        : undefined
                    }
                    emptyText={
                      playlistLoading ? t("app.zagruzhaem_treki") : t("app.pleylist_pust")
                    }
                  />
                </div>
              </div>
            )}

            {/* SEARCH — Artists, Albums, Tracks, Playlists */}
            {route.view === "search" && (
              <div className={`mx-auto ${containerMax} space-y-10 px-8 py-10 pb-16 lg:px-12`}>
                <h1 className="font-display text-3xl font-extrabold tracking-tight text-fg">
                  {searchQuery ? t("app.poisk_arg0", { arg0: searchQuery }) : t("app.poisk_po_katalogu")}
                </h1>

                {searchLoading ? (
                  <div className="py-12 text-center text-sm text-muted">
                    {t("app.ishchem_v_kataloge_yandeks_muzyki")}
                  </div>
                ) : searchResult ? (
                  <div className="space-y-12">
                    {/* Artists */}
                    {searchResult.artists.length > 0 && (
                      <section className="space-y-4">
                        <h2 className="font-display text-base font-bold text-fg">
                          {t("app.ispolniteli")}
                        </h2>
                        <div className="grid grid-cols-3 gap-6 sm:grid-cols-4 md:grid-cols-6">
                          {searchResult.artists.slice(0, 6).map((art) => (
                            <button
                              key={`sa-${art.id}`}
                              onClick={() =>
                                navigate({ view: "artist", artistId: art.id })
                              }
                              className="group flex flex-col items-center gap-2.5 text-center"
                            >
                              <div className="aspect-square w-full overflow-hidden rounded-full bg-surface shadow-md">
                                {art.coverUrl ? (
                                  <img
                                    src={art.coverUrl}
                                    alt={art.name}
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-subtle">
                                    <User size={28} weight="duotone" />
                                  </div>
                                )}
                              </div>
                              <div className="w-full truncate text-xs font-semibold text-fg group-hover:text-accent">
                                {art.name}
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Tracks */}
                    <section className="space-y-3">
                      <h2 className="font-display text-base font-bold text-fg">
                        {t("app.treki")}
                      </h2>
                      <TrackList
                        tracks={searchResult.tracks}
                        scrollContainerRef={mainScrollRef}
                        emptyText={t("app.treki_ne_naydeny")}
                      />
                    </section>

                    {/* Albums */}
                    {searchResult.albums.length > 0 && (
                      <section className="space-y-4">
                        <h2 className="font-display text-base font-bold text-fg">
                          {t("app.albomy_i_singly")}
                        </h2>
                        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 lg:grid-cols-5">
                          {searchResult.albums.slice(0, 10).map((alb) => (
                            <button
                              key={`salb-${alb.id}`}
                              onClick={() =>
                                navigate({ view: "album", albumId: alb.id })
                              }
                              className="group space-y-2.5 text-left"
                            >
                              <div className="aspect-square overflow-hidden rounded-xl bg-surface shadow-md">
                                {alb.coverUrl ? (
                                  <img
                                    src={alb.coverUrl}
                                    alt={alb.title}
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-subtle">
                                    <Disc size={32} weight="duotone" />
                                  </div>
                                )}
                              </div>
                              <div>
                                <div className="truncate text-sm font-semibold text-fg group-hover:text-accent">
                                  {alb.title}
                                </div>
                                <div className="truncate text-xs text-muted">
                                  {alb.artist}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Playlists */}
                    {searchResult.playlists.length > 0 && (
                      <section className="space-y-4">
                        <h2 className="font-display text-base font-bold text-fg">
                          {t("app.pleylisty")}
                        </h2>
                        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 lg:grid-cols-5">
                          {searchResult.playlists.slice(0, 10).map((pl) => (
                            <button
                              key={`sr-${pl.uid}-${pl.kind}`}
                              onClick={() =>
                                navigate({ view: "playlist", playlist: pl })
                              }
                              className="group space-y-2.5 text-left"
                            >
                              <div className="aspect-square overflow-hidden rounded-xl bg-surface">
                                {pl.coverUrl ? (
                                  <img
                                    src={pl.coverUrl}
                                    alt={pl.title}
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-subtle">
                                    <Playlist size={32} weight="duotone" />
                                  </div>
                                )}
                              </div>
                              <div>
                                <div className="truncate text-sm font-semibold text-fg">
                                  {pl.title}
                                </div>
                                <div className="text-xs tabular-nums text-muted">
                                  {pl.trackCount} {t("app.trekov")}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            {/* SETTINGS */}
            {route.view === "settings" && <SettingsView />}

            {/* LOCAL FILES */}
            {route.view === "local" && (
              <LocalFilesView scrollContainerRef={mainScrollRef} />
            )}

            {/* LISTENING STATS */}
            {route.view === "stats" && <StatsView />}

            {/* FAVORITE TOP TRACKS */}
            {route.view === "favorites" && <FavoriteTracksView />}

            {/* ADDON PAGE */}
            {route.view === "addon" && (
              <AddonPageView addonId={route.addonId} pageId={route.pageId} />
            )}
            </div>
          </main>
        </div>
  );

  const drawerNode = drawer !== "closed" ? (
          <aside
            data-genesis-drawer=""
            style={{
              width: effectiveDrawerWidth,
              ...(bentoActive ? { borderRadius: `${bentoRadius}px` } : {}),
            }}
            className={`relative z-20 flex min-h-0 shrink-0 flex-col bg-bg/65 p-4 backdrop-blur-md ${
              bentoActive
                ? "overflow-hidden border border-white/[0.065] pb-4 shadow-[0_8px_24px_rgba(0,0,0,0.28)]"
                : "pb-24"
            }`}
          >
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Изменить ширину панели"
              title="Изменить ширину панели (двойной клик — сброс)"
              onPointerDown={startDrawerResize}
              onDoubleClick={() => {
                if (activeDrawerTab) resetDrawerWidth(activeDrawerTab);
              }}
              className="group/resize absolute inset-y-0 left-0 z-30 flex w-2 cursor-col-resize select-none items-center justify-start touch-none"
            >
              <span
                className={`h-full w-[2px] transition-colors ${
                  resizingDrawer
                    ? "bg-accent"
                    : "bg-transparent group-hover/resize:bg-accent/60"
                }`}
              />
            </div>
            {drawer === "jam" ? (
              <JamDrawerContent onClose={() => useAppStore.getState().toggleDrawer("jam")} />
            ) : (
              <>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="shrink-0 text-xs font-bold text-muted">
                    {drawer === "queue" ? t("app.ochered") : t("app.teksty")}
                  </h2>
                  {drawer === "lyrics" && lyricsTabs.length > 0 && (
                    <div className="inline-flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-surface/85 p-0.5 ring-1 ring-border/50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      <button
                        type="button"
                        onClick={() => setActiveLyricsTabKey("lyrics")}
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          activeLyricsTabKey === "lyrics"
                            ? "bg-active text-fg"
                            : "text-muted hover:text-fg"
                        }`}
                      >
                        {t("app.teksty")}
                      </button>
                      {lyricsTabs.map((tab) => {
                        const key = `${tab.addonId}:${tab.id}`;
                        const active = activeLyricsTabKey === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setActiveLyricsTabKey(key)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              active
                                ? "bg-active text-fg"
                                : "text-muted hover:text-fg"
                            }`}
                          >
                            {tab.icon && (
                              <AddonIcon addonId={tab.addonId} name={tab.icon} size={12} />
                            )}
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {drawer === "queue" ? (
                  queue.length > 0 || playHistory.length > 0 ? (
                    <VirtualizedQueueList
                      tracks={queue.slice(Math.max(0, queueIndex + 1))}
                      keyPrefix="q"
                      onTrackClick={(t) =>
                        void playTrack(t, queue, { fromWave: waveActive })
                      }
                      onTrackContextMenu={(t, x, y) =>
                        openTrackMenu(t, x, y, queue)
                      }
                    />
                  ) : (
                    <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-muted">
                      {t("app.ochered_pusta")}
                    </div>
                  )
                ) : activeLyricsTabKey === "lyrics" ? (
                  <LyricsView compact paused={nowPlayingOpen || carModeOpen} />
                ) : (
                  (() => {
                    const selected = lyricsTabs.find(
                      (tab) => `${tab.addonId}:${tab.id}` === activeLyricsTabKey,
                    );
                    if (!selected) {
                      return <LyricsView compact paused={nowPlayingOpen || carModeOpen} />;
                    }
                    return (
                      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-surface/50 ring-1 ring-border/40">
                        <AddonIframeView
                          addonId={selected.addonId}
                          file={selected.file}
                          viewId={`lyricsTab:${selected.id}`}
                          style={{ width: "100%", height: "100%", flex: 1 }}
                        />
                      </div>
                    );
                  })()
                )}
              </>
            )}
          </aside>
  ) : null;

  const mainAndDrawer = (
    <>
      {mainNode}
      {drawerNode}
    </>
  );

  return (
    <div className="relative isolate flex h-full flex-col overflow-hidden bg-bg text-fg">
      {/* Unified Live Backdrop covering TopBar, Sidebar, Main & PlayerBar */}
      <AudioBackdrop3D
        isPlaying={isPlaying}
        coverRgb={effectiveCoverRgb}
        secondaryRgb={effectiveSecondaryRgb}
        coverUrl={currentCoverUrl}
        style={showMainBackdrop ? backdropStyle : "off"}
        intensity={route.view === "wave" ? 0.52 : 0.32}
        paused={nowPlayingOpen || carModeOpen}
      />

      <TitleBar />
      <AuthModal />
      <WaveSettingsModal />
      <PlaylistCoverModal
        playlist={
          coverModalOpen && route.view === "playlist" ? route.playlist : null
        }
        onClose={() => setCoverModalOpen(false)}
      />
      <WhatsNewModal />
      <JamModal />
      <CarModeOverlay />
      <NowPlayingOverlay />
      <TrackContextMenu />

      {updateState?.status === "ready" &&
        updateState.latestVersion &&
        updateBannerDismissedVersion !== updateState.latestVersion && (
          <div className="fixed bottom-24 right-5 z-40 flex items-center gap-2.5 rounded-2xl border border-accent/35 bg-surface/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-xl">
            <DownloadSimple size={16} weight="duotone" className="shrink-0 text-accent" />
            <span className="font-medium text-fg">
              {t("app.obnovlenie")}{" "}<span className="font-mono font-bold text-accent">v{updateState.latestVersion}</span> {t("app.gotovo")}
            </span>
            <button
              type="button"
              onClick={() => void openWhatsNew("available")}
              className="rounded-full bg-fg/[0.08] px-2.5 py-1 text-[11px] font-semibold text-fg transition-colors hover:bg-fg/[0.14]"
            >
              {t("app.chto_novogo")}
            </button>
            <button
              type="button"
              onClick={() => void installDownloadedUpdate(true)}
              className="rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-accent-fg transition-transform hover:scale-105 active:scale-95"
            >
              {t("app.perezapustit")}
            </button>
            <button
              type="button"
              aria-label={t("app.skryt_uvedomlenie_ob_obnovlenii")}
              onClick={() => dismissUpdateBanner(updateState.latestVersion!)}
              className="flex h-6 w-6 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg"
            >
              <X size={13} weight="bold" />
            </button>
          </div>
        )}

      {bentoActive ? (() => {
        const bentoPlayerNode = (
          <div
            data-genesis-bento-player=""
            style={{ borderRadius: `${bentoRadius}px` }}
            className="relative z-30 shrink-0 overflow-hidden border border-white/[0.065] shadow-[0_12px_32px_rgba(0,0,0,0.4)]"
          >
            <PlayerBar />
          </div>
        );

        const renderBentoColumn = (colId: BentoColumnId) => {
          if (colId === "drawer" && drawer === "closed") return null;
          const isDragged = draggingBentoCol === colId;
          const isTarget =
            dragOverBentoCol === colId &&
            draggingBentoCol !== null &&
            draggingBentoCol !== colId;
          const colLabel =
            colId === "sidebar"
              ? "Сайдбар"
              : colId === "main"
                ? "Контент"
                : "Панель";
          const colIdx = visibleBentoColumns.indexOf(colId);

          const wrapCls = `relative flex min-h-0 ${
            colId === "main" ? "min-w-0 flex-1" : "shrink-0"
          } ${
            bentoEditMode
              ? "cursor-grab select-none touch-none rounded-2xl ring-1 ring-dashed ring-accent/45 active:cursor-grabbing"
              : ""
          } ${isDragged ? "opacity-55" : ""} ${
            isTarget ? "ring-2 ring-accent" : ""
          }`;

          const badgeEl = bentoEditMode ? (
            <div
              onPointerDown={(e) => startBentoColDrag(colId, e, true)}
              className="pointer-events-auto absolute left-2 top-2 z-40 flex cursor-grab items-center gap-0.5 rounded-md bg-bg/90 px-1 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent shadow-md ring-1 ring-accent/40 backdrop-blur-md select-none touch-none active:cursor-grabbing"
            >
              <button
                type="button"
                data-bento-no-drag="true"
                aria-label="Переместить влево"
                disabled={colIdx <= 0}
                onClick={() => moveBentoCol(colId, -1)}
                className="rounded px-1 py-0.5 leading-none text-accent transition-colors hover:bg-accent/20 disabled:opacity-30 disabled:hover:bg-transparent"
              >
                ←
              </button>
              <span className="px-1">{colLabel}</span>
              <button
                type="button"
                data-bento-no-drag="true"
                aria-label="Переместить вправо"
                disabled={colIdx === -1 || colIdx >= visibleBentoColumns.length - 1}
                onClick={() => moveBentoCol(colId, 1)}
                className="rounded px-1 py-0.5 leading-none text-accent transition-colors hover:bg-accent/20 disabled:opacity-30 disabled:hover:bg-transparent"
              >
                →
              </button>
            </div>
          ) : null;

          if (colId === "sidebar") {
            const sidebarIdx = bentoLayout.columnOrder.indexOf("sidebar");
            const mainIdx = bentoLayout.columnOrder.indexOf("main");
            const handleSide = sidebarIdx > mainIdx ? "left-0" : "right-0";
            return (
              <div
                key="sidebar"
                data-bento-col="sidebar"
                onPointerDown={(e) => startBentoColDrag("sidebar", e)}
                className={wrapCls}
              >
                {badgeEl}
                <Sidebar
                  bentoActive
                  bentoGap={bentoGap}
                  bentoRadius={bentoRadius}
                  bentoSplit={bentoSplitSidebar}
                  bentoEditMode={bentoEditMode}
                  bentoWidth={bentoLayout.sidebarWidth}
                  sidebarGroupOrder={bentoLayout.sidebarGroupOrder}
                  onReorderSidebarGroups={handleReorderSidebarGroups}
                />
                {!sidebarCollapsed && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Изменить ширину сайдбара"
                    title="Изменить ширину сайдбара (двойной клик — сброс)"
                    onPointerDown={startBentoSidebarResize}
                    onDoubleClick={() =>
                      updateBentoLayout((prev) => ({
                        ...prev,
                        sidebarWidth: DEFAULT_BENTO_SIDEBAR_WIDTH,
                      }))
                    }
                    className={`group/sb-resize absolute inset-y-2 ${handleSide} z-30 flex w-2 cursor-col-resize select-none items-center justify-center touch-none`}
                  >
                    <span
                      className={`h-full w-[2px] rounded-full transition-colors ${
                        resizingSidebar
                          ? "bg-accent"
                          : "bg-transparent group-hover/sb-resize:bg-accent/60"
                      }`}
                    />
                  </div>
                )}
              </div>
            );
          }

          if (colId === "main") {
            return (
              <div
                key="main"
                data-bento-col="main"
                onPointerDown={(e) => startBentoColDrag("main", e)}
                className={wrapCls}
              >
                {badgeEl}
                {mainNode}
              </div>
            );
          }

          return (
            <div
              key="drawer"
              data-bento-col="drawer"
              onPointerDown={(e) => startBentoColDrag("drawer", e)}
              className={wrapCls}
            >
              {badgeEl}
              {drawerNode}
            </div>
          );
        };

        const sidebarOnRight =
          bentoLayout.columnOrder.indexOf("sidebar") >
          bentoLayout.columnOrder.indexOf("main");

        return (
          <div
            className={`relative z-10 flex min-h-0 flex-1 overflow-hidden ${
              playerBarInset ? "flex-row" : "flex-col"
            }`}
            style={{ gap: `${bentoGap}px`, padding: `${bentoGap}px` }}
          >
            {bentoEditMode && (
              <div className="pointer-events-auto fixed left-1/2 top-14 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl bg-bg/95 px-3.5 py-2 text-xs font-medium text-fg shadow-2xl ring-1 ring-border-strong backdrop-blur-xl">
                <span className="font-semibold text-accent">
                  Редактирование Bento
                </span>
                <span className="text-fg/35">·</span>
                <button
                  type="button"
                  onClick={() =>
                    updateBentoLayout((prev) => ({
                      ...prev,
                      playerPosition:
                        prev.playerPosition === "bottom" ? "top" : "bottom",
                    }))
                  }
                  className="rounded-lg bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-fg/85 ring-1 ring-border/55 transition-colors hover:bg-hover"
                >
                  Плеер: {bentoLayout.playerPosition === "bottom" ? "Снизу" : "Сверху"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const reset = {
                      columnOrder: [...DEFAULT_BENTO_LAYOUT.columnOrder],
                      playerPosition: DEFAULT_BENTO_LAYOUT.playerPosition,
                      sidebarWidth: DEFAULT_BENTO_SIDEBAR_WIDTH,
                      sidebarGroupOrder: [
                        ...DEFAULT_BENTO_LAYOUT.sidebarGroupOrder,
                      ],
                    };
                    setBentoLayout(reset);
                    saveBentoLayout(reset);
                  }}
                  className="rounded-lg bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-fg/75 ring-1 ring-border/55 transition-colors hover:bg-hover hover:text-fg"
                >
                  Сбросить
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (shellConfig) {
                      setShellConfig({ ...shellConfig, bentoEditMode: false });
                    }
                  }}
                  className="rounded-lg bg-accent px-3 py-1 text-[11px] font-bold text-accent-fg transition-opacity hover:opacity-90"
                >
                  Готово
                </button>
              </div>
            )}

            {playerBarInset ? (
              <>
                {!sidebarOnRight && renderBentoColumn("sidebar")}
                <div
                  className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
                  style={{ gap: `${bentoGap}px` }}
                >
                  {bentoLayout.playerPosition === "top" && bentoPlayerNode}
                  <div
                    data-genesis-shell-body=""
                    style={{ gap: `${bentoGap}px` }}
                    className="relative z-10 flex min-h-0 flex-1 overflow-hidden"
                  >
                    {bentoLayout.columnOrder
                      .filter((id) => id !== "sidebar")
                      .map(renderBentoColumn)}
                  </div>
                  {bentoLayout.playerPosition === "bottom" && bentoPlayerNode}
                </div>
                {sidebarOnRight && renderBentoColumn("sidebar")}
              </>
            ) : (
              <>
                {bentoLayout.playerPosition === "top" && bentoPlayerNode}
                <div
                  data-genesis-shell-body=""
                  style={{ gap: `${bentoGap}px` }}
                  className="relative z-10 flex min-h-0 flex-1 overflow-hidden"
                >
                  {bentoLayout.columnOrder.map(renderBentoColumn)}
                </div>
                {bentoLayout.playerPosition === "bottom" && bentoPlayerNode}
              </>
            )}
          </div>
        );
      })() : (
        <>
          <div
            data-genesis-shell-body=""
            className="relative z-10 flex min-h-0 flex-1 overflow-hidden"
          >
            <Sidebar />

            {playerBarInset ? (
              <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
                {mainAndDrawer}
                <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-30">
                  <PlayerBar />
                </div>
              </div>
            ) : (
              mainAndDrawer
            )}
          </div>

          {!playerBarInset && (
            <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-30">
              <PlayerBar />
            </div>
          )}
        </>
      )}
    </div>
  );
}
