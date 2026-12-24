import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatGeniusCount,
  getGeniusRelationshipLabel,
  matchReferentsToLines,
  normalizeGeniusLine,
} from "../src/utils/geniusUtils.ts";

describe("geniusUtils", () => {
  it("normalizes punctuation, case, and section tags", () => {
    assert.equal(
      normalizeGeniusLine("[Verse 1] Hello, World! — It's me."),
      "hello world it s me",
    );
  });

  it("matches single-line and multi-line referents without duplicates", () => {
    const lines = [
      "[Chorus]",
      "Nobody pray for me",
      "It been that day for me",
      "Way (Yeah, yeah!)",
    ];
    const referents = [
      {
        id: 1,
        fragment: "Nobody pray for me\nIt been that day for me",
        url: "https://genius.com/1",
        classification: "verified",
        verified: true,
        votesTotal: 42,
        body: "Test annotation",
        authors: [],
      },
      {
        id: 2,
        fragment: "Nobody pray for me",
        url: "https://genius.com/2",
        classification: "accepted",
        verified: false,
        votesTotal: 5,
        body: "Second annotation",
        authors: [],
      },
    ];
    const map = matchReferentsToLines(lines, referents);
    assert.equal(map.get(1)?.length, 2);
    assert.equal(map.get(2)?.length, 1);
    assert.equal(map.get(2)?.[0].id, 1);
    assert.equal(map.get(0), undefined);
  });

  it("formats compact Genius counts", () => {
    assert.equal(formatGeniusCount(950), "950");
    assert.equal(formatGeniusCount(12500), "13K");
    assert.equal(formatGeniusCount(2_400_000), "2.4M");
    assert.equal(formatGeniusCount(null), "");
  });

  it("localizes relationship labels", () => {
    assert.equal(getGeniusRelationshipLabel("samples", "ru"), "Сэмплы");
    assert.equal(getGeniusRelationshipLabel("sampled_in", "en"), "Sampled in");
  });
});
