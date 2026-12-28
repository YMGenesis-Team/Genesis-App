import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import { DynamicSpeakerIcon } from "../../components/SpeakerIcon";
import { useAppStore } from "../../store/appStore";
import { useTranslation } from "react-i18next";

interface VolumeControlProps {
  direction?: "up" | "down";
  variant?: "popover" | "inline";
}

export function VolumeControl({
  direction = "up",
  variant = "popover",
}: VolumeControlProps) {
  const { t } = useTranslation();
  const {
    volume,
    setVolume,
    volumeDisplayMode,
    beginVolumeGesture,
    endVolumeGesture,
    bootstrap,
    ynisonState,
    ynisonControlTargetId,
  } = useAppStore(
    useShallow((s) => ({
      volume: s.volume,
      setVolume: s.setVolume,
      volumeDisplayMode: s.volumeDisplayMode,
      beginVolumeGesture: s.beginVolumeGesture,
      endVolumeGesture: s.endVolumeGesture,
      bootstrap: s.bootstrap,
      ynisonState: s.ynisonState,
      ynisonControlTargetId: s.ynisonControlTargetId,
    })),
  );
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const lastNonZeroRef = useRef(0.78);
  const closeTimerRef = useRef<number | null>(null);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    openDown: boolean;
  }>({
    bottom: 80,
    left: 0,
    openDown: false,
  });

  const updatePos = useCallback(() => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const centerX = Math.min(
      window.innerWidth - 90,
      Math.max(90, rect.left + rect.width / 2),
    );
    const openDown = direction === "down" || rect.top < 80;
    if (openDown) {
      setPos({
        top: rect.bottom,
        left: centerX,
        openDown: true,
      });
    } else {
      setPos({
        bottom: window.innerHeight - rect.top,
        left: centerX,
        openDown: false,
      });
    }
  }, [direction]);

  const ourId = bootstrap?.deviceId;
  const isRemote = Boolean(
    ynisonControlTargetId && ourId && ynisonControlTargetId !== ourId,
  );
  const remoteDevice = isRemote
    ? ynisonState?.devices.find((d) => d.deviceId === ynisonControlTargetId) ??
      null
    : null;
  const effectiveVolume = remoteDevice
    ? Math.max(0, Math.min(1, remoteDevice.volume))
    : volume;

  const pct = Math.round(effectiveVolume * 100);
  const expanded = open || dragging;

  useEffect(() => {
    if (!expanded || variant !== "popover") return;
    updatePos();
    window.addEventListener("resize", updatePos);
    return () => window.removeEventListener("resize", updatePos);
  }, [expanded, variant, updatePos]);

  function clearCloseTimer() {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function handleEnter() {
    clearCloseTimer();
    setOpen(true);
  }

  function handleLeave() {
    if (dragging) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 200);
  }

  function toggleMute() {
    if (effectiveVolume > 0) {
      lastNonZeroRef.current = effectiveVolume;
      setVolume(0);
    } else {
      setVolume(lastNonZeroRef.current || 0.78);
    }
  }

  function updateFromPointer(clientX: number) {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = (clientX - rect.left) / Math.max(1, rect.width);
    const clamped = Math.max(0, Math.min(1, ratio));
    if (clamped > 0) lastNonZeroRef.current = clamped;
    setVolume(clamped);
  }

  function handleWheel(e: React.WheelEvent) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    const next = Math.max(0, Math.min(1, effectiveVolume + delta));
    if (next > 0) lastNonZeroRef.current = next;
    setVolume(next);
    handleEnter();
  }

  const showPercentInButton =
    volumeDisplayMode === "always_replace_icon" ||
    (volumeDisplayMode === "hover_replace_icon" && expanded);
  const showPercentBesideIcon = volumeDisplayMode === "always_beside_icon";
  const showPercentBesideSlider = volumeDisplayMode === "hover_beside_slider";

  const sliderElement = (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={expanded ? 0 : -1}
      aria-label={t("player.gromkost")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowUp") {
          e.preventDefault();
          setVolume(Math.min(1, effectiveVolume + 0.05));
        } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
          e.preventDefault();
          setVolume(Math.max(0, effectiveVolume - 0.05));
        }
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        beginVolumeGesture();
        updateFromPointer(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging) updateFromPointer(e.clientX);
      }}
      onPointerUp={(e) => {
        if (dragging) {
          updateFromPointer(e.clientX);
          setDragging(false);
          endVolumeGesture();
        }
      }}
      onPointerCancel={() => {
        setDragging(false);
        endVolumeGesture();
      }}
      className={`group flex h-7 cursor-pointer items-center select-none touch-none ${
        variant === "inline" ? "min-w-0 flex-1" : "w-[6.5rem]"
      }`}
    >
      <div className="relative h-1 w-full rounded-full bg-fg/20">
        <div
          style={{ width: `${pct}%` }}
          className="absolute inset-y-0 left-0 rounded-full bg-accent"
        />
        <span
          style={{ left: `calc(${pct}% - 5px)` }}
          className="absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-accent shadow-sm transition-transform duration-150 group-hover:scale-125"
        />
      </div>
    </div>
  );

  const buttonRadius = variant === "inline" ? "rounded-full" : "rounded-lg";

  const triggerButton = (
    <button
      type="button"
      aria-label={pct === 0 ? t("player.vklyuchit_zvuk") : t("player.gromkost_arg0", { arg0: pct })}
      title={
        remoteDevice
          ? `${remoteDevice.title}: ${pct}%`
          : t("player.gromkost_arg0", { arg0: pct })
      }
      onClick={toggleMute}
      onWheel={handleWheel}
      className={`flex h-9 shrink-0 items-center justify-center ${buttonRadius} text-muted transition-colors hover:bg-hover hover:text-fg ${
        showPercentBesideIcon ? "w-[4.125rem] justify-between gap-1 px-2" : "w-9"
      }`}
    >
      {showPercentInButton ? (
        <span
          className={`font-mono text-[0.6875rem] font-bold tabular-nums leading-none ${
            pct === 0 ? "text-muted" : "text-fg"
          }`}
        >
          {pct}%
        </span>
      ) : (
        <DynamicSpeakerIcon volume={effectiveVolume} />
      )}

      {showPercentBesideIcon && (
        <span
          className={`w-[1.875rem] text-right font-mono text-[0.6875rem] font-semibold tabular-nums leading-none ${
            pct === 0 ? "text-muted" : "text-fg/85"
          }`}
        >
          {pct}%
        </span>
      )}
    </button>
  );

  if (variant === "inline") {
    return (
      <div
        className={`flex items-center rounded-full transition-colors ${
          expanded ? "bg-fg/[0.06]" : ""
        }`}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onFocus={handleEnter}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setOpen(false);
          }
        }}
      >
        {triggerButton}

        <div
          onWheel={handleWheel}
          className={`flex items-center overflow-hidden transition-[width,opacity,padding] duration-200 ease-out ${
            expanded
              ? showPercentBesideSlider
                ? "w-[8.25rem] gap-2 pl-2 pr-2.5 opacity-100"
                : "w-[6rem] pl-2 pr-2.5 opacity-100"
              : "pointer-events-none w-0 opacity-0"
          }`}
        >
          {sliderElement}
          {showPercentBesideSlider && (
            <span className="w-[1.875rem] shrink-0 text-right font-mono text-[0.6875rem] font-semibold tabular-nums text-fg/85 select-none">
              {pct}%
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={anchorRef}
      className="relative flex items-center"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={handleEnter}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (
          !e.currentTarget.contains(next) &&
          !popoverRef.current?.contains(next)
        ) {
          setOpen(false);
        }
      }}
    >
      {triggerButton}

      {expanded &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            onMouseEnter={handleEnter}
            onMouseLeave={handleLeave}
            style={{
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
            }}
            className={`fixed z-[110] -translate-x-1/2 ${
              pos.openDown ? "pt-2" : "pb-2"
            }`}
          >
            <div
              onWheel={handleWheel}
              className="flex items-center gap-2 rounded-full bg-bg/95 px-3 py-1.5 shadow-2xl ring-1 ring-border-strong backdrop-blur-xl"
            >
              <div className="px-1.5">{sliderElement}</div>

              {showPercentBesideSlider && (
                <span className="w-[32px] shrink-0 text-right font-mono text-[11px] font-semibold tabular-nums text-fg/85 select-none">
                  {pct}%
                </span>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
