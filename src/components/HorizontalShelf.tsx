import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type WheelEvent,
} from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";

interface HorizontalShelfProps {
  isMobile?: boolean;
  stepPx?: number;
  className?: string;
  renderHeader?: (controls: ReactNode) => ReactNode;
  children: ReactNode;
}

export function HorizontalShelf({
  isMobile = false,
  stepPx = 420,
  className = "flex snap-x gap-3.5 pb-1",
  renderHeader,
  children,
}: HorizontalShelfProps) {
  const { t } = useTranslation();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateScrollEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setCanLeft(false);
      setCanRight(false);
      return;
    }
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollEdges();
    const ro = new ResizeObserver(updateScrollEdges);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    const timer = window.setTimeout(updateScrollEdges, 120);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [updateScrollEdges, children]);

  const scrollBy = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el) return;
    if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  };

  const controls =
    !isMobile && (canLeft || canRight) ? (
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={t("components.prokrutit_vlevo")}
          disabled={!canLeft}
          onClick={() => scrollBy(-stepPx)}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-surface/70 text-fg/80 ring-1 ring-border/40 transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-30"
        >
          <CaretLeft size={14} weight="bold" />
        </button>
        <button
          type="button"
          aria-label={t("components.prokrutit_vpravo")}
          disabled={!canRight}
          onClick={() => scrollBy(stepPx)}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-surface/70 text-fg/80 ring-1 ring-border/40 transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-30"
        >
          <CaretRight size={14} weight="bold" />
        </button>
      </div>
    ) : null;

  const maskImage =
    !isMobile && (canLeft || canRight)
      ? canLeft && canRight
        ? "linear-gradient(to right, transparent 0%, black 22px, black calc(100% - 34px), transparent 100%)"
        : canRight
          ? "linear-gradient(to right, black 0%, black calc(100% - 34px), transparent 100%)"
          : "linear-gradient(to right, transparent 0%, black 22px, black 100%)"
      : undefined;

  return (
    <>
      {renderHeader?.(controls)}
      <div
        ref={scrollerRef}
        onScroll={updateScrollEdges}
        onWheel={handleWheel}
        style={
          maskImage
            ? { maskImage, WebkitMaskImage: maskImage }
            : undefined
        }
        className={`overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
      >
        {children}
      </div>
    </>
  );
}
