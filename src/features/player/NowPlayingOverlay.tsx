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
  GearSix,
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
import { BottomSheet } from "../../components/BottomSheet";
import { AddonIcon } from "../../addons/icons";
import { audioEngine } from "../../audio/audioEngine";
import { LyricsIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import { AddonTrackBadges } from "../../addons/components/AddonTrackBadges";
import {
  resolveEffectiveVisualColors,
  useAppStore,
  type NowPlayingButtonId,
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
import { VirtualizedQueueList } from "../tracks/VirtualizedQueueList";
import { NowPlayingCoverArt } from "./NowPlayingCoverArt";
import { NowPlayingCustomRenderer } from "./NowPlayingCustomRenderer";
import { NowPlayingLayoutEditor } from "./NowPlayingLayoutEditor";
import type { NpLayoutLayer, ResolvedLayerState } from "./npCustomLayout";
import { NP_BUTTON_LABELS } from "./npCustomLayoutLabels";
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
    nowPlayingOpen,
    carModeOpen,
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
      nowPlayingOpen: s.nowPlayingOpen,
      carModeOpen: s.carModeOpen,
      animationFps: s.animationFps,
    })),
  );
  const effectivePaused = appInBackground || !nowPlayingOpen || carModeOpen;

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
    if (!active || !isPlaying || effectivePaused || durationSec <= 0) {
      const sec =
        isRemote && playbackAnchor
          ? computePlaybackPositionSec(playbackAnchor, monotonicNowMs())
          : positionSec;
      const next =
        durationSec > 0 ? Math.max(0, Math.min(1, sec / durationSec)) : 0;
      lastRatioRef.current = next;
      setRatio(next);
    }
  }, [active, isPlaying, isRemote, effectivePaused, positionSec, playbackAnchor, durationSec]);

  useEffect(() => {
    if (!active || !isPlaying || effectivePaused || durationSec <= 0) {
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
  }, [active, isPlaying, isRemote, effectivePaused, durationSec, animationFps]);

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
  const { positionSec, durationSec, isPlaying, nowPlayingTimelineStyle, nowPlayingOpen, carModeOpen, seekTo } =
    useAppStore(
      useShallow((s) => ({
        positionSec: s.positionSec,
        durationSec: s.currentTrack.durationSec,
        isPlaying: s.isPlaying,
        nowPlayingTimelineStyle: s.nowPlayingTimelineStyle,
        nowPlayingOpen: s.nowPlayingOpen,
        carModeOpen: s.carModeOpen,
        seekTo: s.seekTo,
      })),
    );
  const waveEnabled = nowPlayingTimelineStyle !== "line";

  return (
    <div className="w-full space-y-1">
      <WaveTimeline
        currentSec={positionSec}
        durationSec={durationSec}
        isPlaying={isPlaying}
        waveEnabled={waveEnabled}
        styleMode={nowPlayingTimelineStyle}
        paused={!nowPlayingOpen || carModeOpen}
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
    carModeOpen,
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
    npStandardControlsOnCover,
    npButtonLayout,
    npCustomLayout,
    npLayoutEditorOpen,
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
    openSettingsModal,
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
      carModeOpen: s.carModeOpen,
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
      npStandardControlsOnCover: s.npStandardControlsOnCover,
      npButtonLayout: s.npButtonLayout,
      npCustomLayout: s.npCustomLayout,
      npLayoutEditorOpen: s.npLayoutEditorOpen,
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
      openSettingsModal: s.openSettingsModal,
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
  const windowDragLocked = useAppStore((s) => s.windowDragLocked);

  const isMobile = useIsMobile();
  const [rendered, setRendered] = useState(nowPlayingOpen);
  const [sheetVisible, setSheetVisible] = useState(false);
  const sideMode: SideMode = nowPlayingSideMode;
  const setSideMode = setNowPlayingSideMode;
  const nowPlayingWidgets = useAddonStore((s) => s.nowPlayingWidgets);
  const lyricsTabs = useAddonStore((s) => s.lyricsTabs);
  const [mobileAddonLyricsTab, setMobileAddonLyricsTab] = useState<string | null>(null);
  const [activeAddonWidgetKey, setActiveAddonWidgetKey] = useState<string | null>(null);
  const activeAddonWidget =
    nowPlayingWidgets.find((w) => `${w.addonId}:${w.id}` === activeAddonWidgetKey) ?? null;

  useEffect(() => {
    if (activeAddonWidgetKey && !activeAddonWidget) {
      setActiveAddonWidgetKey(null);
    }
  }, [activeAddonWidgetKey, activeAddonWidget]);

  useEffect(() => {
    if (!mobileAddonLyricsTab) return;
    if (
      !nowPlayingOpen ||
      !isMobile ||
      !lyricsTabs.some((t) => `${t.addonId}:${t.id}` === mobileAddonLyricsTab)
    ) {
      setMobileAddonLyricsTab(null);
    }
  }, [mobileAddonLyricsTab, lyricsTabs, nowPlayingOpen, isMobile]);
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

  // Expose sideMode / mobile addon sheet unwind for Android hardware Back
  useEffect(() => {
    window.__genesisCloseNowPlayingLayer = () => {
      if (nowPlayingOpen && mobileAddonLyricsTab) {
        setMobileAddonLyricsTab(null);
        return true;
      }
      if (nowPlayingOpen && sideMode === "queue") {
        setSideMode("none");
        return true;
      }
      return false;
    };
    return () => {
      delete window.__genesisCloseNowPlayingLayer;
    };
  }, [nowPlayingOpen, mobileAddonLyricsTab, sideMode, setSideMode]);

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
    const canIdle =
      (sideMode === "none" || sideMode === "lyrics") &&
      !activeAddonWidget &&
      !npLayoutEditorOpen;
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
    npLayoutEditorOpen,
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

  const viewMode = isMobile && npFocusMode === "custom" ? "standard" : npFocusMode;
  const isCustomDesktopMode = !isMobile && (viewMode === "custom" || npLayoutEditorOpen);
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
  const controlsOnCoverActive =
    viewMode === "standard" && npStandardControlsOnCover;
  const modernUseBottomLeft =
    viewMode === "modern" &&
    (modernLyricsActive || npModernNoLyricsPosition === "bottom_left") &&
    sideMode !== "queue" &&
    !activeAddonWidget;
  const mobileModernBottomCard = isMobile && modernUseBottomLeft;
  const mobileFullscreenLyrics =
    isMobile && cinemaIdle && hasFoundLyrics;

  const renderNpButton = (
    id: NowPlayingButtonId,
    zone: "top" | "primary" | "capsule" | "cover",
  ) => {
    const isTop = zone === "top";
    const isPrimary = zone === "primary";
    const isCover = zone === "cover";
    const isCapsule = zone === "capsule";

    if (id === "translate" || id === "quote") {
      if (!(sideMode === "lyrics" && lyricsStatus === "found")) return null;
    }
    if (id === "addons" && nowPlayingWidgets.length === 0) return null;
    if (id === "volume" && isMobile) return null;
    if (id === "menu" && !currentTrackRaw) return null;

    const btnSizeClass = isTop
      ? isMobile
        ? "h-11 w-11"
        : "h-9 w-9 bg-surface/55 backdrop-blur-md hover:bg-surface-2"
      : isCover
        ? isMobile
          ? "h-10 w-10"
          : "h-9 w-9"
        : isPrimary
          ? isMobile
            ? "h-12 w-12"
            : "h-10 w-10"
          : isMobile
            ? "h-11 w-11"
            : "h-9 w-9";

    const playSizeClass = isCover
      ? isMobile
        ? "h-12 w-12"
        : "h-11 w-11"
      : isPrimary
        ? isMobile
          ? "h-16 w-16"
          : "h-14 w-14"
        : isTop
          ? isMobile
            ? "h-11 w-11"
            : "h-9 w-9"
          : isMobile
            ? "h-11 w-11"
            : "h-9 w-9";

    const iconSize = isTop
      ? isMobile
        ? 21
        : 17
      : isCover
        ? 20
        : isPrimary
          ? isMobile
            ? 24
            : 20
          : isMobile
            ? 20
            : 18;

    const skipIconSize = isCover
      ? 21
      : isPrimary
        ? isMobile
          ? 28
          : 24
        : iconSize;

    const playIconSize = isCover
      ? 22
      : isPrimary
        ? isMobile
          ? 30
          : 26
        : iconSize;

    const inactiveTextClass = isCover
      ? "text-fg/90 hover:bg-fg/15"
      : isTop
        ? isMobile
          ? "text-fg/85 active:bg-hover"
          : "text-muted hover:text-fg"
        : isCapsule
          ? "text-muted hover:bg-hover hover:text-fg active:bg-hover"
          : "text-muted hover:bg-hover hover:text-fg active:bg-hover";

    const activeAccentClass = isCapsule
      ? "bg-accent/15 text-accent"
      : isTop && !isMobile
        ? "bg-accent/25 text-accent hover:bg-accent/35"
        : "text-accent";

    switch (id) {
      case "dislike":
        return (
          <button
            key={id}
            type="button"
            aria-label={disliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya")}
            title={disliked ? t("player.ubrat_dizlayk") : t("player.ne_nravitsya_propustit")}
            onClick={() => void dislikeTrack(currentTrack.id)}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              disliked ? "text-danger" : `${inactiveTextClass} hover:text-danger`
            }`}
          >
            <HeartBreak size={iconSize} weight={disliked ? "fill" : "regular"} />
          </button>
        );
      case "prev":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.predydushchiy_trek")}
            onClick={() => void playPrev()}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              isCover ? "text-fg hover:bg-fg/15" : "text-fg/85 hover:bg-hover hover:text-fg active:bg-hover"
            }`}
          >
            <SkipBack size={skipIconSize} weight="fill" />
          </button>
        );
      case "play":
        return (
          <button
            key={id}
            type="button"
            aria-label={isPlaying ? t("player.pauza") : t("player.vosproizvesti")}
            onClick={togglePlay}
            className={`flex ${playSizeClass} shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xl transition-transform hover:scale-105 active:scale-95`}
          >
            {isPlaying ? (
              <Pause size={playIconSize} weight="fill" />
            ) : (
              <Play size={playIconSize} weight="fill" className="ml-0.5" />
            )}
          </button>
        );
      case "next":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.sleduyushchiy_trek")}
            onClick={() => void playNext()}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              isCover ? "text-fg hover:bg-fg/15" : "text-fg/85 hover:bg-hover hover:text-fg active:bg-hover"
            }`}
          >
            <SkipForward size={skipIconSize} weight="fill" />
          </button>
        );
      case "like":
        return (
          <button
            key={id}
            type="button"
            aria-label={liked ? t("player.ubrat_iz_lyubimykh") : t("player.mne_nravitsya")}
            onClick={() => void handleLike(false)}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              liked ? "text-accent" : inactiveTextClass
            }`}
          >
            <Heart size={iconSize} weight={liked ? "fill" : "regular"} />
          </button>
        );
      case "shuffle":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.peremeshat")}
            title={
              isRemoteControlling
                ? t("player.peremeshivanie_nedostupno_udalenno")
                : t("player.peremeshat")
            }
            disabled={isRemoteControlling}
            aria-disabled={isRemoteControlling}
            onClick={toggleShuffle}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
              !isRemoteControlling && shuffle ? activeAccentClass : inactiveTextClass
            }`}
          >
            <Shuffle
              size={iconSize}
              weight={!isRemoteControlling && shuffle ? "bold" : "regular"}
            />
          </button>
        );
      case "lyrics":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.tekst_pesni")}
            title={t("player.tekst_pesni")}
            onClick={() => toggleSide("lyrics")}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              sideMode === "lyrics" ? activeAccentClass : inactiveTextClass
            }`}
          >
            <LyricsIcon
              size={iconSize}
              weight={sideMode === "lyrics" ? "fill" : "regular"}
            />
          </button>
        );
      case "queue":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.ochered")}
            title={t("player.ochered")}
            onClick={() => toggleSide("queue")}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              sideMode === "queue" ? activeAccentClass : inactiveTextClass
            }`}
          >
            <Queue
              size={iconSize}
              weight={sideMode === "queue" ? "fill" : "regular"}
            />
          </button>
        );
      case "addons":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("addons.widgets", { defaultValue: "Виджеты аддонов" })}
            title={t("addons.widgets", { defaultValue: "Виджеты аддонов" })}
            onClick={toggleAddonWidgets}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              activeAddonWidget ? activeAccentClass : inactiveTextClass
            }`}
          >
            <PuzzlePiece
              size={iconSize}
              weight={activeAddonWidget ? "fill" : "regular"}
            />
          </button>
        );
      case "repeat":
        return (
          <button
            key={id}
            type="button"
            aria-label={repeatLabel}
            title={repeatLabel}
            onClick={cycleRepeat}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              effectiveRepeat !== "off" ? activeAccentClass : inactiveTextClass
            }`}
          >
            {effectiveRepeat === "one" ? (
              <RepeatOnce size={iconSize} weight="bold" />
            ) : (
              <Repeat
                size={iconSize}
                weight={effectiveRepeat === "all" ? "bold" : "regular"}
              />
            )}
          </button>
        );
      case "volume":
        return <VolumeControl key={id} variant="inline" />;
      case "devices":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.ustroystva_ynison")}
            title={t("player.ustroystva_ynison")}
            onClick={() => setDevicesPopoverOpen(true)}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              isRemoteControlling ? activeAccentClass : inactiveTextClass
            }`}
          >
            {isRemoteControlling ? (
              renderRemoteDeviceIcon(remoteTargetDevice, iconSize, "fill")
            ) : (
              <SpeakerHigh size={iconSize} weight="regular" />
            )}
          </button>
        );
      case "translate":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("lyrics.perevod", { defaultValue: "Перевод" })}
            title={t("lyrics.perevod", { defaultValue: "Перевод" })}
            onClick={() => setLyricsTranslateEnabled(!lyricsTranslateEnabled)}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${
              lyricsTranslateEnabled ? activeAccentClass : inactiveTextClass
            }`}
          >
            <Translate
              size={iconSize}
              weight={lyricsTranslateEnabled ? "fill" : "regular"}
            />
          </button>
        );
      case "quote":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("lyrics.tsitata", { defaultValue: "Цитата" })}
            title={t("lyrics.tsitata", { defaultValue: "Цитата" })}
            onClick={() => setLyricsQuoteModalOpen(true)}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${inactiveTextClass}`}
          >
            <Quotes size={iconSize} weight="regular" />
          </button>
        );
      case "focus":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.vkhod_v_fokus", { defaultValue: "Режим фокуса" })}
            title={t("player.vkhod_v_fokus", { defaultValue: "Режим фокуса" })}
            onClick={() => setIdle(true)}
            disabled={sideMode === "queue" || Boolean(activeAddonWidget)}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-30 ${inactiveTextClass}`}
          >
            <CornersOut size={iconSize} weight="regular" />
          </button>
        );
      case "menu":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("player.deystviya_s_trekom")}
            title={t("player.deystviya_s_trekom")}
            onClick={(e) =>
              currentTrackRaw &&
              openTrackMenu(currentTrackRaw, e.clientX, e.clientY, undefined, undefined, "now_playing")
            }
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${inactiveTextClass}`}
          >
            <DotsThree size={isMobile ? 24 : 20} weight="bold" />
          </button>
        );
      case "settings":
        return (
          <button
            key={id}
            type="button"
            aria-label={t("settings.nastroit_seychas_igraet", {
              defaultValue: "Настроить «Сейчас играет»",
            })}
            title={t("settings.nastroit_seychas_igraet", {
              defaultValue: "Настроить «Сейчас играет»",
            })}
            onClick={() => openSettingsModal("now_playing")}
            className={`flex ${btnSizeClass} shrink-0 items-center justify-center rounded-full transition-colors ${inactiveTextClass}`}
          >
            <GearSix size={iconSize} weight="regular" />
          </button>
        );
      default:
        return null;
    }
  };

  const renderCoverControlsOverlay = () => {
    if (!controlsOnCoverActive || npButtonLayout.primary.length === 0) return null;
    return (
      <div
        onTouchStart={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end rounded-b-[inherit] bg-gradient-to-t from-bg/80 via-bg/35 to-transparent px-2.5 pb-2.5 pt-10 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          cinemaIdle
            ? "pointer-events-none translate-y-2 opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        <div className="mx-auto flex w-fit max-w-full items-center justify-center gap-1 rounded-full bg-bg/55 px-2 py-1.5 backdrop-blur-md ring-1 ring-border/40 transition-colors hover:bg-bg/70 sm:gap-2 sm:px-3">
          {npButtonLayout.primary.map((id) => renderNpButton(id, "cover"))}
        </div>
      </div>
    );
  };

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

  const renderArtistList = (align: "left" | "center" | "right") => (
    <MarqueeText
      center={align === "center"}
      className={`w-full text-sm text-muted ${
        align === "right" ? "text-right" : align === "left" ? "text-left" : ""
      }`}
    >
      {(currentTrackRaw?.artists ?? []).length > 0 ? (
        (currentTrackRaw?.artists ?? []).map((art, i, arr) => (
          <span key={art.id} className="inline-flex shrink-0 items-center align-middle">
            <button
              onClick={() => openArtist(art.id)}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-fg hover:underline"
            >
              {npShowArtistAvatars &&
                (art.coverUrl ? (
                  <img
                    src={art.coverUrl}
                    alt=""
                    className="h-4 w-4 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-fg/12 text-subtle">
                    <User size={10} weight="bold" />
                  </span>
                ))}
              <span>{art.name}</span>
            </button>
            {i < arr.length - 1 ? <span className="mr-1">,</span> : null}
          </span>
        ))
      ) : (
        <span>{currentTrack.artist}</span>
      )}
    </MarqueeText>
  );

  const renderTitleBlock = (align: "left" | "center" | "right") => {
    const alignText =
      align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center";
    const justifyCls =
      align === "left"
        ? "justify-start"
        : align === "right"
          ? "justify-end"
          : "justify-center";
    if (currentAlbumId) {
      return (
        <div className={`flex w-full max-w-full items-center gap-2 ${justifyCls}`}>
          <button
            onClick={openAlbum}
            className={`font-display block min-w-0 max-w-full text-xl font-bold tracking-tight text-fg transition-colors hover:text-accent hover:underline ${alignText}`}
          >
            <MarqueeText center={align === "center"}>{currentTrack.title}</MarqueeText>
          </button>
          <AddonTrackBadges trackId={currentTrack.id} compact />
        </div>
      );
    }
    return (
      <div className={`flex w-full items-center gap-2 ${justifyCls}`}>
        <h1 className={`font-display min-w-0 text-xl font-bold tracking-tight text-fg ${alignText}`}>
          <MarqueeText center={align === "center"}>{currentTrack.title}</MarqueeText>
        </h1>
        <AddonTrackBadges trackId={currentTrack.id} compact />
      </div>
    );
  };

  const renderCustomSlot = (layer: NpLayoutLayer, state: ResolvedLayerState) => {
    const align = layer.style.align;
    const justifyCls =
      align === "left"
        ? "justify-start"
        : align === "right"
          ? "justify-end"
          : "justify-center";

    switch (layer.kind) {
      case "cover":
        return (
          <div
            className={`h-full w-full ${
              isLyricsLoading ? "animate-cover-lyrics-loading" : ""
            }`}
            style={{ borderRadius: `${layer.style.borderRadius}px` }}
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
              roundedClassName="rounded-[inherit]"
              iconSize={Math.max(28, Math.min(96, Math.round(Math.min(state.rect.width, state.rect.height) * 0.28)))}
            />
          </div>
        );

      case "title":
        return (
          <div className="flex h-full w-full items-center overflow-hidden">
            {renderTitleBlock(align)}
          </div>
        );

      case "artist":
        return (
          <div className="flex h-full w-full items-center overflow-hidden">
            {renderArtistList(align)}
          </div>
        );

      case "meta":
        return (
          <div className="flex h-full w-full flex-col justify-center overflow-hidden">
            {renderTitleBlock(align)}
            <div className="mt-1 w-full">{renderArtistList(align)}</div>
          </div>
        );

      case "timeline":
        return (
          <div className="flex h-full w-full items-center">
            <NowPlayingTimeline />
          </div>
        );

      case "primary_controls":
        return (
          <div className={`flex h-full w-full items-center gap-4 ${justifyCls}`}>
            {npButtonLayout.primary.map((id) => renderNpButton(id, "primary"))}
          </div>
        );

      case "capsule_controls":
        return (
          <div className={`flex h-full w-full flex-wrap items-center gap-1 ${justifyCls}`}>
            {npButtonLayout.capsule.map((id) => renderNpButton(id, "capsule"))}
          </div>
        );

      case "top_actions":
        return (
          <div className={`flex h-full w-full items-center gap-2 ${justifyCls}`}>
            {npButtonLayout.top.map((id) => renderNpButton(id, "top"))}
          </div>
        );

      case "collapse_btn":
        return (
          <button
            type="button"
            aria-label={t("player.svernut_ekran_seychas_igraet")}
            onClick={() => setNowPlayingOpen(false)}
            className="flex h-full w-full items-center justify-center gap-1.5 rounded-[inherit] px-3 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <CaretDown size={15} weight="bold" />
            <span className="truncate">{t("player.svernut")}</span>
          </button>
        );

      case "source_badge":
        return sourceBadge ? (
          <button
            type="button"
            onClick={sourceBadge.onClick}
            title={sourceBadge.label}
            className={`flex h-full w-full items-center gap-2 rounded-[inherit] px-3 text-xs font-semibold text-muted transition-colors hover:bg-surface/55 hover:text-fg ${justifyCls}`}
          >
            <sourceBadge.Icon
              size={16}
              weight={sourceBadge.isWave ? "duotone" : "fill"}
              className="shrink-0 text-accent"
            />
            <span className="truncate">{sourceBadge.label}</span>
          </button>
        ) : npLayoutEditorOpen ? (
          <div className={`flex h-full w-full items-center gap-2 px-3 text-xs font-semibold text-muted/70 ${justifyCls}`}>
            <Disc size={15} weight="duotone" className="shrink-0 text-accent/70" />
            <span className="truncate">Источник воспроизведения</span>
          </div>
        ) : null;

      case "lyrics_panel":
        return (
          <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
            {npLayoutEditorOpen && !hasFoundLyrics ? (
              <div className="flex h-full w-full flex-col justify-center gap-3 px-4 py-3 text-fg/80">
                <div className="text-lg font-bold text-fg/40">Предпросмотр текста песни</div>
                <div className="text-2xl font-extrabold text-fg">Активная строка текста</div>
                <div className="text-lg font-bold text-fg/40">Следующая строка куплета…</div>
              </div>
            ) : (
              <LyricsView
                clean
                focused={cinemaIdle}
                fontScale={cinemaIdle ? npFocusLyricsScale : 1}
                align={align}
                paused={!nowPlayingOpen || carModeOpen}
                onAvailabilityChange={setLyricsStatus}
              />
            )}
          </div>
        );

      case "queue_panel":
        return (
          <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
            <div className="mb-3 flex shrink-0 items-center gap-2">
              <button
                onClick={() => setQueueTab("next")}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                  queueTab === "next"
                    ? "bg-active text-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                {t("player.dalee")}{upcomingTracks.length})
              </button>
              <button
                onClick={() => setQueueTab("history")}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                  queueTab === "history"
                    ? "bg-active text-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                {t("player.istoriya")}{playHistory.length})
              </button>
            </div>
            <VirtualizedQueueList
              key={`cq-${queueTab}`}
              tracks={queueTab === "next" ? upcomingTracks : playHistory}
              keyPrefix="cq"
              className="pr-1"
              onTrackClick={(tr) =>
                void playTrack(
                  tr,
                  queueTab === "next" ? queue : [tr, ...queue],
                  { fromWave: waveActive },
                )
              }
              onTrackContextMenu={(tr, x, y) =>
                openTrackMenu(
                  tr,
                  x,
                  y,
                  queueTab === "next" ? queue : playHistory,
                )
              }
            />
          </div>
        );

      case "button": {
        const btnId = layer.buttonId;
        if (!btnId) return null;
        const zone =
          btnId === "play" || btnId === "prev" || btnId === "next"
            ? "primary"
            : "capsule";
        const renderedBtn = renderNpButton(btnId, zone);
        if (renderedBtn) {
          return (
            <div className="flex h-full w-full items-center justify-center">
              {renderedBtn}
            </div>
          );
        }
        if (npLayoutEditorOpen) {
          return (
            <div className="flex h-full w-full items-center justify-center rounded-full bg-surface/65 px-2 text-[10px] font-semibold text-muted ring-1 ring-border/40">
              <span className="truncate">{NP_BUTTON_LABELS[btnId]}</span>
            </div>
          );
        }
        return null;
      }

      default:
        return null;
    }
  };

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
        {!(isCustomDesktopMode && npLayoutEditorOpen) && (
          <AudioBackdrop3D
            isPlaying={isPlaying}
            coverRgb={effectiveCoverRgb}
            secondaryRgb={effectiveSecondaryRgb}
            coverUrl={currentCoverUrl}
            style={backdropStyle}
            intensity={0.55}
            paused={(!isMobile && !nowPlayingOpen) || carModeOpen}
          />
        )}

        {/* CUSTOM DESKTOP MODE / LIVE LAYOUT EDITOR */}
        {isCustomDesktopMode ? (
          <div className="relative z-10 min-h-0 flex-1">
            {npLayoutEditorOpen ? (
              <NowPlayingLayoutEditor
                renderSlot={renderCustomSlot}
                backdropNode={
                  <AudioBackdrop3D
                    isPlaying={isPlaying}
                    coverRgb={effectiveCoverRgb}
                    secondaryRgb={effectiveSecondaryRgb}
                    coverUrl={currentCoverUrl}
                    style={backdropStyle}
                    intensity={0.55}
                    paused={!nowPlayingOpen || carModeOpen}
                  />
                }
              />
            ) : (
              <>
                {(() => {
                  const customHasVisibleLyricsLayer = npCustomLayout.layers.some(
                    (l) => l.kind === "lyrics_panel" && l.visible,
                  );
                  return (
                    <>
                      <NowPlayingCustomRenderer
                        layout={npCustomLayout}
                        ctx={{
                          hasLyrics: sideMode === "lyrics" && lyricsStatus !== "empty",
                          hasQueue: sideMode === "queue",
                          inFocus: cinemaIdle,
                        }}
                        renderSlot={renderCustomSlot}
                      />

                      {/* Hidden lyrics probe only when lyrics_panel layer is hidden/removed */}
                      {sideMode === "lyrics" && !customHasVisibleLyricsLayer && (
                        <div className="hidden" aria-hidden="true">
                          <LyricsView
                            clean
                            focused={false}
                            fontScale={1}
                            align="left"
                            paused
                            onAvailabilityChange={setLyricsStatus}
                          />
                        </div>
                      )}
                    </>
                  );
                })()}

                {activeAddonWidget && (
                  <div className="fixed bottom-6 right-6 top-20 z-30 flex w-[420px] max-w-[90vw] flex-col rounded-2xl bg-surface/85 p-4 shadow-2xl backdrop-blur-xl ring-1 ring-border/50">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
                        {nowPlayingWidgets.map((w) => {
                          const key = `${w.addonId}:${w.id}`;
                          const selected =
                            key === `${activeAddonWidget.addonId}:${activeAddonWidget.id}`;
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
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
        <>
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
                {npButtonLayout.top.map((id) => renderNpButton(id, "top"))}
              </div>
            </div>
          </header>
          </div>
        ) : (
          <header
            {...(windowDragLocked ? {} : { "data-tauri-drag-region": "" })}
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
              {...(windowDragLocked ? {} : { "data-tauri-drag-region": "" })}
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
              {npButtonLayout.top.map((id) => renderNpButton(id, "top"))}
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
                    {isMobile && lyricsTabs.length > 0 && (
                      <div className="flex shrink-0 items-center gap-1">
                        {lyricsTabs.map((tab) => {
                          const key = `${tab.addonId}:${tab.id}`;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setMobileAddonLyricsTab(key)}
                              className="inline-flex items-center gap-1 rounded-full bg-surface/85 px-2.5 py-1 text-[11px] font-semibold text-muted ring-1 ring-border/50 transition-colors hover:bg-surface-2 hover:text-fg"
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
                  paused={!nowPlayingOpen || carModeOpen || !showLyricsPanel}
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
                <VirtualizedQueueList
                  key={`mq-${queueTab}`}
                  tracks={queueTab === "next" ? upcomingTracks : playHistory}
                  variant="mobile"
                  keyPrefix="mq"
                  onTrackClick={(t) =>
                    void playTrack(
                      t,
                      queueTab === "next" ? queue : [t, ...queue],
                      { fromWave: waveActive },
                    )
                  }
                />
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
                      {renderCoverControlsOverlay()}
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
                {!controlsOnCoverActive && npButtonLayout.primary.length > 0 && (
                  <div className="flex items-center justify-between px-1">
                    {npButtonLayout.primary.map((id) => renderNpButton(id, "primary"))}
                  </div>
                )}

                {/* Bottom Icon Capsule */}
                {(npButtonLayout.capsule.length > 0 || lyricsTabs.length > 0) && (
                  <div className="mx-auto flex w-fit flex-wrap items-center justify-center gap-1 rounded-full bg-surface/55 px-2.5 py-1 backdrop-blur-md ring-1 ring-border/40">
                    {npButtonLayout.capsule.map((id) => renderNpButton(id, "capsule"))}
                    {lyricsTabs.map((tab) => {
                      const key = `${tab.addonId}:${tab.id}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-label={tab.label}
                          title={tab.label}
                          onClick={() => setMobileAddonLyricsTab(key)}
                          className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
                        >
                          {tab.icon && (
                            <AddonIcon addonId={tab.addonId} name={tab.icon} size={17} />
                          )}
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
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
                >
                  {renderCoverControlsOverlay()}
                </NowPlayingCoverArt>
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
                  {!controlsOnCoverActive && npButtonLayout.primary.length > 0 && (
                    <div className="flex items-center justify-center gap-5">
                      {npButtonLayout.primary.map((id) => renderNpButton(id, "primary"))}
                    </div>
                  )}

                  {/* Row 2: Secondary Controls Capsule */}
                  {npButtonLayout.capsule.length > 0 && (
                    <div className={`${!controlsOnCoverActive && npButtonLayout.primary.length > 0 ? "mt-3" : "mt-1"} flex flex-wrap items-center justify-center gap-1 rounded-full bg-surface/55 px-2.5 py-1 backdrop-blur-md ring-1 ring-border/40`}>
                      {npButtonLayout.capsule.map((id) => renderNpButton(id, "capsule"))}
                    </div>
                  )}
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

                <VirtualizedQueueList
                  key={`dq-${queueTab}`}
                  tracks={queueTab === "next" ? upcomingTracks : playHistory}
                  keyPrefix="dq"
                  className="pr-1"
                  onTrackClick={(t) =>
                    void playTrack(
                      t,
                      queueTab === "next" ? queue : [t, ...queue],
                      { fromWave: waveActive },
                    )
                  }
                  onTrackContextMenu={(t, x, y) =>
                    openTrackMenu(
                      t,
                      x,
                      y,
                      queueTab === "next" ? queue : playHistory,
                    )
                  }
                />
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
                            cinemaIdle ? "pb-24" : "pb-44"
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
                  paused={!nowPlayingOpen || carModeOpen || !showLyricsPanel}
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
            {/* Modern Bottom Dock: full-width timeline on top + 3-col row (left meta, centered 2-row controls, right spacer) */}
            <div
              className={`fixed inset-x-0 bottom-0 z-20 px-8 pb-7 pt-3 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                modernUseBottomLeft
                  ? "translate-y-0 opacity-100"
                  : "pointer-events-none translate-y-4 opacity-0"
              }`}
            >
              {/* Full-width timeline (collapses smoothly in focus mode) */}
              <div
                className={`grid w-full transition-[grid-template-rows,opacity,margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  cinemaIdle
                    ? "pointer-events-none mb-0 grid-rows-[0fr] opacity-0"
                    : "mb-4 grid-rows-[1fr] opacity-100"
                }`}
              >
                <div className="overflow-hidden py-0.5">
                  <NowPlayingTimeline />
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-6">
                {/* Left: Cover + Track Meta */}
                <div
                  className={`flex min-w-0 items-center gap-4 text-left transition-[width,max-width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    cinemaIdle
                      ? "w-[min(47.5rem,calc(100vw-4rem))]"
                      : "w-full max-w-[26rem]"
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

                {/* Center: 2-row controls (collapses smoothly in focus mode) */}
                <div
                  className={`flex flex-col items-center justify-center transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    cinemaIdle
                      ? "pointer-events-none translate-y-4 opacity-0"
                      : "translate-y-0 opacity-100"
                  }`}
                >
                  {npButtonLayout.primary.length > 0 && (
                    <div className="flex items-center justify-center gap-4">
                      {npButtonLayout.primary.map((id) => renderNpButton(id, "primary"))}
                    </div>
                  )}
                  {npButtonLayout.capsule.length > 0 && (
                    <div className={`${npButtonLayout.primary.length > 0 ? "mt-2" : ""} flex items-center justify-center gap-1 rounded-full bg-surface/55 px-2.5 py-1 backdrop-blur-md ring-1 ring-border/40`}>
                      {npButtonLayout.capsule.map((id) => renderNpButton(id, "capsule"))}
                    </div>
                  )}
                </div>

                {/* Right: Balancing empty spacer */}
                <div aria-hidden="true" />
              </div>
            </div>
          </>
        )}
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
      {isMobile &&
        mobileAddonLyricsTab &&
        (() => {
          const tab = lyricsTabs.find(
            (t) => `${t.addonId}:${t.id}` === mobileAddonLyricsTab,
          );
          if (!tab) return null;
          return (
            <BottomSheet
              open={true}
              onClose={() => setMobileAddonLyricsTab(null)}
              ariaLabel={`${tab.label} · ${currentTrack.title}`}
            >
              <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-1">
                <div className="flex min-w-0 items-center gap-2">
                  {tab.icon && (
                    <AddonIcon addonId={tab.addonId} name={tab.icon} size={15} />
                  )}
                  <h3 className="truncate text-sm font-bold text-fg">
                    {tab.label} · {currentTrack.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileAddonLyricsTab(null)}
                  aria-label={t("common.zakryt", { defaultValue: "Закрыть" })}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-hover hover:text-fg"
                >
                  <X size={16} weight="bold" />
                </button>
              </div>
              <div className="h-[min(72dvh,calc(85dvh-5rem))] w-full overflow-hidden">
                <AddonIframeView
                  addonId={tab.addonId}
                  file={tab.file}
                  viewId={`mobileLyricsTab:${tab.id}`}
                  style={{ width: "100%", height: "100%" }}
                />
              </div>
            </BottomSheet>
          );
        })()}
    </>
  );
}
