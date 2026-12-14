import { useLayoutEffect, useState, type RefObject } from "react";

interface ClampedPosition {
  left: number;
  top: number;
}

const VIEWPORT_PADDING = 12;

export function clampMenuToViewport(
  x: number,
  y: number,
  width: number,
  height: number,
): ClampedPosition {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxLeft = Math.max(VIEWPORT_PADDING, vw - width - VIEWPORT_PADDING);
  const maxTop = Math.max(VIEWPORT_PADDING, vh - height - VIEWPORT_PADDING);

  let left = x;
  if (left + width + VIEWPORT_PADDING > vw) {
    left = x - width;
  }
  left = Math.max(VIEWPORT_PADDING, Math.min(left, maxLeft));

  let top = y;
  if (top + height + VIEWPORT_PADDING > vh) {
    top = vh - height - VIEWPORT_PADDING;
  }
  top = Math.max(VIEWPORT_PADDING, Math.min(top, maxTop));

  return { left, top };
}

/**
 * Keeps a fixed context menu inside the viewport even when nested accordions
 * expand/collapse or the window resizes.
 */
export function useClampedMenuPosition(
  ref: RefObject<HTMLElement | null>,
  x: number,
  y: number,
  enabled: boolean,
  fallbackWidth = 264,
  fallbackHeight = 420,
): ClampedPosition {
  const [pos, setPos] = useState<ClampedPosition>(() =>
    clampMenuToViewport(x, y, fallbackWidth, fallbackHeight),
  );

  useLayoutEffect(() => {
    if (!enabled) return;

    const update = () => {
      const el = ref.current;
      const rect = el?.getBoundingClientRect();
      const width = rect && rect.width > 0 ? rect.width : fallbackWidth;
      const height = rect && rect.height > 0 ? rect.height : fallbackHeight;
      const next = clampMenuToViewport(x, y, width, height);
      setPos((prev) =>
        prev.left === next.left && prev.top === next.top ? prev : next,
      );
    };

    update();

    const el = ref.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(update);
      observer.observe(el);
    }
    window.addEventListener("resize", update);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [ref, x, y, enabled, fallbackWidth, fallbackHeight]);

  return pos;
}
