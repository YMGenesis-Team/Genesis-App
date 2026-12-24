import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LYRICS_PROVIDERS,
  VALID_LYRICS_PROVIDERS,
  normalizeLyricsProviders,
} from "../src/utils/lyricsProviders.ts";

describe("normalizeLyricsProviders", () => {
  it("strips legacy genius provider and preserves remaining order", () => {
    const normalized = normalizeLyricsProviders([
      { id: "genius", enabled: true },
      { id: "lrclib", enabled: false },
      { id: "better_lyrics", enabled: true },
    ]);

    assert.deepEqual(normalized, [
      { id: "lrclib", enabled: false },
      { id: "better_lyrics", enabled: true },
      { id: "lrcmux", enabled: true },
      { id: "yandex", enabled: true },
    ]);
    assert.equal(
      normalized.some((p) => (p.id as string) === "genius"),
      false,
    );
  });

  it("enables the first provider when all valid providers are disabled (including after genius removal)", () => {
    const allDisabled = normalizeLyricsProviders([
      { id: "yandex", enabled: false },
      { id: "lrclib", enabled: false },
      { id: "lrcmux", enabled: false },
      { id: "better_lyrics", enabled: false },
    ]);
    assert.deepEqual(allDisabled, [
      { id: "yandex", enabled: true },
      { id: "lrclib", enabled: false },
      { id: "lrcmux", enabled: false },
      { id: "better_lyrics", enabled: false },
    ]);

    const onlyLegacyGeniusEnabled = normalizeLyricsProviders([
      { id: "genius", enabled: true },
      { id: "lrcmux", enabled: false },
      { id: "yandex", enabled: false },
      { id: "better_lyrics", enabled: false },
      { id: "lrclib", enabled: false },
    ]);
    assert.deepEqual(onlyLegacyGeniusEnabled, [
      { id: "lrcmux", enabled: true },
      { id: "yandex", enabled: false },
      { id: "better_lyrics", enabled: false },
      { id: "lrclib", enabled: false },
    ]);
  });

  it("deduplicates provider IDs while keeping the first occurrence", () => {
    const normalized = normalizeLyricsProviders([
      { id: "yandex", enabled: false },
      { id: "yandex", enabled: true },
      { id: "lrclib", enabled: true },
      { id: "lrclib", enabled: false },
    ]);

    assert.deepEqual(normalized, [
      { id: "yandex", enabled: false },
      { id: "lrclib", enabled: true },
      { id: "better_lyrics", enabled: true },
      { id: "lrcmux", enabled: true },
    ]);
  });

  it("falls back to defaults for non-array, null, and empty inputs", () => {
    const invalidInputs: unknown[] = [null, undefined, {}, "genius", 123, true, []];
    for (const input of invalidInputs) {
      assert.deepEqual(normalizeLyricsProviders(input), DEFAULT_LYRICS_PROVIDERS);
    }
  });

  it("ignores malformed entries and coerces enabled to boolean", () => {
    const normalized = normalizeLyricsProviders([
      null,
      undefined,
      "better_lyrics",
      42,
      {},
      { id: 123, enabled: true },
      { id: "unknown_provider", enabled: true },
      { id: "lrcmux", enabled: 0 },
      { id: "yandex", enabled: "yes" },
      { id: "better_lyrics" },
    ]);

    assert.deepEqual(normalized, [
      { id: "lrcmux", enabled: false },
      { id: "yandex", enabled: true },
      { id: "better_lyrics", enabled: false },
      { id: "lrclib", enabled: true },
    ]);
  });

  it("preserves custom user order and appends missing built-in providers with default state", () => {
    const partial = normalizeLyricsProviders([{ id: "yandex", enabled: true }]);
    assert.deepEqual(partial, [
      { id: "yandex", enabled: true },
      { id: "better_lyrics", enabled: true },
      { id: "lrcmux", enabled: true },
      { id: "lrclib", enabled: true },
    ]);

    const reordered = normalizeLyricsProviders([
      { id: "yandex", enabled: true },
      { id: "lrclib", enabled: false },
      { id: "lrcmux", enabled: true },
      { id: "better_lyrics", enabled: false },
    ]);
    assert.deepEqual(reordered, [
      { id: "yandex", enabled: true },
      { id: "lrclib", enabled: false },
      { id: "lrcmux", enabled: true },
      { id: "better_lyrics", enabled: false },
    ]);
  });

  it("never contains genius in VALID_LYRICS_PROVIDERS or DEFAULT_LYRICS_PROVIDERS", () => {
    assert.equal(VALID_LYRICS_PROVIDERS.has("genius" as never), false);
    assert.equal(
      DEFAULT_LYRICS_PROVIDERS.some((p) => (p.id as string) === "genius"),
      false,
    );
  });

  it("does not mutate DEFAULT_LYRICS_PROVIDERS or caller input objects", () => {
    const defaultsSnapshot = DEFAULT_LYRICS_PROVIDERS.map((p) => ({ ...p }));
    const input = Object.freeze([
      Object.freeze({ id: "genius", enabled: true }),
      Object.freeze({ id: "yandex", enabled: false }),
      Object.freeze({ id: "lrclib", enabled: false }),
      Object.freeze({ id: "lrcmux", enabled: false }),
      Object.freeze({ id: "better_lyrics", enabled: false }),
    ]);

    const normalized = normalizeLyricsProviders(input);
    assert.deepEqual(normalized, [
      { id: "yandex", enabled: true },
      { id: "lrclib", enabled: false },
      { id: "lrcmux", enabled: false },
      { id: "better_lyrics", enabled: false },
    ]);
    assert.deepEqual(DEFAULT_LYRICS_PROVIDERS, defaultsSnapshot);
  });

  it("rejects trailing whitespace in provider IDs and array-like objects", () => {
    const arrayLike = { 0: { id: "yandex", enabled: true }, length: 1 };
    assert.deepEqual(normalizeLyricsProviders(arrayLike), DEFAULT_LYRICS_PROVIDERS);

    const padded = normalizeLyricsProviders([
      { id: "yandex ", enabled: true },
      { id: "lrclib", enabled: false },
    ]);
    assert.deepEqual(padded, [
      { id: "lrclib", enabled: false },
      { id: "better_lyrics", enabled: true },
      { id: "lrcmux", enabled: true },
      { id: "yandex", enabled: true },
    ]);
  });
});
