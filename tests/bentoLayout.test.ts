import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_BENTO_COLUMNS,
  DEFAULT_BENTO_SIDEBAR_GROUPS,
  DEFAULT_BENTO_SIDEBAR_WIDTH,
  clampBentoSidebarWidth,
  normalizeBentoLayout,
  reorderBentoList,
} from "../src/utils/bentoLayout.ts";

describe("bentoLayout", () => {
  it("normalizes null/invalid inputs to defaults", () => {
    const def = normalizeBentoLayout(null);
    assert.deepEqual(def.columnOrder, [...DEFAULT_BENTO_COLUMNS]);
    assert.equal(def.playerPosition, "bottom");
    assert.equal(def.sidebarWidth, DEFAULT_BENTO_SIDEBAR_WIDTH);
    assert.deepEqual(def.sidebarGroupOrder, [...DEFAULT_BENTO_SIDEBAR_GROUPS]);
  });

  it("deduplicates and appends missing columns/groups while preserving user order", () => {
    const normalized = normalizeBentoLayout({
      columnOrder: ["drawer", "unknown", "drawer", "main"],
      playerPosition: "top",
      sidebarWidth: 999,
      sidebarGroupOrder: ["footer", "pins"],
    });
    assert.deepEqual(normalized.columnOrder, ["drawer", "main", "sidebar"]);
    assert.equal(normalized.playerPosition, "top");
    assert.equal(normalized.sidebarWidth, 380);
    assert.deepEqual(normalized.sidebarGroupOrder, [
      "footer",
      "pins",
      "main",
      "sections",
    ]);
  });

  it("clamps sidebar width safely", () => {
    assert.equal(clampBentoSidebarWidth(100), 180);
    assert.equal(clampBentoSidebarWidth(285.4), 285);
    assert.equal(clampBentoSidebarWidth(500), 380);
    assert.equal(clampBentoSidebarWidth(NaN), DEFAULT_BENTO_SIDEBAR_WIDTH);
  });

  it("reorders items cleanly without mutating source list", () => {
    const src = ["sidebar", "main", "drawer"] as const;
    assert.deepEqual(reorderBentoList(src, "sidebar", "drawer"), [
      "main",
      "drawer",
      "sidebar",
    ]);
    assert.deepEqual(reorderBentoList(src, "drawer", "sidebar"), [
      "drawer",
      "sidebar",
      "main",
    ]);
    assert.deepEqual(reorderBentoList(src, "main", "main"), [
      "sidebar",
      "main",
      "drawer",
    ]);
    assert.deepEqual(src, ["sidebar", "main", "drawer"]);
  });
});
