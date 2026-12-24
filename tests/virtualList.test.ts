import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeVirtualRange } from "../src/utils/virtualList.ts";

describe("computeVirtualRange", () => {
  it("returns empty range when itemCount is 0 or negative", () => {
    assert.deepEqual(computeVirtualRange(0, 500, 0, 50, 8), { start: 0, end: 0 });
    assert.deepEqual(computeVirtualRange(100, 500, -5, 50, 8), { start: 0, end: 0 });
  });

  it("computes initial range from top with overscan clamped to 0..itemCount", () => {
    assert.deepEqual(computeVirtualRange(0, 500, 1000, 50, 8), { start: 0, end: 26 });
    assert.deepEqual(computeVirtualRange(0, 500, 10, 50, 8), { start: 0, end: 10 });
  });

  it("computes scrolled range with leading and trailing overscan", () => {
    // scrollTop = 1000 -> index 20; minus 8 overscan = 12; visibleCount = 10 + 16 = 26 -> end = 38
    assert.deepEqual(computeVirtualRange(1000, 500, 1000, 50, 8), { start: 12, end: 38 });
  });

  it("clamps range when scrolled past end or when itemCount shrinks", () => {
    assert.deepEqual(computeVirtualRange(50000, 500, 100, 50, 8), { start: 99, end: 100 });
    assert.deepEqual(computeVirtualRange(-200, 500, 50, 50, 8), { start: 0, end: 26 });
  });

  it("handles degenerate rowHeight, viewportHeight, and overscan values safely", () => {
    assert.deepEqual(computeVirtualRange(0, 0, 20, 0, -3), { start: 0, end: 20 });
    assert.deepEqual(computeVirtualRange(Number.NaN, Number.NaN, 5, 50, Number.NaN), {
      start: 0,
      end: 5,
    });
  });
});
