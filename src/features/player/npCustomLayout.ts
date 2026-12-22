export type NpButtonLayerId =
  | "dislike"
  | "prev"
  | "play"
  | "next"
  | "like"
  | "shuffle"
  | "lyrics"
  | "queue"
  | "addons"
  | "repeat"
  | "volume"
  | "devices"
  | "translate"
  | "quote"
  | "focus"
  | "menu"
  | "settings";

export const ALL_NP_LAYER_BUTTON_IDS: NpButtonLayerId[] = [
  "dislike",
  "prev",
  "play",
  "next",
  "like",
  "shuffle",
  "repeat",
  "lyrics",
  "queue",
  "volume",
  "devices",
  "translate",
  "quote",
  "focus",
  "menu",
  "settings",
  "addons",
];

export type NpLayerKind =
  | "cover"
  | "title"
  | "artist"
  | "meta"
  | "timeline"
  | "primary_controls"
  | "capsule_controls"
  | "top_actions"
  | "lyrics_panel"
  | "queue_panel"
  | "collapse_btn"
  | "source_badge"
  | "button";

export const ALL_NP_BLOCK_KINDS: Exclude<NpLayerKind, "button">[] = [
  "cover",
  "title",
  "artist",
  "meta",
  "timeline",
  "primary_controls",
  "capsule_controls",
  "top_actions",
  "lyrics_panel",
  "queue_panel",
  "collapse_btn",
  "source_badge",
];

export type AnchorPoint =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export const ALL_ANCHOR_POINTS: AnchorPoint[] = [
  "top-left",
  "top-center",
  "top-right",
  "center-left",
  "center",
  "center-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

export interface ScreenAnchor {
  type: "screen";
  point: AnchorPoint;
  selfPoint: AnchorPoint;
  offsetX: number;
  offsetY: number;
}

export interface ElementAnchor {
  type: "element";
  targetId: string;
  targetPoint: AnchorPoint;
  selfPoint: AnchorPoint;
  offsetX: number;
  offsetY: number;
}

export type LayerAnchor = ScreenAnchor | ElementAnchor;

export type NpVisibilityCondition =
  | "always"
  | "with_lyrics"
  | "without_lyrics"
  | "with_queue";

export type NpFocusBehavior = "hide" | "keep" | "custom";

export type NpLayerBackdrop = "none" | "glass" | "solid";

export type NpLayerAlign = "left" | "center" | "right";

export interface NpLayerStyle {
  opacity: number;
  scale: number;
  align: NpLayerAlign;
  backdrop: NpLayerBackdrop;
  borderRadius: number;
  padding: number;
}

export interface NpLayerFocusOverride {
  anchor: LayerAnchor;
  width: number;
  height: number;
  scale: number;
  opacity: number;
}

export interface NpLayoutLayer {
  id: string;
  kind: NpLayerKind;
  buttonId?: NpButtonLayerId;
  label?: string;
  visible: boolean;
  locked?: boolean;
  zIndex: number;
  width: number;
  height: number;
  anchor: LayerAnchor;
  visibility: NpVisibilityCondition;
  focusBehavior: NpFocusBehavior;
  focusOverride?: NpLayerFocusOverride;
  style: NpLayerStyle;
}

export interface NpCustomLayoutConfig {
  version: 1;
  layers: NpLayoutLayer[];
}

export interface NpCustomLayoutPreset {
  id: string;
  name: string;
  updatedAt: number;
  layout: NpCustomLayoutConfig;
}

export type BuiltinNpTemplateId = "standard" | "modern" | "minimal" | "cinema";

export interface CanvasSize {
  width: number;
  height: number;
}

export interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ResolvedLayerState {
  layer: NpLayoutLayer;
  rect: LayoutRect;
  scale: number;
  opacity: number;
  hiddenByFocus: boolean;
  hiddenByCondition: boolean;
  anchor: LayerAnchor;
}

export interface LayoutContextState {
  hasLyrics: boolean;
  hasQueue: boolean;
  inFocus: boolean;
}

export interface SnapGuide {
  orientation: "vertical" | "horizontal";
  position: number;
  start: number;
  end: number;
  kind: "center" | "edge" | "element" | "grid";
}

export interface SnapOptions {
  threshold?: number;
  gridSize?: number;
  snapToGrid?: boolean;
  snapToEdges?: boolean;
  snapToElements?: boolean;
  edgeMargin?: number;
}

const VALID_KINDS = new Set<string>([...ALL_NP_BLOCK_KINDS, "button"]);
const VALID_BUTTON_IDS = new Set<string>(ALL_NP_LAYER_BUTTON_IDS);
const VALID_ANCHOR_POINTS = new Set<string>(ALL_ANCHOR_POINTS);
const VALID_VISIBILITY = new Set<string>([
  "always",
  "with_lyrics",
  "without_lyrics",
  "with_queue",
]);
const VALID_FOCUS_BEHAVIOR = new Set<string>(["hide", "keep", "custom"]);
const VALID_BACKDROP = new Set<string>(["none", "glass", "solid"]);
const VALID_ALIGN = new Set<string>(["left", "center", "right"]);

export function clampNum(
  val: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function anchorPointFactors(point: AnchorPoint): { fx: number; fy: number } {
  const fx = point.endsWith("left")
    ? 0
    : point.endsWith("right")
      ? 1
      : 0.5;
  const fy = point.startsWith("top")
    ? 0
    : point.startsWith("bottom")
      ? 1
      : 0.5;
  return { fx, fy };
}

export function getRectAnchorCoords(
  rect: LayoutRect,
  point: AnchorPoint,
): { x: number; y: number } {
  const { fx, fy } = anchorPointFactors(point);
  return {
    x: rect.x + rect.width * fx,
    y: rect.y + rect.height * fy,
  };
}

export function wouldCreateAnchorCycle(
  layers: ReadonlyArray<Pick<NpLayoutLayer, "id" | "anchor" | "focusOverride">>,
  layerId: string,
  candidateTargetId: string,
  useFocusAnchor = false,
): boolean {
  if (!candidateTargetId || candidateTargetId === layerId) return true;
  const map = new Map(layers.map((l) => [l.id, l]));
  const visited = new Set<string>([layerId]);
  let cursor: string | null = candidateTargetId;
  let guard = 0;
  while (cursor && guard < layers.length + 2) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const node = map.get(cursor);
    if (!node) return false;
    const anchor =
      useFocusAnchor && node.focusOverride ? node.focusOverride.anchor : node.anchor;
    if (anchor.type !== "element") return false;
    cursor = anchor.targetId;
    guard += 1;
  }
  return guard >= layers.length + 2;
}

export function getValidAnchorTargets(
  layers: ReadonlyArray<NpLayoutLayer>,
  layerId: string,
  useFocusAnchor = false,
): NpLayoutLayer[] {
  return layers.filter(
    (candidate) =>
      candidate.id !== layerId &&
      !wouldCreateAnchorCycle(layers, layerId, candidate.id, useFocusAnchor),
  );
}

/**
 * Returns the set of all layer IDs whose anchor chain transitively depends on `rootId`.
 * Used to exclude anchored children/descendants from magnetic snap targets when moving/resizing `rootId`.
 */
export function getDescendantLayerIds(
  layers: ReadonlyArray<Pick<NpLayoutLayer, "id" | "anchor" | "focusBehavior" | "focusOverride">>,
  rootId: string,
  useFocusAnchor = false,
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const l of layers) {
    const anchor =
      useFocusAnchor && l.focusBehavior === "custom" && l.focusOverride
        ? l.focusOverride.anchor
        : l.anchor;
    if (anchor.type === "element" && anchor.targetId && anchor.targetId !== l.id) {
      const list = childrenByParent.get(anchor.targetId);
      if (list) list.push(l.id);
      else childrenByParent.set(anchor.targetId, [l.id]);
    }
  }
  const descendants = new Set<string>();
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const kids = childrenByParent.get(cur);
    if (!kids) continue;
    for (const kid of kids) {
      if (!descendants.has(kid) && kid !== rootId) {
        descendants.add(kid);
        queue.push(kid);
      }
    }
  }
  return descendants;
}

