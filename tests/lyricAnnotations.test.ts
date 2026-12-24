import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  matchAnnotationsToLines,
  normalizeLyricLine,
} from "../src/utils/lyricAnnotations.ts";

describe("lyricAnnotations", () => {
  it("normalizes punctuation, case, and section headers", () => {
    assert.equal(
      normalizeLyricLine("[Verse 1] Hello, World! — It's me."),
      "hello world it s me",
    );
  });

  it("matches single-line and multi-line annotations without duplicates", () => {
    const lines = [
      "[Chorus]",
      "Nobody pray for me",
      "It been that day for me",
      "Way (Yeah, yeah!)",
    ];
    const annotations = [
      {
        id: 1,
        fragment: "Nobody pray for me\nIt been that day for me",
        body: "First note",
        verified: true,
      },
      {
        id: 2,
        fragment: "Nobody pray for me",
        body: "Second note",
      },
    ];
    const map = matchAnnotationsToLines(lines, annotations);
    assert.equal(map.get(1)?.length, 2);
    assert.equal(map.get(2)?.length, 1);
    assert.equal(map.get(0), undefined);
  });

  it("returns empty map for empty lines, empty annotations, or fragments shorter than 3 chars", () => {
    assert.equal(matchAnnotationsToLines([], [{ id: 1, fragment: "Hello world", body: "a" }]).size, 0);
    assert.equal(matchAnnotationsToLines(["Hello world"], []).size, 0);
    assert.equal(
      matchAnnotationsToLines(
        ["Yo", "Oh!", "Hello world"],
        [{ id: 1, fragment: "Yo\nOh\n[Verse]", body: "too short" }],
      ).size,
      0,
    );
  });

  it("skips short lines (<3 chars) and avoids substring false positives on 3-5 char lines", () => {
    const lines = ["Ya", "Way", "Way out here", "Love"];
    const annotations = [
      { id: 1, fragment: "Way", body: "Exact short line" },
      { id: 2, fragment: "Love me tender", body: "Longer fragment" },
    ];
    const map = matchAnnotationsToLines(lines, annotations);
    assert.equal(map.get(0), undefined);
    // "Way" (len 3) matches exact line "Way", not "Way out here" because fl.length < 6
    assert.deepEqual(map.get(1)?.map((a) => a.id), [1]);
    assert.equal(map.get(2), undefined);
    // "Love" (len 4 < 6) must not match "Love me tender" via substring
    assert.equal(map.get(3), undefined);
  });

  it("uses collapsed multi-line fallback when split lines fail to match individually", () => {
    const lines = ["Hold tight forever", "Short"];
    const annotations = [
      {
        id: 8,
        fragment: "Hold\ntight",
        body: "Collapsed match when split lines are < 6 chars",
      },
    ];
    // Split fragments: "hold" (4 chars) and "tight" (5 chars) -> neither matches via >=6 substring
    // Collapsed: "hold tight" (10 chars) -> matches line 0 ("hold tight forever")
    const map = matchAnnotationsToLines(lines, annotations);
    assert.deepEqual(map.get(0)?.map((a) => a.id), [8]);
    assert.equal(map.get(1), undefined);
  });

  it("does not attach duplicate annotations to the same line", () => {
    const lines = ["Same line repeated words"];
    const annotations = [
      {
        id: 42,
        fragment: "Same line repeated words\nSame line",
        body: "Should appear once",
      },
    ];
    const map = matchAnnotationsToLines(lines, annotations);
    assert.deepEqual(map.get(0)?.map((a) => a.id), [42]);
  });

  it("handles punctuation and unicode normalization cleanly", () => {
    assert.equal(
      normalizeLyricLine("«Привет, мир!» — (Куплет 1) [Припев]"),
      "привет мир куплет 1",
    );
  });

  it("handles whitespace/section-only fragments and preserves multiple distinct annotations per line", () => {
    const lines = ["Walking through the midnight rain"];
    const annotations = [
      { id: 10, fragment: "   \n[Chorus]\n  ", body: "ignored" },
      { id: 11, fragment: "Walking through the midnight rain", body: "first" },
      { id: 12, fragment: "midnight rain", body: "second" },
    ];
    const map = matchAnnotationsToLines(lines, annotations);
    assert.deepEqual(map.get(0)?.map((a) => a.id), [11, 12]);
  });
});
