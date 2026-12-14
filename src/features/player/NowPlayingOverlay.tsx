import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  CaretDown,
  Disc,
  DotsThree,
  Heart,
  HeartBreak,
  Pause,
  Play,
  Queue,
  Repeat,
  RepeatOnce,
  Shuffle,
  SkipBack,
  SkipForward,
  SpeakerHigh,
} from "@phosphor-icons/react";
import { tauriApi } from "../../api/tauriApi";
import { LyricsIcon, WaveIcon } from "../../components/GenesisIcons";
import { MarqueeText } from "../../components/MarqueeText";
import {
  resolveEffectiveVisualColors,
  useAppStore,
} from "../../store/appStore";
import {
  claimGesture,
  isGestureBlockedFor,
  isInteractiveSliderTarget,
  releaseGestureDeferred,
} from "../../utils/gestureLock";
import { createThresholdHaptic, triggerHaptic } from "../../utils/haptics";
import { useIsMobile } from "../../utils/isMobile";
import { LyricsView, type LyricsAvailability } from "../lyrics/LyricsView";
import { AudioBackdrop3D } from "../three/AudioBackdrop3D";
import { VolumeControl } from "./VolumeControl";
import { WaveTimeline } from "./WaveTimeline";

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
        onSeek={seekTo}
      />
      <div className="flex justify-between px-1 font-mono text-xs tabular-nums text-muted">
        <span>{formatTime(positionSec)}</span>
        <span>{formatTime(durationSec)}</span>
      </div>
    </div>
  );
}