export function matchesVisibilityCondition(
  condition: NpVisibilityCondition,
  ctx: Pick<LayoutContextState, "hasLyrics" | "hasQueue">,
): boolean {
  switch (condition) {
    case "with_lyrics":
      return ctx.hasLyrics;
    case "without_lyrics":
      return !ctx.hasLyrics;
    case "with_queue":
      return ctx.hasQueue;
    default:
      return true;
  }
}

export function getEffectiveLayerSpec(
  layer: NpLayoutLayer,
  inFocus: boolean,
): {
  anchor: LayerAnchor;
  width: number;
  height: number;
  scale: number;
  opacity: number;
  hiddenByFocus: boolean;
} {
  if (inFocus && layer.focusBehavior === "hide") {
    return {
      anchor: layer.anchor,
      width: layer.width,
      height: layer.height,
      scale: layer.style.scale,
      opacity: 0,
      hiddenByFocus: true,
    };
  }
  if (inFocus && layer.focusBehavior === "custom" && layer.focusOverride) {
    return {
      anchor: layer.focusOverride.anchor,
      width: layer.focusOverride.width,
      height: layer.focusOverride.height,
      scale: layer.focusOverride.scale,
      opacity: layer.focusOverride.opacity,
      hiddenByFocus: false,
    };
  }
  return {
    anchor: layer.anchor,
    width: layer.width,
    height: layer.height,
    scale: layer.style.scale,
    opacity: layer.style.opacity,
    hiddenByFocus: false,
  };
}

/**
 * Resolves absolute screen coordinates (in px) for every layer in the layout.
 * Safely breaks cycles and missing targets by falling back to screen center.
 */
export function resolveLayoutRects(
  layers: ReadonlyArray<NpLayoutLayer>,
  canvas: CanvasSize,
  ctx: LayoutContextState,
): Map<string, ResolvedLayerState> {
  const safeCanvas: LayoutRect = {
    x: 0,
    y: 0,
    width: Math.max(320, canvas.width || 1280),
    height: Math.max(240, canvas.height || 720),
  };
  const layerMap = new Map<string, NpLayoutLayer>(layers.map((l) => [l.id, l]));
  const resolved = new Map<string, ResolvedLayerState>();
  const visiting = new Set<string>();

  const resolveOne = (layer: NpLayoutLayer): ResolvedLayerState => {
    const cached = resolved.get(layer.id);
    if (cached) return cached;

    const spec = getEffectiveLayerSpec(layer, ctx.inFocus);
    const hiddenByCondition = !matchesVisibilityCondition(layer.visibility, ctx);
    const { fx: selfFx, fy: selfFy } = anchorPointFactors(spec.anchor.selfPoint);

    let baseX: number;
    let baseY: number;

    if (spec.anchor.type === "element") {
      const targetLayer = layerMap.get(spec.anchor.targetId);
      if (
        targetLayer &&
        targetLayer.id !== layer.id &&
        !visiting.has(targetLayer.id)
      ) {
        visiting.add(layer.id);
        const parentResolved = resolveOne(targetLayer);
        visiting.delete(layer.id);
        const pt = getRectAnchorCoords(parentResolved.rect, spec.anchor.targetPoint);
        baseX = pt.x + spec.anchor.offsetX;
        baseY = pt.y + spec.anchor.offsetY;
      } else {
        // Fallback for missing or cyclic parent
        baseX = safeCanvas.width * 0.5 + spec.anchor.offsetX;
        baseY = safeCanvas.height * 0.5 + spec.anchor.offsetY;
      }
    } else {
      const pt = getRectAnchorCoords(safeCanvas, spec.anchor.point);
      baseX = pt.x + spec.anchor.offsetX;
      baseY = pt.y + spec.anchor.offsetY;
    }

    const rect: LayoutRect = {
      x: baseX - spec.width * selfFx,
      y: baseY - spec.height * selfFy,
      width: spec.width,
      height: spec.height,
    };

    const state: ResolvedLayerState = {
      layer,
      rect,
      scale: spec.scale,
      opacity: spec.opacity,
      hiddenByFocus: spec.hiddenByFocus,
      hiddenByCondition,
      anchor: spec.anchor,
    };
    resolved.set(layer.id, state);
    return state;
  };

  for (const layer of layers) {
    resolveOne(layer);
  }
  return resolved;
}

/**
 * Computes offsetX / offsetY for a new anchor so that the layer stays at the exact same
 * visual (x, y) position on the canvas.
 */
export function computeAnchorOffsetForPosition(
  desiredRect: LayoutRect,
  nextAnchor: Omit<ScreenAnchor, "offsetX" | "offsetY"> | Omit<ElementAnchor, "offsetX" | "offsetY">,
  canvas: CanvasSize,
  resolvedMap: Map<string, ResolvedLayerState>,
): { offsetX: number; offsetY: number } {
  const safeCanvas: LayoutRect = {
    x: 0,
    y: 0,
    width: Math.max(320, canvas.width || 1280),
    height: Math.max(240, canvas.height || 720),
  };
  const { fx: selfFx, fy: selfFy } = anchorPointFactors(nextAnchor.selfPoint);
  const selfX = desiredRect.x + desiredRect.width * selfFx;
  const selfY = desiredRect.y + desiredRect.height * selfFy;

  if (nextAnchor.type === "element") {
    const parent = resolvedMap.get(nextAnchor.targetId);
    if (parent) {
      const pt = getRectAnchorCoords(parent.rect, nextAnchor.targetPoint);
      return {
        offsetX: Math.round(selfX - pt.x),
        offsetY: Math.round(selfY - pt.y),
      };
    }
    return {
      offsetX: Math.round(selfX - safeCanvas.width * 0.5),
      offsetY: Math.round(selfY - safeCanvas.height * 0.5),
    };
  }

  const pt = getRectAnchorCoords(safeCanvas, nextAnchor.point);
  return {
    offsetX: Math.round(selfX - pt.x),
    offsetY: Math.round(selfY - pt.y),
  };
}

