import { useEffect, useRef, useState } from "react";
import { Disc } from "../../icons";
import type { TrackItem } from "../../api/tauriApi";
import { computeVirtualRange, type VirtualRange } from "../../utils/virtualList";

interface VirtualizedQueueListProps {
  tracks: TrackItem[];
  onTrackClick: (track: TrackItem) => void;
  onTrackContextMenu?: (track: TrackItem, x: number, y: number) => void;
  variant?: "compact" | "mobile";
  keyPrefix?: string;
  className?: string;
}

const ROW_HEIGHT_COMPACT = 50; // 36px cover + 12px py-1.5 + 2px gap
const ROW_HEIGHT_MOBILE = 60; // 40px cover + 16px py-2 + 4px gap
const OVERSCAN = 8;

export function VirtualizedQueueList({
  tracks,
  onTrackClick,
  onTrackContextMenu,
  variant = "compact",
  keyPrefix = "vq",
  className = "",
}: VirtualizedQueueListProps) {
  const rowH = variant === "mobile" ? ROW_HEIGHT_MOBILE : ROW_HEIGHT_COMPACT;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState<VirtualRange>(() =>
    computeVirtualRange(0, 500, tracks.length, rowH, OVERSCAN),
  );

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      setRange(computeVirtualRange(0, 500, tracks.length, rowH, OVERSCAN));
      return;
    }

    const updateRange = () => {
      const next = computeVirtualRange(
        scroller.scrollTop,
        scroller.clientHeight || 400,
        tracks.length,
        rowH,
        OVERSCAN,
      );
      setRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next,
      );
    };

    updateRange();
    scroller.addEventListener("scroll", updateRange, { passive: true });
    const ro = new ResizeObserver(updateRange);
    ro.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", updateRange);
      ro.disconnect();
    };
  }, [tracks.length, rowH]);

  const safeStart = Math.min(range.start, tracks.length);
  const safeEnd = Math.min(Math.max(safeStart, range.end), tracks.length);
  const visibleTracks = tracks.slice(safeStart, safeEnd);
  const totalHeight = tracks.length * rowH;

  const isMobile = variant === "mobile";

  return (
    <div
      ref={scrollerRef}
      className={`min-h-0 flex-1 overflow-y-auto ${className}`.trim()}
    >
      <div className="relative" style={{ height: `${totalHeight}px` }}>
        <div style={{ transform: `translateY(${safeStart * rowH}px)` }}>
          {visibleTracks.map((tr, i) => {
            const idx = safeStart + i;
            return (
              <div
                key={`${keyPrefix}-${tr.id}-${idx}`}
                style={{ height: `${rowH}px` }}
                className={isMobile ? "pb-1" : "pb-0.5"}
              >
                <button
                  type="button"
                  onClick={() => onTrackClick(tr)}
                  onContextMenu={
                    onTrackContextMenu
                      ? (e) => {
                          e.preventDefault();
                          onTrackContextMenu(tr, e.clientX, e.clientY);
                        }
                      : undefined
                  }
                  className={
                    isMobile
                      ? "flex h-full w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-xs active:bg-hover"
                      : "flex h-full w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-hover"
                  }
                >
                  <div
                    className={
                      isMobile
                        ? "h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-surface"
                        : "h-9 w-9 shrink-0 overflow-hidden rounded-md bg-surface"
                    }
                  >
                    {tr.coverUrl ? (
                      <img
                        src={tr.coverUrl}
                        alt={tr.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-subtle">
                        <Disc size={isMobile ? 18 : 16} weight="duotone" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-fg ${
                        isMobile ? "font-semibold" : "font-medium"
                      }`}
                    >
                      {tr.title}
                    </div>
                    <div className="truncate text-xs text-muted">{tr.artist}</div>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
