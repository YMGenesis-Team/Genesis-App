import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  Check,
  Code,
  Copy,
  Crosshair,
  Eye,
  EyeSlash,
  FloppyDisk,
  Link,
  Lock,
  PencilSimple,
  Plus,
  SidebarSimple,
  SlidersHorizontal,
  SquaresFour,
  Stack,
  Trash,
  X,
} from "../../icons";
import { useAppStore } from "../../store/appStore";
import { NowPlayingCustomRenderer } from "./NowPlayingCustomRenderer";
import {
  ALL_ANCHOR_POINTS,
  ALL_NP_BLOCK_KINDS,
  ALL_NP_LAYER_BUTTON_IDS,
  buildBuiltinNpTemplate,
  cloneLayoutConfig,
  computeAnchorOffsetForPosition,
  computeResizeSnap,
  computeSnap,
  createDefaultLayer,
  exportNpLayoutJson,
  getDescendantLayerIds,
  getEffectiveLayerSpec,
  getRectAnchorCoords,
  getValidAnchorTargets,
  parseNpLayoutJson,
  reanchorLayerPreservingPosition,
  resolveLayoutRects,
  type AnchorPoint,
  type BuiltinNpTemplateId,
  type CanvasSize,
  type LayerAnchor,
  type LayoutContextState,
  type LayoutRect,
  type NpButtonLayerId,
  type NpCustomLayoutConfig,
  type NpFocusBehavior,
  type NpLayerAlign,
  type NpLayerBackdrop,
  type NpLayerKind,
  type NpLayoutLayer,
  type NpResizeHandle,
  type NpVisibilityCondition,
  type ResolvedLayerState,
  type SnapGuide,
} from "./npCustomLayout";
import {
  ANCHOR_POINT_LABELS,
  BACKDROP_LABELS,
  BUILTIN_TEMPLATE_META,
  FOCUS_BEHAVIOR_LABELS,
  NP_BLOCK_LABELS,
  NP_BUTTON_LABELS,
  VISIBILITY_LABELS,
  getLayerDisplayName,
} from "./npCustomLayoutLabels";

type ResizeHandle = NpResizeHandle;

interface DragState {
  mode: "move" | "resize";
  handle?: ResizeHandle;
  layerId: string;
  startPointerX: number;
  startPointerY: number;
  startRect: LayoutRect;
  startAnchor: LayerAnchor;
  startScale: number;
  editingFocus: boolean;
  initialDraft: NpCustomLayoutConfig;
  snapOtherRects: LayoutRect[];
  startResolvedMap: Map<string, ResolvedLayerState>;
}

interface EditorHistoryState {
  draft: NpCustomLayoutConfig;
  past: NpCustomLayoutConfig[];
  future: NpCustomLayoutConfig[];
}

const MAX_HISTORY = 60;

const HANDLE_CURSORS: Record<ResizeHandle, string> = {
  nw: "nwse-resize",
  n: "ns-resize",
  ne: "nesw-resize",
  e: "ew-resize",
  se: "nwse-resize",
  s: "ns-resize",
  sw: "nesw-resize",
  w: "ew-resize",
};