export function reanchorLayerPreservingPosition(
  layers: ReadonlyArray<NpLayoutLayer>,
  layerId: string,
  nextAnchorBase:
    | Omit<ScreenAnchor, "offsetX" | "offsetY">
    | Omit<ElementAnchor, "offsetX" | "offsetY">,
  canvas: CanvasSize,
  ctx: LayoutContextState,
): LayerAnchor | null {
  if (
    nextAnchorBase.type === "element" &&
    wouldCreateAnchorCycle(layers, layerId, nextAnchorBase.targetId, ctx.inFocus)
  ) {
    return null;
  }
  const resolved = resolveLayoutRects(layers, canvas, ctx);
  const current = resolved.get(layerId);
  if (!current) return null;
  const { offsetX, offsetY } = computeAnchorOffsetForPosition(
    current.rect,
    nextAnchorBase,
    canvas,
    resolved,
  );
  if (nextAnchorBase.type === "element") {
    return {
      type: "element",
      targetId: nextAnchorBase.targetId,
      targetPoint: nextAnchorBase.targetPoint,
      selfPoint: nextAnchorBase.selfPoint,
      offsetX,
      offsetY,
    };
  }
  return {
    type: "screen",
    point: nextAnchorBase.point,
    selfPoint: nextAnchorBase.selfPoint,
    offsetX,
    offsetY,
  };
}

/**
 * Magnetic snap engine for dragging an element on the canvas.
 */
export function computeSnap(
  movingRect: LayoutRect,
  canvas: CanvasSize,
  otherRects: ReadonlyArray<LayoutRect>,
  options: SnapOptions = {},
): { x: number; y: number; guides: SnapGuide[] } {
  const threshold = options.threshold ?? 7;
  const gridSize = options.gridSize ?? 8;
  const snapToGrid = options.snapToGrid ?? false;
  const snapToEdges = options.snapToEdges ?? true;
  const snapToElements = options.snapToElements ?? true;
  const edgeMargin = options.edgeMargin ?? 24;

  const xCandidates: Array<{
    pos: number;
    kind: SnapGuide["kind"];
    start: number;
    end: number;
  }> = [];
  const yCandidates: Array<{
    pos: number;
    kind: SnapGuide["kind"];
    start: number;
    end: number;
  }> = [];

  if (snapToEdges) {
    xCandidates.push(
      { pos: canvas.width / 2, kind: "center", start: 0, end: canvas.height },
      { pos: edgeMargin, kind: "edge", start: 0, end: canvas.height },
      { pos: canvas.width - edgeMargin, kind: "edge", start: 0, end: canvas.height },
      { pos: 0, kind: "edge", start: 0, end: canvas.height },
      { pos: canvas.width, kind: "edge", start: 0, end: canvas.height },
    );
    yCandidates.push(
      { pos: canvas.height / 2, kind: "center", start: 0, end: canvas.width },
      { pos: edgeMargin, kind: "edge", start: 0, end: canvas.width },
      { pos: canvas.height - edgeMargin, kind: "edge", start: 0, end: canvas.width },
      { pos: 0, kind: "edge", start: 0, end: canvas.width },
      { pos: canvas.height, kind: "edge", start: 0, end: canvas.width },
    );
  }

  if (snapToElements) {
    for (const r of otherRects) {
      const rCx = r.x + r.width / 2;
      const rCy = r.y + r.height / 2;
      const minY = Math.min(r.y, movingRect.y);
      const maxY = Math.max(r.y + r.height, movingRect.y + movingRect.height);
      const minX = Math.min(r.x, movingRect.x);
      const maxX = Math.max(r.x + r.width, movingRect.x + movingRect.width);
      xCandidates.push(
        { pos: r.x, kind: "element", start: minY, end: maxY },
        { pos: rCx, kind: "element", start: minY, end: maxY },
        { pos: r.x + r.width, kind: "element", start: minY, end: maxY },
      );
      yCandidates.push(
        { pos: r.y, kind: "element", start: minX, end: maxX },
        { pos: rCy, kind: "element", start: minX, end: maxX },
        { pos: r.y + r.height, kind: "element", start: minX, end: maxX },
      );
    }
  }

  const movingXPoints = [
    { offset: 0, value: movingRect.x },
    { offset: movingRect.width / 2, value: movingRect.x + movingRect.width / 2 },
    { offset: movingRect.width, value: movingRect.x + movingRect.width },
  ];
  const movingYPoints = [
    { offset: 0, value: movingRect.y },
    { offset: movingRect.height / 2, value: movingRect.y + movingRect.height / 2 },
    { offset: movingRect.height, value: movingRect.y + movingRect.height },
  ];

  let bestDx = Number.POSITIVE_INFINITY;
  let bestXGuide: SnapGuide | null = null;

  for (const cand of xCandidates) {
    for (const mp of movingXPoints) {
      const diff = cand.pos - mp.value;
      if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDx)) {
        bestDx = diff;
        bestXGuide = {
          orientation: "vertical",
          position: cand.pos,
          start: cand.start,
          end: cand.end,
          kind: cand.kind,
        };
      }
    }
  }

  let bestDy = Number.POSITIVE_INFINITY;
  let bestYGuide: SnapGuide | null = null;

  for (const cand of yCandidates) {
    for (const mp of movingYPoints) {
      const diff = cand.pos - mp.value;
      if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDy)) {
        bestDy = diff;
        bestYGuide = {
          orientation: "horizontal",
          position: cand.pos,
          start: cand.start,
          end: cand.end,
          kind: cand.kind,
        };
      }
    }
  }

  let outX = movingRect.x;
  let outY = movingRect.y;
  const guides: SnapGuide[] = [];

  if (bestXGuide !== null) {
    outX = movingRect.x + bestDx;
    guides.push(bestXGuide);
  } else if (snapToGrid && gridSize > 1) {
    outX = Math.round(movingRect.x / gridSize) * gridSize;
  }

  if (bestYGuide !== null) {
    outY = movingRect.y + bestDy;
    guides.push(bestYGuide);
  } else if (snapToGrid && gridSize > 1) {
    outY = Math.round(movingRect.y / gridSize) * gridSize;
  }

  return { x: Math.round(outX), y: Math.round(outY), guides };
}

