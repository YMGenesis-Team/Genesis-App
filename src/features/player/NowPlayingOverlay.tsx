import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  CaretDown,
  CornersIn,
  CornersOut,
  Desktop,
  DeviceMobile,
  Disc,
  DotsThree,
  Globe,
  Heart,
  HeartBreak,
  Pause,
  Play,
  PuzzlePiece,
  Queue,
  Quotes,
  Repeat,
  RepeatOnce,
  Screencast,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  Television,
  Translate,
  User,
  X,
} from "../../icons";
import { tauriApi, type YnisonDevice } from "../../api/tauriApi";
import { useAddonStore } from "../../addons/addonStore";
import { AddonIframeView } from "../../addons/components/AddonIframeView";
import { AddonIcon } from "../../addons/icons";
import { audioEngine } from "../../audio/audioEngine";
import { LyricsIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import {
  resolveEffectiveVisualColors,
  useAppStore,
} from "../../store/appStore";
import {
  computePlaybackPositionSec,
  monotonicNowMs,
  resolveDeviceCategory,
} from "../../utils/deviceSync";
import { usePlaybackSourceBadge } from "../../utils/usePlaybackSourceBadge";
import {
  claimGesture,
  isGestureBlockedFor,
  isInteractiveSliderTarget,
  releaseGestureDeferred,
} from "../../utils/gestureLock";
import { getTargetFrameIntervalMs } from "../../utils/animationPerf";
import { createThresholdHaptic, triggerHaptic } from "../../utils/haptics";
import { useIsMobile } from "../../utils/isMobile";
import { LyricsView, type LyricsAvailability } from "../lyrics/LyricsView";
import { AudioBackdrop3D } from "../three/AudioBackdrop3D";
import { NowPlayingCoverArt } from "./NowPlayingCoverArt";
import { VolumeControl } from "./VolumeControl";
import { WaveTimeline } from "./WaveTimeline";
import { useTranslation } from "react-i18next";

type SideMode = "none" | "queue" | "lyrics";

declare global {
  interface Window {
    __genesisCloseNowPlayingLayer?: () => boolean;
  }
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function renderRemoteDeviceIcon(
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

function useLiveProgressRatio(active: boolean): number {
  const {
    positionSec,
    playbackAnchor,
    durationSec,
    isPlaying,
    bootstrap,
    ynisonControlTargetId,
    appInBackground,
    animationFps,
  } = useAppStore(
    useShallow((s) => ({
      positionSec: s.positionSec,
      playbackAnchor: s.playbackAnchor,
      durationSec: s.currentTrack.durationSec,
      isPlaying: s.isPlaying,
      bootstrap: s.bootstrap,
      ynisonControlTargetId: s.ynisonControlTargetId,
      appInBackground: s.appInBackground,
      animationFps: s.animationFps,
    })),
  );

  const isRemote = Boolean(
    ynisonControlTargetId &&
      bootstrap?.deviceId &&
      ynisonControlTargetId !== bootstrap.deviceId,
  );
  const [ratio, setRatio] = useState(() => {
    if (durationSec <= 0) return 0;
    const sec =
      isRemote && playbackAnchor
        ? computePlaybackPositionSec(playbackAnchor, monotonicNowMs())
        : positionSec;
    return Math.max(0, Math.min(1, sec / durationSec));
  });
  const lastRatioRef = useRef(ratio);

  useEffect(() => {
    if (!active || !isPlaying || appInBackground || durationSec <= 0) {
      const sec =
        isRemote && playbackAnchor
          ? computePlaybackPositionSec(playbackAnchor, monotonicNowMs())
          : positionSec;
      const next =
        durationSec > 0 ? Math.max(0, Math.min(1, sec / durationSec)) : 0;
      lastRatioRef.current = next;
      setRatio(next);
    }
  }, [active, isPlaying, isRemote, appInBackground, positionSec, playbackAnchor, durationSec]);

  useEffect(() => {
    if (!active || !isPlaying || appInBackground || durationSec <= 0) {
      return;
    }
    let rafId = 0;
    let lastDrawMs = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(tick);
      const minInterval = getTargetFrameIntervalMs(animationFps);
      if (minInterval > 0 && lastDrawMs > 0 && now - lastDrawMs < minInterval * 0.9) {
        return;
      }
      lastDrawMs = now;
      const curSec = isRemote
        ? useAppStore.getState().playbackAnchor
          ? computePlaybackPositionSec(useAppStore.getState().playbackAnchor, now)
          : useAppStore.getState().positionSec
        : audioEngine.currentTime();
      const r = Math.max(0, Math.min(1, curSec / durationSec));
      if (Math.abs(r - lastRatioRef.current) >= 0.0005) {
        lastRatioRef.current = r;
        setRatio(r);
      }
    };
    const syncLoop = () => {
      if (!document.hidden && rafId === 0) {
        rafId = window.requestAnimationFrame(tick);
      } else if (document.hidden && rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
    document.addEventListener("visibilitychange", syncLoop);
    syncLoop();
    return () => {
      document.removeEventListener("visibilitychange", syncLoop);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [active, isPlaying, isRemote, appInBackground, durationSec, animationFps]);

  return ratio;
}

function ModernFocusProgressStrip({ position }: { position: "top" | "bottom" }) {
  const ratio = useLiveProgressRatio(true);
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-x-0 z-30 h-[3px] bg-fg/15 ${
        position === "top" ? "top-0" : "bottom-0"
      }`}
    >
      <div
        style={{ width: `${(ratio * 100).toFixed(2)}%` }}
        className="h-full bg-accent shadow-[0_0_12px_rgba(var(--accent-rgb),0.75)] transition-[width] duration-75 ease-linear"
      />
    </div>
  );
}

function ModernTitleFill({
  title,
  className = "",
}: {
  title: string;
  className?: string;
}) {
  const ratio = useLiveProgressRatio(true);
  const pct = (ratio * 100).toFixed(2);
  return (
    <span className={`relative inline-block whitespace-nowrap align-bottom ${className}`}>
      <span className="inline-block whitespace-nowrap text-fg/28">{title}</span>
      <span
        aria-hidden="true"
        style={{
          clipPath: `inset(0 ${(100 - Number(pct)).toFixed(2)}% 0 0)`,
        }}
        className="pointer-events-none absolute inset-0 inline-block whitespace-nowrap text-accent"
      >
        {title}
      </span>
    </span>
  );
}

function NowPlayingTimeline() {
  const { positionSec, durationSec, isPlaying, timelineWaveMode, seekTo } =
    useAppStore(
      useShallow((s) => ({
        positionSec: s.positionSec,
        durationSec: s.currentTrack.durationSec,
        isPlaying: s.isPlaying,
        timelineWaveMode: s.timelineWaveMode,
        seekTo: s.seekTo,
      })),
    );
  const waveEnabled = timelineWaveMode !== "off";

  return (
    <div className="w-full space-y-1">
      <WaveTimeline
        currentSec={positionSec}
        durationSec={durationSec}
        isPlaying={isPlaying}
        waveEnabled={waveEnabled}
        onSeek={(sec) => seekTo(sec, { userInitiated: true })}
      />
      <div className="flex justify-between px-1 font-mono text-xs tabular-nums text-muted">
        <span>{formatTime(positionSec)}</span>
        <span>{formatTime(durationSec)}</span>
      </div>
    </div>
  );
}

export function NowPlayingOverlay() {
  const { t } = useTranslation();
  const {
    nowPlayingOpen,
    nowPlayingSideMode,
    lyricsTranslateEnabled,
    currentTrack,
    currentTrackRaw,
    currentCoverUrl,
    currentAlbumId,
    activeCoverRgb,
    activeSecondaryRgb,
    accentMode,
    customAccentRgb,
    backdropStyle,
    isPlaying,
    shuffle,
    repeat,
    waveActive,
    queue,
    queueIndex,
    playHistory,
    likedIds,
    dislikedIds,
    bootstrap,
    ynisonState,
    ynisonControlTargetId,
    npFocusDelaySec,
    npFocusExitByGesture,
    npFocusExitByButtonOnly,
    npFocusMode,
    npStandardCleanLyrics,
    npFocusCoverScale,
    npFocusLyricsScale,
    npModernProgressPos,
    npModernLyricsAlign,
    npModernNoLyricsPosition,
    npCoverEffect,
    npCoverDissolveStrength,
    npCoverDissolveSpeed,
    npCoverDissolveAudioReactive,
    npCoverPulseStrength,
    npShowArtistAvatars,
    setDevicesPopoverOpen,
    setNowPlayingOpen,
    setNowPlayingSideMode,
    setLyricsTranslateEnabled,
    setLyricsQuoteModalOpen,
    togglePlay,
    toggleShuffle,
    cycleRepeat,
    playNext,
    playPrev,
    playTrack,
    markTrackLiked,
    dislikeTrack,
    openTrackMenu,
    navigate,
    jamStatus,
    jamSettings,
  } = useAppStore(
    useShallow((s) => ({
      nowPlayingOpen: s.nowPlayingOpen,
      nowPlayingSideMode: s.nowPlayingSideMode,
      lyricsTranslateEnabled: s.lyricsTranslateEnabled,
      currentTrack: s.currentTrack,
      currentTrackRaw: s.currentTrackRaw,
      currentCoverUrl: s.currentCoverUrl,
      currentAlbumId: s.currentAlbumId,
      activeCoverRgb: s.activeCoverRgb,
      activeSecondaryRgb: s.activeSecondaryRgb,
      accentMode: s.accentMode,
      customAccentRgb: s.customAccentRgb,
      backdropStyle: s.backdropStyle,
      isPlaying: s.isPlaying,
      shuffle: s.shuffle,
      repeat: s.repeat,
      waveActive: s.waveActive,
      queue: s.queue,
      queueIndex: s.queueIndex,
      playHistory: s.playHistory,
      likedIds: s.likedIds,
      dislikedIds: s.dislikedIds,
      bootstrap: s.bootstrap,
      ynisonState: s.ynisonState,
      ynisonControlTargetId: s.ynisonControlTargetId,
      npFocusDelaySec: s.npFocusDelaySec,
      npFocusExitByGesture: s.npFocusExitByGesture,
      npFocusExitByButtonOnly: s.npFocusExitByButtonOnly,
      npFocusMode: s.npFocusMode,
      npStandardCleanLyrics: s.npStandardCleanLyrics,
      npFocusCoverScale: s.npFocusCoverScale,
      npFocusLyricsScale: s.npFocusLyricsScale,
      npModernProgressPos: s.npModernProgressPos,
      npModernLyricsAlign: s.npModernLyricsAlign,
      npModernNoLyricsPosition: s.npModernNoLyricsPosition,
      npCoverEffect: s.npCoverEffect,
      npCoverDissolveStrength: s.npCoverDissolveStrength,
      npCoverDissolveSpeed: s.npCoverDissolveSpeed,
      npCoverDissolveAudioReactive: s.npCoverDissolveAudioReactive,
      npCoverPulseStrength: s.npCoverPulseStrength,
      npShowArtistAvatars: s.npShowArtistAvatars,
      setDevicesPopoverOpen: s.setDevicesPopoverOpen,
      setNowPlayingOpen: s.setNowPlayingOpen,
      setNowPlayingSideMode: s.setNowPlayingSideMode,
      setLyricsTranslateEnabled: s.setLyricsTranslateEnabled,
      setLyricsQuoteModalOpen: s.setLyricsQuoteModalOpen,
      togglePlay: s.togglePlay,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      playNext: s.playNext,
      playPrev: s.playPrev,
      playTrack: s.playTrack,
      markTrackLiked: s.markTrackLiked,
      dislikeTrack: s.dislikeTrack,
      openTrackMenu: s.openTrackMenu,
      navigate: s.navigate,
      jamStatus: s.jamStatus,
      jamSettings: s.jamSettings,
    })),
  );

  const isMobile = useIsMobile();
  const [rendered, setRendered] = useState(nowPlayingOpen);
  const [sheetVisible, setSheetVisible] = useState(false);
  const sideMode: SideMode = nowPlayingSideMode;
  const setSideMode = setNowPlayingSideMode;
  const nowPlayingWidgets = useAddonStore((s) => s.nowPlayingWidgets);
  const [activeAddonWidgetKey, setActiveAddonWidgetKey] = useState<string | null>(null);
  const activeAddonWidget =
    nowPlayingWidgets.find((w) => `${w.addonId}:${w.id}` === activeAddonWidgetKey) ?? null;

  useEffect(() => {
    if (activeAddonWidgetKey && !activeAddonWidget) {
      setActiveAddonWidgetKey(null);
    }
  }, [activeAddonWidgetKey, activeAddonWidget]);
  const [lyricsStatus, setLyricsStatus] = useState<LyricsAvailability>("loading");
  const [queueTab, setQueueTab] = useState<"next" | "history">("next");
  const [idle, setIdle] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const ourDeviceId = bootstrap?.deviceId;
  const isRemoteControlling = Boolean(
    ynisonControlTargetId && ourDeviceId && ynisonControlTargetId !== ourDeviceId,
  );
  const remoteTargetDevice = isRemoteControlling
    ? ynisonState?.devices.find((d) => d.deviceId === ynisonControlTargetId) ??
      null
    : null;
  const isJamConnected = jamStatus === "connected";
  const isTargetRadio = isRemoteControlling
    ? ynisonState?.playerState?.entityType === "RADIO"
    : waveActive;
  const effectiveRepeat = isJamConnected
    ? (jamSettings?.repeatMode ?? repeat)
    : isTargetRadio && repeat === "all"
      ? "off"
      : repeat;

  const sourceBadge = usePlaybackSourceBadge(() => setNowPlayingOpen(false));
  const repeatLabel =
    effectiveRepeat === "one"
      ? t("player.povtor_tekushchego_treka")
      : effectiveRepeat === "all"
        ? t("player.povtor_spiska")
        : !isJamConnected && isTargetRadio
          ? t("player.povtor_vykl_v_potoke_tolko")
          : t("player.povtor_vykl");

  const sheetRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const coverCardRef = useRef<HTMLDivElement>(null);
  const lyricsSwipeRef = useRef<HTMLDivElement>(null);
  const nextPeekRef = useRef<HTMLDivElement>(null);
  const prevPeekRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const dismissedBySwipeRef = useRef(false);

  const idleTimerRef = useRef<number | null>(null);
  const shakeRef = useRef({ lastX: 0, lastDir: 0, flips: 0, ts: 0 });
  const sheetHapticRef = useRef(createThresholdHaptic());
  const coverHapticRef = useRef(createThresholdHaptic());
  const lyricsHapticRef = useRef(createThresholdHaptic());
  const sheetTouchRef = useRef({
    startY: 0,
    startX: 0,
    dragY: 0,
    mode: "none" as "none" | "down" | "up" | "blocked",
    fromHandle: false,
  });
  const coverTouchRef = useRef({
    startX: 0,
    startY: 0,
    dx: 0,
    mode: "none" as "none" | "swipe" | "vertical" | "blocked",
    lastTapTs: 0,
    longPressTimer: null as number | null,
  });
  const lyricsTouchRef = useRef({
    startX: 0,
    startY: 0,
    dx: 0,
    mode: "none" as "none" | "swipe" | "scroll" | "blocked",
  });

  useEffect(() => {
    setLyricsStatus("loading");
  }, [currentTrack.id]);

  // Expose sideMode unwind for Android hardware Back (only closes Queue, not Lyrics)
  useEffect(() => {
    window.__genesisCloseNowPlayingLayer = () => {
      if (nowPlayingOpen && sideMode === "queue") {
        setSideMode("none");
        return true;
      }
      return false;
    };
    return () => {
      delete window.__genesisCloseNowPlayingLayer;
    };
  }, [nowPlayingOpen, sideMode, setSideMode]);

  // Mount/unmount lifecycle with smooth slide-up / slide-down revealing underlying tab
  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (nowPlayingOpen) {
      dismissedBySwipeRef.current = false;
      setRendered(true);
      if (!isMobile) {
        setSheetVisible(true);
        return;
      }
      setSheetVisible(false);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        if (sheetRef.current) {
          sheetRef.current.style.transition = "";
          sheetRef.current.style.transform = "";
        }
        if (scrimRef.current) {
          scrimRef.current.style.transition = "";
          scrimRef.current.style.opacity = "";
        }
        raf2 = window.requestAnimationFrame(() => setSheetVisible(true));
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    } else if (rendered) {
      if (!isMobile) {
        setSheetVisible(false);
        setRendered(false);
        return;
      }
      if (!dismissedBySwipeRef.current) {
        if (sheetRef.current) {
          sheetRef.current.style.transition =
            "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
          sheetRef.current.style.transform = "translate3d(0, 100%, 0)";
        }
        if (scrimRef.current) {
          scrimRef.current.style.transition = "opacity 240ms ease";
          scrimRef.current.style.opacity = "0";
        }
      }
      setSheetVisible(false);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        dismissedBySwipeRef.current = false;
        setRendered(false);
      }, 290);
    }
  }, [nowPlayingOpen, isMobile, rendered]);

  // Configurable idle focus mode (works for BOTH cover-only AND lyrics)
  useEffect(() => {
    const canIdle = (sideMode === "none" || sideMode === "lyrics") && !activeAddonWidget;
    if (!nowPlayingOpen || !canIdle) {
      setIdle(false);
      return;
    }

    const delayMs = npFocusDelaySec * 1000;

    const scheduleIdle = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      if (npFocusDelaySec <= 0) return;
      idleTimerRef.current = window.setTimeout(() => {
        setIdle(true);
      }, delayMs);
    };

    const wake = () => {
      setIdle(false);
      scheduleIdle();
    };

    const onKey = (e: KeyboardEvent) => {
      if (idle && npFocusExitByButtonOnly) {
        return;
      }
      if (e.key === "Escape") {
        setNowPlayingOpen(false);
        return;
      }
      if (document.hasFocus()) wake();
    };

    const onPointerDown = () => {
      if (idle && npFocusExitByButtonOnly) return;
      if (isMobile || document.hasFocus()) wake();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (isMobile || !document.hasFocus()) return;
      if (!idle) {
        scheduleIdle();
        return;
      }
      if (npFocusExitByButtonOnly || !npFocusExitByGesture) return;
      const now = performance.now();
      const s = shakeRef.current;
      if (now - s.ts > 650) {
        s.flips = 0;
        s.lastDir = 0;
        s.lastX = e.clientX;
        s.ts = now;
        return;
      }
      const dx = e.clientX - s.lastX;
      if (Math.abs(dx) >= 18) {
        const dir = dx > 0 ? 1 : -1;
        if (s.lastDir !== 0 && dir !== s.lastDir) {
          s.flips += 1;
        }
        s.lastDir = dir;
        s.lastX = e.clientX;
        s.ts = now;
        if (s.flips >= 2) {
          s.flips = 0;
          wake();
        }
      }
    };

    if (!idle) {
      scheduleIdle();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, [
    nowPlayingOpen,
    sideMode,
    activeAddonWidget,
    idle,
    isMobile,
    npFocusDelaySec,
    npFocusExitByGesture,
    npFocusExitByButtonOnly,
    setNowPlayingOpen,
  ]);

  if (!rendered) return null;

  const liked = likedIds.has(currentTrack.id);
  const disliked = dislikedIds.has(currentTrack.id);
  const upcomingTracks =
    queueIndex >= 0 ? queue.slice(queueIndex + 1) : queue;
  const nextPreviewTrack = upcomingTracks[0] ?? null;
  const prevPreviewTrack =
    queueIndex > 0 ? queue[queueIndex - 1] : playHistory[0] ?? null;

  const viewMode = npFocusMode;
  const isLyricsLoading = sideMode === "lyrics" && lyricsStatus === "loading";
  const hasFoundLyrics = sideMode === "lyrics" && lyricsStatus === "found";
  const modernLyricsActive = sideMode === "lyrics" && lyricsStatus !== "empty";
  const showLyricsPanel = hasFoundLyrics;
  const effectiveSideMode: SideMode =
    sideMode === "lyrics" && !hasFoundLyrics ? "none" : sideMode;
  const desktopHasSide = effectiveSideMode !== "none" || Boolean(activeAddonWidget);
  const cinemaIdle =
    idle &&
    (sideMode === "none" || sideMode === "lyrics") &&
    !activeAddonWidget;
  const isCleanLyricsFocus =
    cinemaIdle && viewMode === "standard" && npStandardCleanLyrics && hasFoundLyrics;
  const modernUseBottomLeft =
    viewMode === "modern" &&
    (modernLyricsActive || npModernNoLyricsPosition === "bottom_left") &&
    sideMode !== "queue" &&
    !activeAddonWidget;
  const mobileModernBottomCard = isMobile && modernUseBottomLeft;
  const mobileFullscreenLyrics =
    isMobile && cinemaIdle && hasFoundLyrics;

  function toggleSide(target: Exclude<SideMode, "none">) {
    setActiveAddonWidgetKey(null);
    setSideMode(sideMode === target ? "none" : target);
  }

  function toggleAddonWidgets() {
    if (nowPlayingWidgets.length === 0) return;
    if (activeAddonWidget) {
      setActiveAddonWidgetKey(null);
    } else {
      setSideMode("none");
      const first = nowPlayingWidgets[0];
      setActiveAddonWidgetKey(`${first.addonId}:${first.id}`);
    }
  }

  async function handleLike(forceTrue = false) {
    const next = forceTrue ? true : !liked;
    if (forceTrue && liked) {
      setHeartBurst(true);
      window.setTimeout(() => setHeartBurst(false), 650);
      return;
    }
    markTrackLiked(currentTrack.id, next, currentTrackRaw);
    if (next) {
      setHeartBurst(true);
      window.setTimeout(() => setHeartBurst(false), 650);
    }
    try {
      await tauriApi.toggleTrackLike(currentTrack.id, next);
    } catch {
      markTrackLiked(currentTrack.id, !next, currentTrackRaw);
    }
  }

  function applySheetDragDom(dy: number, animating: boolean) {
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (!sheet) return;
    if (animating) {
      sheet.style.transition = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
    } else {
      sheet.style.transition = "none";
    }

    if (dy <= 0) {
      sheet.style.transform = "";
      if (scrim) {
        scrim.style.transition = animating ? "opacity 240ms ease" : "none";
        scrim.style.opacity = "";
      }
      return;
    }

    const progress = Math.min(1, dy / 380);
    sheet.style.transform = `translate3d(0, ${dy}px, 0)`;
    if (scrim) {
      scrim.style.transition = animating ? "opacity 240ms ease" : "none";
      scrim.style.opacity = String(Math.max(0, 0.55 * (1 - progress * 1.15)));
    }
  }

  function onSheetTouchStart(e: React.TouchEvent, fromHandle = false) {
    if (!isMobile) return;
    const t = e.touches[0];
    sheetHapticRef.current.reset();
    const blocked =
      isInteractiveSliderTarget(e.target) || isGestureBlockedFor("sheet");
    sheetTouchRef.current = {
      startY: t.clientY,
      startX: t.clientX,
      dragY: 0,
      mode: blocked ? "blocked" : "none",
      fromHandle,
    };
  }

  function onSheetTouchMove(e: React.TouchEvent) {
    if (!isMobile) return;
    const t = e.touches[0];
    const s = sheetTouchRef.current;
    if (s.mode === "blocked" || isGestureBlockedFor("sheet")) {
      if (s.mode === "down") {
        applySheetDragDom(0, true);
      }
      s.mode = "blocked";
      return;
    }

    const dy = t.clientY - s.startY;
    const dx = t.clientX - s.startX;

    if (s.mode === "none") {
      if (Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(dy)) {
        s.mode = "blocked";
        return;
      }
      if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        if (dy > 0 && (s.fromHandle || sideMode === "none")) {
          if (claimGesture("sheet")) {
            s.mode = "down";
          } else {
            s.mode = "blocked";
          }
        } else if (
          dy < 0 &&
          sideMode === "none" &&
          s.startY > window.innerHeight * 0.55
        ) {
          if (claimGesture("sheet")) {
            s.mode = "up";
          } else {
            s.mode = "blocked";
          }
        } else {
          s.mode = "blocked";
        }
      }
    }

    if (s.mode === "down") {
      const clamped = Math.max(0, dy);
      s.dragY = clamped;
      sheetHapticRef.current.update(clamped > 110);
      applySheetDragDom(clamped, false);
    }
  }

  function onSheetTouchEnd(e: React.TouchEvent) {
    const s = sheetTouchRef.current;
    const dy = e.changedTouches[0].clientY - s.startY;
    sheetHapticRef.current.reset();

    if (s.mode === "down" && !isGestureBlockedFor("sheet")) {
      if (dy > 110) {
        dismissedBySwipeRef.current = true;
        if (sheetRef.current) {
          sheetRef.current.style.transition =
            "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
          sheetRef.current.style.transform = "translate3d(0, 100%, 0)";
        }
        if (scrimRef.current) {
          scrimRef.current.style.transition = "opacity 240ms ease";
          scrimRef.current.style.opacity = "0";
        }
        setNowPlayingOpen(false);
      } else {
        applySheetDragDom(0, true);
      }
    } else if (
      s.mode === "up" &&
      dy < -55 &&
      !isGestureBlockedFor("sheet")
    ) {
      triggerHaptic("light");
      setSideMode("lyrics");
    } else if (s.mode === "down") {
      applySheetDragDom(0, true);
    }
    if (s.mode === "down" || s.mode === "up") {
      releaseGestureDeferred("sheet");
    }
    s.mode = "none";
    s.dragY = 0;
    s.fromHandle = false;
  }

  function clearCoverLongPress() {
    if (coverTouchRef.current.longPressTimer !== null) {
      window.clearTimeout(coverTouchRef.current.longPressTimer);
      coverTouchRef.current.longPressTimer = null;
    }
  }

  function applyCoverDragDom(dx: number, animating: boolean) {
    const card = coverCardRef.current;
    const nextEl = nextPeekRef.current;
    const prevEl = prevPeekRef.current;
    if (card) {
      card.style.transition = animating
        ? "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)"
        : "none";
      card.style.transform =
        dx !== 0
          ? `translate3d(${dx}px, 0, 0) rotate(${dx * 0.03}deg)`
          : "";
    }
    if (nextEl) {
      nextEl.style.transition = animating ? "opacity 200ms ease, transform 200ms ease" : "none";
      if (dx < -12) {
        nextEl.style.opacity = String(Math.min(0.95, Math.abs(dx) / 95));
        nextEl.style.transform = `translate3d(${Math.max(0, 72 + dx * 0.6)}px, 0, 0) scale(${0.86 + Math.min(0.1, Math.abs(dx) / 900)})`;
      } else {
        nextEl.style.opacity = "0";
      }
    }
    if (prevEl) {
      prevEl.style.transition = animating ? "opacity 200ms ease, transform 200ms ease" : "none";
      if (dx > 12) {
        prevEl.style.opacity = String(Math.min(0.95, Math.abs(dx) / 95));
        prevEl.style.transform = `translate3d(${Math.min(0, -72 + dx * 0.6)}px, 0, 0) scale(${0.86 + Math.min(0.1, Math.abs(dx) / 900)})`;
      } else {
        prevEl.style.opacity = "0";
      }
    }
  }

  function onCoverTouchStart(e: React.TouchEvent) {
    if (!isMobile) return;
    const t = e.touches[0];
    coverHapticRef.current.reset();
    coverTouchRef.current.startX = t.clientX;
    coverTouchRef.current.startY = t.clientY;
    coverTouchRef.current.dx = 0;
    coverTouchRef.current.mode = isGestureBlockedFor("cover-swipe")
      ? "blocked"
      : "none";
    clearCoverLongPress();
    if (currentTrackRaw && coverTouchRef.current.mode === "none") {
      coverTouchRef.current.longPressTimer = window.setTimeout(() => {
        if (!claimGesture("cover-menu")) return;
        coverTouchRef.current.mode = "blocked";
        triggerHaptic("long_press");
        openTrackMenu(currentTrackRaw, t.clientX, t.clientY);
        releaseGestureDeferred("cover-menu");
      }, 480);
    }
  }

  function onCoverTouchMove(e: React.TouchEvent) {
    if (!isMobile) return;
    const t = e.touches[0];
    const s = coverTouchRef.current;
    const dx = t.clientX - s.startX;
    const dy = t.clientY - s.startY;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearCoverLongPress();
    }
    if (s.mode === "blocked" || isGestureBlockedFor("cover-swipe")) {
      if (s.mode === "swipe") {
        s.dx = 0;
        applyCoverDragDom(0, true);
      }
      s.mode = "blocked";
      return;
    }
    if (s.mode === "none") {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        s.mode = "vertical";
        return;
      }
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (claimGesture("cover-swipe")) {
          s.mode = "swipe";
        } else {
          s.mode = "blocked";
        }
      }
    }
    if (s.mode === "swipe") {
      e.stopPropagation();
      const clamped = Math.max(-120, Math.min(120, dx));
      s.dx = clamped;
      coverHapticRef.current.update(Math.abs(clamped) > 60);
      applyCoverDragDom(clamped, false);
    }
  }

  function onCoverTouchEnd() {
    clearCoverLongPress();
    coverHapticRef.current.reset();
    const s = coverTouchRef.current;
    if (s.mode === "swipe") {
      const dx = s.dx;
      if (dx < -60) void playNext();
      else if (dx > 60) void playPrev();
      s.dx = 0;
      s.mode = "none";
      applyCoverDragDom(0, true);
      releaseGestureDeferred("cover-swipe");
      return;
    }
    const prevMode = s.mode;
    s.dx = 0;
    s.mode = "none";
    if (prevMode === "blocked" || prevMode === "vertical") {
      return;
    }
    // Double-tap on cover art = Like!
    const now = performance.now();
    if (now - s.lastTapTs < 300) {
      s.lastTapTs = 0;
      triggerHaptic("confirm");
      void handleLike(true);
    } else {
      s.lastTapTs = now;
    }
  }

  function applyLyricsDragDom(dx: number, animating: boolean) {
    const el = lyricsSwipeRef.current;
    if (!el) return;
    el.style.transition = animating
      ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease"
      : "none";
    if (dx === 0) {
      el.style.transform = "";
      el.style.opacity = "";
    } else {
      el.style.transform = `translate3d(${dx}px, 0, 0)`;
      el.style.opacity = String(Math.max(0.55, 1 - Math.abs(dx) / 260));
    }
  }

  function onLyricsTouchStart(e: React.TouchEvent) {
    if (!isMobile || e.touches.length !== 1) return;
    const t = e.touches[0];
    lyricsHapticRef.current.reset();
    const blocked =
      isInteractiveSliderTarget(e.target) ||
      isGestureBlockedFor("lyrics-swipe");
    lyricsTouchRef.current.startX = t.clientX;
    lyricsTouchRef.current.startY = t.clientY;
    lyricsTouchRef.current.dx = 0;
    lyricsTouchRef.current.mode = blocked ? "blocked" : "none";
  }

  function onLyricsTouchMove(e: React.TouchEvent) {
    if (!isMobile || e.touches.length !== 1) return;
    const t = e.touches[0];
    const s = lyricsTouchRef.current;
    const dx = t.clientX - s.startX;
    const dy = t.clientY - s.startY;

    if (s.mode === "scroll" || s.mode === "blocked") {
      return;
    }
    if (isGestureBlockedFor("lyrics-swipe")) {
      if (s.mode === "swipe") {
        s.dx = 0;
        applyLyricsDragDom(0, true);
      }
      s.mode = "blocked";
      return;
    }

    if (s.mode === "none") {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        claimGesture("lyrics-scroll");
        s.mode = "scroll";
        return;
      }
      if (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (claimGesture("lyrics-swipe")) {
          s.mode = "swipe";
        } else {
          s.mode = "blocked";
        }
      }
    }

    if (s.mode === "swipe") {
      e.stopPropagation();
      const clamped = Math.max(-120, Math.min(120, dx));
      s.dx = clamped;
      lyricsHapticRef.current.update(Math.abs(clamped) > 64);
      applyLyricsDragDom(clamped, false);
    }
  }

  function onLyricsTouchEnd() {
    lyricsHapticRef.current.reset();
    const s = lyricsTouchRef.current;
    if (s.mode === "swipe") {
      const dx = s.dx;
      if (dx < -64) void playNext();
      else if (dx > 64) void playPrev();
      applyLyricsDragDom(0, true);
      releaseGestureDeferred("lyrics-swipe");
    } else if (s.mode === "scroll") {
      releaseGestureDeferred("lyrics-scroll");
    }
    s.dx = 0;
    s.mode = "none";
  }

  const openAlbum = () => {
    if (!currentAlbumId) return;
    setNowPlayingOpen(false);
    navigate({
      view: "album",
      albumId: currentAlbumId,
      highlightTrackId: currentTrack.id,
    });
  };

  const openArtist = (artistId: string) => {
    setNowPlayingOpen(false);
    navigate({ view: "artist", artistId });
  };

  const { primaryRgb: effectiveCoverRgb, secondaryRgb: effectiveSecondaryRgb } =
    resolveEffectiveVisualColors(
      accentMode,
      activeCoverRgb,
      activeSecondaryRgb,
      customAccentRgb,
    );

  return (
    <>
      {isMobile && (
        <div
          ref={scrimRef}
          aria-hidden="true"
          style={{ opacity: sheetVisible ? 0.55 : 0 }}
          className="pointer-events-none fixed inset-0 z-40 bg-bg transition-opacity duration-300"
        />
      )}
      <div
        ref={sheetRef}
        onTouchStart={(e) => onSheetTouchStart(e, false)}
        onTouchMove={onSheetTouchMove}
        onTouchEnd={onSheetTouchEnd}
        onTouchCancel={() => {
          sheetHapticRef.current.reset();
          if (
            sheetTouchRef.current.mode === "down" ||
            sheetTouchRef.current.mode === "up"
          ) {
            releaseGestureDeferred("sheet");
          }
          sheetTouchRef.current.mode = "none";
          sheetTouchRef.current.dragY = 0;
          applySheetDragDom(0, true);
        }}
        style={{
          transform: isMobile
            ? sheetVisible
              ? "translate3d(0, 0, 0)"
              : "translate3d(0, 100%, 0)"
            : undefined,
          transition: isMobile
            ? "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)"
            : undefined,
          willChange: isMobile ? "transform" : undefined,
          backfaceVisibility: isMobile ? "hidden" : undefined,
          WebkitBackfaceVisibility: isMobile ? "hidden" : undefined,
          contain: isMobile ? "layout paint style" : undefined,
          paddingTop: "env(safe-area-inset-top)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
        className={`${isMobile ? "" : "animate-overlay-enter"} ${
          isMobile && !nowPlayingOpen ? "pointer-events-none" : ""
        } fixed inset-0 z-50 isolate flex flex-col overflow-hidden bg-bg text-fg shadow-2xl`}
      >
        {/* Live audio-reactive backdrop or lightweight gradient */}
        <AudioBackdrop3D
          isPlaying={isPlaying}
          coverRgb={effectiveCoverRgb}
          secondaryRgb={effectiveSecondaryRgb}
          coverUrl={currentCoverUrl}
          style={backdropStyle}
          intensity={0.55}
          paused={!isMobile && !nowPlayingOpen}
        />

        {/* TOP BAR */}
        {isMobile ? (
          <div
            className={`grid shrink-0 transition-[grid-template-rows,opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              mobileFullscreenLyrics || cinemaIdle
                ? "pointer-events-none grid-rows-[0fr] -translate-y-2 opacity-0"
                : "grid-rows-[1fr] translate-y-0 opacity-100"
            }`}
          >
          <header
            onTouchStart={(e) => {
              e.stopPropagation();
              onSheetTouchStart(e, true);
            }}
            className="relative z-20 overflow-hidden px-4 pb-2 pt-2"
          >
            {/* Always-draggable pill handle so user can swipe down even with Lyrics/Queue open */}
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-fg/25" />
            <div className="flex items-center justify-between">
              <button
                aria-label={t("player.svernut")}
                onClick={() => setNowPlayingOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-fg/85 active:bg-hover"
              >
                <CaretDown size={22} weight="bold" />
              </button>

              <div className="flex min-w-0 flex-1 items-center justify-center px-2">
                {sourceBadge && (
                  <button
                    type="button"
                    onClick={sourceBadge.onClick}
                    title={sourceBadge.label}
                    className="flex max-w-[54vw] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-muted transition-colors active:bg-surface/60 active:text-fg"
                  >
                    <sourceBadge.Icon
                      size={15}
                      weight={sourceBadge.isWave ? "duotone" : "fill"}
                      className="shrink-0 text-accent"
                    />
                    <span className="truncate">{sourceBadge.label}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={t("player.ustroystva_ynison")}
                  onClick={() => setDevicesPopoverOpen(true)}
                  className={`flex h-11 w-11 items-center justify-center rounded-full active:bg-hover ${
                    isRemoteControlling ? "text-accent" : "text-fg/85"
                  }`}
                >
                  {isRemoteControlling ? (
                    renderRemoteDeviceIcon(remoteTargetDevice, 21, "fill")
                  ) : (
                    <SpeakerHigh size={21} weight="regular" />
                  )}
                </button>
                {sideMode === "lyrics" && lyricsStatus === "found" && (
                  <>
                    <button
                      type="button"
                      aria-label={t("lyrics.perevod", { defaultValue: "Перевод" })}
                      title={t("lyrics.perevod", { defaultValue: "Перевод" })}
                      onClick={() => setLyricsTranslateEnabled(!lyricsTranslateEnabled)}
                      className={`flex h-11 w-11 items-center justify-center rounded-full active:bg-hover ${
                        lyricsTranslateEnabled ? "text-accent" : "text-fg/85"
                      }`}
                    >
                      <Translate size={21} weight={lyricsTranslateEnabled ? "fill" : "regular"} />
                    </button>
                    <button
                      type="button"
                      aria-label={t("lyrics.tsitata", { defaultValue: "Цитата" })}
                      title={t("lyrics.tsitata", { defaultValue: "Цитата" })}
                      onClick={() => setLyricsQuoteModalOpen(true)}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-fg/85 active:bg-hover"
                    >
                      <Quotes size={21} weight="regular" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-label={t("player.vkhod_v_fokus", { defaultValue: "Режим фокуса" })}
                  title={t("player.vkhod_v_fokus", { defaultValue: "Режим фокуса" })}
                  onClick={() => setIdle(true)}
                  disabled={sideMode === "queue" || Boolean(activeAddonWidget)}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-fg/85 active:bg-hover disabled:opacity-30"
                >
                  <CornersOut size={21} weight="regular" />
                </button>
                {currentTrackRaw && (
                  <button
                    aria-label={t("player.deystviya_s_trekom")}
                    onClick={(e) =>
                      openTrackMenu(currentTrackRaw, e.clientX, e.clientY)
                    }
                    className="flex h-11 w-11 items-center justify-center rounded-full text-fg/85 active:bg-hover"
                  >
                    <DotsThree size={24} weight="bold" />
                  </button>
                )}
              </div>
            </div>
          </header>
          </div>
        ) : (
          <header
            data-tauri-drag-region
            className={`relative z-20 flex h-16 shrink-0 items-center justify-between px-8 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              cinemaIdle
                ? "pointer-events-none -translate-y-2 opacity-0"
                : "translate-y-0 opacity-100"
            }`}
          >
            <button
              aria-label={t("player.svernut_ekran_seychas_igraet")}
              onClick={() => setNowPlayingOpen(false)}
              className="flex items-center gap-1.5 rounded-full bg-surface/55 px-3.5 py-1.5 text-xs font-medium text-muted backdrop-blur-md transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <CaretDown size={15} weight="bold" />
              {t("player.svernut")}
            </button>

            <div
              data-tauri-drag-region
              className="flex min-w-0 flex-1 items-center justify-center px-4"
            >
              {sourceBadge && (
                <button
                  type="button"
                  onClick={sourceBadge.onClick}
                  title={sourceBadge.label}
                  className="flex max-w-[23.75rem] items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold text-muted transition-colors hover:bg-surface/55 hover:text-fg"
                >
                  <sourceBadge.Icon
                    size={16}
                    weight={sourceBadge.isWave ? "duotone" : "fill"}
                    className="shrink-0 text-accent"
                  />
                  <span className="truncate">{sourceBadge.label}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {sideMode === "lyrics" && lyricsStatus === "found" && (
                <>
                  <button
                    type="button"
                    aria-label={t("lyrics.perevod", { defaultValue: "Перевод" })}
                    title={t("lyrics.perevod", { defaultValue: "Перевод" })}
                    onClick={() => setLyricsTranslateEnabled(!lyricsTranslateEnabled)}
                    className={`flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-md transition-colors ${
                      lyricsTranslateEnabled
                        ? "bg-accent/25 text-accent hover:bg-accent/35"
                        : "bg-surface/55 text-muted hover:bg-surface-2 hover:text-fg"
                    }`}
                  >
                    <Translate size={17} weight={lyricsTranslateEnabled ? "fill" : "regular"} />
                  </button>
                  <button
                    type="button"
                    aria-label={t("lyrics.tsitata", { defaultValue: "Цитата" })}
                    title={t("lyrics.tsitata", { defaultValue: "Цитата" })}
                    onClick={() => setLyricsQuoteModalOpen(true)}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-surface/55 text-muted backdrop-blur-md transition-colors hover:bg-surface-2 hover:text-fg"
                  >
                    <Quotes size={17} weight="regular" />
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label={t("player.vkhod_v_fokus", { defaultValue: "Режим фокуса" })}
                title={t("player.vkhod_v_fokus", { defaultValue: "Режим фокуса" })}
                onClick={() => setIdle(true)}
                disabled={sideMode === "queue" || Boolean(activeAddonWidget)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface/55 text-muted backdrop-blur-md transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-30"
              >
                <CornersOut size={18} weight="regular" />
              </button>
              {currentTrackRaw ? (
                <button
                  aria-label={t("player.deystviya_s_trekom")}
                  title={t("player.deystviya_s_trekom")}
                  onClick={(e) =>
                    openTrackMenu(currentTrackRaw, e.clientX, e.clientY)
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-surface/55 text-muted backdrop-blur-md transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  <DotsThree size={20} weight="bold" />
                </button>
              ) : (
                <div className="h-9 w-9" />
              )}
            </div>
          </header>
        )}

        {/* MAIN BODY */}
        {isMobile ? (
          <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-between px-6 pb-4">
            {sideMode === "lyrics" && (
              <div
                ref={lyricsSwipeRef}
                onTouchStart={onLyricsTouchStart}
                onTouchMove={onLyricsTouchMove}
                onTouchEnd={onLyricsTouchEnd}
                onTouchCancel={onLyricsTouchEnd}
                className={
                  showLyricsPanel ? "flex min-h-0 flex-1 flex-col" : "hidden"
                }
              >
                <div
                  className={`grid transition-[grid-template-rows,opacity,margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileFullscreenLyrics || mobileModernBottomCard
                      ? "pointer-events-none mb-0 grid-rows-[0fr] opacity-0"
                      : "mb-2 grid-rows-[1fr] opacity-100"
                  }`}
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface">
                      {currentCoverUrl && (
                        <img
                          src={currentCoverUrl}
                          alt={currentTrack.title}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <MarqueeText className="text-sm font-bold text-fg">
                        {currentTrack.title}
                      </MarqueeText>
                      <MarqueeText className="text-xs text-muted">
                        {currentTrack.artist}
                      </MarqueeText>
                    </div>
                  </div>
                </div>
                <LyricsView
                  clean
                  focused={cinemaIdle}
                  fontScale={cinemaIdle ? npFocusLyricsScale : 1}
                  align={
                    isCleanLyricsFocus
                      ? "center"
                      : viewMode === "modern"
                        ? npModernLyricsAlign
                        : "left"
                  }
                  onAvailabilityChange={setLyricsStatus}
                />
              </div>
            )}

            {sideMode === "queue" ? (
              <div className="flex min-h-0 flex-1 flex-col rounded-2xl bg-surface/90 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <button
                    onClick={() => setQueueTab("next")}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      queueTab === "next"
                        ? "bg-active text-fg"
                        : "text-muted"
                    }`}
                  >
                    {t("player.dalee")}{upcomingTracks.length})
                  </button>
                  <button
                    onClick={() => setQueueTab("history")}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      queueTab === "history"
                        ? "bg-active text-fg"
                        : "text-muted"
                    }`}
                  >
                    {t("player.istoriya")}{playHistory.length})
                  </button>
                </div>
                <div className="flex-1 space-y-1 overflow-y-auto">
                  {(queueTab === "next" ? upcomingTracks : playHistory).map(
                    (t, i) => (
                      <button
                        key={`mq-${t.id}-${i}`}
                        onClick={() =>
                          void playTrack(
                            t,
                            queueTab === "next" ? queue : [t, ...queue],
                            { fromWave: waveActive },
                          )
                        }
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-xs active:bg-hover"
                      >
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface">
                          {t.coverUrl ? (
                            <img
                              src={t.coverUrl}
                              alt={t.title}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-subtle">
                              <Disc size={18} weight="duotone" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-fg">
                            {t.title}
                          </div>
                          <div className="truncate text-xs text-muted">
                            {t.artist}
                          </div>
                        </div>
                      </button>
                    ),
                  )}
                </div>
              </div>
            ) : activeAddonWidget ? (
              <div className="flex min-h-0 flex-1 flex-col rounded-2xl bg-surface/90 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
                    {nowPlayingWidgets.map((w) => {
                      const key = `${w.addonId}:${w.id}`;
                      const selected = key === `${activeAddonWidget.addonId}:${activeAddonWidget.id}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setActiveAddonWidgetKey(key)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                            selected
                              ? "bg-active text-fg"
                              : "text-muted hover:text-fg"
                          }`}
                        >
                          <AddonIcon name={w.icon} size={13} />
                          <span>{w.title}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveAddonWidgetKey(null)}
                    aria-label="Close widget"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
                  >
                    <X size={14} weight="bold" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-hidden rounded-xl">
                  <AddonIframeView
                    addonId={activeAddonWidget.addonId}
                    file={activeAddonWidget.file}
                    viewId={`np:${activeAddonWidget.id}`}
                    className="h-full w-full"
                  />
                </div>
              </div>
            ) : !showLyricsPanel && !mobileModernBottomCard ? (
              <div className="relative flex flex-1 flex-col items-center justify-center">
                {nextPreviewTrack && (
                  <div
                    ref={nextPeekRef}
                    style={{ opacity: 0 }}
                    className="pointer-events-none absolute aspect-square w-full max-w-[310px] overflow-hidden rounded-3xl bg-surface shadow-xl"
                  >
                    {nextPreviewTrack.coverUrl ? (
                      <img
                        src={nextPreviewTrack.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={72} weight="duotone" />
                      </div>
                    )}
                  </div>
                )}
                {prevPreviewTrack && (
                  <div
                    ref={prevPeekRef}
                    style={{ opacity: 0 }}
                    className="pointer-events-none absolute aspect-square w-full max-w-[310px] overflow-hidden rounded-3xl bg-surface shadow-xl"
                  >
                    {prevPreviewTrack.coverUrl ? (
                      <img
                        src={prevPreviewTrack.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={72} weight="duotone" />
                      </div>
                    )}
                  </div>
                )}

                <div
                  ref={coverCardRef}
                  onTouchStart={onCoverTouchStart}
                  onTouchMove={onCoverTouchMove}
                  onTouchEnd={onCoverTouchEnd}
                  onTouchCancel={onCoverTouchEnd}
                  style={
                    cinemaIdle && viewMode === "standard"
                      ? {
                          transform: `scale(${npFocusCoverScale})`,
                        }
                      : undefined
                  }
                  className="relative z-10 w-full max-w-[320px] transition-transform duration-700 ease-out"
                >
                  <div className={isLyricsLoading ? "animate-cover-lyrics-loading rounded-3xl" : ""}>
                    <NowPlayingCoverArt
                      coverUrl={currentCoverUrl}
                      title={currentTrack.title}
                      effect={npCoverEffect}
                      dissolveStrength={npCoverDissolveStrength}
                      dissolveSpeed={npCoverDissolveSpeed}
                      dissolveAudioReactive={npCoverDissolveAudioReactive}
                      pulseStrength={npCoverPulseStrength}
                      tiltActive={isMobile && nowPlayingOpen}
                      isPlaying={isPlaying}
                      roundedClassName="rounded-3xl"
                      iconSize={80}
                    >
                      {heartBurst && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-bg/25">
                          <Heart
                            size={76}
                            weight="fill"
                            className="animate-overlay-enter text-accent drop-shadow-2xl"
                          />
                        </div>
                      )}
                    </NowPlayingCoverArt>
                  </div>
                </div>

                <div className="mt-5 w-full min-w-0 text-center">
                  <button
                    onClick={openAlbum}
                    className="font-display block w-full max-w-full text-xl font-bold text-fg"
                  >
                    {cinemaIdle &&
                    viewMode === "modern" &&
                    npModernProgressPos === "title_fill" ? (
                      <ModernTitleFill title={currentTrack.title} />
                    ) : (
                      <MarqueeText center>{currentTrack.title}</MarqueeText>
                    )}
                  </button>
                  <MarqueeText center className="mt-1 text-sm text-muted">
                    {(currentTrackRaw?.artists ?? []).length > 0
                      ? (currentTrackRaw?.artists ?? []).map((art, i, arr) => (
                          <span key={art.id} className="inline-flex items-center align-middle">
                            <button
                              onClick={() => openArtist(art.id)}
                              className="inline-flex items-center gap-1.5 active:text-fg"
                            >
                              {npShowArtistAvatars && (
                                art.coverUrl ? (
                                  <img
                                    src={art.coverUrl}
                                    alt=""
                                    className="h-4 w-4 shrink-0 rounded-full object-cover"
                                  />
                                ) : (
                                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-fg/12 text-subtle">
                                    <User size={10} weight="bold" />
                                  </span>
                                )
                              )}
                              <span>{art.name}</span>
                            </button>
                            {i < arr.length - 1 ? <span className="mr-1">,</span> : null}
                          </span>
                        ))
                      : currentTrack.artist}
                  </MarqueeText>
                </div>
              </div>
            ) : mobileModernBottomCard && !showLyricsPanel ? (
              <div className="flex-1" />
            ) : null}

            {mobileModernBottomCard && (
              <div className="mt-3 flex shrink-0 items-center gap-3 pb-2 text-left">
                <div
                  className={`h-14 w-14 shrink-0 ${
                    isLyricsLoading ? "animate-cover-lyrics-loading rounded-xl" : ""
                  }`}
                >
                  <NowPlayingCoverArt
                    coverUrl={currentCoverUrl}
                    title={currentTrack.title}
                    effect={npCoverEffect}
                    dissolveStrength={npCoverDissolveStrength}
                    dissolveSpeed={npCoverDissolveSpeed}
                    dissolveAudioReactive={npCoverDissolveAudioReactive}
                    pulseStrength={npCoverPulseStrength}
                    isPlaying={isPlaying}
                    roundedClassName="rounded-xl"
                    iconSize={26}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <button
                    onClick={openAlbum}
                    className="font-display block w-full text-left text-base font-bold text-fg"
                  >
                    <MarqueeText>
                      {cinemaIdle && npModernProgressPos === "title_fill" ? (
                        <ModernTitleFill title={currentTrack.title} />
                      ) : (
                        currentTrack.title
                      )}
                    </MarqueeText>
                  </button>
                  <MarqueeText className="text-xs text-muted">
                    {(currentTrackRaw?.artists ?? []).length > 0
                      ? (currentTrackRaw?.artists ?? []).map((art, i, arr) => (
                          <span key={art.id} className="inline-flex items-center align-middle">
                            <button
                              onClick={() => openArtist(art.id)}
                              className="inline-flex items-center gap-1 active:text-fg"
                            >
                              {npShowArtistAvatars && (
                                art.coverUrl ? (
                                  <img
                                    src={art.coverUrl}
                                    alt=""
                                    className="h-3.5 w-3.5 shrink-0 rounded-full object-cover"
                                  />
                                ) : (
                                  <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-fg/12 text-subtle">
                                    <User size={9} weight="bold" />
                                  </span>
                                )
                              )}
                              <span>{art.name}</span>
                            </button>
                            {i < arr.length - 1 ? <span className="mr-1">,</span> : null}
                          </span>
                        ))
                      : currentTrack.artist}
                  </MarqueeText>
                </div>
              </div>
            )}

            {/* Thumb-Zone Controls (smoothly collapse in mobile fullscreen lyrics idle or modern focus) */}
            <div
              className={`grid shrink-0 transition-[grid-template-rows,opacity,transform,margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                mobileFullscreenLyrics || (cinemaIdle && viewMode === "modern")
                  ? "pointer-events-none mt-0 grid-rows-[0fr] translate-y-2 opacity-0"
                  : "mt-3 grid-rows-[1fr] translate-y-0 opacity-100"
              }`}
            >
              <div className="space-y-3 overflow-hidden px-1 py-1.5">
                <NowPlayingTimeline />

                {/* Large Thumb-Friendly Primary Transport + Capsule */}
                <div
                  className={`grid transition-[grid-template-rows,opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    cinemaIdle
                      ? "pointer-events-none grid-rows-[0fr] translate-y-2 opacity-0"
                      : "grid-rows-[1fr] translate-y-0 opacity-100"
                  }`}
                >
                  <div className="space-y-3 overflow-hidden px-1 py-1.5">
                <div className="flex items-center justify-between px-1">
                  <button
                    aria-label={disliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya")}
                    onClick={() => void dislikeTrack(currentTrack.id)}
                    className={`flex h-12 w-12 items-center justify-center rounded-full active:bg-hover ${
                      disliked ? "text-danger" : "text-muted"
                    }`}
                  >
                    <HeartBreak size={23} weight={disliked ? "fill" : "regular"} />
                  </button>

                  <button
                    aria-label={t("player.predydushchiy_trek")}
                    onClick={() => void playPrev()}
                    className="flex h-12 w-12 items-center justify-center rounded-full text-fg active:bg-hover"
                  >
                    <SkipBack size={28} weight="fill" />
                  </button>

                  <button
                    aria-label={isPlaying ? t("player.pauza") : t("player.vosproizvesti")}
                    onClick={togglePlay}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xl active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause size={30} weight="fill" />
                    ) : (
                      <Play size={30} weight="fill" className="ml-0.5" />
                    )}
                  </button>

                  <button
                    aria-label={t("player.sleduyushchiy_trek")}
                    onClick={() => void playNext()}
                    className="flex h-12 w-12 items-center justify-center rounded-full text-fg active:bg-hover"
                  >
                    <SkipForward size={28} weight="fill" />
                  </button>

                  <button
                    aria-label={liked ? t("player.ubrat_iz_lyubimykh") : t("player.mne_nravitsya")}
                    onClick={() => void handleLike(false)}
                    className={`flex h-12 w-12 items-center justify-center rounded-full active:bg-hover ${
                      liked ? "text-accent" : "text-muted"
                    }`}
                  >
                    <Heart size={23} weight={liked ? "fill" : "regular"} />
                  </button>
                </div>

                {/* Bottom Icon Capsule: [Shuffle] [Текст] [Очередь] [Repeat] */}
                <div className="mx-auto flex w-fit items-center gap-1 rounded-full bg-surface/55 px-2.5 py-1 backdrop-blur-md ring-1 ring-border/40">
                  <button
                    aria-label={t("player.peremeshat")}
                    title={
                      isRemoteControlling
                        ? t("player.peremeshivanie_nedostupno_udalenno")
                        : t("player.peremeshat")
                    }
                    disabled={isRemoteControlling}
                    aria-disabled={isRemoteControlling}
                    onClick={toggleShuffle}
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:bg-hover disabled:cursor-not-allowed disabled:opacity-35 ${
                      !isRemoteControlling && shuffle
                        ? "bg-accent/15 text-accent"
                        : "text-muted"
                    }`}
                  >
                    <Shuffle
                      size={20}
                      weight={!isRemoteControlling && shuffle ? "bold" : "regular"}
                    />
                  </button>

                  <button
                    aria-label={t("player.tekst_pesni")}
                    onClick={() => toggleSide("lyrics")}
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:bg-hover ${
                      sideMode === "lyrics"
                        ? "bg-accent/15 text-accent"
                        : "text-muted"
                    }`}
                  >
                    <LyricsIcon
                      size={20}
                      weight={sideMode === "lyrics" ? "fill" : "regular"}
                    />
                  </button>

                  <button
                    aria-label={t("player.ochered")}
                    onClick={() => toggleSide("queue")}
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:bg-hover ${
                      sideMode === "queue"
                        ? "bg-accent/15 text-accent"
                        : "text-muted"
                    }`}
                  >
                    <Queue
                      size={20}
                      weight={sideMode === "queue" ? "fill" : "regular"}
                    />
                  </button>

                  {nowPlayingWidgets.length > 0 && (
                    <button
                      aria-label={t("addons.widgets", { defaultValue: "Виджеты аддонов" })}
                      onClick={toggleAddonWidgets}
                      className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:bg-hover ${
                        activeAddonWidget
                          ? "bg-accent/15 text-accent"
                          : "text-muted"
                      }`}
                    >
                      <PuzzlePiece
                        size={20}
                        weight={activeAddonWidget ? "fill" : "regular"}
                      />
                    </button>
                  )}

                  <button
                    aria-label={repeatLabel}
                    title={repeatLabel}
                    onClick={cycleRepeat}
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:bg-hover ${
                      effectiveRepeat !== "off"
                        ? "bg-accent/15 text-accent"
                        : "text-muted"
                    }`}
                  >
                    {effectiveRepeat === "one" ? (
                      <RepeatOnce size={20} weight="bold" />
                    ) : (
                      <Repeat
                        size={20}
                        weight={effectiveRepeat === "all" ? "bold" : "regular"}
                      />
                    )}
                  </button>
                </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* DESKTOP LAYOUT */
          <div
            className={`relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center px-8 pb-8 pt-2 transition-[gap] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isCleanLyricsFocus ||
              modernUseBottomLeft ||
              !desktopHasSide
                ? "gap-0"
                : "gap-12"
            }`}
          >
            {/* Artwork + Meta + WaveTimeline + Transport */}
            <div
              style={
                cinemaIdle && viewMode === "standard" && !isCleanLyricsFocus
                  ? {
                      transform: `scale(${npFocusCoverScale})`,
                    }
                  : undefined
              }
              className={`flex flex-col items-center transition-[max-width,opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCleanLyricsFocus || modernUseBottomLeft
                  ? "pointer-events-none max-w-0 shrink-0 scale-95 overflow-hidden opacity-0"
                  : !desktopHasSide
                    ? "w-full max-w-[min(25.625rem,46vh)] opacity-100"
                    : "w-full max-w-[min(23.75rem,44vh)] shrink-0 opacity-100"
              }`}
            >
              <div
                className={`w-full ${
                  isLyricsLoading ? "animate-cover-lyrics-loading rounded-2xl" : ""
                }`}
              >
                <NowPlayingCoverArt
                  coverUrl={currentCoverUrl}
                  title={currentTrack.title}
                  effect={npCoverEffect}
                  dissolveStrength={npCoverDissolveStrength}
                  dissolveSpeed={npCoverDissolveSpeed}
                  dissolveAudioReactive={npCoverDissolveAudioReactive}
                  pulseStrength={npCoverPulseStrength}
                  isPlaying={isPlaying}
                  roundedClassName="rounded-2xl"
                  iconSize={84}
                />
              </div>

              <div className="mt-6 w-full text-center">
                {currentAlbumId ? (
                  <button
                    onClick={openAlbum}
                    className="font-display mx-auto block max-w-full text-xl font-bold tracking-tight text-fg transition-colors hover:text-accent hover:underline"
                  >
                    {cinemaIdle &&
                    viewMode === "modern" &&
                    npModernProgressPos === "title_fill" ? (
                      <ModernTitleFill title={currentTrack.title} />
                    ) : (
                      <MarqueeText center>{currentTrack.title}</MarqueeText>
                    )}
                  </button>
                ) : (
                  <h1 className="font-display text-xl font-bold tracking-tight text-fg">
                    {cinemaIdle &&
                    viewMode === "modern" &&
                    npModernProgressPos === "title_fill" ? (
                      <ModernTitleFill title={currentTrack.title} />
                    ) : (
                      <MarqueeText center>{currentTrack.title}</MarqueeText>
                    )}
                  </h1>
                )}
                <MarqueeText center className="mt-1 text-sm text-muted">
                  {(currentTrackRaw?.artists ?? []).length > 0 ? (
                    (currentTrackRaw?.artists ?? []).map((art, i, arr) => (
                      <span key={art.id} className="inline-flex shrink-0 items-center align-middle">
                        <button
                          onClick={() => openArtist(art.id)}
                          className="inline-flex items-center gap-1.5 transition-colors hover:text-fg hover:underline"
                        >
                          {npShowArtistAvatars && (
                            art.coverUrl ? (
                              <img
                                src={art.coverUrl}
                                alt=""
                                className="h-4 w-4 shrink-0 rounded-full object-cover"
                              />
                            ) : (
                              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-fg/12 text-subtle">
                                <User size={10} weight="bold" />
                              </span>
                            )
                          )}
                          <span>{art.name}</span>
                        </button>
                        {i < arr.length - 1 ? <span className="mr-1">,</span> : null}
                      </span>
                    ))
                  ) : (
                    <span>{currentTrack.artist}</span>
                  )}
                </MarqueeText>
              </div>

              <div
                className={`grid w-full transition-[grid-template-rows,opacity,margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  cinemaIdle && viewMode === "modern"
                    ? "pointer-events-none mt-0 grid-rows-[0fr] opacity-0"
                    : "mt-4 grid-rows-[1fr] opacity-100"
                }`}
              >
                <div className="overflow-hidden py-1">
                  <NowPlayingTimeline />
                </div>
              </div>

              {/* Row 1 + Row 2: Smooth CSS Grid collapse on idle focus */}
              <div
                className={`grid w-full transition-[grid-template-rows,opacity,transform,margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  cinemaIdle
                    ? "pointer-events-none mt-0 grid-rows-[0fr] translate-y-2 opacity-0"
                    : "mt-2 grid-rows-[1fr] translate-y-0 opacity-100"
                }`}
              >
                <div className="flex flex-col items-center overflow-hidden px-3 py-2">
                  {/* Row 1: Primary Transport */}
                  <div className="flex items-center justify-center gap-5">
                <button
                  aria-label={disliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya")}
                  title={disliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya_propustit")}
                  onClick={() => void dislikeTrack(currentTrack.id)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    disliked ? "text-danger" : "text-muted hover:text-danger"
                  }`}
                >
                  <HeartBreak size={20} weight={disliked ? "fill" : "regular"} />
                </button>

                <button
                  aria-label={t("player.predydushchiy_trek")}
                  onClick={() => void playPrev()}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-hover hover:text-fg"
                >
                  <SkipBack size={24} weight="fill" />
                </button>

                <button
                  aria-label={isPlaying ? t("player.pauza") : t("player.vosproizvesti")}
                  onClick={togglePlay}
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xl transition-transform hover:scale-105 active:scale-95"
                >
                  {isPlaying ? (
                    <Pause size={26} weight="fill" />
                  ) : (
                    <Play size={26} weight="fill" className="ml-0.5" />
                  )}
                </button>

                <button
                  aria-label={t("player.sleduyushchiy_trek")}
                  onClick={() => void playNext()}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-hover hover:text-fg"
                >
                  <SkipForward size={24} weight="fill" />
                </button>

                <button
                  aria-label={liked ? t("player.ubrat_iz_lyubimykh") : t("player.mne_nravitsya")}
                  onClick={() => void handleLike(false)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    liked ? "text-accent" : "text-muted hover:text-fg"
                  }`}
                >
                  <Heart size={20} weight={liked ? "fill" : "regular"} />
                </button>
              </div>

              {/* Row 2: Secondary Controls Capsule */}
              <div className="mt-3 flex items-center justify-center gap-1 rounded-full bg-surface/55 px-2.5 py-1 backdrop-blur-md ring-1 ring-border/40">
                <button
                  aria-label={t("player.peremeshat")}
                  title={
                    isRemoteControlling
                      ? t("player.peremeshivanie_nedostupno_udalenno")
                      : t("player.peremeshat")
                  }
                  disabled={isRemoteControlling}
                  aria-disabled={isRemoteControlling}
                  onClick={toggleShuffle}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-35 ${
                    !isRemoteControlling && shuffle
                      ? "bg-accent/15 text-accent"
                      : "text-muted hover:text-fg"
                  }`}
                >
                  <Shuffle
                    size={18}
                    weight={!isRemoteControlling && shuffle ? "bold" : "regular"}
                  />
                </button>

                <button
                  aria-label={t("player.tekst_pesni")}
                  title={t("player.tekst_pesni")}
                  onClick={() => toggleSide("lyrics")}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    sideMode === "lyrics"
                      ? "bg-accent/15 text-accent"
                      : "text-muted hover:text-fg"
                  }`}
                >
                  <LyricsIcon
                    size={18}
                    weight={sideMode === "lyrics" ? "fill" : "regular"}
                  />
                </button>

                <button
                  aria-label={t("player.ochered")}
                  title={t("player.ochered")}
                  onClick={() => toggleSide("queue")}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    sideMode === "queue"
                      ? "bg-accent/15 text-accent"
                      : "text-muted hover:text-fg"
                  }`}
                >
                  <Queue
                    size={18}
                    weight={sideMode === "queue" ? "fill" : "regular"}
                  />
                </button>

                {nowPlayingWidgets.length > 0 && (
                  <button
                    aria-label={t("addons.widgets", { defaultValue: "Виджеты аддонов" })}
                    title={t("addons.widgets", { defaultValue: "Виджеты аддонов" })}
                    onClick={toggleAddonWidgets}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                      activeAddonWidget
                        ? "bg-accent/15 text-accent"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    <PuzzlePiece
                      size={18}
                      weight={activeAddonWidget ? "fill" : "regular"}
                    />
                  </button>
                )}

                <button
                  aria-label={repeatLabel}
                  title={repeatLabel}
                  onClick={cycleRepeat}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    effectiveRepeat !== "off"
                      ? "bg-accent/15 text-accent"
                      : "text-muted hover:text-fg"
                  }`}
                >
                  {effectiveRepeat === "one" ? (
                    <RepeatOnce size={18} weight="bold" />
                  ) : (
                    <Repeat
                      size={18}
                      weight={effectiveRepeat === "all" ? "bold" : "regular"}
                    />
                  )}
                </button>

                <VolumeControl variant="inline" />
              </div>
                </div>
              </div>
            </div>

            {activeAddonWidget && sideMode === "none" && (
              <div className="flex h-full max-h-[37.5rem] min-h-0 flex-1 flex-col rounded-2xl bg-surface/65 p-4 backdrop-blur-md">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
                    {nowPlayingWidgets.map((w) => {
                      const key = `${w.addonId}:${w.id}`;
                      const selected = key === `${activeAddonWidget.addonId}:${activeAddonWidget.id}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setActiveAddonWidgetKey(key)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            selected
                              ? "bg-active text-fg"
                              : "text-muted hover:text-fg"
                          }`}
                        >
                          <AddonIcon name={w.icon} size={14} />
                          <span>{w.title}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveAddonWidgetKey(null)}
                    aria-label="Close widget"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-fg"
                  >
                    <X size={15} weight="bold" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-hidden rounded-xl">
                  <AddonIframeView
                    addonId={activeAddonWidget.addonId}
                    file={activeAddonWidget.file}
                    viewId={`np:${activeAddonWidget.id}`}
                    className="h-full w-full"
                    style={
                      activeAddonWidget.height
                        ? { minHeight: `${Math.min(500, Math.max(120, activeAddonWidget.height))}px` }
                        : undefined
                    }
                  />
                </div>
              </div>
            )}

            {sideMode === "queue" && (
              <div className="flex h-full max-h-[37.5rem] min-h-0 flex-1 flex-col rounded-2xl bg-surface/65 p-5 backdrop-blur-md">
                <div className="mb-4 flex items-center gap-2">
                  <button
                    onClick={() => setQueueTab("next")}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      queueTab === "next"
                        ? "bg-active text-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {t("player.dalee")}{upcomingTracks.length})
                  </button>
                  <button
                    onClick={() => setQueueTab("history")}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      queueTab === "history"
                        ? "bg-active text-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {t("player.istoriya")}{playHistory.length})
                  </button>
                </div>

                <div className="flex-1 space-y-0.5 overflow-y-auto pr-1">
                  {(queueTab === "next" ? upcomingTracks : playHistory).map(
                    (t, i) => (
                      <button
                        key={`dq-${t.id}-${i}`}
                        onClick={() =>
                          void playTrack(
                            t,
                            queueTab === "next" ? queue : [t, ...queue],
                            { fromWave: waveActive },
                          )
                        }
                        onContextMenu={(e) => {
                          e.preventDefault();
                          openTrackMenu(
                            t,
                            e.clientX,
                            e.clientY,
                            queueTab === "next" ? queue : playHistory,
                          );
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-hover"
                      >
                        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md bg-surface">
                          {t.coverUrl ? (
                            <img
                              src={t.coverUrl}
                              alt={t.title}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-subtle">
                              <Disc size={16} weight="duotone" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-fg">
                            {t.title}
                          </div>
                          <div className="truncate text-xs text-muted">
                            {t.artist}
                          </div>
                        </div>
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}

            {sideMode === "lyrics" && (
              <div
                className={
                  showLyricsPanel
                    ? isCleanLyricsFocus
                      ? "mx-auto flex h-[84vh] min-h-0 w-full max-w-4xl flex-col px-6 transition-all duration-700"
                      : viewMode === "modern" && modernUseBottomLeft
                        ? `flex h-[82vh] min-h-0 w-full max-w-4xl flex-col px-4 transition-all duration-700 ${
                            cinemaIdle ? "pb-24" : "pb-32"
                          } ${
                            npModernLyricsAlign === "left"
                              ? "mr-auto"
                              : npModernLyricsAlign === "right"
                                ? "ml-auto"
                                : "mx-auto"
                          }`
                        : `flex h-full min-h-0 flex-1 flex-col px-4 transition-[max-height] duration-700 ${
                            cinemaIdle ? "max-h-[84vh]" : "max-h-[37.5rem]"
                          }`
                    : "hidden"
                }
              >
                <LyricsView
                  clean
                  focused={cinemaIdle}
                  fontScale={cinemaIdle ? npFocusLyricsScale : 1}
                  align={
                    isCleanLyricsFocus
                      ? "center"
                      : viewMode === "modern"
                        ? npModernLyricsAlign
                        : "left"
                  }
                  onAvailabilityChange={setLyricsStatus}
                />
              </div>
            )}
          </div>
        )}

        {!isMobile && (
          <>
            <div
              className={`fixed bottom-8 left-8 z-20 flex items-center gap-4 text-left transition-[opacity,transform,width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                cinemaIdle
                  ? "w-[min(47.5rem,calc(100vw-4rem))]"
                  : "w-[min(28rem,calc(50vw-3rem))]"
              } ${
                modernUseBottomLeft
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none translate-y-4 opacity-0"
              }`}
            >
              <div
                className={`h-20 w-20 shrink-0 ${
                  isLyricsLoading ? "animate-cover-lyrics-loading rounded-xl" : ""
                }`}
              >
                <NowPlayingCoverArt
                  coverUrl={currentCoverUrl}
                  title={currentTrack.title}
                  effect={npCoverEffect}
                  dissolveStrength={npCoverDissolveStrength}
                  dissolveSpeed={npCoverDissolveSpeed}
                  dissolveAudioReactive={npCoverDissolveAudioReactive}
                  pulseStrength={npCoverPulseStrength}
                  isPlaying={isPlaying}
                  roundedClassName="rounded-xl"
                  iconSize={32}
                />
              </div>
              <div className="min-w-0 flex-1">
                {currentAlbumId ? (
                  <button
                    onClick={openAlbum}
                    className="font-display block w-full text-left text-lg font-bold tracking-tight text-fg transition-colors hover:text-accent hover:underline"
                  >
                    <MarqueeText>
                      {cinemaIdle && npModernProgressPos === "title_fill" ? (
                        <ModernTitleFill title={currentTrack.title} />
                      ) : (
                        currentTrack.title
                      )}
                    </MarqueeText>
                  </button>
                ) : (
                  <h1 className="font-display text-lg font-bold tracking-tight text-fg">
                    <MarqueeText>
                      {cinemaIdle && npModernProgressPos === "title_fill" ? (
                        <ModernTitleFill title={currentTrack.title} />
                      ) : (
                        currentTrack.title
                      )}
                    </MarqueeText>
                  </h1>
                )}
                <MarqueeText className="mt-1 text-sm text-muted">
                  {(currentTrackRaw?.artists ?? []).length > 0 ? (
                    (currentTrackRaw?.artists ?? []).map((art, i, arr) => (
                      <span key={art.id} className="inline-flex shrink-0 items-center align-middle">
                        <button
                          onClick={() => openArtist(art.id)}
                          className="inline-flex items-center gap-1.5 transition-colors hover:text-fg hover:underline"
                        >
                          {npShowArtistAvatars && (
                            art.coverUrl ? (
                              <img
                                src={art.coverUrl}
                                alt=""
                                className="h-4 w-4 shrink-0 rounded-full object-cover"
                              />
                            ) : (
                              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-fg/12 text-subtle">
                                <User size={10} weight="bold" />
                              </span>
                            )
                          )}
                          <span>{art.name}</span>
                        </button>
                        {i < arr.length - 1 ? <span className="mr-1">,</span> : null}
                      </span>
                    ))
                  ) : (
                    <span>{currentTrack.artist}</span>
                  )}
                </MarqueeText>
              </div>
            </div>

            {/* Compact Modern Controls (bottom-right when not focused) */}
            <div
              className={`fixed bottom-8 right-8 z-20 flex w-[min(24rem,calc(50vw-3rem))] flex-col items-end gap-2.5 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                modernUseBottomLeft && !cinemaIdle
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none translate-y-4 opacity-0"
              }`}
            >
              <NowPlayingTimeline />
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    aria-label={disliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya")}
                    title={disliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya_propustit")}
                    onClick={() => void dislikeTrack(currentTrack.id)}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                      disliked ? "text-danger" : "text-muted hover:text-danger"
                    }`}
                  >
                    <HeartBreak size={18} weight={disliked ? "fill" : "regular"} />
                  </button>
                  <button
                    aria-label={t("player.predydushchiy_trek")}
                    onClick={() => void playPrev()}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-hover hover:text-fg"
                  >
                    <SkipBack size={20} weight="fill" />
                  </button>
                  <button
                    aria-label={isPlaying ? t("player.pauza") : t("player.vosproizvesti")}
                    onClick={togglePlay}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xl transition-transform hover:scale-105 active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause size={20} weight="fill" />
                    ) : (
                      <Play size={20} weight="fill" className="ml-0.5" />
                    )}
                  </button>
                  <button
                    aria-label={t("player.sleduyushchiy_trek")}
                    onClick={() => void playNext()}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-hover hover:text-fg"
                  >
                    <SkipForward size={20} weight="fill" />
                  </button>
                  <button
                    aria-label={liked ? t("player.ubrat_iz_lyubimykh") : t("player.mne_nravitsya")}
                    onClick={() => void handleLike(false)}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                      liked ? "text-accent" : "text-muted hover:text-fg"
                    }`}
                  >
                    <Heart size={18} weight={liked ? "fill" : "regular"} />
                  </button>
                </div>

                <div className="flex items-center gap-0.5 rounded-full bg-surface/55 px-1.5 py-1 backdrop-blur-md ring-1 ring-border/40">
                  <button
                    aria-label={t("player.peremeshat")}
                    title={
                      isRemoteControlling
                        ? t("player.peremeshivanie_nedostupno_udalenno")
                        : t("player.peremeshat")
                    }
                    disabled={isRemoteControlling}
                    aria-disabled={isRemoteControlling}
                    onClick={toggleShuffle}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-35 ${
                      !isRemoteControlling && shuffle
                        ? "bg-accent/15 text-accent"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    <Shuffle
                      size={15}
                      weight={!isRemoteControlling && shuffle ? "bold" : "regular"}
                    />
                  </button>
                  <button
                    aria-label={t("player.tekst_pesni")}
                    title={t("player.tekst_pesni")}
                    onClick={() => toggleSide("lyrics")}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                      sideMode === "lyrics"
                        ? "bg-accent/15 text-accent"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    <LyricsIcon
                      size={15}
                      weight={sideMode === "lyrics" ? "fill" : "regular"}
                    />
                  </button>
                  <button
                    aria-label={t("player.ochered")}
                    title={t("player.ochered")}
                    onClick={() => toggleSide("queue")}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                      sideMode === "queue"
                        ? "bg-accent/15 text-accent"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    <Queue
                      size={15}
                      weight={sideMode === "queue" ? "fill" : "regular"}
                    />
                  </button>
                  {nowPlayingWidgets.length > 0 && (
                    <button
                      aria-label={t("addons.widgets", { defaultValue: "Виджеты аддонов" })}
                      title={t("addons.widgets", { defaultValue: "Виджеты аддонов" })}
                      onClick={toggleAddonWidgets}
                      className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                        activeAddonWidget
                          ? "bg-accent/15 text-accent"
                          : "text-muted hover:text-fg"
                      }`}
                    >
                      <PuzzlePiece
                        size={15}
                        weight={activeAddonWidget ? "fill" : "regular"}
                      />
                    </button>
                  )}
                  <button
                    aria-label={repeatLabel}
                    title={repeatLabel}
                    onClick={cycleRepeat}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                      effectiveRepeat !== "off"
                        ? "bg-accent/15 text-accent"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {effectiveRepeat === "one" ? (
                      <RepeatOnce size={15} weight="bold" />
                    ) : (
                      <Repeat
                        size={15}
                        weight={effectiveRepeat === "all" ? "bold" : "regular"}
                      />
                    )}
                  </button>
                  <VolumeControl variant="inline" />
                </div>
              </div>
            </div>
          </>
        )}

        {cinemaIdle && npFocusExitByButtonOnly && (
          <button
            type="button"
            aria-label={t("player.vykhod_iz_fokusa", { defaultValue: "Выйти из режима фокуса" })}
            title={t("player.vykhod_iz_fokusa", { defaultValue: "Выйти из режима фокуса" })}
            onClick={(e) => {
              e.stopPropagation();
              setIdle(false);
            }}
            style={
              isMobile
                ? { top: "calc(1rem + env(safe-area-inset-top))" }
                : undefined
            }
            className="fixed right-4 top-4 z-40 flex h-10 w-10 items-center justify-center rounded-full bg-surface/65 text-fg opacity-35 backdrop-blur-md ring-1 ring-border/40 transition-opacity hover:bg-surface-2 hover:opacity-100 focus-visible:opacity-100"
          >
            <CornersIn size={19} weight="regular" />
          </button>
        )}

        <div
          className={`transition-opacity duration-500 ${
            cinemaIdle &&
            viewMode === "modern" &&
            (npModernProgressPos === "top" || npModernProgressPos === "bottom")
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          }`}
        >
          {(npModernProgressPos === "top" || npModernProgressPos === "bottom") && (
            <ModernFocusProgressStrip position={npModernProgressPos} />
          )}
        </div>

        {isRemoteControlling && (
          <button
            type="button"
            onClick={() => setDevicesPopoverOpen(true)}
            className="relative z-20 flex h-7 w-full shrink-0 items-center justify-center gap-1.5 bg-accent px-4 text-xs font-semibold text-accent-fg"
          >
            {renderRemoteDeviceIcon(remoteTargetDevice, 14, "fill")}
            <span className="truncate">
              {remoteTargetDevice?.title ?? t("player.drugoe_ustroystvo")}
            </span>
          </button>
        )}
      </div>
    </>
  );
}
