import { useEffect, useRef, useState, type ComponentType } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowLeft,
  Camera,
  Check,
  CircleNotch,
  Compass,
  Desktop,
  DeviceMobile,
  Disc,
  DownloadSimple,
  GearSix,
  Globe,
  ListPlus,
  MagnifyingGlass,
  MusicNotes,
  Pause,
  PencilSimple,
  Play,
  Playlist,
  Screencast,
  SkipForward,
  SpeakerHigh,
  Television,
  User,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { isTauriRuntime, tauriApi, type TrackItem, type YnisonDevice } from "../api/tauriApi";
import { resolveDeviceCategory } from "../utils/deviceSync";
import { ExpandableDescription } from "../components/ExpandableDescription";
import {
  claimGesture,
  isGestureBlockedFor,
  isInteractiveSliderTarget,
  releaseGestureDeferred,
} from "../utils/gestureLock";
import { WaveIcon } from "../components/GenesisIcons";
import { ImageLightbox } from "../components/ImageLightbox";
import { BottomSheet } from "../components/BottomSheet";
import { MarqueeText } from "../components/MarqueeText";
import { AuthModal } from "../features/auth/AuthModal";
import { AlbumView } from "../features/catalog/AlbumView";
import {
  ArtistAlbumsView,
  ArtistTracksView,
  SimilarArtistsView,
} from "../features/catalog/ArtistAllViews";
import { ArtistView } from "../features/catalog/ArtistView";
import { MobileCollectionView } from "../features/collection/MobileCollectionView";
import { AddonPageView } from "../addons/components/AddonPageView";
import { BatchDownloadButton } from "../features/common/BatchDownloadButton";
import { AlbumCard } from "../features/common/Cards";
import { DevicesDrawer } from "../features/devices/DevicesDrawer";
import {
  ForYouSectionView,
  InStyleView,
} from "../features/foryou/ForYouSectionView";
import { ForYouView } from "../features/foryou/ForYouView";
import { HomeView } from "../features/home/HomeView";
import { LocalFilesView } from "../features/local/LocalFilesView";
import { JamModal } from "../features/jam/JamModal";
import { JamMiniBar } from "../features/jam/JamMiniBar";
import { CarModeOverlay } from "../features/player/CarModeOverlay";
import { NowPlayingOverlay } from "../features/player/NowPlayingOverlay";
import { FillProgressBackdrop } from "../features/player/FillProgressBackdrop";
import { PlaylistsView } from "../features/playlists/PlaylistsView";
import { PlaylistCoverModal } from "../features/playlists/PlaylistCoverModal";
import { SettingsView } from "../features/settings/SettingsView";
import { StatsView } from "../features/stats/StatsView";
import { AudioBackdrop3D } from "../features/three/AudioBackdrop3D";
import { DislikedTracksView } from "../features/tracks/DislikedTracksView";
import { FavoriteTracksView } from "../features/tracks/FavoriteTracksView";
import { LikedTracksView } from "../features/tracks/LikedTracksView";
import { TrackContextMenu } from "../features/tracks/TrackContextMenu";
import { TrackList } from "../features/tracks/TrackList";
import { WhatsNewModal } from "../features/updates/WhatsNewModal";
import { WaveSettingsModal } from "../features/wave/WaveSettingsModal";
import {
  resolveEffectiveVisualColors,
  useAppStore,
  type AppRoute,
} from "../store/appStore";
import { isEffectiveReducedMotion } from "../utils/animationPerf";
import { createThresholdHaptic, triggerHaptic } from "../utils/haptics";
import { openYandexMusicUrl, parseYandexMusicUrl } from "../utils/yandexLinks";
import { useTranslation } from "react-i18next";

declare global {
  interface Window {
    __genesisHandleBack?: () => boolean;
    __genesisCloseSettingsLayer?: () => boolean;
  }
}

const MOBILE_TABS: {
  route: AppRoute;
  labelKey: string;
  Icon: ComponentType<{
    size?: number;
    weight?: "regular" | "fill" | "duotone" | "bold";
    className?: string;
  }>;
}[] = [
  { route: { view: "foryou" }, labelKey: "app.dlya_vas", Icon: Compass },
  { route: { view: "wave" }, labelKey: "app.volna", Icon: WaveIcon },
  { route: { view: "playlists" }, labelKey: "app.kollektsiya", Icon: MusicNotes },
];

function renderMobileDeviceIcon(
  dev: YnisonDevice | null,
  size: number,
  weight: "regular" | "fill" = "fill",
) {
  const cat = resolveDeviceCategory(dev?.deviceType, dev?.rawDeviceType);
  switch (cat) {
    case "speaker":
      return <SpeakerHigh size={size} weight={weight} />;
    case "mobile":
      return <DeviceMobile size={size} weight={weight} />;
    case "tv":
      return <Television size={size} weight={weight} />;
    case "web":
      return <Globe size={size} weight={weight} />;
    case "cast":
      return <Screencast size={size} weight={weight} />;
    default:
      return <Desktop size={size} weight={weight} />;
  }
}

function MiniPlayerProgressBar({
  isRemoteControlling,
}: {
  isRemoteControlling?: boolean;
}) {
  return (
    <FillProgressBackdrop
      compact
      isRemoteControlling={isRemoteControlling}
    />
  );
}