export type NpResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/**
 * Magnetic snap engine for resizing an element from any of the 8 handles.
 */
export function computeResizeSnap(
  rect: LayoutRect,
  handle: NpResizeHandle,
  canvas: CanvasSize,
  otherRects: ReadonlyArray<LayoutRect>,
  options: SnapOptions = {},
): { rect: LayoutRect; guides: SnapGuide[] } {
  const threshold = options.threshold ?? 7;
  const gridSize = options.gridSize ?? 8;
  const snapToGrid = options.snapToGrid ?? false;
  const snapToEdges = options.snapToEdges ?? true;
  const snapToElements = options.snapToElements ?? true;
  const edgeMargin = options.edgeMargin ?? 24;

  const xCandidates: Array<{ pos: number; kind: SnapGuide["kind"]; start: number; end: number }> = [];
  const yCandidates: Array<{ pos: number; kind: SnapGuide["kind"]; start: number; end: number }> = [];

  if (snapToEdges) {
    xCandidates.push(
      { pos: canvas.width / 2, kind: "center", start: 0, end: canvas.height },
      { pos: edgeMargin, kind: "edge", start: 0, end: canvas.height },
      { pos: canvas.width - edgeMargin, kind: "edge", start: 0, end: canvas.height },
      { pos: 0, kind: "edge", start: 0, end: canvas.height },
      { pos: canvas.width, kind: "edge", start: 0, end: canvas.height },
    );
    yCandidates.push(
      { pos: canvas.height / 2, kind: "center", start: 0, end: canvas.width },
      { pos: edgeMargin, kind: "edge", start: 0, end: canvas.width },
      { pos: canvas.height - edgeMargin, kind: "edge", start: 0, end: canvas.width },
      { pos: 0, kind: "edge", start: 0, end: canvas.width },
      { pos: canvas.height, kind: "edge", start: 0, end: canvas.width },
    );
  }

  if (snapToElements) {
    for (const r of otherRects) {
      const minY = Math.min(r.y, rect.y);
      const maxY = Math.max(r.y + r.height, rect.y + rect.height);
      const minX = Math.min(r.x, rect.x);
      const maxX = Math.max(r.x + r.width, rect.x + rect.width);
      xCandidates.push(
        { pos: r.x, kind: "element", start: minY, end: maxY },
        { pos: r.x + r.width / 2, kind: "element", start: minY, end: maxY },
        { pos: r.x + r.width, kind: "element", start: minY, end: maxY },
      );
      yCandidates.push(
        { pos: r.y, kind: "element", start: minX, end: maxX },
        { pos: r.y + r.height / 2, kind: "element", start: minX, end: maxX },
        { pos: r.y + r.height, kind: "element", start: minX, end: maxX },
      );
    }
  }

  let left = rect.x;
  let right = rect.x + rect.width;
  let top = rect.y;
  let bottom = rect.y + rect.height;
  const guides: SnapGuide[] = [];

  if (handle.includes("w") || handle.includes("e")) {
    const movingEdge = handle.includes("w") ? left : right;
    let bestDiff = Number.POSITIVE_INFINITY;
    let bestGuide: SnapGuide | null = null;
    for (const cand of xCandidates) {
      const diff = cand.pos - movingEdge;
      if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDiff)) {
        bestDiff = diff;
        bestGuide = {
          orientation: "vertical",
          position: cand.pos,
          start: cand.start,
          end: cand.end,
          kind: cand.kind,
        };
      }
    }
    if (bestGuide) {
      if (handle.includes("w")) {
        const candidateLeft = left + bestDiff;
        if (right - candidateLeft >= 28) {
          left = candidateLeft;
          guides.push(bestGuide);
        }
      } else {
        const candidateRight = right + bestDiff;
        if (candidateRight - left >= 28) {
          right = candidateRight;
          guides.push(bestGuide);
        }
      }
    } else if (snapToGrid && gridSize > 1) {
      if (handle.includes("w")) {
        const candidateLeft = Math.round(left / gridSize) * gridSize;
        if (right - candidateLeft >= 28) left = candidateLeft;
      } else {
        const candidateRight = Math.round(right / gridSize) * gridSize;
        if (candidateRight - left >= 28) right = candidateRight;
      }
    }
  }

  if (handle.includes("n") || handle.includes("s")) {
    const movingEdge = handle.includes("n") ? top : bottom;
    let bestDiff = Number.POSITIVE_INFINITY;
    let bestGuide: SnapGuide | null = null;
    for (const cand of yCandidates) {
      const diff = cand.pos - movingEdge;
      if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDiff)) {
        bestDiff = diff;
        bestGuide = {
          orientation: "horizontal",
          position: cand.pos,
          start: cand.start,
          end: cand.end,
          kind: cand.kind,
        };
      }
    }
    if (bestGuide) {
      if (handle.includes("n")) {
        const candidateTop = top + bestDiff;
        if (bottom - candidateTop >= 24) {
          top = candidateTop;
          guides.push(bestGuide);
        }
      } else {
        const candidateBottom = bottom + bestDiff;
        if (candidateBottom - top >= 24) {
          bottom = candidateBottom;
          guides.push(bestGuide);
        }
      }
    } else if (snapToGrid && gridSize > 1) {
      if (handle.includes("n")) {
        const candidateTop = Math.round(top / gridSize) * gridSize;
        if (bottom - candidateTop >= 24) top = candidateTop;
      } else {
        const candidateBottom = Math.round(bottom / gridSize) * gridSize;
        if (candidateBottom - top >= 24) bottom = candidateBottom;
      }
    }
  }

  return {
    rect: {
      x: Math.round(left),
      y: Math.round(top),
      width: Math.max(28, Math.round(right - left)),
      height: Math.max(24, Math.round(bottom - top)),
    },
    guides,
  };
}

export function getDefaultLayerSize(kind: NpLayerKind): { width: number; height: number } {
  switch (kind) {
    case "cover":
      return { width: 340, height: 340 };
    case "title":
      return { width: 380, height: 38 };
    case "artist":
      return { width: 380, height: 28 };
    case "meta":
      return { width: 380, height: 68 };
    case "timeline":
      return { width: 400, height: 52 };
    case "primary_controls":
      return { width: 320, height: 64 };
    case "capsule_controls":
      return { width: 340, height: 48 };
    case "top_actions":
      return { width: 220, height: 44 };
    case "lyrics_panel":
      return { width: 520, height: 540 };
    case "queue_panel":
      return { width: 420, height: 520 };
    case "collapse_btn":
      return { width: 112, height: 34 };
    case "source_badge":
      return { width: 240, height: 32 };
    case "button":
      return { width: 44, height: 44 };
  }
}