export function NowPlayingOverlay() {
  const {
    nowPlayingOpen,
    nowPlayingSideMode,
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
    setDevicesPopoverOpen,
    setNowPlayingOpen,
    setNowPlayingSideMode,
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
  } = useAppStore(
    useShallow((s) => ({
      nowPlayingOpen: s.nowPlayingOpen,
      nowPlayingSideMode: s.nowPlayingSideMode,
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
      setDevicesPopoverOpen: s.setDevicesPopoverOpen,
      setNowPlayingOpen: s.setNowPlayingOpen,
      setNowPlayingSideMode: s.setNowPlayingSideMode,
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
    })),
  );

  const isMobile = useIsMobile();
  const [rendered, setRendered] = useState(nowPlayingOpen);
  const [sheetVisible, setSheetVisible] = useState(false);
  const sideMode: SideMode = nowPlayingSideMode;
  const setSideMode = setNowPlayingSideMode;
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
  const effectiveRepeat = waveActive && repeat === "all" ? "off" : repeat;
  const repeatLabel =
    effectiveRepeat === "one"
      ? "Повтор текущего трека"
      : effectiveRepeat === "all"
        ? "Повтор списка"
        : waveActive
          ? "Повтор: выкл (в потоке только повтор трека)"
          : "Повтор: выкл";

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
          sheetRef.current.style.borderTopLeftRadius = "";
          sheetRef.current.style.borderTopRightRadius = "";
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
            "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 280ms ease";
          sheetRef.current.style.transform = "translate3d(0, 100%, 0)";
        }
        if (scrimRef.current) {
          scrimRef.current.style.transition = "opacity 260ms ease";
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

  // 10-second idle cinema mode (works for BOTH cover-only AND lyrics)
  useEffect(() => {
    if (!nowPlayingOpen) {
      setIdle(false);
      return;
    }

    const canIdle = sideMode === "none" || sideMode === "lyrics";

    const scheduleIdle = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      if (!canIdle) {
        setIdle(false);
        return;
      }
      idleTimerRef.current = window.setTimeout(() => {
        setIdle(true);
      }, 10_000);
    };

    const wake = () => {
      setIdle(false);
      scheduleIdle();
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNowPlayingOpen(false);
        return;
      }
      if (document.hasFocus()) wake();
    };

    const onPointerDown = () => {
      if (isMobile || document.hasFocus()) wake();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (isMobile || !document.hasFocus()) return;
      if (!idle) {
        scheduleIdle();
        return;
      }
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

    scheduleIdle();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, [nowPlayingOpen, sideMode, idle, isMobile, setNowPlayingOpen]);

  if (!rendered) return null;

  const liked = likedIds.has(currentTrack.id);
  const disliked = dislikedIds.has(currentTrack.id);
  const upcomingTracks =
    queueIndex >= 0 ? queue.slice(queueIndex + 1) : queue;
  const nextPreviewTrack = upcomingTracks[0] ?? null;
  const prevPreviewTrack =
    queueIndex > 0 ? queue[queueIndex - 1] : playHistory[0] ?? null;

  const showLyricsPanel = sideMode === "lyrics" && lyricsStatus !== "empty";
  const effectiveSideMode: SideMode =
    sideMode === "lyrics" && lyricsStatus === "empty" ? "none" : sideMode;
  const cinemaIdle = idle && (effectiveSideMode === "none" || showLyricsPanel);
  const mobileFullscreenLyrics =
    isMobile && showLyricsPanel && cinemaIdle;

  function toggleSide(target: Exclude<SideMode, "none">) {
    setSideMode(sideMode === target ? "none" : target);
  }

  async function handleLike(forceTrue = false) {
    const next = forceTrue ? true : !liked;
    if (forceTrue && liked) {
      setHeartBurst(true);
      window.setTimeout(() => setHeartBurst(false), 650);
      return;
    }
    markTrackLiked(currentTrack.id, next);
    if (next) {
      setHeartBurst(true);
      window.setTimeout(() => setHeartBurst(false), 650);
    }
    try {
      await tauriApi.toggleTrackLike(currentTrack.id, next);
    } catch {
      markTrackLiked(currentTrack.id, !next);
    }
  }

  function applySheetDragDom(dy: number, animating: boolean) {
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (!sheet) return;
    if (animating) {
      sheet.style.transition =
        "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 280ms ease";
    } else {
      sheet.style.transition = "none";
    }

    if (dy <= 0) {
      sheet.style.transform = "";
      sheet.style.borderTopLeftRadius = "";
      sheet.style.borderTopRightRadius = "";
      if (scrim) {
        scrim.style.transition = animating ? "opacity 260ms ease" : "none";
        scrim.style.opacity = "";
      }
      return;
    }

    const progress = Math.min(1, dy / 380);
    const scale = 1 - progress * 0.04;
    const radius = Math.round(progress * 28);
    sheet.style.transform = `translate3d(0, ${dy}px, 0) scale(${scale})`;
    sheet.style.borderTopLeftRadius = `${radius}px`;
    sheet.style.borderTopRightRadius = `${radius}px`;
    if (scrim) {
      scrim.style.transition = animating ? "opacity 260ms ease" : "none";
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
            "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 260ms ease";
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
            ? "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 280ms ease"
            : undefined,
          paddingTop: "env(safe-area-inset-top)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
        className={`${isMobile ? "" : "animate-overlay-enter"} fixed inset-0 z-50 isolate flex flex-col overflow-hidden bg-bg text-fg shadow-2xl`}
      >
        {/* Live audio-reactive backdrop or lightweight gradient */}
        <AudioBackdrop3D
          isPlaying={isPlaying}
          coverRgb={effectiveCoverRgb}
          secondaryRgb={effectiveSecondaryRgb}
          coverUrl={currentCoverUrl}
          style={backdropStyle}
          intensity={0.55}
          paused={!nowPlayingOpen}
        />

        {/* TOP BAR */}
        {isMobile ? (
          <header
            onTouchStart={(e) => {
              e.stopPropagation();
              onSheetTouchStart(e, true);
            }}
            className={`relative z-20 shrink-0 px-4 pb-2 pt-2 transition-opacity duration-500 ${
              mobileFullscreenLyrics
                ? "hidden"
                : cinemaIdle
                  ? "pointer-events-none opacity-0"
                  : "opacity-100"
            }`}
          >
            {/* Always-draggable pill handle so user can swipe down even with Lyrics/Queue open */}
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-fg/25" />
            <div className="flex items-center justify-between">
              <button
                aria-label="Свернуть"
                onClick={() => setNowPlayingOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-fg/85 active:bg-hover"
              >
                <CaretDown size={22} weight="bold" />
              </button>

              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                {waveActive && (
                  <>
                    <WaveIcon size={15} weight="duotone" className="text-accent" />
                    <span>Моя волна</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Устройства Ynison"
                  onClick={() => setDevicesPopoverOpen(true)}
                  className={`flex h-11 w-11 items-center justify-center rounded-full active:bg-hover ${
                    isRemoteControlling ? "text-accent" : "text-fg/85"
                  }`}
                >
                  <SpeakerHigh
                    size={21}
                    weight={isRemoteControlling ? "fill" : "regular"}
                  />
                </button>
                {currentTrackRaw && (
                  <button
                    aria-label="Действия с треком"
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
        ) : (
          <header
            data-tauri-drag-region
            className={`relative z-20 flex h-16 shrink-0 items-center justify-between px-8 transition-opacity duration-500 ${
              cinemaIdle ? "pointer-events-none opacity-0" : "opacity-100"
            }`}
          >
            <button
              aria-label="Свернуть экран «Сейчас играет»"
              onClick={() => setNowPlayingOpen(false)}
              className="flex items-center gap-1.5 rounded-full bg-surface/55 px-3.5 py-1.5 text-xs font-medium text-muted backdrop-blur-md transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <CaretDown size={15} weight="bold" />
              Свернуть
            </button>

            <div
              data-tauri-drag-region
              className="flex items-center gap-2 text-xs font-semibold text-muted"
            >
              {waveActive && (
                <>
                  <WaveIcon size={16} weight="duotone" className="text-accent" />
                  <span>Моя волна</span>
                </>
              )}
            </div>

            {currentTrackRaw ? (
              <button
                aria-label="Действия с треком"
                title="Действия с треком"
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
                {!mobileFullscreenLyrics && (
                  <div className="mb-2 flex items-center gap-3">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface">
                      {currentCoverUrl && (
                        <img
                          src={currentCoverUrl}
                          alt={currentTrack.title}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-fg">
                        {currentTrack.title}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {currentTrack.artist}
                      </div>
                    </div>
                  </div>
                )}
                <LyricsView clean onAvailabilityChange={setLyricsStatus} />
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
                    Далее ({upcomingTracks.length})
                  </button>
                  <button
                    onClick={() => setQueueTab("history")}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      queueTab === "history"
                        ? "bg-active text-fg"
                        : "text-muted"
                    }`}
                  >
                    История ({playHistory.length})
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
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-xs active:bg-hover"
                      >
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
            ) : !showLyricsPanel ? (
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
                  className={`relative z-10 aspect-square w-full overflow-hidden rounded-3xl bg-surface shadow-[0_24px_64px_rgba(0,0,0,0.6)] ${
                    cinemaIdle ? "max-w-[360px]" : "max-w-[320px]"
                  }`}
                >
                  {currentCoverUrl ? (
                    <img
                      src={currentCoverUrl}
                      alt={currentTrack.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-subtle">
                      <Disc size={80} weight="duotone" />
                    </div>
                  )}

                  {heartBurst && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-bg/25">
                      <Heart
                        size={76}
                        weight="fill"
                        className="animate-overlay-enter text-accent drop-shadow-2xl"
                      />
                    </div>
                  )}
                </div>

                <div className="mt-5 w-full min-w-0 text-center">
                  <button
                    onClick={openAlbum}
                    className="font-display block w-full max-w-full text-xl font-bold text-fg"
                  >
                    <MarqueeText center>{currentTrack.title}</MarqueeText>
                  </button>
                  <MarqueeText center className="mt-1 text-sm text-muted">
                    {(currentTrackRaw?.artists ?? []).length > 0
                      ? (currentTrackRaw?.artists ?? []).map((art, i, arr) => (
                          <span key={art.id}>
                            <button
                              onClick={() => openArtist(art.id)}
                              className="active:text-fg"
                            >
                              {art.name}
                            </button>
                            {i < arr.length - 1 ? ", " : ""}
                          </span>
                        ))
                      : currentTrack.artist}
                  </MarqueeText>
                </div>
              </div>
            ) : null}

            {/* Thumb-Zone Controls (hidden in mobile fullscreen lyrics idle mode) */}
            {!mobileFullscreenLyrics && (
              <div className="mt-3 shrink-0 space-y-3">
                <NowPlayingTimeline />

                {/* Large Thumb-Friendly Primary Transport */}
                <div
                  className={`flex items-center justify-between px-1 transition-opacity duration-500 ${
                    cinemaIdle ? "pointer-events-none opacity-0" : "opacity-100"
                  }`}
                >
                  <button
                    aria-label={disliked ? "Убрать дизлайк" : "Не нравится"}
                    onClick={() => void dislikeTrack(currentTrack.id)}
                    className={`flex h-12 w-12 items-center justify-center rounded-full active:bg-hover ${
                      disliked ? "text-danger" : "text-muted"
                    }`}
                  >
                    <HeartBreak size={23} weight={disliked ? "fill" : "regular"} />
                  </button>

                  <button
                    aria-label="Предыдущий трек"
                    onClick={() => void playPrev()}
                    className="flex h-12 w-12 items-center justify-center rounded-full text-fg active:bg-hover"
                  >
                    <SkipBack size={28} weight="fill" />
                  </button>

                  <button
                    aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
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
                    aria-label="Следующий трек"
                    onClick={() => void playNext()}
                    className="flex h-12 w-12 items-center justify-center rounded-full text-fg active:bg-hover"
                  >
                    <SkipForward size={28} weight="fill" />
                  </button>

                  <button
                    aria-label={liked ? "Убрать из любимых" : "Мне нравится"}
                    onClick={() => void handleLike(false)}
                    className={`flex h-12 w-12 items-center justify-center rounded-full active:bg-hover ${
                      liked ? "text-accent" : "text-muted"
                    }`}
                  >
                    <Heart size={23} weight={liked ? "fill" : "regular"} />
                  </button>
                </div>

                {/* Bottom Icon Capsule: [Shuffle] [Текст] [Очередь] [Repeat] */}
                <div
                  className={`mx-auto flex w-fit items-center gap-1 rounded-full bg-surface/55 px-2.5 py-1 backdrop-blur-md ring-1 ring-border/40 transition-opacity duration-500 ${
                    cinemaIdle ? "pointer-events-none opacity-0" : "opacity-100"
                  }`}
                >
                  <button
                    aria-label="Перемешать"
                    onClick={toggleShuffle}
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors active:bg-hover ${
                      shuffle ? "bg-accent/15 text-accent" : "text-muted"
                    }`}
                  >
                    <Shuffle size={20} weight={shuffle ? "bold" : "regular"} />
                  </button>

                  <button
                    aria-label="Текст песни"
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
                    aria-label="Очередь"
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
            )}
          </div>
        ) : (
          /* DESKTOP LAYOUT */
          <div
            className={`relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center px-8 pb-8 pt-2 ${
              effectiveSideMode === "none"
                ? "justify-center"
                : "flex-row items-center gap-12"
            }`}
          >
            {/* Artwork + Meta + WaveTimeline + Transport */}
            <div
              className={`flex flex-col items-center transition-[max-width,transform] duration-700 ease-out ${
                effectiveSideMode === "none"
                  ? cinemaIdle
                    ? "w-full max-w-[min(490px,54vh)] translate-y-4"
                    : "w-full max-w-[min(410px,46vh)]"
                  : cinemaIdle
                    ? "w-full max-w-[min(440px,48vh)] shrink-0 translate-y-3"
                    : "w-full max-w-[min(380px,44vh)] shrink-0"
              }`}
            >
              <div className="aspect-square w-full overflow-hidden rounded-2xl bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.65)]">
                {currentCoverUrl ? (
                  <img
                    src={currentCoverUrl}
                    alt={currentTrack.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-subtle">
                    <Disc size={84} weight="duotone" />
                  </div>
                )}
              </div>

              <div className="mt-6 w-full text-center">
                {currentAlbumId ? (
                  <button
                    onClick={openAlbum}
                    className="font-display max-w-full truncate text-xl font-bold tracking-tight text-fg transition-colors hover:text-accent hover:underline"
                  >
                    {currentTrack.title}
                  </button>
                ) : (
                  <h1 className="font-display truncate text-xl font-bold tracking-tight text-fg">
                    {currentTrack.title}
                  </h1>
                )}
                <p className="mt-1 truncate text-sm text-muted">
                  {(currentTrackRaw?.artists ?? []).length > 0 ? (
                    (currentTrackRaw?.artists ?? []).map((art, i, arr) => (
                      <span key={art.id}>
                        <button
                          onClick={() => openArtist(art.id)}
                          className="transition-colors hover:text-fg hover:underline"
                        >
                          {art.name}
                        </button>
                        {i < arr.length - 1 ? ", " : ""}
                      </span>
                    ))
                  ) : (
                    <span>{currentTrack.artist}</span>
                  )}
                  {currentTrack.album ? ` — ${currentTrack.album}` : ""}
                </p>
              </div>

              <div className="mt-5 w-full">
                <NowPlayingTimeline />
              </div>

              {/* Row 1: Primary Transport */}
              <div
                className={`mt-4 flex items-center justify-center gap-5 transition-[opacity,transform] duration-500 ${
                  cinemaIdle
                    ? "pointer-events-none translate-y-3 opacity-0"
                    : "translate-y-0 opacity-100"
                }`}
              >
                <button
                  aria-label={disliked ? "Убрать дизлайк" : "Не нравится"}
                  title={disliked ? "Убрать дизлайк" : "Не нравится (пропустить)"}
                  onClick={() => void dislikeTrack(currentTrack.id)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    disliked ? "text-danger" : "text-muted hover:text-danger"
                  }`}
                >
                  <HeartBreak size={20} weight={disliked ? "fill" : "regular"} />
                </button>

                <button
                  aria-label="Предыдущий трек"
                  onClick={() => void playPrev()}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-hover hover:text-fg"
                >
                  <SkipBack size={24} weight="fill" />
                </button>

                <button
                  aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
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
                  aria-label="Следующий трек"
                  onClick={() => void playNext()}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-fg/85 transition-colors hover:bg-hover hover:text-fg"
                >
                  <SkipForward size={24} weight="fill" />
                </button>

                <button
                  aria-label={liked ? "Убрать из любимых" : "Мне нравится"}
                  onClick={() => void handleLike(false)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    liked ? "text-accent" : "text-muted hover:text-fg"
                  }`}
                >
                  <Heart size={20} weight={liked ? "fill" : "regular"} />
                </button>
              </div>

              {/* Row 2: Secondary Controls Capsule */}
              <div
                className={`mt-3 flex items-center justify-center gap-1 rounded-full bg-surface/55 px-2.5 py-1 backdrop-blur-md ring-1 ring-border/40 transition-[opacity,transform] duration-500 ${
                  cinemaIdle
                    ? "pointer-events-none translate-y-3 opacity-0"
                    : "translate-y-0 opacity-100"
                }`}
              >
                <button
                  aria-label="Перемешать"
                  title="Перемешать"
                  onClick={toggleShuffle}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hover ${
                    shuffle ? "bg-accent/15 text-accent" : "text-muted hover:text-fg"
                  }`}
                >
                  <Shuffle size={18} weight={shuffle ? "bold" : "regular"} />
                </button>

                <button
                  aria-label="Текст песни"
                  title="Текст песни"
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
                  aria-label="Очередь"
                  title="Очередь"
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

            {sideMode === "queue" && (
              <div className="flex h-full max-h-[600px] min-h-0 flex-1 flex-col rounded-2xl bg-surface/65 p-5 backdrop-blur-md">
                <div className="mb-4 flex items-center gap-2">
                  <button
                    onClick={() => setQueueTab("next")}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      queueTab === "next"
                        ? "bg-active text-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    Далее ({upcomingTracks.length})
                  </button>
                  <button
                    onClick={() => setQueueTab("history")}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      queueTab === "history"
                        ? "bg-active text-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    История ({playHistory.length})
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
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-hover"
                      >
                        <span className="w-5 text-right font-mono tabular-nums text-subtle">
                          {i + 1}
                        </span>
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
                    ? `flex h-full min-h-0 flex-1 flex-col px-4 transition-[max-height] duration-700 ${
                        cinemaIdle ? "max-h-[84vh]" : "max-h-[600px]"
                      }`
                    : "hidden"
                }
              >
                <LyricsView clean onAvailabilityChange={setLyricsStatus} />
              </div>
            )}
          </div>
        )}

        {isRemoteControlling && (
          <button
            type="button"
            onClick={() => setDevicesPopoverOpen(true)}
            className="relative z-20 flex h-7 w-full shrink-0 items-center justify-center gap-1.5 bg-accent px-4 text-xs font-semibold text-accent-fg"
          >
            <SpeakerHigh size={14} weight="fill" />
            <span className="truncate">
              {remoteTargetDevice?.title ?? "Другое устройство"}
            </span>
          </button>
        )}
      </div>
    </>
  );
}
