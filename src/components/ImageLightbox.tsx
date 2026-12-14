import { useEffect, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";

declare global {
  interface Window {
    __genesisCloseImageLightbox?: () => boolean;
  }
}

interface ImageLightboxProps {
  open: boolean;
  src: string | null;
  alt: string;
  onClose: () => void;
}

function upgradeHighResUrl(url: string): string {
  return url.replace(/\/(100x100|200x200|300x300|400x400|600x600)(?=$|\?)/, "/1000x1000");
}

function getTouchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export function ImageLightbox({
  open,
  src,
  alt,
  onClose,
}: ImageLightboxProps) {
  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [dismissOffsetY, setDismissOffsetY] = useState(0);
  const [imgSrc, setImgSrc] = useState<string | null>(null);

  const gestureRef = useRef({
    pinching: false,
    startDist: 0,
    startScale: 1,
    dragging: false,
    startX: 0,
    startY: 0,
    baseTx: 0,
    baseTy: 0,
    moved: false,
    lastTapTs: 0,
  });

  useEffect(() => {
    if (!open || !src) {
      setScale(1);
      setTranslate({ x: 0, y: 0 });
      setDismissOffsetY(0);
      return;
    }
    setImgSrc(upgradeHighResUrl(src));
    setScale(1);
    setTranslate({ x: 0, y: 0 });
    setDismissOffsetY(0);
  }, [open, src]);

  useEffect(() => {
    if (!open) return;
    window.__genesisCloseImageLightbox = () => {
      onClose();
      return true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete window.__genesisCloseImageLightbox;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || !src) return null;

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
      g.startDist = getTouchDistance(e.touches[0], e.touches[1]);
      g.startScale = scale;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      g.pinching = false;
      g.dragging = true;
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
        const nextScale = Math.max(1, Math.min(4, g.startScale * (dist / g.startDist)));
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
      } else if (dy > 0) {
        setDismissOffsetY(dy);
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
    } else if (scale <= 1.05 && dismissOffsetY > 95) {
      onClose();
      return;
    }
    g.dragging = false;
    setDismissOffsetY(0);
  }

  const backdropOpacity = Math.max(0.35, 1 - dismissOffsetY / 360);

  return (
    <div
      style={{ backgroundColor: `rgba(0, 0, 0, ${0.92 * backdropOpacity})` }}
      className="animate-overlay-enter fixed inset-0 z-[80] flex flex-col items-center justify-center backdrop-blur-xl"
      onClick={(e) => {
        if (e.target === e.currentTarget && scale <= 1.05) onClose();
      }}
    >
      <button
        type="button"
        aria-label="Закрыть изображение"
        onClick={onClose}
        style={{ top: "max(16px, env(safe-area-inset-top))" }}
        className="absolute right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-colors active:bg-white/25"
      >
        <X size={20} weight="bold" />
      </button>

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onDoubleClick={toggleDoubleTapZoom}
        style={{ touchAction: "none" }}
        className="flex h-full w-full items-center justify-center p-6"
      >
        <img
          src={imgSrc ?? src}
          alt={alt}
          onError={() => {
            if (imgSrc !== src) setImgSrc(src);
          }}
          style={{
            transform: `translate3d(${translate.x}px, ${translate.y + dismissOffsetY}px, 0) scale(${scale})`,
            transition: gestureRef.current.dragging || gestureRef.current.pinching
              ? "none"
              : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
          className="max-h-[82vh] max-w-full rounded-2xl object-contain shadow-2xl select-none"
          draggable={false}
        />
      </div>

      {scale <= 1.05 && (
        <div
          style={{ bottom: "max(20px, env(safe-area-inset-bottom))" }}
          className="pointer-events-none absolute text-center text-xs text-white/55"
        >
          Двойной тап или сведение пальцев для зума · свайп вниз для закрытия
        </div>
      )}
    </div>
  );
}