export function MobileShell() {
  const { t } = useTranslation();
  const {
    route,
    historyIndex,
    nowPlayingOpen,
    hideTabLabels,
    backdropStyle,
    backdropScope,
    isPlaying,
    hasPlayedTrack,
    currentTrackTitle,
    currentTrackArtist,
    currentCoverUrl,
    queue,
    queueIndex,
    playHistory,
    activeCoverRgb,
    activeSecondaryRgb,
    accentMode,
    customAccentRgb,
    bootstrap,
    ynisonState,
    ynisonControlTargetId,
    devicesPopoverOpen,
    setDevicesPopoverOpen,
    jamStatus,
    setJamModalOpen,
    account,
    likedAlbums,
    offlineTracks,
    playlistVersion,
    updateState,
    updateBannerDismissedVersion,
    installDownloadedUpdate,
    dismissUpdateBanner,
    openWhatsNew,
    searchQuery,
    searchResult,
    searchLoading,
    navigate,
    goBack,
    togglePlay,
    playList,
    addTracksToQueue,
    playNext,
    playPrev,
    runSearch,
    setSearchQuery,
    setNowPlayingOpen,
    setLikedTracks,
    setLikedLoading,
    setPlaylists,
    setLikedPlaylists,
    setLikedAlbums,
    setOfflineTracks,
    setLibraryIds,
    loadForYouFeed,
    refreshWaveFresh,
    refreshLikedTracks,
    refreshPlaylists,
    renamePlaylist,
    bumpPlaylistVersion,
    waveNotice,
    offlineFallbackActive,
    dismissWaveNotice,
  } = useAppStore(
    useShallow((s) => ({
      route: s.route,
      historyIndex: s.historyIndex,
      nowPlayingOpen: s.nowPlayingOpen,
      hideTabLabels: s.hideTabLabels,
      backdropStyle: s.backdropStyle,
      backdropScope: s.backdropScope,
      isPlaying: s.isPlaying,
      hasPlayedTrack: s.hasPlayedTrack,
      currentTrackTitle: s.currentTrack.title,
      currentTrackArtist: s.currentTrack.artist,
      currentCoverUrl: s.currentCoverUrl,
      queue: s.queue,
      queueIndex: s.queueIndex,
      playHistory: s.playHistory,
      activeCoverRgb: s.activeCoverRgb,
      activeSecondaryRgb: s.activeSecondaryRgb,
      accentMode: s.accentMode,
      customAccentRgb: s.customAccentRgb,
      bootstrap: s.bootstrap,
      ynisonState: s.ynisonState,
      ynisonControlTargetId: s.ynisonControlTargetId,
      devicesPopoverOpen: s.devicesPopoverOpen,
      setDevicesPopoverOpen: s.setDevicesPopoverOpen,
      jamStatus: s.jamStatus,
      setJamModalOpen: s.setJamModalOpen,
      account: s.account,
      likedAlbums: s.likedAlbums,
      waveNotice: s.waveNotice,
      offlineFallbackActive: s.offlineFallbackActive,
      dismissWaveNotice: s.dismissWaveNotice,
      offlineTracks: s.offlineTracks,
      playlistVersion: s.playlistVersion,
      updateState: s.updateState,
      updateBannerDismissedVersion: s.updateBannerDismissedVersion,
      installDownloadedUpdate: s.installDownloadedUpdate,
      dismissUpdateBanner: s.dismissUpdateBanner,
      openWhatsNew: s.openWhatsNew,
      searchQuery: s.searchQuery,
      searchResult: s.searchResult,
      searchLoading: s.searchLoading,
      navigate: s.navigate,
      goBack: s.goBack,
      togglePlay: s.togglePlay,
      playList: s.playList,
      addTracksToQueue: s.addTracksToQueue,
      playNext: s.playNext,
      playPrev: s.playPrev,
      runSearch: s.runSearch,
      setSearchQuery: s.setSearchQuery,
      setNowPlayingOpen: s.setNowPlayingOpen,
      setLikedTracks: s.setLikedTracks,
      setLikedLoading: s.setLikedLoading,
      setPlaylists: s.setPlaylists,
      setLikedPlaylists: s.setLikedPlaylists,
      setLikedAlbums: s.setLikedAlbums,
      setOfflineTracks: s.setOfflineTracks,
      setLibraryIds: s.setLibraryIds,
      loadForYouFeed: s.loadForYouFeed,
      refreshWaveFresh: s.refreshWaveFresh,
      refreshLikedTracks: s.refreshLikedTracks,
      refreshPlaylists: s.refreshPlaylists,
      renamePlaylist: s.renamePlaylist,
      bumpPlaylistVersion: s.bumpPlaylistVersion,
    })),
  );

  const scrollRef = useRef<HTMLElement>(null);
  const tabPanelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const forYouScrollRef = useRef<HTMLDivElement>(null);
  const collectionScrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastLiveQueryRef = useRef("");
  const pullBarRef = useRef<HTMLDivElement>(null);
  const pullLabelRef = useRef<HTMLSpanElement>(null);
  const miniCardRef = useRef<HTMLDivElement>(null);
  const miniCarouselViewportRef = useRef<HTMLButtonElement>(null);
  const miniCarouselRef = useRef<HTMLDivElement>(null);
  const miniSwitchTimerRef = useRef<number | null>(null);

  const [playlistTracks, setPlaylistTracks] = useState<TrackItem[]>([]);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [playlistCoverZoomOpen, setPlaylistCoverZoomOpen] = useState(false);
  const [playlistCoverEditOpen, setPlaylistCoverEditOpen] = useState(false);
  const [renamingPl, setRenamingPl] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [playlistActionError, setPlaylistActionError] = useState<string | null>(null);
  const [npClosing, setNpClosing] = useState(false);

  useEffect(() => {
    setRenamingPl(false);
    setPlaylistCoverEditOpen(false);
    setPlaylistActionError(null);
  }, [route]);
  const wasNpOpenRef = useRef(nowPlayingOpen);

  const miniHapticRef = useRef(createThresholdHaptic());
  const tabHapticRef = useRef(createThresholdHaptic());
  const pullHapticRef = useRef(createThresholdHaptic());

  const miniTouchRef = useRef({
    startX: 0,
    startY: 0,
    startTime: 0,
    dx: 0,
    dy: 0,
    mode: "none" as "none" | "x" | "y" | "blocked",
  });

  useEffect(() => {
    return () => {
      if (miniSwitchTimerRef.current !== null) {
        window.clearTimeout(miniSwitchTimerRef.current);
      }
    };
  }, []);
  const navTouchRef = useRef({
    startX: 0,
    startY: 0,
    pullY: 0,
    mode: "none" as "none" | "pull" | "tabSwipe" | "blocked",
    blockedHorizontal: false,
  });

  // Android system back handler
  useEffect(() => {
    window.__genesisHandleBack = () => {
      if (window.__genesisCloseImageLightbox?.()) {
        return true;
      }
      const s = useAppStore.getState();
      if (s.lyricsQuoteModalOpen) {
        s.setLyricsQuoteModalOpen(false);
        return true;
      }
      if (s.jamModalOpen) {
        s.setJamModalOpen(false);
        return true;
      }
      if (s.carModeOpen) {
        s.setCarModeOpen(false);
        return true;
      }
      if (s.contextMenu) {
        s.closeTrackMenu();
        return true;
      }
      if (s.authModalOpen) {
        s.setAuthModalOpen(false);
        return true;
      }
      if (s.waveSettingsOpen) {
        s.setWaveSettingsOpen(false);
        return true;
      }
      if (s.eqPopoverOpen) {
        s.setEqPopoverOpen(false);
        return true;
      }
      if (s.devicesPopoverOpen) {
        s.setDevicesPopoverOpen(false);
        return true;
      }
      if (s.nowPlayingOpen) {
        if (window.__genesisCloseNowPlayingLayer?.()) {
          return true;
        }
        s.setNowPlayingOpen(false);
        return true;
      }
      if (window.__genesisCloseSettingsLayer?.()) {
        return true;
      }
      if (s.historyIndex > 0) {
        s.goBack();
        return true;
      }
      return false;
    };
    return () => {
      delete window.__genesisHandleBack;
    };
  }, []);

  useEffect(() => {
    if (route.view !== "foryou" && route.view !== "wave" && route.view !== "playlists") {
      scrollRef.current?.scrollTo({ top: 0 });
    }
    if (route.view === "search") {
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [route]);

  // Dynamic live search on mobile without dismissing the soft keyboard
  useEffect(() => {
    if (route.view !== "search") return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      lastLiveQueryRef.current = "";
      return;
    }
    if (parseYandexMusicUrl(trimmed) || trimmed.length < 2) return;
    if (trimmed === lastLiveQueryRef.current) return;
    const timer = window.setTimeout(() => {
      lastLiveQueryRef.current = trimmed;
      void runSearch(trimmed);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [route.view, searchQuery, runSearch]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void tauriApi.getOfflineTracks().then(setOfflineTracks).catch(() => {});
  }, [setOfflineTracks]);

  useEffect(() => {
    if (!account || !isTauriRuntime()) return;
    setLikedLoading(true);
    void Promise.allSettled([
      tauriApi
        .getLikedTracks(null)
        .then(setLikedTracks)
        .finally(() => setLikedLoading(false)),
      tauriApi.getUserPlaylists().then(setPlaylists),
      tauriApi.getLikedPlaylists().then(setLikedPlaylists),
      tauriApi.getLikedAlbums().then(setLikedAlbums),
      tauriApi.getLibraryIds().then(setLibraryIds),
      loadForYouFeed(),
    ]);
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

  useEffect(() => {
    if (route.view !== "playlist" || !isTauriRuntime()) return;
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

  const showBackdrop =
    backdropStyle !== "off" &&
    (backdropScope === "everywhere" ||
      (backdropScope === "wave_and_np" && route.view === "wave"));

  const topTabIndex = MOBILE_TABS.findIndex((t) => t.route.view === route.view);
  const isTopTab = topTabIndex >= 0;
  const isWavePull = route.view === "wave";
  const canPullRefresh =
    Boolean(account) &&
    (route.view === "foryou" ||
      route.view === "likes" ||
      route.view === "playlist" ||
      route.view === "playlists" ||
      isWavePull);

  // Keep underlying AudioBackdrop3D paused until NowPlayingOverlay finishes collapsing
  useEffect(() => {
    if (nowPlayingOpen) {
      wasNpOpenRef.current = true;
      setNpClosing(false);
      return;
    }
    if (!wasNpOpenRef.current) return;
    wasNpOpenRef.current = false;
    setNpClosing(true);
    const timer = window.setTimeout(() => setNpClosing(false), 320);
    return () => window.clearTimeout(timer);
  }, [nowPlayingOpen]);

  // Silently refresh library when entering Collection tab
  const accountUid = account?.account.uid ?? null;
  useEffect(() => {
    if (route.view !== "playlists" || !accountUid || !isTauriRuntime()) return;
    void Promise.allSettled([refreshLikedTracks(), refreshPlaylists()]);
  }, [route.view, accountUid, refreshLikedTracks, refreshPlaylists]);

  function getActiveScrollTop(): number {
    if (route.view === "foryou") return forYouScrollRef.current?.scrollTop ?? 0;
    if (route.view === "playlists") return collectionScrollRef.current?.scrollTop ?? 0;
    return scrollRef.current?.scrollTop ?? 0;
  }

  const nextPreviewTrack =
    queueIndex >= 0 && queueIndex + 1 < queue.length
      ? queue[queueIndex + 1]
      : null;
  const prevPreviewTrack =
    queueIndex > 0 ? queue[queueIndex - 1] : playHistory[0] ?? null;

  async function triggerRefresh() {
    if (refreshing || !isTauriRuntime() || !account) return;
    setRefreshing(true);
    try {
      if (route.view === "foryou") {
        await loadForYouFeed(true);
      } else if (route.view === "likes") {
        await refreshLikedTracks();
      } else if (route.view === "playlist") {
        bumpPlaylistVersion();
        await refreshPlaylists();
      } else if (route.view === "playlists") {
        await Promise.allSettled([refreshLikedTracks(), refreshPlaylists()]);
      } else if (route.view === "wave") {
        await refreshWaveFresh();
      }
    } finally {
      setRefreshing(false);
    }
  }

  function hasHorizontalScroller(el: EventTarget | null): boolean {
    let cur = el instanceof HTMLElement ? el : null;
    while (cur && cur !== scrollRef.current) {
      if (cur.dataset.swipeRow === "true") {
        return true;
      }
      if (cur.scrollWidth > cur.clientWidth + 4) {
        const style = window.getComputedStyle(cur);
        if (style.overflowX === "auto" || style.overflowX === "scroll") {
          return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function applyTabSwipeFade(dx: number, activeIndex = topTabIndex) {
    if (dx === 0) {
      for (const panel of tabPanelRefs.current) {
        if (!panel) continue;
        panel.style.transition = "";
        panel.style.opacity = "";
      }
      return;
    }
    const reduced = isEffectiveReducedMotion(
      useAppStore.getState().reducedMotion,
    );
    if (reduced) {
      for (const panel of tabPanelRefs.current) {
        if (!panel) continue;
        panel.style.transition = "";
        panel.style.opacity = "";
      }
      return;
    }
    const panel = activeIndex >= 0 ? tabPanelRefs.current[activeIndex] : null;
    if (!panel) return;
    const canLeft = activeIndex < MOBILE_TABS.length - 1;
    const canRight = activeIndex > 0;
    const hasNeighbor = (dx < 0 && canLeft) || (dx > 0 && canRight);
    const maxDrag = typeof window !== "undefined" ? window.innerWidth : 420;
    const threshold = Math.min(90, maxDrag * 0.22);
    const progress = hasNeighbor ? Math.min(1, Math.abs(dx) / threshold) : 0;
    panel.style.transition = "none";
    panel.style.opacity = hasNeighbor ? String(1 - progress * 0.42) : "";
  }

  function applyPullDom(py: number) {
    const bar = pullBarRef.current;
    const lbl = pullLabelRef.current;
    if (bar) {
      const visible = py > 0 || refreshing;
      bar.style.transform = visible ? `translate3d(0, ${Math.min(18, py * 0.22)}px, 0)` : "translate3d(0, -100%, 0)";
      bar.style.opacity = visible ? "1" : "0";
      bar.style.marginBottom = visible ? "0px" : "-40px";
    }
    if (lbl && !refreshing) {
      if (isWavePull) {
        lbl.textContent =
          py >= 56
            ? t("app.otpusti_chtoby_obnovit_volnu")
            : t("app.potyani_vniz_chtoby_obnovit_volnu");
      } else {
        lbl.textContent = py >= 56 ? t("app.otpusti_dlya_obnovleniya") : t("app.potyani_vniz");
      }
    }
  }

  function onMainTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    tabHapticRef.current.reset();
    pullHapticRef.current.reset();
    const blocked =
      isInteractiveSliderTarget(e.target) || isGestureBlockedFor("main-nav");
    navTouchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      pullY: 0,
      mode: blocked ? "blocked" : "none",
      blockedHorizontal: hasHorizontalScroller(e.target),
    };
  }

  function onMainTouchMove(e: React.TouchEvent) {
    const t = e.touches[0];
    const s = navTouchRef.current;

    if (s.mode === "blocked" || isGestureBlockedFor("main-nav")) {
      if (s.mode === "tabSwipe") {
        applyTabSwipeFade(0, topTabIndex);
      } else if (s.mode === "pull") {
        s.pullY = 0;
        applyPullDom(0);
      }
      s.mode = "blocked";
      return;
    }

    const dx = t.clientX - s.startX;
    const dy = t.clientY - s.startY;

    if (s.mode === "none") {
      const canStartPull =
        canPullRefresh &&
        getActiveScrollTop() <= 0 &&
        dy > 16 &&
        dy > Math.abs(dx) * 1.5;

      if (canStartPull) {
        if (claimGesture("main-nav")) {
          s.mode = "pull";
        } else {
          s.mode = "blocked";
          return;
        }
      } else if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        // Vertical scroll: never turn into horizontal tab swipe later
        s.mode = "blocked";
        return;
      } else if (
        isTopTab &&
        !s.blockedHorizontal &&
        s.startX > 24 &&
        Math.abs(dx) > 20 &&
        Math.abs(dx) > Math.abs(dy) * 1.5
      ) {
        if (claimGesture("main-nav")) {
          s.mode = "tabSwipe";
        } else {
          s.mode = "blocked";
          return;
        }
      }
    }

    if (s.mode === "pull" && dy > 0) {
      const py = Math.min(84, dy * 0.5);
      s.pullY = py;
      pullHapticRef.current.update(py >= 56);
      applyPullDom(py);
    } else if (s.mode === "tabSwipe") {
      const canLeft = topTabIndex < MOBILE_TABS.length - 1;
      const canRight = topTabIndex > 0;
      const maxDrag = typeof window !== "undefined" ? window.innerWidth : 420;
      const threshold = Math.min(90, maxDrag * 0.22);
      const willSwitch =
        (dx < -threshold && canLeft) || (dx > threshold && canRight);
      tabHapticRef.current.update(willSwitch);
      applyTabSwipeFade(dx, topTabIndex);
    }
  }

  function onMainTouchEnd(e: React.TouchEvent) {
    const s = navTouchRef.current;
    const dx = e.changedTouches[0].clientX - s.startX;
    tabHapticRef.current.reset();
    pullHapticRef.current.reset();

    const blocked = s.mode === "blocked" || isGestureBlockedFor("main-nav");
    if (!blocked && s.mode === "pull") {
      if (s.pullY >= 56) {
        void triggerRefresh();
      }
      s.pullY = 0;
      applyPullDom(0);
    } else if (!blocked && s.mode === "tabSwipe") {
      applyTabSwipeFade(0, topTabIndex);
      const maxDrag = typeof window !== "undefined" ? window.innerWidth : 420;
      const threshold = Math.min(90, maxDrag * 0.22);
      if (dx < -threshold && topTabIndex >= 0 && topTabIndex < MOBILE_TABS.length - 1) {
        const nextIdx = topTabIndex + 1;
        navigate(MOBILE_TABS[nextIdx].route);
      } else if (dx > threshold && topTabIndex > 0) {
        const prevIdx = topTabIndex - 1;
        navigate(MOBILE_TABS[prevIdx].route);
      }
    } else {
      s.pullY = 0;
      applyPullDom(0);
      applyTabSwipeFade(0, topTabIndex);
    }
    if (s.mode === "pull" || s.mode === "tabSwipe") {
      releaseGestureDeferred("main-nav");
    }
    s.mode = "none";
  }

  function applyMiniDragDom(dx: number, dy: number, animating: boolean) {
    const carousel = miniCarouselRef.current;
    const card = miniCardRef.current;
    if (carousel) {
      carousel.style.transition = animating
        ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
        : "none";
      carousel.style.transform = dx !== 0 ? `translate3d(${dx.toFixed(1)}px, 0, 0)` : "";
    }
    if (card) {
      if (dy < 0) {
        const dampedY = Math.max(-26, dy * 0.35);
        const progress = Math.min(1, Math.abs(dy) / 80);
        card.style.transition = animating
          ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
          : "none";
        card.style.transform = `translate3d(0, ${dampedY.toFixed(1)}px, 0) scale(${(
          1 + progress * 0.018
        ).toFixed(4)})`;
      } else {
        card.style.transition = animating
          ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
          : "none";
        card.style.transform = "";
      }
    }
  }

  function onMiniTouchStart(e: React.TouchEvent) {
    if (!hasPlayedTrack) return;
    if (miniSwitchTimerRef.current !== null) {
      window.clearTimeout(miniSwitchTimerRef.current);
      miniSwitchTimerRef.current = null;
      applyMiniDragDom(0, 0, false);
    }
    const t = e.touches[0];
    miniHapticRef.current.reset();
    const blocked =
      isInteractiveSliderTarget(e.target) ||
      isGestureBlockedFor("mini-player");
    miniTouchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: performance.now(),
      dx: 0,
      dy: 0,
      mode: blocked ? "blocked" : "none",
    };
  }

  function onMiniTouchMove(e: React.TouchEvent) {
    if (!hasPlayedTrack) return;
    const t = e.touches[0];
    const s = miniTouchRef.current;
    if (s.mode === "blocked" || isGestureBlockedFor("mini-player")) {
      if (s.mode === "x" || s.mode === "y") applyMiniDragDom(0, 0, true);
      s.mode = "blocked";
      return;
    }
    const rawDx = t.clientX - s.startX;
    const dy = t.clientY - s.startY;
    s.dy = dy;

    if (s.mode === "none") {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(rawDx) * 1.15) {
        s.mode = claimGesture("mini-player") ? "y" : "blocked";
      } else if (Math.abs(rawDx) > 12 && Math.abs(rawDx) > Math.abs(dy) * 1.15) {
        s.mode = claimGesture("mini-player") ? "x" : "blocked";
      }
    }
    if (s.mode === "x") {
      e.stopPropagation();
      const width = miniCarouselViewportRef.current?.getBoundingClientRect().width || 220;
      const canGoNext = Boolean(nextPreviewTrack);
      const canGoPrev = Boolean(prevPreviewTrack);
      let visualDx = rawDx;
      if ((rawDx < 0 && !canGoNext) || (rawDx > 0 && !canGoPrev)) {
        visualDx = Math.max(-34, Math.min(34, rawDx * 0.22));
      } else {
        visualDx = Math.max(-width, Math.min(width, rawDx));
      }
      s.dx = visualDx;
      const threshold = Math.max(54, width * 0.28);
      miniHapticRef.current.update(
        ((visualDx < 0 && canGoNext) || (visualDx > 0 && canGoPrev)) &&
          Math.abs(visualDx) > threshold,
      );
      applyMiniDragDom(visualDx, 0, false);
    } else if (s.mode === "y") {
      e.stopPropagation();
      miniHapticRef.current.update(dy < -36);
      applyMiniDragDom(0, dy, false);
    }
  }

  function onMiniTouchEnd(e: React.TouchEvent) {
    if (!hasPlayedTrack) return;
    const t = e.changedTouches[0];
    const s = miniTouchRef.current;
    const dy = t.clientY - s.startY;
    const elapsed = Math.max(1, performance.now() - s.startTime);
    const vx = Math.abs(s.dx) / elapsed;
    const vy = Math.abs(dy) / elapsed;
    miniHapticRef.current.reset();

    if (s.mode === "y") {
      const shouldOpen = dy < -36 || (dy < -20 && vy > 0.45);
      applyMiniDragDom(0, 0, true);
      if (shouldOpen) {
        triggerHaptic("light");
        setNowPlayingOpen(true);
      }
    } else if (s.mode === "x") {
      const width = miniCarouselViewportRef.current?.getBoundingClientRect().width || 220;
      const threshold = Math.max(54, width * 0.28);
      const goNextCommitted =
        Boolean(nextPreviewTrack) &&
        (s.dx < -threshold || (s.dx < -24 && vx > 0.45));
      const goPrevCommitted =
        Boolean(prevPreviewTrack) &&
        (s.dx > threshold || (s.dx > 24 && vx > 0.45));

      if (goNextCommitted || goPrevCommitted) {
        const targetX = goNextCommitted ? -width : width;
        const carousel = miniCarouselRef.current;
        if (carousel) {
          carousel.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
          carousel.style.transform = `translate3d(${targetX.toFixed(1)}px, 0, 0)`;
        }
        miniSwitchTimerRef.current = window.setTimeout(() => {
          miniSwitchTimerRef.current = null;
          if (goNextCommitted) void playNext();
          else void playPrev();
          if (miniCarouselRef.current) {
            miniCarouselRef.current.style.transition = "none";
            miniCarouselRef.current.style.transform = "";
          }
        }, 190);
      } else {
        applyMiniDragDom(0, 0, true);
      }
    }
    if (s.mode === "x" || s.mode === "y") {
      releaseGestureDeferred("mini-player");
    }
    s.mode = "none";
    s.dx = 0;
    s.dy = 0;
  }

  const showHeaderSearchCapsule = route.view !== "search";
  const ourDeviceId = bootstrap?.deviceId;
  const isRemoteControlling = Boolean(
    ynisonControlTargetId && ourDeviceId && ynisonControlTargetId !== ourDeviceId,
  );
  const remoteTargetDevice = isRemoteControlling
    ? ynisonState?.devices.find((d) => d.deviceId === ynisonControlTargetId) ??
      null
    : null;
  const { primaryRgb: effectiveCoverRgb, secondaryRgb: effectiveSecondaryRgb } =
    resolveEffectiveVisualColors(
      accentMode,
      activeCoverRgb,
      activeSecondaryRgb,
      customAccentRgb,
    );

  return (
    <div
      style={{ paddingTop: "env(safe-area-inset-top)" }}
      className="relative isolate flex h-full flex-col overflow-hidden bg-bg text-fg"
    >
      <AudioBackdrop3D
        isPlaying={isPlaying}
        coverRgb={effectiveCoverRgb}
        secondaryRgb={effectiveSecondaryRgb}
        coverUrl={currentCoverUrl}
        style={showBackdrop ? backdropStyle : "off"}
        intensity={route.view === "wave" ? 0.48 : 0.3}
        paused={nowPlayingOpen || npClosing}
      />

      <AuthModal />

      {updateState?.status === "ready" &&
        updateState.latestVersion &&
        updateBannerDismissedVersion !== updateState.latestVersion && (
          <div className="fixed bottom-36 left-3 right-3 z-40 flex items-center justify-between gap-2 rounded-2xl border border-accent/35 bg-surface/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-xl">
            <div className="flex min-w-0 items-center gap-2">
              <DownloadSimple size={16} weight="duotone" className="shrink-0 text-accent" />
              <span className="truncate font-medium text-fg">
                {t("app.dostupna")}{" "}<span className="font-mono font-bold text-accent">v{updateState.latestVersion}</span>
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void openWhatsNew("available")}
                className="rounded-full bg-fg/[0.08] px-2.5 py-1 text-[11px] font-semibold text-fg hover:bg-fg/[0.14]"
              >
                {t("app.chto_novogo")}
              </button>
              <button
                type="button"
                onClick={() => void installDownloadedUpdate(true)}
                className="rounded-full bg-accent px-3 py-1 text-[11px] font-bold text-accent-fg active:scale-95"
              >
                {t("app.ustanovit")}
              </button>
              <button
                type="button"
                aria-label={t("app.skryt_uvedomlenie")}
                onClick={() => dismissUpdateBanner(updateState.latestVersion!)}
                className="flex h-6 w-6 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
              >
                <X size={13} weight="bold" />
              </button>
            </div>
          </div>
        )}
      <WaveSettingsModal />
      <WhatsNewModal />
      <JamModal />
      <CarModeOverlay />
      <NowPlayingOverlay />
      <TrackContextMenu />

      {/* Mobile Top Bar: Brand/Back + Compact Search Capsule + Settings */}
      <header
        style={{ minHeight: "calc(48px * var(--scale-chrome, 1))" }}
        className="relative z-20 flex shrink-0 items-center justify-between gap-2.5 bg-bg/25 px-4 py-1.5"
      >
        <div className="shrink-0">
          {!isTopTab && historyIndex > 0 ? (
            <button
              aria-label={t("app.nazad")}
              onClick={goBack}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-bg/45 text-fg ring-1 ring-border/50 active:bg-bg/70"
            >
              <ArrowLeft size={18} weight="bold" />
            </button>
          ) : (
            <span className="font-display text-base font-extrabold tracking-tight text-fg">
              {route.view === "foryou"
                ? t("app.dlya_vas")
                : route.view === "wave"
                  ? t("app.volna")
                  : route.view === "playlists"
                    ? t("app.kollektsiya")
                    : t("app.poisk")}
            </span>
          )}
        </div>

        {showHeaderSearchCapsule ? (
          <button
            type="button"
            aria-label={t("app.poisk")}
            onClick={() => navigate({ view: "search" })}
            className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-bg/45 px-4 text-left text-xs text-fg/70 ring-1 ring-border/50 transition-colors active:bg-bg/70"
          >
            <MagnifyingGlass size={15} weight="bold" className="shrink-0" />
            <span className="truncate">
              {searchQuery.trim() ? searchQuery : t("app.poisk_dd4c3")}
            </span>
          </button>
        ) : (
          <div className="flex-1" />
        )}

        <button
          aria-label={t("app.nastroyki")}
          onClick={() => navigate({ view: "settings" })}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${
            route.view === "settings"
              ? "bg-accent text-accent-fg"
              : "bg-bg/45 text-fg/75 ring-1 ring-border/50 active:bg-bg/70"
          }`}
        >
          <GearSix
            size={19}
            weight={route.view === "settings" ? "fill" : "regular"}
          />
        </button>
      </header>

      {/* Main Content */}
      <main
        ref={scrollRef}
        onTouchStart={onMainTouchStart}
        onTouchMove={onMainTouchMove}
        onTouchEnd={onMainTouchEnd}
        onTouchCancel={() => {
          tabHapticRef.current.reset();
          pullHapticRef.current.reset();
          if (
            navTouchRef.current.mode === "pull" ||
            navTouchRef.current.mode === "tabSwipe"
          ) {
            releaseGestureDeferred("main-nav");
          }
          navTouchRef.current.mode = "none";
          navTouchRef.current.pullY = 0;
          applyPullDom(0);
          applyTabSwipeFade(0, topTabIndex);
        }}
        className={`relative z-10 flex flex-1 flex-col ${
          isTopTab
            ? "overflow-hidden"
            : "overflow-y-auto overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        }`}
      >
        <div
          ref={pullBarRef}
          style={{
            height: "40px",
            marginBottom: refreshing ? "0px" : "-40px",
            transform: refreshing ? "translate3d(0, 0, 0)" : "translate3d(0, -100%, 0)",
            opacity: refreshing ? 1 : 0,
          }}
          className="pointer-events-none relative z-20 flex shrink-0 items-center justify-center overflow-hidden text-xs font-medium text-muted transition-[transform,opacity] duration-150"
        >
          <CircleNotch
            size={18}
            weight="bold"
            className={`mr-2 text-accent ${refreshing ? "animate-spin" : ""}`}
          />
          <span ref={pullLabelRef}>
            {refreshing
              ? isWavePull
                ? t("app.obnovlyaem_volnu")
                : t("app.obnovlyaem")
              : isWavePull
                ? t("app.potyani_vniz_chtoby_obnovit_volnu")
                : t("app.potyani_vniz")}
          </span>
        </div>

        {waveNotice && (
          <div className="mx-4 mt-2 flex items-center justify-between gap-2 rounded-xl bg-accent/14 px-3.5 py-2 text-xs text-fg ring-1 ring-accent/25">
            <span>{waveNotice}</span>
            <button
              type="button"
              onClick={dismissWaveNotice}
              className="shrink-0 text-[11px] font-semibold text-accent"
            >
              {t("app.skryt")}
            </button>
          </div>
        )}
        {offlineFallbackActive && (
          <div className="mx-4 mt-2 flex items-center justify-between gap-2 rounded-xl bg-accent/14 px-3.5 py-2 text-xs text-fg ring-1 ring-accent/25">
            <span>{t("app.oflayn_rezhim_vernyomsya_k_ocheredi")}</span>
          </div>
        )}

        {isTopTab ? (
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div
              ref={(el) => {
                tabPanelRefs.current[0] = el;
                forYouScrollRef.current = el;
              }}
              aria-hidden={topTabIndex !== 0}
              className={`absolute inset-0 h-full w-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden transition-[opacity,transform,visibility] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                topTabIndex === 0
                  ? "visible pointer-events-auto z-10 translate-y-0 opacity-100"
                  : "invisible pointer-events-none z-0 translate-y-[6px] opacity-0"
              }`}
            >
              <ForYouView scrollContainerRef={forYouScrollRef} />
            </div>
            <div
              ref={(el) => {
                tabPanelRefs.current[1] = el;
              }}
              aria-hidden={topTabIndex !== 1}
              className={`absolute inset-0 h-full w-full overflow-hidden transition-[opacity,transform,visibility] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                topTabIndex === 1
                  ? "visible pointer-events-auto z-10 translate-y-0 opacity-100"
                  : "invisible pointer-events-none z-0 translate-y-[6px] opacity-0"
              }`}
            >
              <HomeView />
            </div>
            <div
              ref={(el) => {
                tabPanelRefs.current[2] = el;
                collectionScrollRef.current = el;
              }}
              aria-hidden={topTabIndex !== 2}
              className={`absolute inset-0 h-full w-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden transition-[opacity,transform,visibility] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                topTabIndex === 2
                  ? "visible pointer-events-auto z-10 translate-y-0 opacity-100"
                  : "invisible pointer-events-none z-0 translate-y-[6px] opacity-0"
              }`}
            >
              <MobileCollectionView />
            </div>
          </div>
        ) : (
          <div
            key={
              route.view === "playlist"
                ? `pl-${route.playlist.uid}:${route.playlist.kind}`
                : route.view === "album"
                  ? `alb-${route.albumId}`
                  : route.view === "artist"
                    ? `art-${route.artistId}`
                    : route.view
            }
            className="animate-page-enter w-full min-w-0"
          >
        {route.view === "foryouSection" && (
          <ForYouSectionView section={route.section} />
        )}
        {route.view === "inStyle" && (
          <InStyleView
            artistId={route.artistId}
            artistName={route.artistName}
          />
        )}

        {/* MOBILE SEARCH */}
        {route.view === "search" && (
          <div className="space-y-6 px-4 pb-12 pt-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = searchQuery.trim();
                if (parseYandexMusicUrl(trimmed)) {
                  void openYandexMusicUrl(trimmed);
                  return;
                }
                lastLiveQueryRef.current = trimmed;
                void runSearch(searchQuery);
              }}
              className="sticky top-2 z-20 flex items-center gap-2.5 rounded-full bg-surface-2 px-4 py-3 shadow-lg ring-1 ring-border/50"
            >
              <MagnifyingGlass
                size={18}
                weight="bold"
                className="shrink-0 text-subtle"
              />
              <input
                ref={searchInputRef}
                aria-label={t("app.poisk")}
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (parseYandexMusicUrl(val.trim())) {
                    void openYandexMusicUrl(val.trim());
                  }
                }}
                placeholder={t("app.treki_artisty_albomy_ili_ssylka")}
                className="w-full bg-transparent text-base text-fg placeholder:text-subtle"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  aria-label={t("app.ochistit_poisk")}
                  onClick={() => setSearchQuery("")}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted"
                >
                  <X size={13} weight="bold" />
                </button>
              )}
            </form>

            {searchLoading ? (
              <div className="py-12 text-center text-sm text-muted">
                {t("app.ishchem_v_kataloge")}
              </div>
            ) : searchResult ? (
              <div className="space-y-8">
                {searchResult.artists.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-display text-sm font-bold text-fg">
                      {t("app.ispolniteli")}
                    </h2>
                    <div className="flex gap-4 overflow-x-auto pb-1 [scrollbar-width:none]">
                      {searchResult.artists.slice(0, 8).map((art) => (
                        <button
                          key={art.id}
                          onClick={() =>
                            navigate({ view: "artist", artistId: art.id })
                          }
                          className="flex w-20 shrink-0 flex-col items-center gap-1.5 text-center"
                        >
                          <div className="h-20 w-20 overflow-hidden rounded-full bg-surface">
                            {art.coverUrl ? (
                              <img
                                src={art.coverUrl}
                                alt={art.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-subtle">
                                <User size={24} />
                              </div>
                            )}
                          </div>
                          <span className="w-full truncate text-xs font-semibold text-fg">
                            {art.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                <section className="space-y-2">
                  <h2 className="font-display text-sm font-bold text-fg">
                    {t("app.treki")}
                  </h2>
                  <TrackList
                    tracks={searchResult.tracks}
                    scrollContainerRef={scrollRef}
                    emptyText={t("app.treki_ne_naydeny")}
                  />
                </section>

                {searchResult.albums.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-display text-sm font-bold text-fg">
                      {t("app.albomy")}
                    </h2>
                    <div className="grid grid-cols-2 gap-4">
                      {searchResult.albums.slice(0, 6).map((alb) => (
                        <button
                          key={alb.id}
                          onClick={() =>
                            navigate({ view: "album", albumId: alb.id })
                          }
                          className="space-y-1.5 text-left"
                        >
                          <div className="aspect-square overflow-hidden rounded-xl bg-surface">
                            {alb.coverUrl ? (
                              <img
                                src={alb.coverUrl}
                                alt={alb.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-subtle">
                                <Disc size={28} />
                              </div>
                            )}
                          </div>
                          <div className="truncate text-xs font-semibold text-fg">
                            {alb.title}
                          </div>
                          <div className="truncate text-xs text-muted">
                            {alb.artist}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : (
              <div className="py-16 text-center text-xs text-muted">
                {t("app.vvedi_zapros_i_nazhmi_nayti")}
              </div>
            )}
          </div>
        )}

        {/* MOBILE COLLECTION (Official YM layout) */}
        {route.view === "collectionPlaylists" && <PlaylistsView />}

        {route.view === "likedAlbums" && (
          <div className="space-y-5 px-4 pb-12 pt-2">
            <div>
              <h1 className="font-display text-2xl font-extrabold text-fg">
                {t("app.albomy")}
              </h1>
              <p className="mt-1 text-xs text-muted">
                {likedAlbums.length} {t("app.ponravivshikhsya_albomov")}
              </p>
            </div>
            {likedAlbums.length === 0 ? (
              <div className="rounded-2xl bg-surface/65 p-8 text-center text-xs text-muted">
                {t("app.layknutykh_albomov_poka_net")}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                {likedAlbums.map((alb) => (
                  <AlbumCard
                    key={`liked-alb-${alb.id}`}
                    album={alb}
                    subtitle="artist"
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {route.view === "playlist" && (
          <div className="space-y-5 px-4 pb-12 pt-2">
            <div className="flex items-center gap-4">
              <div className="relative h-24 w-24 shrink-0">
                <div
                  role={route.playlist.coverUrl ? "button" : undefined}
                  tabIndex={route.playlist.coverUrl ? 0 : undefined}
                  onClick={() => {
                    if (route.playlist.coverUrl) setPlaylistCoverZoomOpen(true);
                  }}
                  className={`h-24 w-24 overflow-hidden rounded-2xl bg-surface shadow-lg ${
                    route.playlist.coverUrl ? "cursor-zoom-in active:scale-[0.98] transition-transform" : ""
                  }`}
                >
                  {route.playlist.coverUrl ? (
                    <img
                      src={route.playlist.coverUrl}
                      alt={route.playlist.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-subtle">
                      <Playlist size={32} />
                    </div>
                  )}
                </div>
                {account && route.playlist.uid === account.account.uid && (
                  <button
                    type="button"
                    aria-label={t("playlists.izmenit_oblozhku")}
                    title={t("playlists.izmenit_oblozhku")}
                    onClick={() => setPlaylistCoverEditOpen(true)}
                    className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-bg/95 text-fg shadow-md ring-1 ring-border-strong active:scale-95"
                  >
                    <Camera size={15} weight="duotone" />
                  </button>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  {renamingPl && account && route.playlist.uid === account.account.uid ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = renameValue.trim();
                        if (!trimmed) return;
                        setRenamingPl(false);
                        setPlaylistActionError(null);
                        void renamePlaylist(route.playlist, trimmed).catch((err) =>
                          setPlaylistActionError(String(err)),
                        );
                      }}
                      className="flex items-center gap-1.5"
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
                        className="min-w-0 flex-1 rounded-xl bg-surface-2 px-3 py-1.5 font-display text-base font-bold text-fg focus-visible:ring-2 focus-visible:ring-accent"
                      />
                      <button
                        type="submit"
                        aria-label={t("app.sokhranit_nazvanie")}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg"
                      >
                        <Check size={15} weight="bold" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("app.otmenit_pereimenovanie")}
                        onClick={() => setRenamingPl(false)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted"
                      >
                        <X size={15} weight="bold" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <h1 className="font-display min-w-0 flex-1 text-xl font-extrabold text-fg">
                        <MarqueeText>{route.playlist.title}</MarqueeText>
                      </h1>
                      {account && route.playlist.uid === account.account.uid && (
                        <button
                          type="button"
                          onClick={() => {
                            setRenameValue(route.playlist.title);
                            setRenamingPl(true);
                            setPlaylistActionError(null);
                          }}
                          aria-label={t("app.pereimenovat_pleylist")}
                          title={t("app.pereimenovat_pleylist")}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface/90 text-muted active:bg-surface-2 active:text-fg"
                        >
                          <PencilSimple size={15} weight="bold" />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="mt-0.5 text-xs text-muted">
                    {playlistLoading
                      ? t("app.zagruzhaem")
                      : t("app.arg0_trekov", { arg0: playlistTracks.length })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={playlistTracks.length === 0}
                    onClick={() =>
                      void playList(playlistTracks, {
                        source: {
                          kind: "playlist",
                          id: `${route.playlist.uid}_${route.playlist.kind}`,
                          title: route.playlist.title,
                        },
                      })
                    }
                    className="flex min-h-[38px] items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-accent-fg disabled:opacity-40"
                  >
                    <Play size={13} weight="fill" />
                    {t("app.slushat")}
                  </button>
                  <button
                    type="button"
                    disabled={playlistTracks.length === 0}
                    onClick={() => addTracksToQueue(playlistTracks)}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-full bg-surface/90 px-4 py-1.5 text-xs font-semibold text-fg active:bg-surface-2 disabled:opacity-40"
                  >
                    <ListPlus size={14} weight="bold" />
                    {t("app.v_ochered")}
                  </button>
                  <BatchDownloadButton
                    batchKey={`playlist:${route.playlist.uid}:${route.playlist.kind}`}
                    tracks={playlistTracks}
                    compact
                  />
                </div>
              </div>
            </div>

            {playlistActionError && (
              <div className="rounded-xl bg-danger/15 px-3.5 py-2 text-xs text-danger">
                {playlistActionError}
              </div>
            )}

            <ExpandableDescription text={route.playlist.description} />

            <TrackList
              tracks={playlistTracks}
              scrollContainerRef={scrollRef}
              playbackSource={{
                kind: "playlist",
                id: `${route.playlist.uid}_${route.playlist.kind}`,
                title: route.playlist.title,
              }}
              emptyText={playlistLoading ? t("app.zagruzhaem") : t("app.pleylist_pust")}
            />

            <ImageLightbox
              open={playlistCoverZoomOpen}
              src={route.playlist.coverUrl}
              alt={route.playlist.title}
              onClose={() => setPlaylistCoverZoomOpen(false)}
            />

            <PlaylistCoverModal
              playlist={playlistCoverEditOpen ? route.playlist : null}
              onClose={() => setPlaylistCoverEditOpen(false)}
            />
          </div>
        )}

        {route.view === "dislikes" && (
          <DislikedTracksView scrollContainerRef={scrollRef} />
        )}
        {route.view === "album" && (
          <AlbumView albumId={route.albumId} scrollContainerRef={scrollRef} />
        )}
        {route.view === "artist" && (
          <ArtistView artistId={route.artistId} scrollContainerRef={scrollRef} />
        )}
        {route.view === "artistTracks" && (
          <ArtistTracksView
            artistId={route.artistId}
            artistName={route.artistName}
            scrollContainerRef={scrollRef}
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
        {route.view === "likes" && (
          <LikedTracksView scrollContainerRef={scrollRef} />
        )}
        {route.view === "favorites" && <FavoriteTracksView />}
        {route.view === "offline" && (
          <div className="space-y-4 px-4 pb-12 pt-2">
            <h1 className="font-display text-2xl font-extrabold text-fg">
              {t("app.skachannye")}
            </h1>
            <TrackList
              tracks={offlineTracks}
              scrollContainerRef={scrollRef}
              playbackSource={{ kind: "offline", title: t("app.skachannye") }}
              emptyText={t("app.net_skachannykh_trekov_uderzhivay_trek")}
            />
          </div>
        )}
        {route.view === "stats" && <StatsView />}
        {route.view === "local" && <LocalFilesView scrollContainerRef={scrollRef} />}
        {route.view === "settings" && <SettingsView />}
        {route.view === "addon" && (
          <AddonPageView addonId={route.addonId} pageId={route.pageId} />
        )}
          </div>
        )}
      </main>

      {/* Gesture-Enabled Floating Mini-Player (always visible on mobile) */}
      <div className="relative z-20 px-3 pb-2">
        <div
          ref={miniCardRef}
          onTouchStart={onMiniTouchStart}
          onTouchMove={onMiniTouchMove}
          onTouchEnd={onMiniTouchEnd}
          onTouchCancel={() => {
            miniHapticRef.current.reset();
            if (
              miniTouchRef.current.mode === "x" ||
              miniTouchRef.current.mode === "y"
            ) {
              releaseGestureDeferred("mini-player");
            }
            miniTouchRef.current.mode = "none";
            miniTouchRef.current.dx = 0;
            miniTouchRef.current.dy = 0;
            applyMiniDragDom(0, 0, true);
          }}
          style={{
            padding: "calc(8px * var(--scale-chrome, 1))",
            willChange: "transform",
          }}
          className="relative flex items-center gap-3 overflow-hidden rounded-2xl bg-bg/65 shadow-xl ring-1 ring-border/50"
        >
          <JamMiniBar className="mb-1.5" />
          <MiniPlayerProgressBar isRemoteControlling={isRemoteControlling} />

          <button
            ref={miniCarouselViewportRef}
            type="button"
            onClick={() => {
              if (hasPlayedTrack) setNowPlayingOpen(true);
            }}
            className="relative z-10 min-w-0 flex-1 overflow-hidden text-left"
          >
            <div
              ref={miniCarouselRef}
              style={{ willChange: "transform" }}
              className="relative flex w-full items-center"
            >
              {/* Previous track slot */}
              {prevPreviewTrack && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-full top-0 flex w-full items-center gap-3 pr-2"
                >
                  <div
                    style={{
                      width: "calc(44px * var(--scale-chrome, 1))",
                      height: "calc(44px * var(--scale-chrome, 1))",
                    }}
                    className="shrink-0 overflow-hidden rounded-xl bg-surface-2 shadow"
                  >
                    {prevPreviewTrack.coverUrl ? (
                      <img
                        src={prevPreviewTrack.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={20} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-fg">
                      {prevPreviewTrack.title}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {prevPreviewTrack.artist}
                    </div>
                  </div>
                </div>
              )}

              {/* Current track slot */}
              <div className="flex w-full shrink-0 items-center gap-3">
                <div
                  style={{
                    width: "calc(44px * var(--scale-chrome, 1))",
                    height: "calc(44px * var(--scale-chrome, 1))",
                  }}
                  className="shrink-0 overflow-hidden rounded-xl bg-surface-2 shadow"
                >
                  {hasPlayedTrack && currentCoverUrl ? (
                    <img
                      src={currentCoverUrl}
                      alt={currentTrackTitle}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-subtle">
                      <Disc size={20} weight="duotone" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <MarqueeText className="text-xs font-bold text-fg">
                    {hasPlayedTrack ? currentTrackTitle : t("app.nichego_ne_igraet")}
                  </MarqueeText>
                  <MarqueeText className="text-xs text-muted">
                    {hasPlayedTrack
                      ? currentTrackArtist
                      : t("app.nazhmi_chtoby_vklyuchit")}
                  </MarqueeText>
                </div>
              </div>

              {/* Next track slot */}
              {nextPreviewTrack && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-full top-0 flex w-full items-center gap-3 pl-2"
                >
                  <div
                    style={{
                      width: "calc(44px * var(--scale-chrome, 1))",
                      height: "calc(44px * var(--scale-chrome, 1))",
                    }}
                    className="shrink-0 overflow-hidden rounded-xl bg-surface-2 shadow"
                  >
                    {nextPreviewTrack.coverUrl ? (
                      <img
                        src={nextPreviewTrack.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={20} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-fg">
                      {nextPreviewTrack.title}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {nextPreviewTrack.artist}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </button>

            <button
              type="button"
              aria-label="Jam-комнаты"
              onClick={() => setJamModalOpen(true)}
              className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                jamStatus === "connected" || jamStatus === "reconnecting"
                  ? "text-accent"
                  : "text-fg/75"
              }`}
            >
              <UsersThree
                size={19}
                weight={
                  jamStatus === "connected" || jamStatus === "reconnecting"
                    ? "fill"
                    : "regular"
                }
              />
              {(jamStatus === "connected" || jamStatus === "reconnecting") && (
                <span
                  className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${
                    jamStatus === "connected"
                      ? "bg-emerald-400"
                      : "bg-amber-400 animate-pulse"
                  }`}
                />
              )}
            </button>

            <button
              type="button"
              aria-label={t("app.ustroystva_ynison")}
              onClick={() => setDevicesPopoverOpen(true)}
              className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                isRemoteControlling ? "text-accent" : "text-fg/75"
              }`}
            >
              {isRemoteControlling ? (
                renderMobileDeviceIcon(remoteTargetDevice, 19, "fill")
              ) : (
                <SpeakerHigh size={19} weight="regular" />
              )}
            </button>

            <button
              type="button"
              aria-label={isPlaying ? t("app.pauza") : t("app.igrat")}
              onClick={togglePlay}
              className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg shadow"
            >
              {isPlaying ? (
                <Pause size={17} weight="fill" />
              ) : (
                <Play size={17} weight="fill" className="ml-0.5" />
              )}
            </button>
            <button
              type="button"
              aria-label={t("app.sleduyushchiy_trek")}
              disabled={!hasPlayedTrack && !isRemoteControlling}
              onClick={() => void playNext()}
              className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg/85 disabled:opacity-35"
            >
              <SkipForward size={19} weight="fill" />
            </button>
          </div>
          {isRemoteControlling && (
            <button
              type="button"
              onClick={() => setDevicesPopoverOpen(true)}
              className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-1 text-[11px] font-semibold text-accent-fg shadow"
            >
              {renderMobileDeviceIcon(remoteTargetDevice, 12, "fill")}
              <span className="truncate">
                {remoteTargetDevice?.title ?? t("app.ustroystvo")}
              </span>
            </button>
          )}
      </div>

      {/* Mobile Ynison Devices Bottom Sheet */}
      <BottomSheet
        open={devicesPopoverOpen}
        onClose={() => setDevicesPopoverOpen(false)}
        ariaLabel={t("app.ustroystva_ynison")}
        zIndexClass="z-[60]"
        maxHeightClass="max-h-[78dvh]"
        sheetClassName="border-t border-border-strong/70 bg-bg/96 backdrop-blur-xl"
        contentClassName="px-5 pb-2"
        header={
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="font-display text-sm font-bold text-fg">
              {t("app.ustroystva_ynison")}
            </h2>
            <button
              type="button"
              aria-label={t("app.zakryt")}
              onClick={() => setDevicesPopoverOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
            >
              <X size={16} weight="bold" />
            </button>
          </div>
        }
      >
        <DevicesDrawer onSelected={() => setDevicesPopoverOpen(false)} />
      </BottomSheet>

      {/* 3-Tab Bottom Navigation: Для вас (left) | Волна (center) | Коллекция (right) */}
      <nav
        style={{
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
        className="relative z-20 flex shrink-0 items-center justify-around bg-bg/55 px-2 pt-1.5"
      >
        {MOBILE_TABS.map(({ route: tabRoute, labelKey, Icon }) => {
          const label = t(labelKey);
          const active =
            route.view === tabRoute.view ||
            (tabRoute.view === "playlists" &&
              (route.view === "likes" ||
                route.view === "favorites" ||
                route.view === "offline" ||
                route.view === "collectionPlaylists" ||
                route.view === "likedAlbums" ||
                route.view === "dislikes"));
          return (
            <button
              key={tabRoute.view}
              aria-label={label}
              onClick={() => {
                triggerHaptic("light");
                navigate(tabRoute);
              }}
              style={{
                paddingTop: "calc(8px * var(--scale-chrome, 1))",
                paddingBottom: "calc(8px * var(--scale-chrome, 1))",
              }}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors ${
                active ? "text-accent" : "text-muted"
              }`}
            >
              <Icon size={22} weight={active ? "fill" : "regular"} />
              {!hideTabLabels && <span>{label}</span>}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
