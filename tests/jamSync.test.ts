import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildJamHttpBase,
  buildJamWsUrl,
  computeJamTargetPositionSec,
  generateJamRoomCode,
  normalizeJamRoomCode,
  type JamPlaybackState,
} from "../src/utils/jamClient.ts";

describe("jamClient helpers", () => {
  it("generates unambiguous 6-char uppercase room codes", () => {
    for (let i = 0; i < 20; i++) {
      const code = generateJamRoomCode();
      assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  it("normalizes room codes safely", () => {
    assert.equal(normalizeJamRoomCode("k7m-9xp! "), "K7M9XP");
    assert.equal(normalizeJamRoomCode("abcdef123456"), "ABCDEF12");
  });

  it("builds valid HTTP base URLs", () => {
    assert.equal(buildJamHttpBase("https://jam.ymgenesis.ru/"), "https://jam.ymgenesis.ru");
    assert.equal(buildJamHttpBase("wss://jam.ymgenesis.ru"), "https://jam.ymgenesis.ru");
    assert.equal(buildJamHttpBase("ws://localhost:8787/"), "http://localhost:8787");
    assert.equal(buildJamHttpBase("jam.ymgenesis.ru"), "https://jam.ymgenesis.ru");
    assert.equal(buildJamHttpBase(""), null);
  });

  it("builds valid WebSocket URLs with optional JWT token", () => {
    assert.equal(
      buildJamWsUrl("https://relay.example.com/", "k7m9xp"),
      "wss://relay.example.com/ws/K7M9XP",
    );
    assert.equal(
      buildJamWsUrl("https://relay.example.com/", "k7m9xp", "abc.def.ghi"),
      "wss://relay.example.com/ws/K7M9XP?token=abc.def.ghi",
    );
    assert.equal(
      buildJamWsUrl("http://localhost:8787", "ab12"),
      "ws://localhost:8787/ws/AB12",
    );
    assert.equal(
      buildJamWsUrl("wss://my-worker.workers.dev", "zz99aa"),
      "wss://my-worker.workers.dev/ws/ZZ99AA",
    );
    assert.equal(buildJamWsUrl("", "ABCDEF"), null);
    assert.equal(buildJamWsUrl("https://relay.example.com", "AB"), null);
  });

  it("extrapolates playing position with clock offset and clamps to duration", () => {
    const base: JamPlaybackState = {
      track: {
        id: "1",
        title: "Song",
        artist: "Artist",
        album: "Album",
        albumId: 1,
        durationSec: 120,
        coverUrl: null,
      },
      isPlaying: true,
      positionSec: 100,
      updatedAtMs: 10_000,
      updatedById: "host",
    };

    assert.equal(computeJamTargetPositionSec(base, 15_000, 0), 105);
    assert.equal(computeJamTargetPositionSec(base, 15_000, 2_000), 107);
    assert.equal(computeJamTargetPositionSec(base, 50_000, 0), 120);
    assert.equal(
      computeJamTargetPositionSec({ ...base, isPlaying: false }, 50_000, 0),
      100,
    );
  });
});
