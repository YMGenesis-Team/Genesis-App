import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBuiltinNpTemplate,
  computeResizeSnap,
  computeSnap,
  createDefaultLayer,
  exportNpLayoutJson,
  getDescendantLayerIds,
  getValidAnchorTargets,
  normalizeNpCustomLayout,
  normalizeNpCustomPresets,
  parseNpLayoutJson,
  reanchorLayerPreservingPosition,
  resolveLayoutRects,
  wouldCreateAnchorCycle,
  type BuiltinNpTemplateId,
  type NpLayoutLayer,
} from "../src/features/player/npCustomLayout.ts";

test("resolveLayoutRects resolves 9-point screen anchors accurately", () => {
  const layers: NpLayoutLayer[] = [
    createDefaultLayer("cover", {
      id: "center_box",
      anchor: { type: "screen", point: "center", selfPoint: "center", offsetX: 0, offsetY: 0 },
    }),
    createDefaultLayer("collapse_btn", {
      id: "top_left_box",
      anchor: { type: "screen", point: "top-left", selfPoint: "top-left", offsetX: 20, offsetY: 10 },
    }),
    createDefaultLayer("top_actions", {
      id: "bottom_right_box",
      anchor: {
        type: "screen",
        point: "bottom-right",
        selfPoint: "bottom-right",
        offsetX: -30,
        offsetY: -25,
      },
    }),
  ];

  const resolved = resolveLayoutRects(
    layers,
    { width: 1200, height: 800 },
    { hasLyrics: false, hasQueue: false, inFocus: false },
  );

  const center = resolved.get("center_box")!;
  assert.equal(center.rect.x, 600 - center.rect.width / 2);
  assert.equal(center.rect.y, 400 - center.rect.height / 2);

  const topLeft = resolved.get("top_left_box")!;
  assert.equal(topLeft.rect.x, 20);
  assert.equal(topLeft.rect.y, 10);

  const bottomRight = resolved.get("bottom_right_box")!;
  assert.equal(bottomRight.rect.x, 1200 - 30 - bottomRight.rect.width);
  assert.equal(bottomRight.rect.y, 800 - 25 - bottomRight.rect.height);
});

test("resolveLayoutRects resolves chained element-to-element anchors", () => {
  const cover = createDefaultLayer("cover", {
    id: "cover",
    anchor: { type: "screen", point: "top-left", selfPoint: "top-left", offsetX: 100, offsetY: 100 },
  });
  cover.width = 300;
  cover.height = 300;

  const title = createDefaultLayer("title", {
    id: "title",
    anchor: {
      type: "element",
      targetId: "cover",
      targetPoint: "bottom-center",
      selfPoint: "top-center",
      offsetX: 0,
      offsetY: 16,
    },
  });
  title.width = 200;
  title.height = 40;

  const artist = createDefaultLayer("artist", {
    id: "artist",
    anchor: {
      type: "element",
      targetId: "title",
      targetPoint: "bottom-center",
      selfPoint: "top-center",
      offsetX: 0,
      offsetY: 8,
    },
  });
  artist.width = 200;
  artist.height = 24;

  // Deliberately pass out of order to ensure topological resolution works
  const resolved = resolveLayoutRects(
    [artist, title, cover],
    { width: 1280, height: 720 },
    { hasLyrics: false, hasQueue: false, inFocus: false },
  );

  assert.equal(resolved.get("cover")!.rect.x, 100);
  assert.equal(resolved.get("cover")!.rect.y, 100);
  // Cover bottom-center is (250, 400); title top-center at (250, 416) -> x=150, y=416
  assert.equal(resolved.get("title")!.rect.x, 150);
  assert.equal(resolved.get("title")!.rect.y, 416);
  // Title bottom-center is (250, 456); artist top-center at (250, 464) -> x=150, y=464
  assert.equal(resolved.get("artist")!.rect.x, 150);
  assert.equal(resolved.get("artist")!.rect.y, 464);
});

