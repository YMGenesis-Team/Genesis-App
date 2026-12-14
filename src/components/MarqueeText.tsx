import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useAppStore } from "../store/appStore";
import { isEffectiveReducedMotion } from "../utils/animationPerf";

interface MarqueeTextProps {
  children: ReactNode;
  className?: string;
  center?: boolean;
}

/**
 * Automatically scrolls overflowing text smoothly left and back with rest pauses.
 * Renders stationary text with zero animation overhead when it already fits.
 */
export function MarqueeText({
  children,
  className = "",
  center = false,
}: MarqueeTextProps) {
  const reducedMotionSetting = useAppStore((s) => s.reducedMotion);
  const reducedMotion = isEffectiveReducedMotion(reducedMotionSetting);
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || reducedMotion) {
      setOverflowPx(0);
      return;
    }

    const measure = () => {
      const diff = Math.ceil(inner.scrollWidth - outer.clientWidth);
      const next = diff > 3 ? diff : 0;
      setOverflowPx((prev) => (prev === next ? prev : next));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [children, reducedMotion]);

  const active = !reducedMotion && overflowPx > 0;
  const durSec = active ? Math.max(5.5, Math.min(18, overflowPx / 26 + 3.2)) : 0;
  const animStyle: CSSProperties | undefined = active
    ? ({
        "--marquee-dist": `-${overflowPx}px`,
        "--marquee-dur": `${durSec.toFixed(2)}s`,
      } as CSSProperties)
    : undefined;

  return (
    <div
      ref={outerRef}
      className={`min-w-0 max-w-full overflow-hidden whitespace-nowrap ${
        reducedMotion ? "truncate" : ""
      } ${
        center && !active ? "text-center" : "text-left"
      } ${className}`}
    >
      <span
        ref={innerRef}
        style={animStyle}
        className={`whitespace-nowrap ${
          reducedMotion
            ? "block max-w-full truncate"
            : `inline-block ${active ? "animate-marquee" : ""}`
        }`}
      >
        {children}
      </span>
    </div>
  );
}
