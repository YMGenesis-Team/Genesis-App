import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildJamHttpBase,
  buildJamInviteUrl,
  buildJamWsUrl,
  computeJamTargetPositionSec,
  generateJamRoomCode,
  interleaveRoundRobinQueue,
  normalizeJamRoomCode,
  parseJamInviteInput,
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

  it("parses plain codes and invite URLs", () => {
    assert.deepEqual(parseJamInviteInput("k7m-9xp"), { code: "K7M9XP" });
    assert.deepEqual(parseJamInviteInput("ymgenesis://jam/k7m9xp?pin=4321"), {
      code: "K7M9XP",
      pin: "4321",
    });
    assert.deepEqual(
      parseJamInviteInput("https://genesis-music.vercel.app/jam?code=AB12CD&pin=99"),
      { code: "AB12CD", pin: "99" },
    );
    assert.deepEqual(parseJamInviteInput("https://genesis-music.vercel.app/jam/ZZ99AA"), {
      code: "ZZ99AA",
    });
    assert.equal(parseJamInviteInput("ab"), null);
    assert.equal(parseJamInviteInput(""), null);
  });

  it("builds invite URLs", () => {
    assert.equal(
      buildJamInviteUrl("k7m9xp"),
      "https://genesis-music.vercel.app/jam?code=K7M9XP",
    );
    assert.equal(
      buildJamInviteUrl("k7m9xp", "1234"),
      "https://genesis-music.vercel.app/jam?code=K7M9XP&pin=1234",
    );
  });

  it("builds valid HTTP base URLs", () => {
    assert.equal(buildJamHttpBase("https://jam.ymgenesis.ru/"), "https://jam.ymgenesis.ru");
    assert.equal(buildJamHttpBase("wss://jam.ymgenesis.ru"), "https://jam.ymgenesis.ru");
    assert.equal(buildJamHttpBase("ws://localhost:8787/"), "http://localhost:8787");
    assert.equal(buildJamHttpBase("jam.ymgenesis.ru"), "https://jam.ymgenesis.ru");
    assert.equal(buildJamHttpBase(""), null);
  });

  it("builds valid WebSocket URLs with optional JWT token and PIN", () => {
    assert.equal(
      buildJamWsUrl("https://relay.example.com/", "k7m9xp"),
      "wss://relay.example.com/ws/K7M9XP",
    );
    assert.equal(
      buildJamWsUrl("https://relay.example.com/", "k7m9xp", "abc.def.ghi"),
      "wss://relay.example.com/ws/K7M9XP?token=abc.def.ghi",
    );
    assert.equal(
      buildJamWsUrl("https://relay.example.com/", "k7m9xp", "abc.def.ghi", "7777"),
      "wss://relay.example.com/ws/K7M9XP?token=abc.def.ghi&pin=7777",
    );
    assert.equal(
      buildJamWsUrl("http://localhost:8787", "ab12"),
      "ws://localhost:8787/ws/AB12",
    );
    assert.equal(buildJamWsUrl("", "ABCDEF"), null);
    assert.equal(buildJamWsUrl("https://relay.example.com", "AB"), null);
  });

  it("interleaves round-robin queue fairly per participant", () => {
    const queue = [
      { id: "a1", addedById: "A" },
      { id: "a2", addedById: "A" },
      { id: "a3", addedById: "A" },
      { id: "b1", addedById: "B" },
      { id: "c1", addedById: "C" },
      { id: "b2", addedById: "B" },
    ];
    assert.deepEqual(
      interleaveRoundRobinQueue(queue).map((x) => x.id),
      ["a1", "b1", "c1", "a2", "b2", "a3"],
    );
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