test("cycle detection blocks self, 2-node, and 3-node cycles and resolveLayoutRects never loops", () => {
  const a = createDefaultLayer("cover", { id: "a" });
  const b = createDefaultLayer("title", {
    id: "b",
    anchor: {
      type: "element",
      targetId: "a",
      targetPoint: "bottom-center",
      selfPoint: "top-center",
      offsetX: 0,
      offsetY: 10,
    },
  });
  const c = createDefaultLayer("artist", {
    id: "c",
    anchor: {
      type: "element",
      targetId: "b",
      targetPoint: "bottom-center",
      selfPoint: "top-center",
      offsetX: 0,
      offsetY: 10,
    },
  });

  const layers = [a, b, c];
  assert.equal(wouldCreateAnchorCycle(layers, "a", "a"), true);
  assert.equal(wouldCreateAnchorCycle(layers, "a", "b"), true);
  assert.equal(wouldCreateAnchorCycle(layers, "a", "c"), true);
  assert.equal(wouldCreateAnchorCycle(layers, "c", "a"), false);

  const validForA = getValidAnchorTargets(layers, "a");
  assert.equal(validForA.length, 0);
  const validForC = getValidAnchorTargets(layers, "c").map((l) => l.id);
  assert.deepEqual(validForC, ["a", "b"]);

  // Force a corrupted cycle directly and verify resolveLayoutRects returns finite rects
  a.anchor = {
    type: "element",
    targetId: "c",
    targetPoint: "center",
    selfPoint: "center",
    offsetX: 0,
    offsetY: 0,
  };
  const resolved = resolveLayoutRects(
    layers,
    { width: 1280, height: 720 },
    { hasLyrics: false, hasQueue: false, inFocus: false },
  );
  for (const id of ["a", "b", "c"]) {
    const r = resolved.get(id)!.rect;
    assert.ok(Number.isFinite(r.x) && Number.isFinite(r.y));
  }
});

test("reanchorLayerPreservingPosition keeps exact visual coordinates across anchor changes", () => {
  const cover = createDefaultLayer("cover", {
    id: "cover",
    anchor: { type: "screen", point: "center", selfPoint: "center", offsetX: -120, offsetY: -40 },
  });
  const title = createDefaultLayer("title", {
    id: "title",
    anchor: { type: "screen", point: "top-left", selfPoint: "top-left", offsetX: 310, offsetY: 500 },
  });
  const canvas = { width: 1400, height: 900 };
  const ctx = { hasLyrics: false, hasQueue: false, inFocus: false };
  const before = resolveLayoutRects([cover, title], canvas, ctx).get("title")!.rect;

  // Re-anchor title from screen top-left to cover bottom-center
  const nextAnchor = reanchorLayerPreservingPosition(
    [cover, title],
    "title",
    {
      type: "element",
      targetId: "cover",
      targetPoint: "bottom-center",
      selfPoint: "top-center",
    },
    canvas,
    ctx,
  );
  assert.ok(nextAnchor && nextAnchor.type === "element");

  const updatedTitle: NpLayoutLayer = { ...title, anchor: nextAnchor };
  const after = resolveLayoutRects([cover, updatedTitle], canvas, ctx).get("title")!.rect;
  assert.ok(Math.abs(after.x - before.x) <= 1);
  assert.ok(Math.abs(after.y - before.y) <= 1);
});

test("focus behavior (hide, keep, custom) and visibility conditions apply correctly", () => {
  const hiddenInFocus = createDefaultLayer("primary_controls", { id: "ctrl" });
  hiddenInFocus.focusBehavior = "hide";

  const customFocus = createDefaultLayer("cover", { id: "cov" });
  customFocus.focusBehavior = "custom";
  customFocus.focusOverride = {
    anchor: { type: "screen", point: "center", selfPoint: "center", offsetX: 0, offsetY: 0 },
    width: 420,
    height: 420,
    scale: 1.2,
    opacity: 0.9,
  };

  const lyricsOnly = createDefaultLayer("lyrics_panel", { id: "lyr" });
  lyricsOnly.visibility = "with_lyrics";

  const noLyricsOnly = createDefaultLayer("source_badge", { id: "noly" });
  noLyricsOnly.visibility = "without_lyrics";

  const queueOnly = createDefaultLayer("queue_panel", { id: "q" });
  queueOnly.visibility = "with_queue";

  const layers = [hiddenInFocus, customFocus, lyricsOnly, noLyricsOnly, queueOnly];

  const normalNoLyrics = resolveLayoutRects(
    layers,
    { width: 1280, height: 720 },
    { hasLyrics: false, hasQueue: false, inFocus: false },
  );
  assert.equal(normalNoLyrics.get("ctrl")!.hiddenByFocus, false);
  assert.equal(normalNoLyrics.get("cov")!.rect.width, 340);
  assert.equal(normalNoLyrics.get("lyr")!.hiddenByCondition, true);
  assert.equal(normalNoLyrics.get("noly")!.hiddenByCondition, false);
  assert.equal(normalNoLyrics.get("q")!.hiddenByCondition, true);

  const focusWithLyrics = resolveLayoutRects(
    layers,
    { width: 1280, height: 720 },
    { hasLyrics: true, hasQueue: false, inFocus: true },
  );
  assert.equal(focusWithLyrics.get("ctrl")!.hiddenByFocus, true);
  assert.equal(focusWithLyrics.get("ctrl")!.opacity, 0);
  assert.equal(focusWithLyrics.get("cov")!.rect.width, 420);
  assert.equal(focusWithLyrics.get("cov")!.scale, 1.2);
  assert.equal(focusWithLyrics.get("cov")!.opacity, 0.9);
  assert.equal(focusWithLyrics.get("lyr")!.hiddenByCondition, false);
  assert.equal(focusWithLyrics.get("noly")!.hiddenByCondition, true);
});

