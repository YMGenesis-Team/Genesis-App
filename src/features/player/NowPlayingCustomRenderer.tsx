import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAppStore } from "../../store/appStore";
import {
  resolveLayoutRects,
  type CanvasSize,
  type LayoutContextState,
  type NpCustomLayoutConfig,
  type NpLayoutLayer,
  type ResolvedLayerState,
} from "./npCustomLayout";

interface NowPlayingCustomRendererProps {
  layout: NpCustomLayoutConfig;
  ctx: LayoutContextState;
  renderSlot: (layer: NpLayoutLayer, state: ResolvedLayerState) => ReactNode;
  /** Optional explicit canvas size (when driven by the editor) */
  canvasSize?: CanvasSize;
  /** Disable transitions during active drag/resize */
  disableTransitions?: boolean;
  /** In edit mode, content inside layers is non-interactive so clicks select/drag */
  editMode?: boolean;
  /** In edit mode, show hidden-by-focus / hidden-by-condition layers dimmed */
  showGhostedInEdit?: boolean;
  className?: string;
}

export function NowPlayingCustomRenderer({
  layout,
  ctx,
  renderSlot,
  canvasSize,
  disableTransitions = false,
  editMode = false,
  showGhostedInEdit = false,
  className = "",
}: NowPlayingCustomRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const windowDragLocked = useAppStore((s) => s.windowDragLocked);
  const [measured, setMeasured] = useState<CanvasSize>(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 720,
  }));

  useEffect(() => {
    if (canvasSize) return;
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setMeasured({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [canvasSize]);

  const effectiveSize = canvasSize ?? measured;

  const resolvedMap = useMemo(
    () => resolveLayoutRects(layout.layers, effectiveSize, ctx),
    [layout.layers, effectiveSize, ctx],
  );

  const sortedLayers = useMemo(
    () => [...layout.layers].sort((a, b) => a.zIndex - b.zIndex),
    [layout.layers],
  );

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden ${className}`}
    >
      {!editMode && !windowDragLocked && (
        <div
          data-tauri-drag-region
          className="absolute inset-x-0 top-0 z-0 h-14"
        />
      )}

      {sortedLayers.map((layer) => {
        if (!layer.visible) return null;
        const state = resolvedMap.get(layer.id);
        if (!state) return null;

        const isHidden = state.hiddenByFocus || state.hiddenByCondition;
        if (state.hiddenByCondition && (!editMode || !showGhostedInEdit)) {
          return null;
        }
        if (state.hiddenByFocus && editMode && !showGhostedInEdit) {
          return null;
        }

        const effectiveOpacity = isHidden
          ? editMode
            ? 0.18
            : 0
          : state.opacity;
        const backdropClass =
          layer.style.backdrop === "glass"
            ? "bg-surface/55 backdrop-blur-md ring-1 ring-border/40"
            : layer.style.backdrop === "solid"
              ? "bg-surface/92 ring-1 ring-border/55 shadow-xl"
              : "";

        const alignClass =
          layer.style.align === "left"
            ? "items-start text-left justify-start"
            : layer.style.align === "right"
              ? "items-end text-right justify-end"
              : "items-center text-center justify-center";

        return (
          <div
            key={layer.id}
            data-np-layer-id={layer.id}
            style={{
              position: "absolute",
              left: `${state.rect.x}px`,
              top: `${state.rect.y}px`,
              width: `${state.rect.width}px`,
              height: `${state.rect.height}px`,
              zIndex: layer.zIndex,
              opacity: effectiveOpacity,
              transform:
                state.scale !== 1 ? `scale(${state.scale})` : undefined,
              transformOrigin: "center center",
              borderRadius: `${layer.style.borderRadius}px`,
              padding:
                layer.style.padding > 0 ? `${layer.style.padding}px` : undefined,
              transition: disableTransitions
                ? "none"
                : "left 420ms cubic-bezier(0.22,1,0.36,1), top 420ms cubic-bezier(0.22,1,0.36,1), width 420ms cubic-bezier(0.22,1,0.36,1), height 420ms cubic-bezier(0.22,1,0.36,1), opacity 380ms ease, transform 420ms cubic-bezier(0.22,1,0.36,1)",
              pointerEvents: editMode || isHidden ? "none" : "auto",
            }}
            className={`flex flex-col ${alignClass} ${backdropClass}`}
          >
            <div
              className={`flex h-full w-full min-h-0 min-w-0 flex-col ${alignClass} ${
                editMode ? "pointer-events-none select-none" : ""
              }`}
            >
              {renderSlot(layer, state)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
