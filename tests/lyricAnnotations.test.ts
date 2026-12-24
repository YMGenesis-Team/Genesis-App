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
});