test("computeSnap snaps to screen center, element edges, and optional grid", () => {
  const canvas = { width: 1000, height: 800 };

  // Slightly off horizontal center (centerX = 504 vs 500)
  const centerSnap = computeSnap(
    { x: 404, y: 200, width: 200, height: 100 },
    canvas,
    [],
    { threshold: 7 },
  );
  assert.equal(centerSnap.x, 400);
  assert.ok(centerSnap.guides.some((g) => g.orientation === "vertical" && g.kind === "center"));

  // Snap left edge to another element's right edge (x = 300)
  const elemSnap = computeSnap(
    { x: 305, y: 200, width: 100, height: 100 },
    canvas,
    [{ x: 100, y: 180, width: 200, height: 120 }],
    { threshold: 7 },
  );
  assert.equal(elemSnap.x, 300);
  assert.ok(elemSnap.guides.some((g) => g.orientation === "vertical" && g.kind === "element"));

  // Grid snap when not near any edge or element
  const gridSnap = computeSnap(
    { x: 133, y: 247, width: 80, height: 60 },
    canvas,
    [],
    { threshold: 7, snapToGrid: true, gridSize: 16 },
  );
  assert.equal(gridSnap.x, 128);
  assert.equal(gridSnap.y, 240);
});

test("all 4 built-in templates are valid, cycle-free, and resolve cleanly", () => {
  const ids: BuiltinNpTemplateId[] = ["standard", "modern", "minimal", "cinema"];
  for (const id of ids) {
    const tpl = buildBuiltinNpTemplate(id);
    assert.ok(tpl.layers.length >= 6, `template ${id} should have layers`);
    const normalized = normalizeNpCustomLayout(tpl);
    assert.equal(normalized.layers.length, tpl.layers.length);
    const resolved = resolveLayoutRects(
      normalized.layers,
      { width: 1440, height: 900 },
      { hasLyrics: true, hasQueue: false, inFocus: false },
    );
    for (const layer of normalized.layers) {
      const r = resolved.get(layer.id)!.rect;
      assert.ok(Number.isFinite(r.x) && Number.isFinite(r.y) && r.width > 0 && r.height > 0);
    }
  }
});