export function createDefaultLayer(
  kind: NpLayerKind,
  options?: {
    id?: string;
    buttonId?: NpButtonLayerId;
    zIndex?: number;
    anchor?: LayerAnchor;
  },
): NpLayoutLayer {
  const size = getDefaultLayerSize(kind);
  const buttonId = kind === "button" ? options?.buttonId ?? "play" : undefined;
  const id =
    options?.id ??
    `${kind}${buttonId ? `_${buttonId}` : ""}_${Math.random().toString(36).slice(2, 7)}`;

  const isPlayBtn = kind === "button" && buttonId === "play";
  const isVolumeBtn = kind === "button" && buttonId === "volume";

  const width = isPlayBtn ? 56 : isVolumeBtn ? 140 : size.width;
  const height = isPlayBtn ? 56 : size.height;

  const defaultVisibility: NpVisibilityCondition =
    kind === "lyrics_panel"
      ? "with_lyrics"
      : kind === "queue_panel"
        ? "with_queue"
        : "always";

  const defaultFocusBehavior: NpFocusBehavior =
    kind === "cover" || kind === "title" || kind === "artist" || kind === "meta" || kind === "lyrics_panel"
      ? "keep"
      : "hide";

  const defaultBackdrop: NpLayerBackdrop =
    kind === "capsule_controls" || kind === "queue_panel"
      ? "glass"
      : "none";

  const defaultRadius =
    kind === "cover" || kind === "queue_panel" || kind === "lyrics_panel"
      ? 20
      : kind === "capsule_controls" || kind === "collapse_btn" || kind === "source_badge"
        ? 999
        : 14;

  const defaultPadding =
    kind === "queue_panel" ? 16 : kind === "capsule_controls" ? 6 : 0;

  return {
    id,
    kind,
    ...(buttonId ? { buttonId } : {}),
    visible: true,
    zIndex: options?.zIndex ?? 10,
    width,
    height,
    anchor: options?.anchor ?? {
      type: "screen",
      point: "center",
      selfPoint: "center",
      offsetX: 0,
      offsetY: 0,
    },
    visibility: defaultVisibility,
    focusBehavior: defaultFocusBehavior,
    style: {
      opacity: 1,
      scale: 1,
      align: kind === "lyrics_panel" ? "left" : "center",
      backdrop: defaultBackdrop,
      borderRadius: defaultRadius,
      padding: defaultPadding,
    },
  };
}

