import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaretLeft, CaretRight, X } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";

declare global {
  interface Window {
    __genesisCloseImageLightbox?: () => boolean;
  }
}

interface ImageLightboxProps {
  open: boolean;
  src: string | null;
  images?: string[];
  initialIndex?: number;
  alt: string;
  onClose: () => void;
}

function upgradeHighResUrl(url: string): string {
  return url.replace(
    /\/(100x100|200x200|300x300|400x400|600x600)(?=$|\?)/,
    "/1000x1000",
  );
}

function getTouchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export function ImageLightbox({
  open,
  src,
  images,
  initialIndex = 0,
  alt,
  onClose,
}: ImageLightboxProps) {
  const { t } = useTranslation();
  const gallery = useMemo(() => {
    const list = (images ?? []).filter((u): u is string => Boolean(u));
    if (list.length > 0) return list;
    return src ? [src] : [];
  }, [images, src]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [dismissOffsetY, setDismissOffsetY] = useState(0);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const lastWheelNavTsRef = useRef(0);

  const gestureRef = useRef({
    pinching: false,
    startDist: 0,
    startScale: 1,
    dragging: false,
    dragAxis: null as "x" | "y" | null,
    startX: 0,
    startY: 0,
    baseTx: 0,
    baseTy: 0,
    moved: false,
    lastTapTs: 0,
  });

  const hasMultiple = gallery.length > 1;
  const currentRawSrc = gallery[activeIndex] ?? src ?? null;

  const resetTransforms = useCallback(() => {
    setScale(1);
    setTranslate({ x: 0, y: 0 });
    setDismissOffsetY(0);
    setSwipeOffsetX(0);
  }, []);

  useEffect(() => {
    if (!open || gallery.length === 0) {
      resetTransforms();
      return;
    }
    const clamped = Math.max(0, Math.min(gallery.length - 1, initialIndex));
    setActiveIndex(clamped);
    resetTransforms();
  }, [open, gallery, initialIndex, resetTransforms]);

  useEffect(() => {
    if (!open || !currentRawSrc) return;
    setImgSrc(upgradeHighResUrl(currentRawSrc));
    resetTransforms();
  }, [open, currentRawSrc, resetTransforms]);

  const goPrev = useCallback(() => {
    if (gallery.length <= 1) return;
    setActiveIndex((idx) => (idx - 1 + gallery.length) % gallery.length);
  }, [gallery.length]);

  const goNext = useCallback(() => {
    if (gallery.length <= 1) return;
    setActiveIndex((idx) => (idx + 1) % gallery.length);
  }, [gallery.length]);

  useEffect(() => {
    if (!open) return;
    window.__genesisCloseImageLightbox = () => {
      onClose();
      return true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (hasMultiple && e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (hasMultiple && e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete window.__genesisCloseImageLightbox;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, hasMultiple, goPrev, goNext]);

  useEffect(() => {
    if (!open || gallery.length === 0 || !currentRawSrc) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!hasMultiple || scale > 1.05) return;
      const dominant =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(dominant) < 12) return;
      const now = performance.now();
      if (now - lastWheelNavTsRef.current < 220) return;
      lastWheelNavTsRef.current = now;
      if (dominant > 0) {
        goNext();
      } else {
        goPrev();
      }
    };
    window.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => {
      window.removeEventListener("wheel", onWheel, { capture: true });
    };
  }, [open, gallery.length, currentRawSrc, hasMultiple, scale, goNext, goPrev]);

  useEffect(() => {
    if (open && gallery.length > 0 && currentRawSrc) {
      setMounted(true);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setVisible(true));
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), 210);
    return () => window.clearTimeout(timer);
  }, [open, gallery.length, currentRawSrc]);

  if (!mounted || gallery.length === 0 || !currentRawSrc || typeof document === "undefined") {
    return null;
  }

  function toggleDoubleTapZoom() {
    if (scale > 1.05) {
      setScale(1);
      setTranslate({ x: 0, y: 0 });
    } else {
      setScale(2.5);
      setTranslate({ x: 0, y: 0 });
    }
  }

  function handleTouchStart(e: React.TouchEvent) {
    const g = gestureRef.current;
    if (e.touches.length === 2) {
      g.pinching = true;
      g.dragging = false;
      g.dragAxis = null;
      g.startDist = getTouchDistance(e.touches[0], e.touches[1]);
      g.startScale = scale;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      g.pinching = false;
      g.dragging = true;
      g.dragAxis = null;
      g.moved = false;
      g.startX = t.clientX;
      g.startY = t.clientY;
      g.baseTx = translate.x;
      g.baseTy = translate.y;
    }
  }

  function handleTouchMove(e: React.TouchEvent) {
    const g = gestureRef.current;
    if (e.touches.length === 2) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (g.startDist > 0) {
        const nextScale = Math.max(
          1,
          Math.min(4, g.startScale * (dist / g.startDist)),
        );
        setScale(nextScale);
        if (nextScale <= 1.02) {
          setTranslate({ x: 0, y: 0 });
        }
      }
      g.moved = true;
      return;
    }
    if (e.touches.length === 1 && g.dragging && !g.pinching) {
      const t = e.touches[0];
      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        g.moved = true;
      }
      if (scale > 1.05) {
        const maxPan = (scale - 1) * 180;
        setTranslate({
          x: Math.max(-maxPan, Math.min(maxPan, g.baseTx + dx)),
          y: Math.max(-maxPan, Math.min(maxPan, g.baseTy + dy)),
        });
      } else {
        if (!g.dragAxis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
          g.dragAxis =
            hasMultiple && Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
        }
        if (g.dragAxis === "x" && hasMultiple) {
          setSwipeOffsetX(dx * 0.65);
          setDismissOffsetY(0);
        } else if (dy > 0) {
          setDismissOffsetY(dy);
          setSwipeOffsetX(0);
        }
      }
    }
  }

  function handleTouchEnd(e: React.TouchEvent) {
    const g = gestureRef.current;
    if (g.pinching && e.touches.length < 2) {
      g.pinching = false;
      if (scale <= 1.05) {
        setScale(1);
        setTranslate({ x: 0, y: 0 });
      }
      return;
    }
    if (!g.moved) {
      const now = performance.now();
      if (now - g.lastTapTs < 280) {
        g.lastTapTs = 0;
        toggleDoubleTapZoom();
      } else {
        g.lastTapTs = now;
      }
    } else if (scale <= 1.05) {
      if (g.dragAxis === "x" && hasMultiple && Math.abs(swipeOffsetX) > 45) {
        if (swipeOffsetX < 0) goNext();
        else goPrev();
      } else if (g.dragAxis !== "x" && dismissOffsetY > 95) {
        onClose();
        return;
      }
    }
    g.dragging = false;
    g.dragAxis = null;
    setDismissOffsetY(0);
    setSwipeOffsetX(0);
  }

  const backdropOpacity = Math.max(0.35, 1 - dismissOffsetY / 360);

  return createPortal(
    <div
      style={{
        backgroundColor: `rgba(0, 0, 0, ${0.92 * backdropOpacity})`,
        opacity: visible ? 1 : 0,
        transition: "opacity 200ms ease-out",
      }}
      className={`fixed inset-0 z-[80] flex flex-col items-center justify-center overscroll-none backdrop-blur-xl ${
        visible ? "" : "pointer-events-none"
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget && scale <= 1.05) onClose();
      }}
    >
      {hasMultiple && (
        <div
          style={{ top: "max(18px, env(safe-area-inset-top))" }}
          className="absolute left-4 z-20 rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-semibold tabular-nums text-white backdrop-blur-md"
        >
          {activeIndex + 1} / {gallery.length}
        </div>
      )}

      <button
        type="button"
        aria-label={t("components.zakryt_izobrazhenie")}
        onClick={onClose}
        style={{ top: "max(16px, env(safe-area-inset-top))" }}
        className="absolute right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-colors hover:bg-white/22 active:bg-white/25"
      >
        <X size={20} weight="bold" />
      </button>

      {hasMultiple && (
        <>
          <button
            type="button"
            aria-label={t("components.predydushchee_foto")}
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute left-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-colors hover:bg-white/24 sm:flex"
          >
            <CaretLeft size={22} weight="bold" />
          </button>
          <button
            type="button"
            aria-label={t("components.sleduyushchee_foto")}
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute right-4 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-colors hover:bg-white/24 sm:flex"
          >
            <CaretRight size={22} weight="bold" />
          </button>
        </>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onDoubleClick={toggleDoubleTapZoom}
        style={{ touchAction: "none" }}
        className="flex h-full w-full items-center justify-center p-6 sm:px-20"
        onClick={(e) => {
          if (e.target === e.currentTarget && scale <= 1.05) onClose();
        }}
      >
        <img
          src={imgSrc ?? currentRawSrc}
          alt={alt}
          onError={() => {
            if (imgSrc !== currentRawSrc) setImgSrc(currentRawSrc);
          }}
          style={{
            transform: `translate3d(${translate.x + swipeOffsetX}px, ${translate.y + dismissOffsetY}px, 0) scale(${scale})`,
            transition:
              gestureRef.current.dragging || gestureRef.current.pinching
                ? "none"
                : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
          className="max-h-[78vh] max-w-full rounded-2xl object-contain shadow-2xl select-none"
          draggable={false}
        />
      </div>

      {scale <= 1.05 && (
        <div
          style={{ bottom: "max(20px, env(safe-area-inset-bottom))" }}
          className="absolute inset-x-0 z-20 flex flex-col items-center gap-2.5 px-4"
        >
          {hasMultiple && (
            <div className="flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 backdrop-blur-md">
              {gallery.slice(0, 24).map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  aria-label={t("components.foto_arg0", { arg0: idx + 1 })}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIndex(idx);
                  }}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === activeIndex
                      ? "w-5 bg-white"
                      : "w-1.5 bg-white/40 hover:bg-white/70"
                  }`}
                />
              ))}
            </div>
          )}
          <div className="pointer-events-none text-center text-xs text-white/55">
            {hasMultiple
              ? t("components.koleso_myshi_strelki_ili_svayp")
              : t("components.dvoynoy_tap_ili_svedenie_paltsev")}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