test("exportNpLayoutJson and parseNpLayoutJson roundtrip and reject invalid payloads", () => {
  const tpl = buildBuiltinNpTemplate("modern");
  const json = exportNpLayoutJson(tpl, "Мой Модерн");
  const parsed = parseNpLayoutJson(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.name, "Мой Модерн");
    assert.equal(parsed.layout.layers.length, tpl.layers.length);
  }

  assert.equal(parseNpLayoutJson("").ok, false);
  assert.equal(parseNpLayoutJson("{broken").ok, false);
  assert.equal(parseNpLayoutJson('{"hello": 1}').ok, false);

  // Sanitization: strips unknown kind, fixes duplicate IDs and cyclic anchors, clamps numbers
  const dirty = normalizeNpCustomLayout({
    version: 1,
    layers: [
      { id: "dup", kind: "unknown_kind", width: 100, height: 100 },
      {
        id: "dup",
        kind: "cover",
        width: 99999,
        height: -10,
        zIndex: 999,
        anchor: { type: "element", targetId: "dup", targetPoint: "center", selfPoint: "center", offsetX: 0, offsetY: 0 },
        style: { opacity: 5, scale: 99, align: "weird", backdrop: "invalid", borderRadius: -5, padding: 999 },
      },
      { id: "dup", kind: "button", buttonId: "play", width: 50, height: 50 },
    ],
  });
  assert.equal(dirty.layers.length, 2);
  assert.notEqual(dirty.layers[0].id, dirty.layers[1].id);
  assert.equal(dirty.layers[0].anchor.type, "screen");
  assert.equal(dirty.layers[0].width, 2400);
  assert.equal(dirty.layers[0].height, 24);
  assert.equal(dirty.layers[0].style.opacity, 1);
  assert.equal(dirty.layers[0].style.scale, 2.5);

  const presets = normalizeNpCustomPresets([
    { id: "p1", name: "Test", layout: tpl },
    { id: "p1", name: "Duplicate", layout: tpl },
  ]);
  assert.equal(presets.length, 1);
});

test("getDescendantLayerIds returns all transitive children and excludes unrelated layers", () => {
  const tpl = buildBuiltinNpTemplate("standard");
  const coverDescendants = getDescendantLayerIds(tpl.layers, "cover", false);
  assert.equal(coverDescendants.has("cover"), false);
  assert.equal(coverDescendants.has("title"), true);
  assert.equal(coverDescendants.has("artist"), true);
  assert.equal(coverDescendants.has("timeline"), true);
  assert.equal(coverDescendants.has("collapse_btn"), false);
});

test("computeResizeSnap snaps resizing edges to center, elements, and grid while respecting min bounds", () => {
  const canvas = { width: 1000, height: 800 };
  // East edge near screen center (x=500): rect x=300, width=196 -> right=496 (4px from 500)
  const snapCenter = computeResizeSnap(
    { x: 300, y: 100, width: 196, height: 100 },
    "e",
    canvas,
    [],
    { threshold: 7 },
  );
  assert.equal(snapCenter.rect.width, 200);
  assert.equal(snapCenter.guides.length, 1);
  assert.equal(snapCenter.guides[0].position, 500);

  // West edge near another element's right edge (x=250): rect x=255, width=100 -> left snaps to 250, width becomes 105
  const snapElem = computeResizeSnap(
    { x: 255, y: 100, width: 100, height: 100 },
    "w",
    canvas,
    [{ x: 150, y: 100, width: 100, height: 100 }],
    { threshold: 7 },
  );
  assert.equal(snapElem.rect.x, 250);
  assert.equal(snapElem.rect.width, 105);

  // Grid snap on south edge
  const snapGrid = computeResizeSnap(
    { x: 100, y: 100, width: 100, height: 103 },
    "s",
    canvas,
    [],
    { snapToEdges: false, snapToElements: false, snapToGrid: true, gridSize: 16 },
  );
  assert.equal(snapGrid.rect.y + snapGrid.rect.height, 208);
});

test("normalizeNpCustomLayout synthesizes focusOverride when focusBehavior is custom without override", () => {
  const normalized = normalizeNpCustomLayout({
    version: 1,
    layers: [
      {
        id: "cover",
        kind: "cover",
        width: 300,
        height: 300,
        focusBehavior: "custom",
        anchor: { type: "screen", point: "center", selfPoint: "center", offsetX: 10, offsetY: -20 },
        style: { opacity: 0.9, scale: 1.1, align: "center", backdrop: "none", borderRadius: 20, padding: 0 },
      },
    ],
  });
  assert.equal(normalized.layers.length, 1);
  assert.equal(normalized.layers[0].focusBehavior, "custom");
  assert.ok(normalized.layers[0].focusOverride);
  assert.equal(normalized.layers[0].focusOverride?.width, 300);
  assert.equal(normalized.layers[0].focusOverride?.height, 300);
  assert.equal(normalized.layers[0].focusOverride?.scale, 1.1);
  assert.equal(normalized.layers[0].focusOverride?.opacity, 0.9);
  assert.equal(normalized.layers[0].focusOverride?.anchor.offsetX, 10);
});