export function buildBuiltinNpTemplate(templateId: BuiltinNpTemplateId): NpCustomLayoutConfig {
  switch (templateId) {
    case "standard":
      return {
        version: 1,
        layers: [
          {
            id: "collapse_btn",
            kind: "collapse_btn",
            visible: true,
            zIndex: 25,
            width: 112,
            height: 34,
            anchor: {
              type: "screen",
              point: "top-left",
              selfPoint: "top-left",
              offsetX: 32,
              offsetY: 16,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "glass",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "source_badge",
            kind: "source_badge",
            visible: true,
            zIndex: 25,
            width: 260,
            height: 32,
            anchor: {
              type: "screen",
              point: "top-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 17,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "top_actions",
            kind: "top_actions",
            visible: true,
            zIndex: 25,
            width: 230,
            height: 40,
            anchor: {
              type: "screen",
              point: "top-right",
              selfPoint: "top-right",
              offsetX: -32,
              offsetY: 14,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "right",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "cover",
            kind: "cover",
            visible: true,
            zIndex: 10,
            width: 340,
            height: 340,
            anchor: {
              type: "screen",
              point: "center",
              selfPoint: "center",
              offsetX: 0,
              offsetY: -96,
            },
            visibility: "always",
            focusBehavior: "custom",
            focusOverride: {
              anchor: {
                type: "screen",
                point: "center",
                selfPoint: "center",
                offsetX: 0,
                offsetY: -40,
              },
              width: 340,
              height: 340,
              scale: 1.15,
              opacity: 1,
            },
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 18,
              padding: 0,
            },
          },
          {
            id: "title",
            kind: "title",
            visible: true,
            zIndex: 12,
            width: 380,
            height: 34,
            anchor: {
              type: "element",
              targetId: "cover",
              targetPoint: "bottom-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 20,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 8,
              padding: 0,
            },
          },
          {
            id: "artist",
            kind: "artist",
            visible: true,
            zIndex: 12,
            width: 380,
            height: 24,
            anchor: {
              type: "element",
              targetId: "title",
              targetPoint: "bottom-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 4,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 8,
              padding: 0,
            },
          },
          {
            id: "timeline",
            kind: "timeline",
            visible: true,
            zIndex: 12,
            width: 380,
            height: 52,
            anchor: {
              type: "element",
              targetId: "artist",
              targetPoint: "bottom-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 16,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 12,
              padding: 0,
            },
          },
          {
            id: "primary_controls",
            kind: "primary_controls",
            visible: true,
            zIndex: 14,
            width: 310,
            height: 60,
            anchor: {
              type: "element",
              targetId: "timeline",
              targetPoint: "bottom-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 12,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "capsule_controls",
            kind: "capsule_controls",
            visible: true,
            zIndex: 14,
            width: 340,
            height: 46,
            anchor: {
              type: "element",
              targetId: "primary_controls",
              targetPoint: "bottom-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 12,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "glass",
              borderRadius: 999,
              padding: 6,
            },
          },
          {
            id: "lyrics_panel",
            kind: "lyrics_panel",
            visible: true,
            zIndex: 15,
            width: 480,
            height: 540,
            anchor: {
              type: "screen",
              point: "center-right",
              selfPoint: "center-right",
              offsetX: -48,
              offsetY: 10,
            },
            visibility: "with_lyrics",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "none",
              borderRadius: 16,
              padding: 8,
            },
          },
          {
            id: "queue_panel",
            kind: "queue_panel",
            visible: true,
            zIndex: 18,
            width: 400,
            height: 520,
            anchor: {
              type: "screen",
              point: "center-right",
              selfPoint: "center-right",
              offsetX: -48,
              offsetY: 10,
            },
            visibility: "with_queue",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "glass",
              borderRadius: 20,
              padding: 16,
            },
          },
        ],
      };

    case "modern":
      return {
        version: 1,
        layers: [
          {
            id: "collapse_btn",
            kind: "collapse_btn",
            visible: true,
            zIndex: 25,
            width: 112,
            height: 34,
            anchor: {
              type: "screen",
              point: "top-left",
              selfPoint: "top-left",
              offsetX: 32,
              offsetY: 16,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "glass",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "source_badge",
            kind: "source_badge",
            visible: true,
            zIndex: 25,
            width: 260,
            height: 32,
            anchor: {
              type: "screen",
              point: "top-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 17,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "top_actions",
            kind: "top_actions",
            visible: true,
            zIndex: 25,
            width: 230,
            height: 40,
            anchor: {
              type: "screen",
              point: "top-right",
              selfPoint: "top-right",
              offsetX: -32,
              offsetY: 14,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "right",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "cover",
            kind: "cover",
            visible: true,
            zIndex: 15,
            width: 84,
            height: 84,
            anchor: {
              type: "screen",
              point: "bottom-left",
              selfPoint: "bottom-left",
              offsetX: 32,
              offsetY: -28,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "none",
              borderRadius: 14,
              padding: 0,
            },
          },
          {
            id: "meta",
            kind: "meta",
            visible: true,
            zIndex: 15,
            width: 340,
            height: 60,
            anchor: {
              type: "element",
              targetId: "cover",
              targetPoint: "center-right",
              selfPoint: "center-left",
              offsetX: 16,
              offsetY: 0,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "none",
              borderRadius: 8,
              padding: 0,
            },
          },
          {
            id: "timeline",
            kind: "timeline",
            visible: true,
            zIndex: 14,
            width: 960,
            height: 48,
            anchor: {
              type: "screen",
              point: "bottom-center",
              selfPoint: "bottom-center",
              offsetX: 0,
              offsetY: -124,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 12,
              padding: 0,
            },
          },
          {
            id: "primary_controls",
            kind: "primary_controls",
            visible: true,
            zIndex: 16,
            width: 280,
            height: 54,
            anchor: {
              type: "screen",
              point: "bottom-center",
              selfPoint: "bottom-center",
              offsetX: 0,
              offsetY: -56,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "capsule_controls",
            kind: "capsule_controls",
            visible: true,
            zIndex: 16,
            width: 320,
            height: 42,
            anchor: {
              type: "screen",
              point: "bottom-right",
              selfPoint: "bottom-right",
              offsetX: -32,
              offsetY: -44,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "right",
              backdrop: "glass",
              borderRadius: 999,
              padding: 6,
            },
          },
          {
            id: "lyrics_panel",
            kind: "lyrics_panel",
            visible: true,
            zIndex: 10,
            width: 760,
            height: 480,
            anchor: {
              type: "screen",
              point: "center",
              selfPoint: "center",
              offsetX: 0,
              offsetY: -56,
            },
            visibility: "with_lyrics",
            focusBehavior: "custom",
            focusOverride: {
              anchor: {
                type: "screen",
                point: "center",
                selfPoint: "center",
                offsetX: 0,
                offsetY: -20,
              },
              width: 820,
              height: 560,
              scale: 1.08,
              opacity: 1,
            },
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 16,
              padding: 8,
            },
          },
          {
            id: "queue_panel",
            kind: "queue_panel",
            visible: true,
            zIndex: 18,
            width: 400,
            height: 460,
            anchor: {
              type: "screen",
              point: "center-right",
              selfPoint: "center-right",
              offsetX: -36,
              offsetY: -48,
            },
            visibility: "with_queue",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "glass",
              borderRadius: 20,
              padding: 16,
            },
          },
        ],
      };

    case "minimal":
      return {
        version: 1,
        layers: [
          {
            id: "collapse_btn",
            kind: "collapse_btn",
            visible: true,
            zIndex: 25,
            width: 104,
            height: 32,
            anchor: {
              type: "screen",
              point: "top-left",
              selfPoint: "top-left",
              offsetX: 28,
              offsetY: 18,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.85,
              scale: 1,
              align: "left",
              backdrop: "glass",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "top_actions",
            kind: "top_actions",
            visible: true,
            zIndex: 25,
            width: 210,
            height: 38,
            anchor: {
              type: "screen",
              point: "top-right",
              selfPoint: "top-right",
              offsetX: -28,
              offsetY: 16,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.85,
              scale: 1,
              align: "right",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "cover",
            kind: "cover",
            visible: true,
            zIndex: 10,
            width: 400,
            height: 400,
            anchor: {
              type: "screen",
              point: "center",
              selfPoint: "center",
              offsetX: 0,
              offsetY: -50,
            },
            visibility: "always",
            focusBehavior: "custom",
            focusOverride: {
              anchor: {
                type: "screen",
                point: "center",
                selfPoint: "center",
                offsetX: 0,
                offsetY: -24,
              },
              width: 400,
              height: 400,
              scale: 1.12,
              opacity: 1,
            },
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 24,
              padding: 0,
            },
          },
          {
            id: "meta",
            kind: "meta",
            visible: true,
            zIndex: 12,
            width: 420,
            height: 64,
            anchor: {
              type: "element",
              targetId: "cover",
              targetPoint: "bottom-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 22,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 8,
              padding: 0,
            },
          },
          {
            id: "btn_play",
            kind: "button",
            buttonId: "play",
            visible: true,
            zIndex: 16,
            width: 56,
            height: 56,
            anchor: {
              type: "element",
              targetId: "cover",
              targetPoint: "bottom-center",
              selfPoint: "bottom-center",
              offsetX: 0,
              offsetY: -18,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.95,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "btn_prev",
            kind: "button",
            buttonId: "prev",
            visible: true,
            zIndex: 16,
            width: 42,
            height: 42,
            anchor: {
              type: "element",
              targetId: "btn_play",
              targetPoint: "center-left",
              selfPoint: "center-right",
              offsetX: -14,
              offsetY: 0,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.92,
              scale: 1,
              align: "center",
              backdrop: "glass",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "btn_next",
            kind: "button",
            buttonId: "next",
            visible: true,
            zIndex: 16,
            width: 42,
            height: 42,
            anchor: {
              type: "element",
              targetId: "btn_play",
              targetPoint: "center-right",
              selfPoint: "center-left",
              offsetX: 14,
              offsetY: 0,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.92,
              scale: 1,
              align: "center",
              backdrop: "glass",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "timeline",
            kind: "timeline",
            visible: true,
            zIndex: 14,
            width: 400,
            height: 48,
            anchor: {
              type: "element",
              targetId: "meta",
              targetPoint: "bottom-center",
              selfPoint: "top-center",
              offsetX: 0,
              offsetY: 14,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.9,
              scale: 1,
              align: "center",
              backdrop: "none",
              borderRadius: 12,
              padding: 0,
            },
          },
          {
            id: "lyrics_panel",
            kind: "lyrics_panel",
            visible: true,
            zIndex: 15,
            width: 460,
            height: 520,
            anchor: {
              type: "screen",
              point: "center-right",
              selfPoint: "center-right",
              offsetX: -40,
              offsetY: 0,
            },
            visibility: "with_lyrics",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "none",
              borderRadius: 16,
              padding: 8,
            },
          },
        ],
      };

    case "cinema":
      return {
        version: 1,
        layers: [
          {
            id: "collapse_btn",
            kind: "collapse_btn",
            visible: true,
            zIndex: 25,
            width: 112,
            height: 34,
            anchor: {
              type: "screen",
              point: "top-left",
              selfPoint: "top-left",
              offsetX: 28,
              offsetY: 16,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.9,
              scale: 1,
              align: "left",
              backdrop: "glass",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "top_actions",
            kind: "top_actions",
            visible: true,
            zIndex: 25,
            width: 220,
            height: 40,
            anchor: {
              type: "screen",
              point: "top-right",
              selfPoint: "top-right",
              offsetX: -28,
              offsetY: 14,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.9,
              scale: 1,
              align: "right",
              backdrop: "none",
              borderRadius: 999,
              padding: 0,
            },
          },
          {
            id: "cover",
            kind: "cover",
            visible: true,
            zIndex: 12,
            width: 240,
            height: 240,
            anchor: {
              type: "screen",
              point: "bottom-left",
              selfPoint: "bottom-left",
              offsetX: 44,
              offsetY: -96,
            },
            visibility: "always",
            focusBehavior: "custom",
            focusOverride: {
              anchor: {
                type: "screen",
                point: "bottom-left",
                selfPoint: "bottom-left",
                offsetX: 44,
                offsetY: -44,
              },
              width: 220,
              height: 220,
              scale: 1,
              opacity: 0.95,
            },
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "none",
              borderRadius: 20,
              padding: 0,
            },
          },
          {
            id: "title",
            kind: "title",
            visible: true,
            zIndex: 14,
            width: 360,
            height: 36,
            anchor: {
              type: "element",
              targetId: "cover",
              targetPoint: "bottom-right",
              selfPoint: "bottom-left",
              offsetX: 20,
              offsetY: -28,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 1,
              scale: 1.05,
              align: "left",
              backdrop: "none",
              borderRadius: 8,
              padding: 0,
            },
          },
          {
            id: "artist",
            kind: "artist",
            visible: true,
            zIndex: 14,
            width: 360,
            height: 24,
            anchor: {
              type: "element",
              targetId: "title",
              targetPoint: "bottom-left",
              selfPoint: "top-left",
              offsetX: 0,
              offsetY: 4,
            },
            visibility: "always",
            focusBehavior: "keep",
            style: {
              opacity: 0.9,
              scale: 1,
              align: "left",
              backdrop: "none",
              borderRadius: 8,
              padding: 0,
            },
          },
          {
            id: "lyrics_panel",
            kind: "lyrics_panel",
            visible: true,
            zIndex: 10,
            width: 660,
            height: 520,
            anchor: {
              type: "screen",
              point: "center-right",
              selfPoint: "center-right",
              offsetX: -56,
              offsetY: -24,
            },
            visibility: "with_lyrics",
            focusBehavior: "custom",
            focusOverride: {
              anchor: {
                type: "screen",
                point: "center-right",
                selfPoint: "center-right",
                offsetX: -56,
                offsetY: 0,
              },
              width: 720,
              height: 580,
              scale: 1.12,
              opacity: 1,
            },
            style: {
              opacity: 1,
              scale: 1,
              align: "right",
              backdrop: "none",
              borderRadius: 16,
              padding: 8,
            },
          },
          {
            id: "timeline",
            kind: "timeline",
            visible: true,
            zIndex: 18,
            width: 720,
            height: 46,
            anchor: {
              type: "screen",
              point: "bottom-left",
              selfPoint: "bottom-left",
              offsetX: 44,
              offsetY: -24,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 0.95,
              scale: 1,
              align: "left",
              backdrop: "none",
              borderRadius: 12,
              padding: 0,
            },
          },
          {
            id: "primary_controls",
            kind: "primary_controls",
            visible: true,
            zIndex: 18,
            width: 280,
            height: 54,
            anchor: {
              type: "screen",
              point: "bottom-right",
              selfPoint: "bottom-right",
              offsetX: -44,
              offsetY: -24,
            },
            visibility: "always",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 0.95,
              align: "right",
              backdrop: "glass",
              borderRadius: 999,
              padding: 6,
            },
          },
          {
            id: "queue_panel",
            kind: "queue_panel",
            visible: true,
            zIndex: 20,
            width: 400,
            height: 480,
            anchor: {
              type: "screen",
              point: "center-right",
              selfPoint: "center-right",
              offsetX: -48,
              offsetY: -20,
            },
            visibility: "with_queue",
            focusBehavior: "hide",
            style: {
              opacity: 1,
              scale: 1,
              align: "left",
              backdrop: "glass",
              borderRadius: 20,
              padding: 16,
            },
          },
        ],
      };
  }
}

export function getDefaultNpCustomLayout(): NpCustomLayoutConfig {
  return buildBuiltinNpTemplate("standard");
}

function normalizeAnchor(val: unknown): LayerAnchor {
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const selfPoint: AnchorPoint = VALID_ANCHOR_POINTS.has(String(obj.selfPoint))
      ? (obj.selfPoint as AnchorPoint)
      : "center";
    const offsetX = Math.round(clampNum(obj.offsetX, -4000, 4000, 0));
    const offsetY = Math.round(clampNum(obj.offsetY, -4000, 4000, 0));

    if (obj.type === "element" && typeof obj.targetId === "string" && obj.targetId.trim()) {
      const targetPoint: AnchorPoint = VALID_ANCHOR_POINTS.has(String(obj.targetPoint))
        ? (obj.targetPoint as AnchorPoint)
        : "center";
      return {
        type: "element",
        targetId: obj.targetId.trim(),
        targetPoint,
        selfPoint,
        offsetX,
        offsetY,
      };
    }

    const point: AnchorPoint = VALID_ANCHOR_POINTS.has(String(obj.point))
      ? (obj.point as AnchorPoint)
      : "center";
    return {
      type: "screen",
      point,
      selfPoint,
      offsetX,
      offsetY,
    };
  }
  return {
    type: "screen",
    point: "center",
    selfPoint: "center",
    offsetX: 0,
    offsetY: 0,
  };
}

function normalizeStyle(val: unknown): NpLayerStyle {
  const obj = val && typeof val === "object" ? (val as Record<string, unknown>) : {};
  return {
    opacity: clampNum(obj.opacity, 0, 1, 1),
    scale: clampNum(obj.scale, 0.4, 2.5, 1),
    align: VALID_ALIGN.has(String(obj.align)) ? (obj.align as NpLayerAlign) : "center",
    backdrop: VALID_BACKDROP.has(String(obj.backdrop))
      ? (obj.backdrop as NpLayerBackdrop)
      : "none",
    borderRadius: Math.round(clampNum(obj.borderRadius, 0, 999, 12)),
    padding: Math.round(clampNum(obj.padding, 0, 48, 0)),
  };
}

export function normalizeNpCustomLayout(val: unknown): NpCustomLayoutConfig {
  if (!val || typeof val !== "object") {
    return getDefaultNpCustomLayout();
  }
  const raw = val as Record<string, unknown>;
  if (!Array.isArray(raw.layers)) {
    return getDefaultNpCustomLayout();
  }

  const seenIds = new Set<string>();
  const layers: NpLayoutLayer[] = [];

  for (const item of raw.layers) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const kindStr = String(obj.kind ?? "");
    if (!VALID_KINDS.has(kindStr)) continue;
    const kind = kindStr as NpLayerKind;

    let buttonId: NpButtonLayerId | undefined;
    if (kind === "button") {
      const bStr = String(obj.buttonId ?? "");
      if (!VALID_BUTTON_IDS.has(bStr)) continue;
      buttonId = bStr as NpButtonLayerId;
    }

    let id =
      typeof obj.id === "string" && obj.id.trim().length > 0
        ? obj.id.trim().slice(0, 64)
        : `${kind}_${layers.length + 1}`;
    while (seenIds.has(id)) {
      id = `${id}_${layers.length + 1}`;
    }
    seenIds.add(id);

    const defSize = getDefaultLayerSize(kind);
    const width = Math.round(clampNum(obj.width, 28, 2400, defSize.width));
    const height = Math.round(clampNum(obj.height, 24, 1800, defSize.height));
    const anchor = normalizeAnchor(obj.anchor);
    const visibility: NpVisibilityCondition = VALID_VISIBILITY.has(String(obj.visibility))
      ? (obj.visibility as NpVisibilityCondition)
      : "always";
    const focusBehavior: NpFocusBehavior = VALID_FOCUS_BEHAVIOR.has(
      String(obj.focusBehavior),
    )
      ? (obj.focusBehavior as NpFocusBehavior)
      : "keep";
    const style = normalizeStyle(obj.style);

    let focusOverride: NpLayerFocusOverride | undefined;
    if (obj.focusOverride && typeof obj.focusOverride === "object") {
      const fo = obj.focusOverride as Record<string, unknown>;
      focusOverride = {
        anchor: normalizeAnchor(fo.anchor),
        width: Math.round(clampNum(fo.width, 28, 2400, width)),
        height: Math.round(clampNum(fo.height, 24, 1800, height)),
        scale: clampNum(fo.scale, 0.4, 2.5, style.scale),
        opacity: clampNum(fo.opacity, 0, 1, style.opacity),
      };
    } else if (focusBehavior === "custom") {
      focusOverride = {
        anchor: { ...anchor },
        width,
        height,
        scale: style.scale,
        opacity: style.opacity,
      };
    }

    layers.push({
      id,
      kind,
      ...(buttonId ? { buttonId } : {}),
      ...(typeof obj.label === "string" && obj.label.trim()
        ? { label: obj.label.trim().slice(0, 48) }
        : {}),
      visible: typeof obj.visible === "boolean" ? obj.visible : true,
      ...(obj.locked === true ? { locked: true } : {}),
      zIndex: Math.round(clampNum(obj.zIndex, 0, 200, 10)),
      width,
      height,
      anchor,
      visibility,
      focusBehavior,
      ...(focusOverride ? { focusOverride } : {}),
      style,
    });
  }

  // Break any invalid or cyclic element anchors
  const validIdSet = new Set(layers.map((l) => l.id));
  for (const layer of layers) {
    if (
      layer.anchor.type === "element" &&
      (!validIdSet.has(layer.anchor.targetId) ||
        wouldCreateAnchorCycle(layers, layer.id, layer.anchor.targetId, false))
    ) {
      layer.anchor = {
        type: "screen",
        point: "center",
        selfPoint: layer.anchor.selfPoint,
        offsetX: layer.anchor.offsetX,
        offsetY: layer.anchor.offsetY,
      };
    }
    if (
      layer.focusOverride &&
      layer.focusOverride.anchor.type === "element" &&
      (!validIdSet.has(layer.focusOverride.anchor.targetId) ||
        wouldCreateAnchorCycle(
          layers,
          layer.id,
          layer.focusOverride.anchor.targetId,
          true,
        ))
    ) {
      layer.focusOverride.anchor = {
        type: "screen",
        point: "center",
        selfPoint: layer.focusOverride.anchor.selfPoint,
        offsetX: layer.focusOverride.anchor.offsetX,
        offsetY: layer.focusOverride.anchor.offsetY,
      };
    }
  }

  return { version: 1, layers };
}

export function normalizeNpCustomPresets(val: unknown): NpCustomLayoutPreset[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: NpCustomLayoutPreset[] = [];
  for (const item of val) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `preset_${out.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const name =
      typeof obj.name === "string" && obj.name.trim()
        ? obj.name.trim().slice(0, 60)
        : `Пресет ${out.length + 1}`;
    const updatedAt =
      typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now();
    out.push({
      id,
      name,
      updatedAt,
      layout: normalizeNpCustomLayout(obj.layout),
    });
    if (out.length >= 24) break;
  }
  return out;
}

export function exportNpLayoutJson(
  layout: NpCustomLayoutConfig,
  name?: string,
): string {
  const payload = {
    schema: "genesis-np-layout-v1",
    ...(name ? { name } : {}),
    layout: normalizeNpCustomLayout(layout),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseNpLayoutJson(
  raw: string,
): { ok: true; layout: NpCustomLayoutConfig; name?: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Пустой JSON" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "Некорректный синтаксис JSON" };
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "Ожидался JSON-объект макета" };
  }
  const obj = parsed as Record<string, unknown>;
  const candidate =
    obj.layout && typeof obj.layout === "object" ? obj.layout : obj;
  if (!Array.isArray((candidate as Record<string, unknown>).layers)) {
    return { ok: false, error: "В JSON отсутствует массив слоёв (layers)" };
  }
  const normalized = normalizeNpCustomLayout(candidate);
  const name =
    typeof obj.name === "string" && obj.name.trim()
      ? obj.name.trim().slice(0, 60)
      : undefined;
  return { ok: true, layout: normalized, name };
}

export function cloneLayoutConfig(layout: NpCustomLayoutConfig): NpCustomLayoutConfig {
  return JSON.parse(JSON.stringify(layout)) as NpCustomLayoutConfig;
}