function AnchorPointGrid({
  value,
  onChange,
  label,
}: {
  value: AnchorPoint;
  onChange: (pt: AnchorPoint) => void;
  label: string;
}) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-medium text-muted">{label}</div>
      <div className="grid w-fit grid-cols-3 gap-1 rounded-lg bg-bg/50 p-1.5 ring-1 ring-border/40">
        {ALL_ANCHOR_POINTS.map((pt) => {
          const active = pt === value;
          return (
            <button
              key={pt}
              type="button"
              title={ANCHOR_POINT_LABELS[pt]}
              aria-label={ANCHOR_POINT_LABELS[pt]}
              onClick={() => onChange(pt)}
              className={`h-4 w-4 rounded-sm transition-all ${
                active
                  ? "scale-110 bg-accent shadow-sm ring-2 ring-accent/40"
                  : "bg-fg/20 hover:bg-fg/45"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

export function NowPlayingLayoutEditor({
  renderSlot,
  backdropNode,
}: {
  renderSlot: (layer: NpLayoutLayer, state: ResolvedLayerState) => ReactNode;
  backdropNode?: ReactNode;
}) {
  const {
    npCustomLayout,
    npCustomPresets,
    npActivePresetId,
    setNpCustomLayout,
    saveNpCustomPreset,
    updateNpCustomPreset,
    deleteNpCustomPreset,
    applyNpCustomPreset,
    closeNpLayoutEditor,
  } = useAppStore(
    useShallow((s) => ({
      npCustomLayout: s.npCustomLayout,
      npCustomPresets: s.npCustomPresets,
      npActivePresetId: s.npActivePresetId,
      setNpCustomLayout: s.setNpCustomLayout,
      saveNpCustomPreset: s.saveNpCustomPreset,
      updateNpCustomPreset: s.updateNpCustomPreset,
      deleteNpCustomPreset: s.deleteNpCustomPreset,
      applyNpCustomPreset: s.applyNpCustomPreset,
      closeNpLayoutEditor: s.closeNpLayoutEditor,
    })),
  );

  // Atomic history state (undo / redo) — StrictMode safe with zero nested setState
  const [history, setHistory] = useState<EditorHistoryState>(() => ({
    draft: cloneLayoutConfig(npCustomLayout),
    past: [],
    future: [],
  }));
  const { draft, past, future } = history;
  const [pendingActivePresetId, setPendingActivePresetId] = useState<string | null>(
    () => npActivePresetId,
  );
  const dragHistoryRecordedRef = useRef(false);
  const sliderHistoryRecordedRef = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(
    () => npCustomLayout.layers[0]?.id ?? null,
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [previewFocus, setPreviewFocus] = useState(false);
  const [previewContext, setPreviewContext] = useState<"base" | "lyrics" | "queue">("base");
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [showGhosted, setShowGhosted] = useState(true);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<"position" | "style" | "behavior">("position");
  const [advancedAnchorsOpen, setAdvancedAnchorsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [addTab, setAddTab] = useState<"blocks" | "buttons">("blocks");
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renamePresetText, setRenamePresetText] = useState("");
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonCopied, setJsonCopied] = useState(false);
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [dragging, setDragging] = useState<DragState | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState<CanvasSize>(() => ({
    width: typeof window !== "undefined" ? Math.max(320, window.innerWidth - 576) : 960,
    height: typeof window !== "undefined" ? Math.max(240, window.innerHeight - 96) : 640,
  }));
  const [canvasSize, setCanvasSize] = useState<CanvasSize>(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => {
      setCanvasSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [leftOpen, rightOpen]);

  const stageScale = useMemo(() => {
    const padX = 28;
    const padY = 28;
    const sx = (viewportSize.width - padX) / Math.max(1, canvasSize.width);
    const sy = (viewportSize.height - padY) / Math.max(1, canvasSize.height);
    return Math.min(1, Math.max(0.22, Math.min(sx, sy)));
  }, [viewportSize, canvasSize]);

  const stageScaleRef = useRef(stageScale);
  stageScaleRef.current = stageScale;

  const layoutCtx = useMemo<LayoutContextState>(
    () => ({
      hasLyrics: previewContext === "lyrics",
      hasQueue: previewContext === "queue",
      inFocus: previewFocus,
    }),
    [previewContext, previewFocus],
  );

  const resolvedMap = useMemo(
    () => resolveLayoutRects(draft.layers, canvasSize, layoutCtx),
    [draft.layers, canvasSize, layoutCtx],
  );

  const selectedLayer = useMemo(
    () => draft.layers.find((l) => l.id === selectedId) ?? null,
    [draft.layers, selectedId],
  );

  const selectedResolved = selectedId ? resolvedMap.get(selectedId) ?? null : null;

  const commitDraft = useCallback(
    (updater: (prev: NpCustomLayoutConfig) => NpCustomLayoutConfig, recordHistory = true) => {
      setHistory((h) => {
        const next = updater(h.draft);
        if (next === h.draft) return h;
        if (!recordHistory) {
          return { ...h, draft: next };
        }
        return {
          draft: next,
          past: [...h.past.slice(-(MAX_HISTORY - 1)), cloneLayoutConfig(h.draft)],
          future: [],
        };
      });
    },
    [],
  );

  const pushHistorySnapshot = useCallback((snapshot: NpCustomLayoutConfig) => {
    setHistory((h) => ({
      ...h,
      past: [...h.past.slice(-(MAX_HISTORY - 1)), cloneLayoutConfig(snapshot)],
      future: [],
    }));
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        draft: previous,
        past: h.past.slice(0, -1),
        future: [cloneLayoutConfig(h.draft), ...h.future.slice(0, MAX_HISTORY - 1)],
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        draft: next,
        past: [...h.past.slice(-(MAX_HISTORY - 1)), cloneLayoutConfig(h.draft)],
        future: h.future.slice(1),
      };
    });
  }, []);

  const beginSliderHistory = useCallback(() => {
    if (sliderHistoryRecordedRef.current) return;
    sliderHistoryRecordedRef.current = true;
    setHistory((h) => ({
      ...h,
      past: [...h.past.slice(-(MAX_HISTORY - 1)), cloneLayoutConfig(h.draft)],
      future: [],
    }));
  }, []);

  const endSliderHistory = useCallback(() => {
    sliderHistoryRecordedRef.current = false;
  }, []);

  const updateLayer = useCallback(
    (
      layerId: string,
      updater: (layer: NpLayoutLayer) => NpLayoutLayer,
      recordHistory = true,
    ) => {
      commitDraft(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => (l.id === layerId ? updater(l) : l)),
        }),
        recordHistory,
      );
    },
    [commitDraft],
  );

  const deleteLayer = useCallback(
    (layerId: string) => {
      commitDraft((prev) => {
        const remaining = prev.layers.filter((l) => l.id !== layerId);
        // Re-anchor any children of deleted layer to screen center preserving position
        const nextLayers = remaining.map((l) => {
          let next = l;
          if (l.anchor.type === "element" && l.anchor.targetId === layerId) {
            const re = reanchorLayerPreservingPosition(
              prev.layers,
              l.id,
              { type: "screen", point: "center", selfPoint: l.anchor.selfPoint },
              canvasSize,
              { ...layoutCtx, inFocus: false },
            );
            if (re) next = { ...next, anchor: re };
          }
          if (
            l.focusOverride &&
            l.focusOverride.anchor.type === "element" &&
            l.focusOverride.anchor.targetId === layerId
          ) {
            const re = reanchorLayerPreservingPosition(
              prev.layers,
              l.id,
              {
                type: "screen",
                point: "center",
                selfPoint: l.focusOverride.anchor.selfPoint,
              },
              canvasSize,
              { ...layoutCtx, inFocus: true },
            );
            if (re && next.focusOverride) {
              next = {
                ...next,
                focusOverride: { ...next.focusOverride, anchor: re },
              };
            }
          }
          return next;
        });
        return { ...prev, layers: nextLayers };
      });
      setSelectedId((cur) => (cur === layerId ? null : cur));
    },
    [commitDraft, canvasSize, layoutCtx],
  );

  const duplicateLayer = useCallback(
    (layerId: string) => {
      const src = draft.layers.find((l) => l.id === layerId);
      if (!src) return;
      const clone: NpLayoutLayer = JSON.parse(JSON.stringify(src)) as NpLayoutLayer;
      clone.id = `${src.kind}_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 5)}`;
      clone.zIndex = Math.min(200, src.zIndex + 1);
      clone.anchor = {
        ...clone.anchor,
        offsetX: clone.anchor.offsetX + 20,
        offsetY: clone.anchor.offsetY + 20,
      };
      commitDraft((prev) => ({
        ...prev,
        layers: [...prev.layers, clone],
      }));
      setSelectedId(clone.id);
    },
    [draft.layers, commitDraft],
  );

  const addLayer = useCallback(
    (kind: NpLayerKind, buttonId?: NpButtonLayerId) => {
      const maxZ = draft.layers.reduce((m, l) => Math.max(m, l.zIndex), 10);
      const layer = createDefaultLayer(kind, {
        buttonId,
        zIndex: Math.min(200, maxZ + 1),
      });
      commitDraft((prev) => ({
        ...prev,
        layers: [...prev.layers, layer],
      }));
      setSelectedId(layer.id);
      setAddPanelOpen(false);
    },
    [draft.layers, commitDraft],
  );

  const enableCustomFocusForLayer = useCallback(
    (layerId: string) => {
      updateLayer(layerId, (l) => ({
        ...l,
        focusBehavior: "custom",
        focusOverride: l.focusOverride ?? {
          anchor: { ...l.anchor },
          width: l.width,
          height: l.height,
          scale: l.style.scale,
          opacity: l.style.opacity,
        },
      }));
    },
    [updateLayer],
  );

  // Keyboard shortcuts: Undo/Redo, Arrow nudge (1px / Shift 10px), Delete, Duplicate, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      const mod = e.ctrlKey || e.metaKey;
      const isZ = e.code === "KeyZ" || e.key.toLowerCase() === "z";
      const isY = e.code === "KeyY" || e.key.toLowerCase() === "y";
      const isD = e.code === "KeyD" || e.key.toLowerCase() === "d";
      if (mod && isZ && !e.shiftKey) {
        if (isInput) return;
        e.preventDefault();
        handleUndo();
        return;
      }
      if (mod && (isY || (isZ && e.shiftKey))) {
        if (isInput) return;
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && isD && selectedId && !isInput) {
        e.preventDefault();
        duplicateLayer(selectedId);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (jsonModalOpen) {
          setJsonModalOpen(false);
        } else if (presetsOpen) {
          setPresetsOpen(false);
        } else if (addPanelOpen) {
          setAddPanelOpen(false);
        } else if (selectedId) {
          setSelectedId(null);
        }
        return;
      }

      if (isInput || !selectedId) return;
      const layer = draft.layers.find((l) => l.id === selectedId);
      if (!layer || layer.locked) return;

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteLayer(selectedId);
        return;
      }

      const step = e.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else return;

      e.preventDefault();
      if (previewFocus && layer.focusBehavior !== "custom") {
        // Do not silently mutate normal-mode coordinates while previewing focus
        return;
      }
      const editingFocus = previewFocus && layer.focusBehavior === "custom";
      updateLayer(selectedId, (l) => {
        if (editingFocus) {
          const fo = l.focusOverride ?? {
            anchor: { ...l.anchor },
            width: l.width,
            height: l.height,
            scale: l.style.scale,
            opacity: l.style.opacity,
          };
          return {
            ...l,
            focusOverride: {
              ...fo,
              anchor: {
                ...fo.anchor,
                offsetX: fo.anchor.offsetX + dx,
                offsetY: fo.anchor.offsetY + dy,
              },
            },
          };
        }
        return {
          ...l,
          anchor: {
            ...l.anchor,
            offsetX: l.anchor.offsetX + dx,
            offsetY: l.anchor.offsetY + dy,
          },
        };
      });
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    selectedId,
    draft.layers,
    previewFocus,
    jsonModalOpen,
    presetsOpen,
    addPanelOpen,
    handleUndo,
    handleRedo,
    deleteLayer,
    duplicateLayer,
    updateLayer,
  ]);

  // Pointer drag / resize handling
  const startDrag = (
    e: ReactPointerEvent,
    layer: NpLayoutLayer,
    mode: "move" | "resize",
    handle?: ResizeHandle,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(layer.id);
    if (layer.locked) return;
    const state = resolvedMap.get(layer.id);
    if (!state) return;

    const editingFocus = previewFocus && layer.focusBehavior === "custom";
    if (previewFocus && layer.focusBehavior !== "custom") {
      // Cannot drag hidden/non-custom layer while in focus preview
      return;
    }

    const activeAnchor =
      editingFocus && layer.focusOverride ? layer.focusOverride.anchor : layer.anchor;

    // Exclude this layer AND all its transitive anchored descendants from snap targets
    // so dragging a parent never snaps to its own moving children.
    const descendants = getDescendantLayerIds(draft.layers, layer.id, editingFocus);
    const snapOtherRects: LayoutRect[] = [];
    for (const [id, st] of resolvedMap.entries()) {
      if (id === layer.id || descendants.has(id)) continue;
      if (!st.layer.visible || st.hiddenByFocus || st.hiddenByCondition) continue;
      snapOtherRects.push(st.rect);
    }

    dragHistoryRecordedRef.current = false;
    setDragging({
      mode,
      handle,
      layerId: layer.id,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      startRect: { ...state.rect },
      startAnchor: { ...activeAnchor },
      startScale: state.scale || 1,
      editingFocus,
      initialDraft: cloneLayoutConfig(draft),
      snapOtherRects,
      startResolvedMap: new Map(resolvedMap),
    });
  };

  useEffect(() => {
    if (!dragging) return;

    const onPointerMove = (e: PointerEvent) => {
      const scale = Math.max(0.2, stageScaleRef.current);
      const dx = (e.clientX - dragging.startPointerX) / scale;
      const dy = (e.clientY - dragging.startPointerY) / scale;
      if (dx === 0 && dy === 0) return;

      // Record undo snapshot lazily on first actual movement so simple clicks don't pollute history
      if (!dragHistoryRecordedRef.current) {
        dragHistoryRecordedRef.current = true;
        pushHistorySnapshot(dragging.initialDraft);
      }

      if (dragging.mode === "move") {
        const rawRect: LayoutRect = {
          x: dragging.startRect.x + dx,
          y: dragging.startRect.y + dy,
          width: dragging.startRect.width,
          height: dragging.startRect.height,
        };

        let finalX = rawRect.x;
        let finalY = rawRect.y;

        if (snapEnabled && !e.altKey) {
          const snapped = computeSnap(rawRect, canvasSize, dragging.snapOtherRects, {
            threshold: 7,
            gridSize: 16,
            snapToGrid: showGrid,
            snapToEdges: true,
            snapToElements: true,
          });
          finalX = snapped.x;
          finalY = snapped.y;
          setGuides(snapped.guides);
        } else {
          setGuides([]);
        }

        const deltaX = Math.round(finalX - dragging.startRect.x);
        const deltaY = Math.round(finalY - dragging.startRect.y);

        updateLayer(
          dragging.layerId,
          (l) => {
            if (dragging.editingFocus) {
              const fo = l.focusOverride ?? {
                anchor: { ...l.anchor },
                width: l.width,
                height: l.height,
                scale: l.style.scale,
                opacity: l.style.opacity,
              };
              return {
                ...l,
                focusOverride: {
                  ...fo,
                  anchor: {
                    ...dragging.startAnchor,
                    offsetX: dragging.startAnchor.offsetX + deltaX,
                    offsetY: dragging.startAnchor.offsetY + deltaY,
                  },
                },
              };
            }
            return {
              ...l,
              anchor: {
                ...dragging.startAnchor,
                offsetX: dragging.startAnchor.offsetX + deltaX,
                offsetY: dragging.startAnchor.offsetY + deltaY,
              },
            };
          },
          false,
        );
      } else if (dragging.mode === "resize" && dragging.handle) {
        const h = dragging.handle;
        const invScale = dragging.startScale > 0 ? 1 / dragging.startScale : 1;
        const sdx = dx * invScale;
        const sdy = dy * invScale;

        let x = dragging.startRect.x;
        let y = dragging.startRect.y;
        let w = dragging.startRect.width;
        let height = dragging.startRect.height;

        if (h.includes("e")) w = Math.max(28, dragging.startRect.width + sdx);
        if (h.includes("s")) height = Math.max(24, dragging.startRect.height + sdy);
        if (h.includes("w")) {
          const nextW = Math.max(28, dragging.startRect.width - sdx);
          x = dragging.startRect.x + (dragging.startRect.width - nextW);
          w = nextW;
        }
        if (h.includes("n")) {
          const nextH = Math.max(24, dragging.startRect.height - sdy);
          y = dragging.startRect.y + (dragging.startRect.height - nextH);
          height = nextH;
        }

        let nextRect: LayoutRect = {
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(w),
          height: Math.round(height),
        };

        // Apply magnetic edge snapping when Shift aspect-lock is not active
        const isCorner = h.length === 2;
        if (e.shiftKey && isCorner && dragging.startRect.height > 0) {
          const aspect = dragging.startRect.width / dragging.startRect.height;
          const nextH = Math.max(24, Math.round(w / aspect));
          if (h.includes("n")) {
            y = dragging.startRect.y + (dragging.startRect.height - nextH);
          }
          nextRect = {
            x: Math.round(x),
            y: Math.round(y),
            width: Math.round(w),
            height: nextH,
          };
          setGuides([]);
        } else if (snapEnabled && !e.altKey && dragging.startScale === 1) {
          const snapped = computeResizeSnap(
            nextRect,
            h,
            canvasSize,
            dragging.snapOtherRects,
            {
              threshold: 7,
              gridSize: 16,
              snapToGrid: showGrid,
              snapToEdges: true,
              snapToElements: true,
            },
          );
          nextRect = snapped.rect;
          setGuides(snapped.guides);
        } else {
          setGuides([]);
        }

        const anchorBase =
          dragging.startAnchor.type === "element"
            ? {
                type: "element" as const,
                targetId: dragging.startAnchor.targetId,
                targetPoint: dragging.startAnchor.targetPoint,
                selfPoint: dragging.startAnchor.selfPoint,
              }
            : {
                type: "screen" as const,
                point: dragging.startAnchor.point,
                selfPoint: dragging.startAnchor.selfPoint,
              };

        const nextOffsets = computeAnchorOffsetForPosition(
          nextRect,
          anchorBase,
          canvasSize,
          dragging.startResolvedMap,
        );

        updateLayer(
          dragging.layerId,
          (l) => {
            const nextAnchor: LayerAnchor =
              anchorBase.type === "element"
                ? { ...anchorBase, ...nextOffsets }
                : { ...anchorBase, ...nextOffsets };
            if (dragging.editingFocus) {
              const fo = l.focusOverride ?? {
                anchor: { ...l.anchor },
                width: l.width,
                height: l.height,
                scale: l.style.scale,
                opacity: l.style.opacity,
              };
              return {
                ...l,
                focusOverride: {
                  ...fo,
                  width: nextRect.width,
                  height: nextRect.height,
                  anchor: nextAnchor,
                },
              };
            }
            return {
              ...l,
              width: nextRect.width,
              height: nextRect.height,
              anchor: nextAnchor,
            };
          },
          false,
        );
      }
    };

    const onPointerUp = () => {
      setDragging(null);
      setGuides([]);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [dragging, snapEnabled, showGrid, canvasSize, updateLayer, pushHistorySnapshot]);

  const handleSaveAndClose = () => {
    if (pendingActivePresetId && pendingActivePresetId !== npActivePresetId) {
      applyNpCustomPreset(pendingActivePresetId);
    }
    setNpCustomLayout(draft);
    closeNpLayoutEditor();
  };

  const handleLoadTemplate = (templateId: BuiltinNpTemplateId) => {
    const tpl = buildBuiltinNpTemplate(templateId);
    commitDraft(() => tpl);
    setSelectedId(tpl.layers[0]?.id ?? null);
    setPresetsOpen(false);
  };

  const handleSaveNewPreset = () => {
    const name = newPresetName.trim() || `Макет ${npCustomPresets.length + 1}`;
    saveNpCustomPreset(name, draft);
    setNewPresetName("");
  };

  const openJsonModal = () => {
    setJsonText(exportNpLayoutJson(draft));
    setJsonError(null);
    setJsonCopied(false);
    setJsonModalOpen(true);
  };

  const handleImportJson = () => {
    const res = parseNpLayoutJson(jsonText);
    if (!res.ok) {
      setJsonError(res.error);
      return;
    }
    commitDraft(() => res.layout);
    setSelectedId(res.layout.layers[0]?.id ?? null);
    setJsonModalOpen(false);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setJsonCopied(true);
      window.setTimeout(() => setJsonCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  // Compute anchor connector line for selected layer
  const anchorVisual = useMemo(() => {
    if (!selectedLayer || !selectedResolved) return null;
    const anchor = selectedResolved.anchor;
    const selfPt = getRectAnchorCoords(selectedResolved.rect, anchor.selfPoint);
    if (anchor.type === "element") {
      const parent = resolvedMap.get(anchor.targetId);
      if (!parent) return null;
      const targetPt = getRectAnchorCoords(parent.rect, anchor.targetPoint);
      return { from: targetPt, to: selfPt, isElement: true };
    }
    const screenPt = getRectAnchorCoords(
      { x: 0, y: 0, width: canvasSize.width, height: canvasSize.height },
      anchor.point,
    );
    return { from: screenPt, to: selfPt, isElement: false };
  }, [selectedLayer, selectedResolved, resolvedMap, canvasSize]);

  // Sorted layers for Layers Panel (top zIndex first)
  const layersForList = useMemo(
    () => [...draft.layers].sort((a, b) => b.zIndex - a.zIndex),
    [draft.layers],
  );

  // Active editing spec for inspector
  const inspectorEditingFocus = Boolean(
    selectedLayer && previewFocus && selectedLayer.focusBehavior === "custom",
  );
  const inspectorFocusLocked = Boolean(
    selectedLayer && previewFocus && selectedLayer.focusBehavior !== "custom",
  );
  const inspectorSpec = selectedLayer
    ? getEffectiveLayerSpec(selectedLayer, inspectorEditingFocus)
    : null;

  const validAnchorTargets = useMemo(() => {
    if (!selectedLayer) return [];
    return getValidAnchorTargets(draft.layers, selectedLayer.id, inspectorEditingFocus);
  }, [draft.layers, selectedLayer, inspectorEditingFocus]);

  const applyReanchor = (
    nextAnchorBase:
      | { type: "screen"; point: AnchorPoint; selfPoint: AnchorPoint }
      | {
          type: "element";
          targetId: string;
          targetPoint: AnchorPoint;
          selfPoint: AnchorPoint;
        },
    preservePosition = true,
    explicitOffset?: { offsetX: number; offsetY: number },
  ) => {
    if (!selectedLayer) return;
    let nextAnchor: LayerAnchor | null = null;
    if (preservePosition && !explicitOffset) {
      nextAnchor = reanchorLayerPreservingPosition(
        draft.layers,
        selectedLayer.id,
        nextAnchorBase,
        canvasSize,
        { ...layoutCtx, inFocus: inspectorEditingFocus },
      );
    } else {
      const off = explicitOffset ?? { offsetX: 0, offsetY: 0 };
      nextAnchor =
        nextAnchorBase.type === "element"
          ? { ...nextAnchorBase, ...off }
          : { ...nextAnchorBase, ...off };
    }
    if (!nextAnchor) return;

    updateLayer(selectedLayer.id, (l) => {
      if (inspectorEditingFocus && l.focusOverride) {
        return {
          ...l,
          focusOverride: { ...l.focusOverride, anchor: nextAnchor! },
        };
      }
      return { ...l, anchor: nextAnchor! };
    });
  };

  const alignSelectedToScreen = (
    axis: "left" | "center-x" | "right" | "top" | "center-y" | "bottom",
  ) => {
    if (!selectedLayer || !selectedResolved || inspectorFocusLocked) return;
    const w = selectedResolved.rect.width;
    const h = selectedResolved.rect.height;
    const pad = 28;
    let targetX = selectedResolved.rect.x;
    let targetY = selectedResolved.rect.y;
    if (axis === "left") targetX = pad;
    if (axis === "center-x") targetX = (canvasSize.width - w) / 2;
    if (axis === "right") targetX = canvasSize.width - w - pad;
    if (axis === "top") targetY = pad;
    if (axis === "center-y") targetY = (canvasSize.height - h) / 2;
    if (axis === "bottom") targetY = canvasSize.height - h - pad;

    const anchor = inspectorSpec?.anchor;
    if (!anchor) return;
    const parentRect: LayoutRect =
      anchor.type === "element"
        ? resolvedMap.get(anchor.targetId)?.rect ?? {
            x: 0,
            y: 0,
            width: canvasSize.width,
            height: canvasSize.height,
          }
        : { x: 0, y: 0, width: canvasSize.width, height: canvasSize.height };
    const parentPt = anchor.type === "element" ? anchor.targetPoint : anchor.point;
    const pCoords = getRectAnchorCoords(parentRect, parentPt);
    const selfLocal = getRectAnchorCoords({ x: 0, y: 0, width: w, height: h }, anchor.selfPoint);
    const nextOffsetX = Math.round(targetX + selfLocal.x - pCoords.x);
    const nextOffsetY = Math.round(targetY + selfLocal.y - pCoords.y);

    updateLayer(selectedLayer.id, (l) => {
      if (inspectorEditingFocus && l.focusOverride) {
        return {
          ...l,
          focusOverride: {
            ...l.focusOverride,
            anchor: { ...l.focusOverride.anchor, offsetX: nextOffsetX, offsetY: nextOffsetY },
          },
        };
      }
      return {
        ...l,
        anchor: { ...l.anchor, offsetX: nextOffsetX, offsetY: nextOffsetY },
      };
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex select-none flex-col overflow-hidden bg-bg/95 backdrop-blur-md"
      onPointerDown={() => {
        setPresetsOpen(false);
        setMoreMenuOpen(false);
      }}
    >
      {/* STUDIO TOP TOOLBAR */}
      <header
        onPointerDown={(e) => e.stopPropagation()}
        className="z-[350] flex h-13 shrink-0 items-center justify-between gap-2 border-b border-border/50 bg-bg/92 px-3"
      >
        {/* Left: Layers toggle + Templates/Presets */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            title="Показать / скрыть панель слоёв"
            className={`flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
              leftOpen
                ? "bg-accent/20 text-accent ring-1 ring-accent/35"
                : "text-muted hover:bg-hover hover:text-fg"
            }`}
          >
            <Stack size={15} weight="duotone" />
            <span>Слои</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false);
                setPresetsOpen((v) => !v);
              }}
              className="flex h-8 items-center gap-1.5 rounded-xl bg-surface/80 px-3 text-xs font-semibold text-fg ring-1 ring-border/50 transition-colors hover:bg-surface-2"
            >
              <FloppyDisk size={14} weight="duotone" className="text-accent" />
              <span>Шаблоны</span>
            </button>

            {presetsOpen && (
              <div className="absolute left-0 top-10 z-[360] w-80 rounded-2xl bg-bg/95 p-3 shadow-2xl backdrop-blur-xl ring-1 ring-border/60">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                  Стартовые шаблоны
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BUILTIN_TEMPLATE_META.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleLoadTemplate(tpl.id)}
                      className="rounded-xl bg-surface/70 p-2 text-left ring-1 ring-border/40 transition-colors hover:bg-surface-2 hover:ring-accent/50"
                    >
                      <div className="text-xs font-semibold text-fg">{tpl.name}</div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] text-muted">
                        {tpl.description}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="my-3 h-px bg-border/40" />

                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                  Мои пресеты ({npCustomPresets.length})
                </div>
                <div className="mb-2 flex gap-1.5">
                  <input
                    type="text"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveNewPreset();
                    }}
                    placeholder="Название нового пресета…"
                    className="min-w-0 flex-1 rounded-xl bg-surface/80 px-2.5 py-1.5 text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                  />
                  <button
                    type="button"
                    onClick={handleSaveNewPreset}
                    className="rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90"
                  >
                    Сохранить
                  </button>
                </div>

                {npCustomPresets.length === 0 ? (
                  <div className="rounded-xl bg-surface/40 px-3 py-2 text-center text-[11px] text-muted">
                    Пока нет сохранённых пресетов
                  </div>
                ) : (
                  <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                    {npCustomPresets.map((p) => {
                      const isActive = p.id === pendingActivePresetId;
                      const isRenaming = renamingPresetId === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs ${
                            isActive
                              ? "bg-accent/15 ring-1 ring-accent/40"
                              : "bg-surface/55 hover:bg-surface"
                          }`}
                        >
                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              value={renamePresetText}
                              onChange={(e) => setRenamePresetText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  updateNpCustomPreset(p.id, { name: renamePresetText });
                                  setRenamingPresetId(null);
                                } else if (e.key === "Escape") {
                                  setRenamingPresetId(null);
                                }
                              }}
                              onBlur={() => {
                                updateNpCustomPreset(p.id, { name: renamePresetText });
                                setRenamingPresetId(null);
                              }}
                              className="min-w-0 flex-1 rounded bg-bg px-1.5 py-0.5 text-xs text-fg outline-none ring-1 ring-accent"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPendingActivePresetId(p.id);
                                commitDraft(() => cloneLayoutConfig(p.layout));
                                setSelectedId(p.layout.layers[0]?.id ?? null);
                                setPresetsOpen(false);
                              }}
                              className="min-w-0 flex-1 truncate text-left font-medium text-fg"
                            >
                              {p.name}
                            </button>
                          )}
                          <button
                            type="button"
                            title="Перезаписать текущим макетом"
                            onClick={() => updateNpCustomPreset(p.id, { layout: draft })}
                            className="flex h-6 w-6 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg"
                          >
                            <FloppyDisk size={13} />
                          </button>
                          <button
                            type="button"
                            title="Переименовать"
                            onClick={() => {
                              setRenamingPresetId(p.id);
                              setRenamePresetText(p.name);
                            }}
                            className="flex h-6 w-6 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg"
                          >
                            <PencilSimple size={13} />
                          </button>
                          <button
                            type="button"
                            title="Удалить"
                            onClick={() => deleteNpCustomPreset(p.id)}
                            className="flex h-6 w-6 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-danger"
                          >
                            <Trash size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center: Preview State + Snap/Grid */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl bg-surface/70 p-0.5 ring-1 ring-border/40">
            <button
              type="button"
              onClick={() => setPreviewFocus(false)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                !previewFocus ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
              }`}
            >
              Обычный
            </button>
            <button
              type="button"
              onClick={() => setPreviewFocus(true)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                previewFocus ? "bg-accent text-accent-fg" : "text-muted hover:text-fg"
              }`}
            >
              Фокус
            </button>
          </div>

          <div className="flex items-center rounded-xl bg-surface/70 p-0.5 ring-1 ring-border/40">
            {(
              [
                { id: "base", label: "Без панелей" },
                { id: "lyrics", label: "С текстом" },
                { id: "queue", label: "С очередью" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreviewContext(opt.id)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  previewContext === opt.id
                    ? "bg-active text-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Undo/Redo, More menu, Inspector toggle, Cancel/Done */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            title="Отменить (Ctrl+Z)"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-30"
          >
            <ArrowCounterClockwise size={15} weight="bold" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="Повторить (Ctrl+Y)"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-30"
          >
            <ArrowClockwise size={15} weight="bold" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setPresetsOpen(false);
                setMoreMenuOpen((v) => !v);
              }}
              title="Дополнительные инструменты"
              className={`flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                moreMenuOpen
                  ? "bg-active text-fg"
                  : "text-muted hover:bg-hover hover:text-fg"
              }`}
            >
              <span>Ещё</span>
            </button>
            {moreMenuOpen && (
              <div className="absolute right-0 top-10 z-[360] w-60 rounded-2xl bg-bg/95 p-2 shadow-2xl backdrop-blur-xl ring-1 ring-border/60">
                <button
                  type="button"
                  onClick={() => setSnapEnabled((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-fg hover:bg-hover"
                >
                  <span className="flex items-center gap-2">
                    <Crosshair size={14} className={snapEnabled ? "text-accent" : "text-muted"} />
                    Магнитное прилипание
                  </span>
                  <span className={`text-[11px] font-bold ${snapEnabled ? "text-accent" : "text-muted"}`}>
                    {snapEnabled ? "Вкл" : "Выкл"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrid((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-fg hover:bg-hover"
                >
                  <span className="flex items-center gap-2">
                    <SquaresFour size={14} className={showGrid ? "text-accent" : "text-muted"} />
                    Сетка 16px
                  </span>
                  <span className={`text-[11px] font-bold ${showGrid ? "text-accent" : "text-muted"}`}>
                    {showGrid ? "Вкл" : "Выкл"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowGhosted((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-fg hover:bg-hover"
                >
                  <span className="flex items-center gap-2">
                    {showGhosted ? <Eye size={14} className="text-accent" /> : <EyeSlash size={14} className="text-muted" />}
                    Скрытые слои (призраки)
                  </span>
                  <span className={`text-[11px] font-bold ${showGhosted ? "text-accent" : "text-muted"}`}>
                    {showGhosted ? "Вкл" : "Выкл"}
                  </span>
                </button>
                <div className="my-1.5 h-px bg-border/40" />
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    openJsonModal();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-fg hover:bg-hover"
                >
                  <Code size={14} className="text-muted" />
                  <span>Экспорт / Импорт JSON</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            title="Показать / скрыть инспектор свойств"
            className={`flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
              rightOpen
                ? "bg-accent/20 text-accent ring-1 ring-accent/35"
                : "text-muted hover:bg-hover hover:text-fg"
            }`}
          >
            <SlidersHorizontal size={14} weight="bold" />
            <span>Инспектор</span>
          </button>

          <div className="mx-0.5 h-5 w-px bg-border/50" />

          <button
            type="button"
            onClick={closeNpLayoutEditor}
            className="flex h-8 items-center rounded-xl px-3 text-xs font-semibold text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSaveAndClose}
            className="flex h-8 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-bold text-accent-fg shadow transition-opacity hover:opacity-90"
          >
            <Check size={14} weight="bold" />
            <span>Готово</span>
          </button>
        </div>
      </header>

      {/* STUDIO WORKSPACE: Left Layers | Scaled Stage Viewport | Right Inspector */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* LEFT PANEL: LAYERS & ADD ELEMENT */}
      {leftOpen && (
        <aside
          onPointerDown={(e) => e.stopPropagation()}
          className="z-[340] flex w-64 shrink-0 flex-col overflow-hidden border-r border-border/50 bg-bg/88"
        >
          <div className="flex items-center justify-between border-b border-border/40 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-fg">
              <Stack size={14} weight="duotone" className="text-accent" />
              <span>Слои ({draft.layers.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setAddPanelOpen((v) => !v)}
              className="flex items-center gap-1 rounded-lg bg-accent px-2 py-1 text-[11px] font-bold text-accent-fg hover:opacity-90"
            >
              <Plus size={12} weight="bold" />
              <span>Добавить</span>
            </button>
          </div>

          {addPanelOpen && (
            <div className="border-b border-border/40 bg-surface/55 p-2.5">
              <div className="mb-2 flex rounded-lg bg-bg/60 p-0.5">
                <button
                  type="button"
                  onClick={() => setAddTab("blocks")}
                  className={`flex-1 rounded-md py-1 text-[11px] font-semibold ${
                    addTab === "blocks" ? "bg-active text-fg" : "text-muted"
                  }`}
                >
                  Блоки
                </button>
                <button
                  type="button"
                  onClick={() => setAddTab("buttons")}
                  className={`flex-1 rounded-md py-1 text-[11px] font-semibold ${
                    addTab === "buttons" ? "bg-active text-fg" : "text-muted"
                  }`}
                >
                  Кнопки
                </button>
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto pr-0.5">
                {addTab === "blocks"
                  ? ALL_NP_BLOCK_KINDS.map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => addLayer(kind)}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-fg/90 hover:bg-hover"
                      >
                        <span className="truncate">{NP_BLOCK_LABELS[kind]}</span>
                        <Plus size={12} className="shrink-0 text-accent" />
                      </button>
                    ))
                  : ALL_NP_LAYER_BUTTON_IDS.map((btnId) => (
                      <button
                        key={btnId}
                        type="button"
                        onClick={() => addLayer("button", btnId)}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-fg/90 hover:bg-hover"
                      >
                        <span className="truncate">{NP_BUTTON_LABELS[btnId]}</span>
                        <Plus size={12} className="shrink-0 text-accent" />
                      </button>
                    ))}
              </div>
            </div>
          )}

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {layersForList.map((layer) => {
              const isSelected = layer.id === selectedId;
              return (
                <div
                  key={layer.id}
                  onClick={() => setSelectedId(layer.id)}
                  className={`group flex cursor-pointer items-center gap-1 rounded-xl px-2 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? "bg-accent/20 text-fg ring-1 ring-accent/50"
                      : "text-fg/80 hover:bg-surface/70"
                  }`}
                >
                  <button
                    type="button"
                    title={layer.visible ? "Скрыть слой" : "Показать слой"}
                    onClick={(e) => {
                      e.stopPropagation();
                      updateLayer(layer.id, (l) => ({ ...l, visible: !l.visible }));
                    }}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                      layer.visible
                        ? "text-muted hover:text-fg"
                        : "text-danger/70 hover:text-danger"
                    }`}
                  >
                    {layer.visible ? <Eye size={13} /> : <EyeSlash size={13} />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate font-medium ${
                        !layer.visible ? "line-through opacity-50" : ""
                      }`}
                    >
                      {getLayerDisplayName(layer)}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-muted">
                      <span>z:{layer.zIndex}</span>
                      {layer.anchor.type === "element" && (
                        <span className="inline-flex items-center gap-0.5 text-accent">
                          <Link size={9} />
                          привязан
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center opacity-70 group-hover:opacity-100">
                    <button
                      type="button"
                      title="Выше (z-index +1)"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, (l) => ({
                          ...l,
                          zIndex: Math.min(200, l.zIndex + 1),
                        }));
                      }}
                      className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      title="Ниже (z-index -1)"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, (l) => ({
                          ...l,
                          zIndex: Math.max(0, l.zIndex - 1),
                        }));
                      }}
                      className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-hover hover:text-fg"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      title={layer.locked ? "Разблокировать" : "Заблокировать"}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, (l) => ({ ...l, locked: !l.locked }));
                      }}
                      className={`flex h-5 w-5 items-center justify-center rounded hover:bg-hover ${
                        layer.locked ? "text-accent" : "text-muted hover:text-fg"
                      }`}
                    >
                      <Lock size={11} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-border/40 px-3 py-2 text-[10px] text-muted">
            Стрелки: сдвиг 1px (Shift: 10px) · Alt: без магнита
          </div>
        </aside>
      )}

      {/* CENTER: SCALED STAGE VIEWPORT (automatically shrinks & shifts when panels open) */}
      <div
        ref={viewportRef}
        onPointerDown={() => {
          setSelectedId(null);
          setPresetsOpen(false);
          setMoreMenuOpen(false);
        }}
        className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden bg-bg/60 p-4"
      >
        <div
          style={{
            width: `${Math.round(canvasSize.width * stageScale)}px`,
            height: `${Math.round(canvasSize.height * stageScale)}px`,
          }}
          className={`relative shrink-0 overflow-hidden rounded-2xl bg-bg shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-border-strong/70 ${
            dragging ? "" : "transition-[width,height] duration-200 ease-out"
          }`}
        >
          <div
            style={{
              width: `${canvasSize.width}px`,
              height: `${canvasSize.height}px`,
              transform: `scale(${stageScale})`,
              transformOrigin: "top left",
            }}
            className="relative overflow-hidden"
          >
            {/* Live backdrop scaled together with the preview frame */}
            {backdropNode && (
              <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
                {backdropNode}
              </div>
            )}

            {/* Live Now Playing Renderer */}
            <NowPlayingCustomRenderer
              layout={draft}
              ctx={layoutCtx}
              renderSlot={renderSlot}
              canvasSize={canvasSize}
              disableTransitions={Boolean(dragging)}
              editMode
              showGhostedInEdit={showGhosted}
              className="z-10"
            />

            {/* Optional 16px Grid Overlay */}
            {showGrid && (
              <div
                aria-hidden="true"
                style={{
                  backgroundImage:
                    "radial-gradient(rgba(255,255,255,0.18) 1px, transparent 1px)",
                  backgroundSize: "16px 16px",
                }}
                className="pointer-events-none absolute inset-0 z-[205]"
              />
            )}

            {/* Anchor Connector & Snap Guides SVG Overlay */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[215] h-full w-full"
            >
              {anchorVisual && (
                <g>
                  <line
                    x1={anchorVisual.from.x}
                    y1={anchorVisual.from.y}
                    x2={anchorVisual.to.x}
                    y2={anchorVisual.to.y}
                    stroke={anchorVisual.isElement ? "rgb(var(--accent-rgb))" : "rgba(255,255,255,0.5)"}
                    strokeWidth={1.5 / Math.max(0.35, stageScale)}
                    strokeDasharray="5 4"
                  />
                  <circle
                    cx={anchorVisual.from.x}
                    cy={anchorVisual.from.y}
                    r={4.5 / Math.max(0.45, stageScale)}
                    fill={anchorVisual.isElement ? "rgb(var(--accent-rgb))" : "rgba(255,255,255,0.8)"}
                  />
                  <circle
                    cx={anchorVisual.to.x}
                    cy={anchorVisual.to.y}
                    r={4 / Math.max(0.45, stageScale)}
                    fill="none"
                    stroke="rgb(var(--accent-rgb))"
                    strokeWidth={2 / Math.max(0.45, stageScale)}
                  />
                </g>
              )}

              {guides.map((g, idx) =>
                g.orientation === "vertical" ? (
                  <line
                    key={`v-${idx}`}
                    x1={g.position}
                    y1={g.start}
                    x2={g.position}
                    y2={g.end}
                    stroke={g.kind === "center" ? "#f43f5e" : "rgb(var(--accent-rgb))"}
                    strokeWidth={1.5 / Math.max(0.4, stageScale)}
                    strokeDasharray={g.kind === "center" ? undefined : "5 4"}
                  />
                ) : (
                  <line
                    key={`h-${idx}`}
                    x1={g.start}
                    y1={g.position}
                    x2={g.end}
                    y2={g.position}
                    stroke={g.kind === "center" ? "#f43f5e" : "rgb(var(--accent-rgb))"}
                    strokeWidth={1.5 / Math.max(0.4, stageScale)}
                    strokeDasharray={g.kind === "center" ? undefined : "5 4"}
                  />
                ),
              )}
            </svg>

            {/* Interactive Layer Hitboxes, Hover Label, Selection Quick-Bar & Resize Handles */}
            <div className="pointer-events-none absolute inset-0 z-[210]">
              {draft.layers.map((layer) => {
                if (!layer.visible) return null;
                const state = resolvedMap.get(layer.id);
                if (!state) return null;

                const isSelected = layer.id === selectedId;
                const isHovered = layer.id === hoveredId;
                const isGhosted = state.hiddenByFocus || state.hiddenByCondition;
                if (isGhosted && !showGhosted && !isSelected) return null;

                const canMove =
                  !layer.locked &&
                  (!previewFocus || layer.focusBehavior === "custom");
                const visualW = state.rect.width * state.scale;
                const visualH = state.rect.height * state.scale;
                const visualX = state.rect.x + (state.rect.width - visualW) / 2;
                const visualY = state.rect.y + (state.rect.height - visualH) / 2;
                const invScale = 1 / Math.max(0.35, stageScale);
                const placeBarBelow = visualY < 56;

                return (
                  <div
                    key={`hit-${layer.id}`}
                    onPointerDown={(e) => startDrag(e, layer, "move")}
                    onPointerEnter={() => setHoveredId(layer.id)}
                    onPointerLeave={() =>
                      setHoveredId((cur) => (cur === layer.id ? null : cur))
                    }
                    style={{
                      position: "absolute",
                      left: `${visualX}px`,
                      top: `${visualY}px`,
                      width: `${visualW}px`,
                      height: `${visualH}px`,
                      zIndex: isSelected ? 300 : layer.zIndex,
                      cursor: layer.locked
                        ? "not-allowed"
                        : canMove
                          ? "move"
                          : "pointer",
                    }}
                    className={`pointer-events-auto rounded-md transition-shadow ${
                      isSelected
                        ? "ring-2 ring-accent shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                        : isHovered
                          ? "border border-dashed border-accent/70 bg-accent/[0.04]"
                          : isGhosted
                            ? "ring-1 ring-fg/15"
                            : "ring-1 ring-transparent"
                    }`}
                  >
                    {/* Hover / Selected Badge */}
                    {(isHovered && !isSelected) && (
                      <div
                        style={{
                          transform: `scale(${invScale})`,
                          transformOrigin: "bottom left",
                        }}
                        className="pointer-events-none absolute -top-7 left-0 flex items-center gap-1 whitespace-nowrap rounded-md bg-bg/92 px-2 py-0.5 text-[10px] font-semibold text-fg shadow-lg ring-1 ring-border/60"
                      >
                        <span>{getLayerDisplayName(layer)}</span>
                        {layer.locked && <Lock size={10} weight="bold" className="text-muted" />}
                      </div>
                    )}

                    {/* Floating Quick Action Bar on Selected Element */}
                    {isSelected && (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{
                          transform: `translateX(-50%) scale(${invScale})`,
                          transformOrigin: placeBarBelow ? "top center" : "bottom center",
                        }}
                        className={`pointer-events-auto absolute left-1/2 z-[320] flex items-center gap-0.5 whitespace-nowrap rounded-xl bg-bg/94 px-1.5 py-1 text-[10px] font-semibold text-fg shadow-2xl ring-1 ring-border-strong/70 backdrop-blur-md ${
                          placeBarBelow ? "top-[calc(100%+10px)]" : "bottom-[calc(100%+10px)]"
                        }`}
                      >
                        <span className="max-w-[130px] truncate px-1.5 text-accent">
                          {getLayerDisplayName(layer)}
                        </span>
                        <span className="h-3.5 w-px bg-border/60" />
                        <button
                          type="button"
                          title="Дублировать (Ctrl+D)"
                          onClick={() => duplicateLayer(layer.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-fg/80 hover:bg-hover hover:text-fg"
                        >
                          <Copy size={12} />
                        </button>
                        <button
                          type="button"
                          title="Слой выше"
                          onClick={() =>
                            updateLayer(layer.id, (l) => ({
                              ...l,
                              zIndex: Math.min(200, l.zIndex + 1),
                            }))
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-fg/80 hover:bg-hover hover:text-fg"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          title="Слой ниже"
                          onClick={() =>
                            updateLayer(layer.id, (l) => ({
                              ...l,
                              zIndex: Math.max(0, l.zIndex - 1),
                            }))
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-fg/80 hover:bg-hover hover:text-fg"
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          title="Скрыть слой"
                          onClick={() =>
                            updateLayer(layer.id, (l) => ({ ...l, visible: false }))
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-fg/80 hover:bg-hover hover:text-fg"
                        >
                          <EyeSlash size={12} />
                        </button>
                        <button
                          type="button"
                          title="Удалить слой"
                          onClick={() => deleteLayer(layer.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-fg/80 hover:bg-hover hover:text-danger"
                        >
                          <Trash size={12} />
                        </button>
                      </div>
                    )}

                    {/* Size pill */}
                    {isSelected && !placeBarBelow && (
                      <div
                        style={{
                          transform: `translateX(-50%) scale(${invScale})`,
                          transformOrigin: "top center",
                        }}
                        className="pointer-events-none absolute -bottom-7 left-1/2 whitespace-nowrap rounded bg-accent px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent-fg shadow"
                      >
                        {Math.round(state.rect.width)} × {Math.round(state.rect.height)}
                      </div>
                    )}

                    {/* 8 Resize Handles */}
                    {isSelected && canMove && (
                      <>
                        {(
                          [
                            { id: "nw", cls: "-left-2 -top-2" },
                            { id: "n", cls: "left-1/2 -top-2 -translate-x-1/2" },
                            { id: "ne", cls: "-right-2 -top-2" },
                            { id: "e", cls: "-right-2 top-1/2 -translate-y-1/2" },
                            { id: "se", cls: "-bottom-2 -right-2" },
                            { id: "s", cls: "-bottom-2 left-1/2 -translate-x-1/2" },
                            { id: "sw", cls: "-bottom-2 -left-2" },
                            { id: "w", cls: "-left-2 top-1/2 -translate-y-1/2" },
                          ] as Array<{ id: ResizeHandle; cls: string }>
                        ).map((h) => (
                          <div
                            key={h.id}
                            onPointerDown={(e) => startDrag(e, layer, "resize", h.id)}
                            style={{ cursor: HANDLE_CURSORS[h.id] }}
                            className={`absolute ${h.cls} h-3.5 w-3.5 rounded-sm border-2 border-accent bg-bg shadow-md transition-transform hover:scale-125`}
                          />
                        ))}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Viewport scale indicator */}
        <div className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-bg/80 px-2.5 py-1 font-mono text-[10px] font-semibold text-muted ring-1 ring-border/50 backdrop-blur-md">
          {Math.round(stageScale * 100)}% · {Math.round(canvasSize.width)}×{Math.round(canvasSize.height)}
        </div>
      </div>

      {/* RIGHT PANEL: INSPECTOR (3 clean tabs: Position / Style / Behavior) */}
      {rightOpen && (
        <aside
          onPointerDown={(e) => e.stopPropagation()}
          className="z-[340] flex w-80 shrink-0 flex-col overflow-hidden border-l border-border/50 bg-bg/88"
        >
          <div className="flex items-center justify-between border-b border-border/40 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-fg">
              <SlidersHorizontal size={14} weight="duotone" className="text-accent" />
              <span>Инспектор</span>
            </div>
            <button
              type="button"
              onClick={() => setRightOpen(false)}
              className="flex h-6 w-6 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg"
            >
              <SidebarSimple size={14} />
            </button>
          </div>

          {!selectedLayer || !inspectorSpec ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-muted">
              <p>Выберите любой элемент на холсте или в списке слоёв, чтобы настроить его позицию, привязки и стиль.</p>
            </div>
          ) : (
            <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
              {/* Layer header + actions */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={selectedLayer.label ?? ""}
                    placeholder={getLayerDisplayName({ ...selectedLayer, label: undefined })}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, (l) => ({
                        ...l,
                        label: e.target.value,
                      }))
                    }
                    className="min-w-0 flex-1 rounded-xl bg-surface/75 px-2.5 py-1.5 text-xs font-semibold text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                  />
                  <button
                    type="button"
                    title="Дублировать (Ctrl+D)"
                    onClick={() => duplicateLayer(selectedLayer.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface/75 text-muted ring-1 ring-border/40 hover:text-fg"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    title="Удалить слой"
                    onClick={() => deleteLayer(selectedLayer.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface/75 text-muted ring-1 ring-border/40 hover:text-danger"
                  >
                    <Trash size={14} />
                  </button>
                </div>

                {previewFocus && selectedLayer.focusBehavior !== "custom" && (
                  <div className="rounded-xl bg-accent/12 p-2.5 text-[11px] text-fg ring-1 ring-accent/35">
                    <div className="font-semibold">
                      Предпросмотр фокуса:{" "}
                      {FOCUS_BEHAVIOR_LABELS[selectedLayer.focusBehavior]}
                    </div>
                    <button
                      type="button"
                      onClick={() => enableCustomFocusForLayer(selectedLayer.id)}
                      className="mt-1.5 w-full rounded-lg bg-accent px-2.5 py-1 text-[11px] font-bold text-accent-fg hover:opacity-90"
                    >
                      Включить свою позицию в фокусе
                    </button>
                  </div>
                )}

                {/* 3 Clean Inspector Tabs */}
                <div className="flex rounded-xl bg-surface/75 p-0.5 ring-1 ring-border/45">
                  {(
                    [
                      { id: "position", label: "Позиция" },
                      { id: "style", label: "Стиль" },
                      { id: "behavior", label: "Поведение" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInspectorTab(tab.id)}
                      className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                        inspectorTab === tab.id
                          ? "bg-accent text-accent-fg shadow-sm"
                          : "text-muted hover:text-fg"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* TAB: POSITION */}
              {inspectorTab === "position" && (
                <div className={`space-y-4 ${inspectorFocusLocked ? "pointer-events-none opacity-45" : ""}`}>
                  {/* Quick screen align buttons */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Быстрое выравнивание
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "left", label: "Слева" },
                          { id: "center-x", label: "Центр гор." },
                          { id: "right", label: "Справа" },
                          { id: "top", label: "Сверху" },
                          { id: "center-y", label: "Центр верт." },
                          { id: "bottom", label: "Снизу" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => alignSelectedToScreen(opt.id)}
                          className="rounded-lg bg-surface/75 px-1.5 py-1.5 text-[10px] font-semibold text-fg/85 ring-1 ring-border/40 transition-colors hover:bg-surface-2 hover:text-fg"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Geometry */}
                  <div className="space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Координаты и размер {inspectorEditingFocus ? "(в фокусе)" : ""}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-muted">Смещение X (px)</span>
                    <input
                      type="number"
                      value={inspectorSpec.anchor.offsetX}
                      onChange={(e) => {
                        const val = Math.round(Number(e.target.value) || 0);
                        updateLayer(selectedLayer.id, (l) => {
                          if (inspectorEditingFocus && l.focusOverride) {
                            return {
                              ...l,
                              focusOverride: {
                                ...l.focusOverride,
                                anchor: { ...l.focusOverride.anchor, offsetX: val },
                              },
                            };
                          }
                          return { ...l, anchor: { ...l.anchor, offsetX: val } };
                        });
                      }}
                      className="w-full rounded-lg bg-surface/75 px-2 py-1 font-mono text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-muted">Смещение Y (px)</span>
                    <input
                      type="number"
                      value={inspectorSpec.anchor.offsetY}
                      onChange={(e) => {
                        const val = Math.round(Number(e.target.value) || 0);
                        updateLayer(selectedLayer.id, (l) => {
                          if (inspectorEditingFocus && l.focusOverride) {
                            return {
                              ...l,
                              focusOverride: {
                                ...l.focusOverride,
                                anchor: { ...l.focusOverride.anchor, offsetY: val },
                              },
                            };
                          }
                          return { ...l, anchor: { ...l.anchor, offsetY: val } };
                        });
                      }}
                      className="w-full rounded-lg bg-surface/75 px-2 py-1 font-mono text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-muted">Ширина (px)</span>
                    <input
                      type="number"
                      min={28}
                      max={2400}
                      value={inspectorSpec.width}
                      onChange={(e) => {
                        const val = Math.max(28, Math.min(2400, Math.round(Number(e.target.value) || 28)));
                        updateLayer(selectedLayer.id, (l) => {
                          if (inspectorEditingFocus && l.focusOverride) {
                            return {
                              ...l,
                              focusOverride: { ...l.focusOverride, width: val },
                            };
                          }
                          return { ...l, width: val };
                        });
                      }}
                      className="w-full rounded-lg bg-surface/75 px-2 py-1 font-mono text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-muted">Высота (px)</span>
                    <input
                      type="number"
                      min={24}
                      max={1800}
                      value={inspectorSpec.height}
                      onChange={(e) => {
                        const val = Math.max(24, Math.min(1800, Math.round(Number(e.target.value) || 24)));
                        updateLayer(selectedLayer.id, (l) => {
                          if (inspectorEditingFocus && l.focusOverride) {
                            return {
                              ...l,
                              focusOverride: { ...l.focusOverride, height: val },
                            };
                          }
                          return { ...l, height: val };
                        });
                      }}
                      className="w-full rounded-lg bg-surface/75 px-2 py-1 font-mono text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                    />
                  </label>
                </div>
                <label className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] text-muted">Слой (Z-index)</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={selectedLayer.zIndex}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0)));
                      updateLayer(selectedLayer.id, (l) => ({ ...l, zIndex: val }));
                    }}
                    className="w-20 rounded-lg bg-surface/75 px-2 py-1 text-right font-mono text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                  />
                </label>
              </div>

              <div className="h-px bg-border/40" />

              {/* Anchor System */}
              <div className={`space-y-2.5 ${inspectorFocusLocked ? "pointer-events-none opacity-45" : ""}`}>
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  Привязка {inspectorEditingFocus ? "(в фокусе)" : ""}
                </div>
                <div className="flex rounded-xl bg-surface/70 p-0.5 ring-1 ring-border/40">
                  <button
                    type="button"
                    onClick={() => {
                      if (inspectorSpec.anchor.type === "screen") return;
                      applyReanchor(
                        {
                          type: "screen",
                          point: "center",
                          selfPoint: inspectorSpec.anchor.selfPoint,
                        },
                        true,
                      );
                    }}
                    className={`flex-1 rounded-lg py-1 text-[11px] font-semibold ${
                      inspectorSpec.anchor.type === "screen"
                        ? "bg-accent text-accent-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    К экрану
                  </button>
                  <button
                    type="button"
                    disabled={validAnchorTargets.length === 0}
                    onClick={() => {
                      if (inspectorSpec.anchor.type === "element") return;
                      const first = validAnchorTargets[0];
                      if (!first) return;
                      applyReanchor(
                        {
                          type: "element",
                          targetId: first.id,
                          targetPoint: "bottom-center",
                          selfPoint: "top-center",
                        },
                        true,
                      );
                    }}
                    className={`flex-1 rounded-lg py-1 text-[11px] font-semibold disabled:opacity-40 ${
                      inspectorSpec.anchor.type === "element"
                        ? "bg-accent text-accent-fg"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    К элементу
                  </button>
                </div>

                {inspectorSpec.anchor.type === "screen" ? (
                  <div className="space-y-2">
                    <AnchorPointGrid
                      label={`Точка экрана: ${ANCHOR_POINT_LABELS[inspectorSpec.anchor.point]}`}
                      value={inspectorSpec.anchor.point}
                      onChange={(pt) =>
                        applyReanchor(
                          {
                            type: "screen",
                            point: pt,
                            selfPoint: pt,
                          },
                          true,
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setAdvancedAnchorsOpen((v) => !v)}
                      className="w-full rounded-lg bg-surface/60 px-2.5 py-1.5 text-left text-[10px] font-semibold text-muted ring-1 ring-border/35 hover:text-fg"
                    >
                      {advancedAnchorsOpen ? "▾ " : "▸ "}Расширенные точки привязки
                    </button>
                    {advancedAnchorsOpen && (
                      <div className="flex items-start justify-between gap-2 pt-1">
                        <AnchorPointGrid
                          label="Точка экрана"
                          value={inspectorSpec.anchor.point}
                          onChange={(pt) =>
                            applyReanchor(
                              {
                                type: "screen",
                                point: pt,
                                selfPoint: inspectorSpec.anchor.selfPoint,
                              },
                              true,
                            )
                          }
                        />
                        <AnchorPointGrid
                          label="Точка элемента"
                          value={inspectorSpec.anchor.selfPoint}
                          onChange={(pt) =>
                            applyReanchor(
                              {
                                type: "screen",
                                point:
                                  inspectorSpec.anchor.type === "screen"
                                    ? inspectorSpec.anchor.point
                                    : "center",
                                selfPoint: pt,
                              },
                              true,
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <select
                      value={inspectorSpec.anchor.targetId}
                      onChange={(e) =>
                        applyReanchor(
                          {
                            type: "element",
                            targetId: e.target.value,
                            targetPoint:
                              inspectorSpec.anchor.type === "element"
                                ? inspectorSpec.anchor.targetPoint
                                : "bottom-center",
                            selfPoint: inspectorSpec.anchor.selfPoint,
                          },
                          true,
                        )
                      }
                      className="w-full rounded-xl bg-surface/80 px-2.5 py-1.5 text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                    >
                      {validAnchorTargets.map((t) => (
                        <option key={t.id} value={t.id} className="bg-bg text-fg">
                          {getLayerDisplayName(t)}
                        </option>
                      ))}
                    </select>

                    {/* Quick attach presets */}
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          {
                            label: "Снизу",
                            tp: "bottom-center",
                            sp: "top-center",
                            ox: 0,
                            oy: 16,
                          },
                          {
                            label: "Сверху",
                            tp: "top-center",
                            sp: "bottom-center",
                            ox: 0,
                            oy: -16,
                          },
                          {
                            label: "Справа",
                            tp: "center-right",
                            sp: "center-left",
                            ox: 16,
                            oy: 0,
                          },
                          {
                            label: "Слева",
                            tp: "center-left",
                            sp: "center-right",
                            ox: -16,
                            oy: 0,
                          },
                          {
                            label: "Поверх низ",
                            tp: "bottom-center",
                            sp: "bottom-center",
                            ox: 0,
                            oy: -12,
                          },
                          {
                            label: "Поверх центр",
                            tp: "center",
                            sp: "center",
                            ox: 0,
                            oy: 0,
                          },
                        ] as Array<{
                          label: string;
                          tp: AnchorPoint;
                          sp: AnchorPoint;
                          ox: number;
                          oy: number;
                        }>
                      ).map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            if (inspectorSpec.anchor.type !== "element") return;
                            applyReanchor(
                              {
                                type: "element",
                                targetId: inspectorSpec.anchor.targetId,
                                targetPoint: preset.tp,
                                selfPoint: preset.sp,
                              },
                              false,
                              { offsetX: preset.ox, offsetY: preset.oy },
                            );
                          }}
                          className="rounded-lg bg-surface/70 px-1.5 py-1 text-[10px] font-medium text-fg/85 ring-1 ring-border/35 hover:bg-surface-2 hover:text-fg"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <AnchorPointGrid
                        label="Точка родителя"
                        value={inspectorSpec.anchor.targetPoint}
                        onChange={(pt) => {
                          if (inspectorSpec.anchor.type !== "element") return;
                          applyReanchor(
                            {
                              type: "element",
                              targetId: inspectorSpec.anchor.targetId,
                              targetPoint: pt,
                              selfPoint: inspectorSpec.anchor.selfPoint,
                            },
                            true,
                          );
                        }}
                      />
                      <AnchorPointGrid
                        label="Точка элемента"
                        value={inspectorSpec.anchor.selfPoint}
                        onChange={(pt) => {
                          if (inspectorSpec.anchor.type !== "element") return;
                          applyReanchor(
                            {
                              type: "element",
                              targetId: inspectorSpec.anchor.targetId,
                              targetPoint: inspectorSpec.anchor.targetPoint,
                              selfPoint: pt,
                            },
                            true,
                          );
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
              </div>
              )}

              {/* TAB: BEHAVIOR */}
              {inspectorTab === "behavior" && (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Условие видимости
                  </span>
                  <select
                    value={selectedLayer.visibility}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, (l) => ({
                        ...l,
                        visibility: e.target.value as NpVisibilityCondition,
                      }))
                    }
                    className="w-full rounded-xl bg-surface/80 px-2.5 py-1.5 text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                  >
                    {(Object.keys(VISIBILITY_LABELS) as NpVisibilityCondition[]).map(
                      (cond) => (
                        <option key={cond} value={cond} className="bg-bg text-fg">
                          {VISIBILITY_LABELS[cond]}
                        </option>
                      ),
                    )}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Поведение в режиме фокуса
                  </span>
                  <select
                    value={selectedLayer.focusBehavior}
                    onChange={(e) => {
                      const next = e.target.value as NpFocusBehavior;
                      if (next === "custom") {
                        enableCustomFocusForLayer(selectedLayer.id);
                      } else {
                        updateLayer(selectedLayer.id, (l) => ({
                          ...l,
                          focusBehavior: next,
                        }));
                      }
                    }}
                    className="w-full rounded-xl bg-surface/80 px-2.5 py-1.5 text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                  >
                    {(Object.keys(FOCUS_BEHAVIOR_LABELS) as NpFocusBehavior[]).map(
                      (fb) => (
                        <option key={fb} value={fb} className="bg-bg text-fg">
                          {FOCUS_BEHAVIOR_LABELS[fb]}
                        </option>
                      ),
                    )}
                  </select>
                </label>

                {selectedLayer.focusBehavior === "custom" && !previewFocus && (
                  <button
                    type="button"
                    onClick={() => setPreviewFocus(true)}
                    className="w-full rounded-xl bg-accent/15 px-3 py-1.5 text-[11px] font-semibold text-accent ring-1 ring-accent/35 hover:bg-accent/25"
                  >
                    Перейти к настройке фокус-позиции →
                  </button>
                )}

                <div className="space-y-1.5 pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Порядок слоёв
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const maxZ = draft.layers.reduce((m, l) => Math.max(m, l.zIndex), 0);
                        updateLayer(selectedLayer.id, (l) => ({ ...l, zIndex: Math.min(200, maxZ + 1) }));
                      }}
                      className="rounded-lg bg-surface/75 px-2 py-1.5 text-[11px] font-semibold text-fg/85 ring-1 ring-border/40 hover:bg-surface-2"
                    >
                      На передний план
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateLayer(selectedLayer.id, (l) => ({
                          ...l,
                          zIndex: Math.min(200, l.zIndex + 1),
                        }))
                      }
                      className="rounded-lg bg-surface/75 px-2 py-1.5 text-[11px] font-semibold text-fg/85 ring-1 ring-border/40 hover:bg-surface-2"
                    >
                      Выше (+1)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateLayer(selectedLayer.id, (l) => ({
                          ...l,
                          zIndex: Math.max(0, l.zIndex - 1),
                        }))
                      }
                      className="rounded-lg bg-surface/75 px-2 py-1.5 text-[11px] font-semibold text-fg/85 ring-1 ring-border/40 hover:bg-surface-2"
                    >
                      Ниже (-1)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const minZ = draft.layers.reduce((m, l) => Math.min(m, l.zIndex), 200);
                        updateLayer(selectedLayer.id, (l) => ({ ...l, zIndex: Math.max(0, minZ - 1) }));
                      }}
                      className="rounded-lg bg-surface/75 px-2 py-1.5 text-[11px] font-semibold text-fg/85 ring-1 ring-border/40 hover:bg-surface-2"
                    >
                      На задний план
                    </button>
                  </div>
                </div>
              </div>
              )}

              {/* TAB: STYLE */}
              {inspectorTab === "style" && (
              <div className="space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  Стиль
                </div>

                {/* Opacity */}
                <label className={`block space-y-1 ${inspectorFocusLocked ? "pointer-events-none opacity-45" : ""}`}>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted">Прозрачность</span>
                    <span className="font-mono text-fg">
                      {Math.round(inspectorSpec.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(inspectorSpec.opacity * 100)}
                    onPointerDown={beginSliderHistory}
                    onPointerUp={endSliderHistory}
                    onPointerCancel={endSliderHistory}
                    onBlur={endSliderHistory}
                    onChange={(e) => {
                      const v = Number(e.target.value) / 100;
                      updateLayer(
                        selectedLayer.id,
                        (l) => {
                          if (inspectorEditingFocus && l.focusOverride) {
                            return {
                              ...l,
                              focusOverride: { ...l.focusOverride, opacity: v },
                            };
                          }
                          return { ...l, style: { ...l.style, opacity: v } };
                        },
                        false,
                      );
                    }}
                    className="w-full accent-accent"
                  />
                </label>

                {/* Scale */}
                <label className={`block space-y-1 ${inspectorFocusLocked ? "pointer-events-none opacity-45" : ""}`}>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted">Масштаб</span>
                    <span className="font-mono text-fg">
                      {Math.round(inspectorSpec.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={220}
                    step={5}
                    value={Math.round(inspectorSpec.scale * 100)}
                    onPointerDown={beginSliderHistory}
                    onPointerUp={endSliderHistory}
                    onPointerCancel={endSliderHistory}
                    onBlur={endSliderHistory}
                    onChange={(e) => {
                      const v = Number(e.target.value) / 100;
                      updateLayer(
                        selectedLayer.id,
                        (l) => {
                          if (inspectorEditingFocus && l.focusOverride) {
                            return {
                              ...l,
                              focusOverride: { ...l.focusOverride, scale: v },
                            };
                          }
                          return { ...l, style: { ...l.style, scale: v } };
                        },
                        false,
                      );
                    }}
                    className="w-full accent-accent"
                  />
                </label>

                {/* Alignment */}
                <div className="space-y-1">
                  <span className="text-[11px] text-muted">Выравнивание</span>
                  <div className="flex rounded-xl bg-surface/70 p-0.5 ring-1 ring-border/40">
                    {(
                      [
                        { id: "left", label: "Слева" },
                        { id: "center", label: "Центр" },
                        { id: "right", label: "Справа" },
                      ] as Array<{ id: NpLayerAlign; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateLayer(selectedLayer.id, (l) => ({
                            ...l,
                            style: { ...l.style, align: opt.id },
                          }))
                        }
                        className={`flex-1 rounded-lg py-1 text-[11px] font-semibold ${
                          selectedLayer.style.align === opt.id
                            ? "bg-active text-fg"
                            : "text-muted hover:text-fg"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Backdrop */}
                <label className="block space-y-1">
                  <span className="text-[11px] text-muted">Подложка</span>
                  <select
                    value={selectedLayer.style.backdrop}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, (l) => ({
                        ...l,
                        style: {
                          ...l.style,
                          backdrop: e.target.value as NpLayerBackdrop,
                        },
                      }))
                    }
                    className="w-full rounded-xl bg-surface/80 px-2.5 py-1.5 text-xs text-fg outline-none ring-1 ring-border/40 focus:ring-accent"
                  >
                    {(Object.keys(BACKDROP_LABELS) as NpLayerBackdrop[]).map((b) => (
                      <option key={b} value={b} className="bg-bg text-fg">
                        {BACKDROP_LABELS[b]}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Border Radius */}
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">Скругление</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-fg">
                        {selectedLayer.style.borderRadius >= 999
                          ? "Капсула"
                          : `${selectedLayer.style.borderRadius}px`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateLayer(selectedLayer.id, (l) => ({
                            ...l,
                            style: {
                              ...l.style,
                              borderRadius: l.style.borderRadius >= 999 ? 16 : 999,
                            },
                          }))
                        }
                        className="rounded bg-surface/80 px-1.5 py-0.5 text-[10px] text-muted hover:text-fg"
                      >
                        {selectedLayer.style.borderRadius >= 999 ? "16px" : "999"}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    value={Math.min(48, selectedLayer.style.borderRadius)}
                    onPointerDown={beginSliderHistory}
                    onPointerUp={endSliderHistory}
                    onPointerCancel={endSliderHistory}
                    onBlur={endSliderHistory}
                    onChange={(e) =>
                      updateLayer(
                        selectedLayer.id,
                        (l) => ({
                          ...l,
                          style: { ...l.style, borderRadius: Number(e.target.value) },
                        }),
                        false,
                      )
                    }
                    className="w-full accent-accent"
                  />
                </label>

                {/* Padding */}
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted">Внутренний отступ</span>
                    <span className="font-mono text-fg">
                      {selectedLayer.style.padding}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    value={selectedLayer.style.padding}
                    onPointerDown={beginSliderHistory}
                    onPointerUp={endSliderHistory}
                    onPointerCancel={endSliderHistory}
                    onBlur={endSliderHistory}
                    onChange={(e) =>
                      updateLayer(
                        selectedLayer.id,
                        (l) => ({
                          ...l,
                          style: { ...l.style, padding: Number(e.target.value) },
                        }),
                        false,
                      )
                    }
                    className="w-full accent-accent"
                  />
                </label>
              </div>
              )}
            </div>
          )}
        </aside>
      )}
      </div>

      {/* JSON EXPORT / IMPORT MODAL */}
      {jsonModalOpen && (
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) setJsonModalOpen(false);
          }}
          className="pointer-events-auto fixed inset-0 z-[400] flex items-center justify-center bg-bg/70 p-4 backdrop-blur-md"
        >
          <div className="flex w-full max-w-xl flex-col rounded-2xl bg-bg p-5 shadow-2xl ring-1 ring-border/60">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-fg">
                <Code size={16} weight="bold" className="text-accent" />
                <span>Экспорт / Импорт макета (JSON)</span>
              </div>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
              >
                <X size={15} weight="bold" />
              </button>
            </div>

            <textarea
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setJsonError(null);
              }}
              spellCheck={false}
              rows={14}
              className="w-full resize-none rounded-xl bg-surface/80 p-3 font-mono text-[11px] text-fg outline-none ring-1 ring-border/50 focus:ring-accent"
            />

            {jsonError && (
              <div className="mt-2 rounded-lg bg-danger/15 px-3 py-1.5 text-xs font-medium text-danger">
                {jsonError}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="flex items-center gap-1.5 rounded-xl bg-surface/80 px-3.5 py-2 text-xs font-semibold text-fg ring-1 ring-border/40 hover:bg-surface-2"
              >
                {jsonCopied ? (
                  <>
                    <Check size={14} weight="bold" className="text-accent" />
                    <span>Скопировано</span>
                  </>
                ) : (
                  <>
                    <Copy size={14} />
                    <span>Копировать JSON</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setJsonModalOpen(false)}
                  className="rounded-xl px-3.5 py-2 text-xs font-semibold text-muted hover:bg-hover hover:text-fg"
                >
                  Закрыть
                </button>
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-accent-fg hover:opacity-90"
                >
                  Применить JSON
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
