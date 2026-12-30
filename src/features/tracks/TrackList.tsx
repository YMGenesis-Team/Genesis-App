import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowDown,
  CircleNotch,
  Clock,
  Disc,
  DotsThree,
  Heart,
  HeartBreak,
  ListPlus,
  Play,
  Star,
} from "../../icons";
import { tauriApi, type TrackItem } from "../../api/tauriApi";
import { MarqueeText } from "../../components/MarqueeText";
import { useAppStore, type PlaybackSource } from "../../store/appStore";
import {
  claimGesture,
  isGestureBlockedFor,
  releaseGestureDeferred,
} from "../../utils/gestureLock";
import { createThresholdHaptic, triggerHaptic } from "../../utils/haptics";
import { useIsMobile } from "../../utils/isMobile";
import { useTranslation } from "react-i18next";

const ROW_HEIGHT = 56;
const MOBILE_ROW_HEIGHT = 64;
const OVERSCAN = 14;

function formatMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface TrackListProps {
  tracks: TrackItem[];
  emptyText?: string;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onReorderTrack?: (fromIndex: number, toIndex: number) => void;
  playbackSource?: PlaybackSource;
}

export function TrackList({
  tracks,
  emptyText,
  scrollContainerRef,
  onReorderTrack,
  playbackSource,
}: TrackListProps) {
  const { t } = useTranslation();
  const {
    currentTrackId,
    isPlaying,
    likedIds,
    dislikedIds,
    chartTrackIds,
    offlineIds,
    downloadingIds,
    fckCensorEnabled,
    fckCensorIds,
    uiScale,
    playTrack,
    markTrackLiked,
    dislikeTrack,
    addToQueueEnd,
    openTrackMenu,
  } = useAppStore(
    useShallow((s) => ({
      currentTrackId: s.currentTrack.id,
      isPlaying: s.isPlaying,
      likedIds: s.likedIds,
      dislikedIds: s.dislikedIds,
      chartTrackIds: s.chartTrackIds,
      offlineIds: s.offlineIds,
      downloadingIds: s.downloadingIds,
      fckCensorEnabled: s.fckCensorEnabled,
      fckCensorIds: s.fckCensorIds,
      uiScale: s.uiScale,
      playTrack: s.playTrack,
      markTrackLiked: s.markTrackLiked,
      dislikeTrack: s.dislikeTrack,
      addToQueueEnd: s.addToQueueEnd,
      openTrackMenu: s.openTrackMenu,
    })),
  );

  const isMobile = useIsMobile();
  const [rootFontScale, setRootFontScale] = useState(() => {
    if (typeof window === "undefined") return 1;
    const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return Number.isFinite(px) && px > 0 ? px / 16 : 1;
  });

  useEffect(() => {
    const syncRootScale = () => {
      const px = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const next = Number.isFinite(px) && px > 0 ? px / 16 : 1;
      setRootFontScale((prev) => (Math.abs(prev - next) > 0.005 ? next : prev));
    };
    window.addEventListener("resize", syncRootScale, { passive: true });
    return () => window.removeEventListener("resize", syncRootScale);
  }, []);

  const trackScale = uiScale.tracks ?? uiScale.global;
  const rowH = Math.round(
    (isMobile ? MOBILE_ROW_HEIGHT : ROW_HEIGHT) * trackScale * rootFontScale,
  );

  const listRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ start: 0, end: 40 });
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  useEffect(() => {
    const scroller = scrollContainerRef?.current;
    if (!scroller) {
      setRange({ start: 0, end: Math.min(tracks.length, 60) });
      return;
    }

    const updateRange = () => {
      const listEl = listRef.current;
      if (!listEl) return;
      const scrollerRect = scroller.getBoundingClientRect();
      const listRect = listEl.getBoundingClientRect();
      const offsetIntoList = Math.max(0, scrollerRect.top - listRect.top);
      const viewportH = scroller.clientHeight || 800;

      const start = Math.max(
        0,
        Math.floor(offsetIntoList / rowH) - OVERSCAN,
      );
      const visibleCount = Math.ceil(viewportH / rowH) + OVERSCAN * 2;
      const end = Math.min(tracks.length, start + visibleCount);

      setRange((prev) =>
        prev.start === start && prev.end === end ? prev : { start, end },
      );
    };

    updateRange();
    scroller.addEventListener("scroll", updateRange, { passive: true });
    window.addEventListener("resize", updateRange, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", updateRange);
      window.removeEventListener("resize", updateRange);
    };
  }, [tracks.length, scrollContainerRef, rowH]);

  if (tracks.length === 0) {
    return (
      <div className="py-16 text-center text-sm text-muted">
        {emptyText ?? t("tracks.spisok_trekov_pust")}
      </div>
    );
  }

  async function toggleLikeTrack(track: TrackItem) {
    const next = !likedIds.has(track.id);
    markTrackLiked(track.id, next, track);
    try {
      await tauriApi.toggleTrackLike(track.id, next);
    } catch {
      markTrackLiked(track.id, !next, track);
    }
  }

  const totalHeight = tracks.length * rowH;
  const visibleTracks = tracks.slice(range.start, range.end);

  if (isMobile) {
    return (
      <div className="w-full">
        <div
          ref={listRef}
          className="relative"
          style={{ height: `${totalHeight}px` }}
        >
          <div style={{ transform: `translateY(${range.start * rowH}px)` }}>
            {visibleTracks.map((track, i) => {
              const idx = range.start + i;
              const active = currentTrackId === track.id;
              const liked = likedIds.has(track.id);
              const disliked = dislikedIds.has(track.id);
              const isOffline = offlineIds.has(track.id);
              const isDownloading = downloadingIds.has(track.id);
              const inChart = chartTrackIds.has(track.id);
              return (
                <MobileSwipeTrackRow
                  key={`${track.id}-${track.albumId ?? "0"}-${idx}`}
                  track={track}
                  active={active}
                  isPlaying={isPlaying}
                  liked={liked}
                  disliked={disliked}
                  inChart={inChart}
                  isOffline={isOffline}
                  isDownloading={isDownloading}
                  height={rowH}
                  onPlay={() =>
                    void playTrack(track, tracks, {
                      fromWave: false,
                      source: playbackSource,
                    })
                  }
                  onLike={() => void toggleLikeTrack(track)}
                  onQueue={() => addToQueueEnd(track)}
                  onOpenMenu={(x, y) =>
                    openTrackMenu(track, x, y, tracks, playbackSource)
                  }
                />
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="grid grid-cols-[36px_minmax(0,1.5fr)_minmax(0,1fr)_104px_54px] items-center gap-3 border-b border-border px-3 py-2.5 text-xs font-medium text-subtle">
        <span className="text-center">#</span>
        <span>{t("tracks.trek")}</span>
        <span className="hidden sm:block">{t("tracks.albom")}</span>
        <span />
        <span className="flex justify-end">
          <Clock size={15} weight="regular" />
        </span>
      </div>

      <div
        ref={listRef}
        className="relative mt-1"
        style={{ height: `${totalHeight}px` }}
      >
        <div style={{ transform: `translateY(${range.start * rowH}px)` }}>
          {visibleTracks.map((track, i) => {
            const idx = range.start + i;
            const active = currentTrackId === track.id;
            const liked = likedIds.has(track.id);
            const disliked = dislikedIds.has(track.id);
            const isOffline = offlineIds.has(track.id);
            const isDownloading = downloadingIds.has(track.id);
            const isDragging = dragFromIdx === idx;
            const isDropTarget =
              dragOverIdx === idx && dragFromIdx !== null && dragFromIdx !== idx;
            return (
              <div
                key={`${track.id}-${track.albumId ?? "0"}-${idx}`}
                data-genesis-track-row=""
                data-active={active ? "true" : "false"}
                data-playing={active && isPlaying ? "true" : "false"}
                draggable={Boolean(onReorderTrack)}
                onDragStart={(e) => {
                  if (!onReorderTrack) return;
                  setDragFromIdx(idx);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(idx));
                }}
                onDragOver={(e) => {
                  if (!onReorderTrack || dragFromIdx === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverIdx !== idx) setDragOverIdx(idx);
                }}
                onDrop={(e) => {
                  if (!onReorderTrack || dragFromIdx === null) return;
                  e.preventDefault();
                  const from = dragFromIdx;
                  setDragFromIdx(null);
                  setDragOverIdx(null);
                  if (from !== idx) {
                    onReorderTrack(from, idx);
                  }
                }}
                onDragEnd={() => {
                  setDragFromIdx(null);
                  setDragOverIdx(null);
                }}
                onClick={() =>
                  void playTrack(track, tracks, {
                    fromWave: false,
                    source: playbackSource,
                  })
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  openTrackMenu(track, e.clientX, e.clientY, tracks, playbackSource);
                }}
                style={{ height: `${rowH}px` }}
                className={`group grid cursor-pointer grid-cols-[36px_minmax(0,1.5fr)_minmax(0,1fr)_104px_54px] items-center gap-3 rounded-lg px-3 transition-colors hover:bg-hover ${
                  active ? "bg-active" : ""
                } ${isDragging ? "opacity-45" : ""} ${
                  isDropTarget ? "border-t-2 border-accent" : ""
                }`}
              >
                <div className="flex items-center justify-center font-mono text-xs tabular-nums text-subtle">
                  {active && isPlaying ? (
                    <div className="flex h-3.5 items-end gap-0.5">
                      <span className="eq-bar h-full w-[3px] rounded-full bg-accent" />
                      <span className="eq-bar h-full w-[3px] rounded-full bg-accent" />
                      <span className="eq-bar h-full w-[3px] rounded-full bg-accent" />
                    </div>
                  ) : active ? (
                    <span className="font-semibold text-accent">{idx + 1}</span>
                  ) : (
                    <>
                      <span className="group-hover:hidden">{idx + 1}</span>
                      <span className="hidden items-center justify-center group-hover:inline-flex">
                        <Play size={14} weight="fill" className="text-fg" />
                      </span>
                    </>
                  )}
                </div>

                <div className="flex min-w-0 items-center gap-3">
                  <div
                    data-genesis-track-cover=""
                    className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-surface-2"
                  >
                    {track.coverUrl ? (
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        className={`h-full w-full object-cover transition-[opacity,filter] ${
                          disliked ? "opacity-40 grayscale-[55%]" : ""
                        }`}
                        loading="lazy"
                      />
                    ) : (
                      <div
                        className={`flex h-full w-full items-center justify-center text-subtle ${
                          disliked ? "opacity-40" : ""
                        }`}
                      >
                        <Disc size={18} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <MarqueeText
                        className={`text-sm font-medium ${
                          active
                            ? "text-accent"
                            : disliked ||
                                (!track.available &&
                                  !(fckCensorEnabled && fckCensorIds.has(track.id)))
                              ? "text-subtle"
                              : "text-fg"
                        }`}
                      >
                        {track.title}
                      </MarqueeText>
                      {track.explicit && (
                        <span
                          data-genesis-explicit-badge=""
                          title={t("tracks.nenormativnaya_leksika_explicit")}
                          className="inline-flex h-[15px] min-w-[15px] shrink-0 items-center justify-center rounded-[3px] bg-fg/15 px-1 text-[9px] font-extrabold leading-none text-muted"
                        >
                          E
                        </span>
                      )}
                      {chartTrackIds.has(track.id) && (
                        <span
                          title={t("tracks.v_charte_yandeks_muzyki")}
                          className="inline-flex shrink-0 items-center text-amber-400"
                        >
                          <Star size={12} weight="fill" />
                        </span>
                      )}
                      {isDownloading ? (
                        <CircleNotch
                          size={13}
                          weight="bold"
                          className="shrink-0 animate-spin text-accent"
                        />
                      ) : isOffline ? (
                        <span
                          data-genesis-track-downloaded=""
                          className="inline-flex shrink-0 items-center"
                        >
                          <ArrowDown
                            size={14}
                            weight="bold"
                            className="shrink-0 text-accent"
                          />
                        </span>
                      ) : null}
                    </div>
                    <MarqueeText
                      className={`text-xs ${
                        disliked ? "text-subtle/75" : "text-muted"
                      }`}
                    >
                      {track.artist}
                    </MarqueeText>
                  </div>
                </div>

                <MarqueeText className="hidden text-xs text-muted sm:block">
                  {track.album || "—"}
                </MarqueeText>

                <div className="flex items-center justify-end gap-0.5">
                  <button
                    aria-label={liked ? t("tracks.ubrat_iz_lyubimykh") : t("tracks.mne_nravitsya")}
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleLikeTrack(track);
                    }}
                    className={`rounded-md p-1.5 transition-colors hover:bg-hover ${
                      liked
                        ? "text-accent"
                        : "text-subtle opacity-0 group-hover:opacity-100 hover:text-fg"
                    }`}
                  >
                    <Heart size={16} weight={liked ? "fill" : "regular"} />
                  </button>
                  <button
                    aria-label={disliked ? t("tracks.ubrat_dizlayk") : t("tracks.ne_nravitsya")}
                    title={disliked ? t("tracks.ubrat_dizlayk") : t("tracks.ne_nravitsya")}
                    onClick={(e) => {
                      e.stopPropagation();
                      void dislikeTrack(track.id);
                    }}
                    className={`rounded-md p-1.5 transition-colors hover:bg-hover ${
                      disliked
                        ? "text-danger"
                        : "text-subtle opacity-0 group-hover:opacity-100 hover:text-danger"
                    }`}
                  >
                    <HeartBreak
                      size={16}
                      weight={disliked ? "fill" : "regular"}
                    />
                  </button>
                  <button
                    aria-label={t("tracks.prochee")}
                    title={t("tracks.prochee")}
                    onClick={(e) => {
                      e.stopPropagation();
                      openTrackMenu(track, e.clientX, e.clientY, tracks, playbackSource);
                    }}
                    className="rounded-md p-1.5 text-subtle opacity-0 transition-colors group-hover:opacity-100 hover:bg-hover hover:text-fg"
                  >
                    <DotsThree size={18} weight="bold" />
                  </button>
                </div>

                <div className="text-right font-mono text-xs tabular-nums text-subtle">
                  {formatMs(track.durationMs)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Touch-friendly mobile track row: swipe right = Like, swipe left = Queue, long press or ••• = Bottom Sheet */
function MobileSwipeTrackRow({
  track,
  active,
  isPlaying,
  liked,
  disliked,
  inChart,
  isOffline,
  isDownloading,
  height,
  onPlay,
  onLike,
  onQueue,
  onOpenMenu,
}: {
  track: TrackItem;
  active: boolean;
  isPlaying: boolean;
  liked: boolean;
  disliked: boolean;
  inChart: boolean;
  isOffline: boolean;
  isDownloading: boolean;
  height: number;
  onPlay: () => void;
  onLike: () => void;
  onQueue: () => void;
  onOpenMenu: (x: number, y: number) => void;
}) {
  const { t } = useTranslation();
  const rowRef = useRef<HTMLDivElement>(null);
  const leftHintRef = useRef<HTMLDivElement>(null);
  const rightHintRef = useRef<HTMLDivElement>(null);
  const hapticRef = useRef(createThresholdHaptic());
  const touchRef = useRef({
    startX: 0,
    startY: 0,
    dx: 0,
    mode: "none" as "none" | "swipe" | "vertical" | "blocked",
    longPressTimer: null as number | null,
    longPressed: false,
  });

  function clearLongPress() {
    if (touchRef.current.longPressTimer !== null) {
      window.clearTimeout(touchRef.current.longPressTimer);
      touchRef.current.longPressTimer = null;
    }
  }

  function applyRowDragDom(dx: number, animating: boolean) {
    const row = rowRef.current;
    const left = leftHintRef.current;
    const right = rightHintRef.current;
    if (row) {
      row.style.transition = animating
        ? "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)"
        : "none";
      row.style.transform = dx !== 0 ? `translate3d(${dx}px, 0, 0)` : "";
    }
    if (left) {
      left.style.opacity = dx > 20 ? "1" : "0";
    }
    if (right) {
      right.style.opacity = dx < -20 ? "1" : "0";
    }
  }

  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    hapticRef.current.reset();
    touchRef.current.startX = t.clientX;
    touchRef.current.startY = t.clientY;
    touchRef.current.dx = 0;
    touchRef.current.mode = isGestureBlockedFor("track-swipe")
      ? "blocked"
      : "none";
    touchRef.current.longPressed = false;
    clearLongPress();
    if (touchRef.current.mode === "none") {
      touchRef.current.longPressTimer = window.setTimeout(() => {
        if (!claimGesture("track-menu")) return;
        touchRef.current.longPressed = true;
        touchRef.current.mode = "blocked";
        triggerHaptic("long_press");
        onOpenMenu(t.clientX, t.clientY);
        releaseGestureDeferred("track-menu");
      }, 480);
    }
  }

  function onTouchMove(e: React.TouchEvent) {
    const t = e.touches[0];
    const s = touchRef.current;
    const diffX = t.clientX - s.startX;
    const diffY = t.clientY - s.startY;
    if (Math.abs(diffX) > 10 || Math.abs(diffY) > 10) {
      clearLongPress();
    }
    if (s.mode === "blocked" || s.mode === "vertical") {
      return;
    }
    if (isGestureBlockedFor("track-swipe")) {
      if (s.mode === "swipe") {
        s.dx = 0;
        applyRowDragDom(0, true);
      }
      s.mode = "blocked";
      return;
    }
    if (s.mode === "none") {
      if (Math.abs(diffY) > 10 && Math.abs(diffY) >= Math.abs(diffX)) {
        s.mode = "vertical";
        return;
      }
      if (Math.abs(diffX) > 14 && Math.abs(diffX) > Math.abs(diffY) * 1.4) {
        if (claimGesture("track-swipe")) {
          s.mode = "swipe";
        } else {
          s.mode = "blocked";
        }
      }
    }
    if (s.mode === "swipe") {
      e.stopPropagation();
      const clamped = Math.max(-96, Math.min(96, diffX));
      s.dx = clamped;
      hapticRef.current.update(clamped > 64 || clamped < -64);
      applyRowDragDom(clamped, false);
    }
  }

  function onTouchEnd() {
    clearLongPress();
    hapticRef.current.reset();
    const s = touchRef.current;
    const dx = s.dx;
    if (s.mode === "swipe") {
      if (dx > 64) onLike();
      else if (dx < -64) onQueue();
      releaseGestureDeferred("track-swipe");
    }
    s.mode = "none";
    s.dx = 0;
    applyRowDragDom(0, true);
  }

  return (
    <div
      data-swipe-row="true"
      style={{ height: `${height}px` }}
      className="relative overflow-hidden rounded-xl"
    >
      {/* Swipe action underlays */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-4">
        <div
          ref={leftHintRef}
          style={{ opacity: 0 }}
          className="flex items-center gap-1.5 text-xs font-bold text-accent transition-opacity duration-100"
        >
          <Heart size={18} weight="fill" />
          {liked ? t("tracks.ubrat") : t("tracks.nravitsya")}
        </div>
        <div
          ref={rightHintRef}
          style={{ opacity: 0 }}
          className="flex items-center gap-1.5 text-xs font-bold text-fg transition-opacity duration-100"
        >
          {t("tracks.v_ochered")}
          <ListPlus size={18} weight="bold" />
        </div>
      </div>

      {/* Foreground row */}
      <div
        ref={rowRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onClick={() => {
          if (!touchRef.current.longPressed && touchRef.current.dx === 0) onPlay();
        }}
        style={{ height: `${height}px` }}
        className={`relative flex items-center gap-3 rounded-xl px-2 active:bg-hover ${
          active ? "bg-active" : "bg-transparent"
        }`}
      >
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-surface-2">
          {track.coverUrl ? (
            <img
              src={track.coverUrl}
              alt={track.title}
              className={`h-full w-full object-cover ${
                disliked ? "opacity-40 grayscale-[55%]" : ""
              }`}
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-subtle">
              <Disc size={20} weight="duotone" />
            </div>
          )}
          {active && isPlaying && (
            <div className="absolute inset-0 flex items-center justify-center bg-bg/55">
              <div className="flex h-3.5 items-end gap-0.5">
                <span className="eq-bar h-full w-[3px] rounded-full bg-accent" />
                <span className="eq-bar h-full w-[3px] rounded-full bg-accent" />
                <span className="eq-bar h-full w-[3px] rounded-full bg-accent" />
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <MarqueeText
              className={`text-sm font-semibold ${
                active ? "text-accent" : disliked ? "text-subtle" : "text-fg"
              }`}
            >
              {track.title}
            </MarqueeText>
            {track.explicit && (
              <span
                data-genesis-explicit-badge=""
                title={t("tracks.nenormativnaya_leksika_explicit")}
                className="inline-flex h-[15px] min-w-[15px] shrink-0 items-center justify-center rounded-[3px] bg-fg/15 px-1 text-[9px] font-extrabold leading-none text-muted"
              >
                E
              </span>
            )}
            {inChart && (
              <span
                title={t("tracks.v_charte_yandeks_muzyki")}
                className="inline-flex shrink-0 items-center text-amber-400"
              >
                <Star size={12} weight="fill" />
              </span>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
            {isDownloading ? (
              <CircleNotch
                size={12}
                weight="bold"
                className="shrink-0 animate-spin text-accent"
              />
            ) : isOffline ? (
              <span
                data-genesis-track-downloaded=""
                className="inline-flex shrink-0 items-center"
              >
                <ArrowDown
                  size={13}
                  weight="bold"
                  className="shrink-0 text-accent"
                />
              </span>
            ) : null}
            {liked && (
              <Heart
                size={12}
                weight="fill"
                className="shrink-0 text-accent"
              />
            )}
            {disliked && (
              <HeartBreak
                size={12}
                weight="fill"
                className="shrink-0 text-danger"
              />
            )}
            <MarqueeText className="flex-1">{track.artist}</MarqueeText>
          </div>
        </div>

        <button
          aria-label={t("tracks.deystviya_s_trekom")}
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(e.clientX, e.clientY);
          }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted active:bg-hover active:text-fg"
        >
          <DotsThree size={22} weight="bold" />
        </button>
      </div>
    </div>
  );
}
