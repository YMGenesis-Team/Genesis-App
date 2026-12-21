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
  type JamTrack,
} from "../src/utils/jamClient.ts";
import {
  ClockSyncEstimator,
  evaluateDriftCorrection,
  shouldPrefetchNextJamTrack,
} from "../src/utils/jamSyncEngine.ts";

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
      parseJamInviteInput("https://genesis.ikuza.space/jam?code=AB12CD&pin=99"),
      { code: "AB12CD", pin: "99" },
    );
    assert.deepEqual(parseJamInviteInput("https://genesis.ikuza.space/jam/ZZ99AA"), {
      code: "ZZ99AA",
    });
    assert.equal(parseJamInviteInput("ab"), null);
    assert.equal(parseJamInviteInput(""), null);
  });

  it("builds invite URLs", () => {
    assert.equal(
      buildJamInviteUrl("k7m9xp"),
      "https://genesis.ikuza.space/jam?code=K7M9XP",
    );
    assert.equal(
      buildJamInviteUrl("k7m9xp", "1234"),
      "https://genesis.ikuza.space/jam?code=K7M9XP&pin=1234",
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

describe("jamSyncEngine (Spotify Jam NTP + drift correction + prefetch)", () => {
  it("converges clock offset and rejects high-RTT outlier spikes", () => {
    const est = new ClockSyncEstimator(8);
    // True server offset is +500ms, RTT ~40ms
    est.addSample(1000, 1520, 1040);
    est.addSample(2000, 2520, 2040);
    est.addSample(3000, 3520, 3040);
    // Sudden 800ms latency spike with asymmetric delay
    const afterSpike = est.addSample(4000, 4600, 4800);
    assert.ok(Math.abs(afterSpike.offsetMs - 500) < 25, `Expected ~500ms, got ${afterSpike.offsetMs}`);
    assert.equal(afterSpike.rttMs, 40);
  });

  it("seeds clock offset from room_state.serverNowMs until first pong arrives", () => {
    const est = new ClockSyncEstimator(8);
    // Before any pong, seedOffset sets initial offset
    est.seedOffset(12_500, 10_000);
    assert.equal(est.getOffsetMs(), 2500);

    // First real pong sample overrides seeded offset
    est.addSample(20_000, 22_020, 20_040);
    assert.equal(est.getOffsetMs(), 2000);

    // Subsequent seedOffset calls are ignored once real samples exist
    est.seedOffset(99_000, 25_000);
    assert.equal(est.getOffsetMs(), 2000);
  });

  it("applies dead zone, smooth playbackRate, hysteresis, and hard seek with cooldown", () => {
    // Dead zone: 50ms drift -> no action
    const d1 = evaluateDriftCorrection({
      localPosSec: 10.0,
      targetPosSec: 10.05,
      isPlaying: true,
      isBuffering: false,
      supportsPlaybackRate: true,
      nowMs: 10_000,
      lastHardSeekAtMs: 0,
      currentPlaybackRate: 1.0,
    });
    assert.equal(d1.action, "none");
    assert.equal(d1.playbackRate, 1.0);

    // Soft zone: +400ms behind -> speed up slightly (> 1.0, <= 1.05)
    const d2 = evaluateDriftCorrection({
      localPosSec: 10.0,
      targetPosSec: 10.4,
      isPlaying: true,
      isBuffering: false,
      supportsPlaybackRate: true,
      nowMs: 10_000,
      lastHardSeekAtMs: 0,
      currentPlaybackRate: 1.0,
    });
    assert.equal(d2.action, "rate");
    assert.ok(d2.playbackRate > 1.0 && d2.playbackRate <= 1.05);

    // Soft zone: -500ms ahead -> slow down slightly (< 1.0, >= 0.95)
    const d3 = evaluateDriftCorrection({
      localPosSec: 10.5,
      targetPosSec: 10.0,
      isPlaying: true,
      isBuffering: false,
      supportsPlaybackRate: true,
      nowMs: 10_000,
      lastHardSeekAtMs: 0,
      currentPlaybackRate: 1.0,
    });
    assert.equal(d3.action, "rate");
    assert.ok(d3.playbackRate < 1.0 && d3.playbackRate >= 0.95);

    // Hard zone: >1500ms drift -> hard seek
    const d4 = evaluateDriftCorrection({
      localPosSec: 10.0,
      targetPosSec: 12.2,
      isPlaying: true,
      isBuffering: false,
      supportsPlaybackRate: true,
      nowMs: 10_000,
      lastHardSeekAtMs: 0,
      currentPlaybackRate: 1.03,
    });
    assert.equal(d4.action, "seek");
    assert.equal(d4.playbackRate, 1.0);
    assert.equal(d4.seekToSec, 12.2);

    // Hard zone within cooldown -> no double seek
    const d5 = evaluateDriftCorrection({
      localPosSec: 10.0,
      targetPosSec: 12.2,
      isPlaying: true,
      isBuffering: false,
      supportsPlaybackRate: true,
      nowMs: 10_500,
      lastHardSeekAtMs: 10_000,
      currentPlaybackRate: 1.0,
    });
    assert.equal(d5.action, "none");

    // Buffering: never pauses room or seeks while buffering
    const d6 = evaluateDriftCorrection({
      localPosSec: 10.0,
      targetPosSec: 15.0,
      isPlaying: true,
      isBuffering: true,
      supportsPlaybackRate: true,
      nowMs: 15_000,
      lastHardSeekAtMs: 0,
      currentPlaybackRate: 1.0,
    });
    assert.equal(d6.action, "none");
    assert.equal(d6.playbackRate, 1.0);

    // Force catch-up right after buffering finishes
    const d7 = evaluateDriftCorrection({
      localPosSec: 10.0,
      targetPosSec: 10.8,
      isPlaying: true,
      isBuffering: false,
      supportsPlaybackRate: true,
      nowMs: 15_500,
      lastHardSeekAtMs: 15_400,
      currentPlaybackRate: 1.0,
      forceCatchup: true,
    });
    assert.equal(d7.action, "seek");
    assert.equal(d7.seekToSec, 10.8);
  });

  it("prefetches next track from manual queue first, then context queue", () => {
    const manualTrack: JamTrack = {
      id: "m1",
      title: "Manual",
      artist: "A",
      album: "B",
      albumId: 1,
      durationSec: 180,
      coverUrl: null,
    };
    const contextTrack: JamTrack = {
      id: "c1",
      title: "Context",
      artist: "A",
      album: "B",
      albumId: 1,
      durationSec: 180,
      coverUrl: null,
    };

    // Not near end yet (> 15s remaining)
    assert.equal(
      shouldPrefetchNextJamTrack({
        currentPosSec: 100,
        durationSec: 180,
        isPlaying: true,
        role: "guest",
        queue: [{ uid: "u1", track: manualTrack, addedById: "g1", addedByName: "G1", addedAtMs: 1 }],
        contextQueue: [contextTrack],
        prefetchedTrackId: null,
      }),
      null,
    );

    // Within 15s of end -> prioritizes manual queue over context queue
    assert.equal(
      shouldPrefetchNextJamTrack({
        currentPosSec: 168,
        durationSec: 180,
        isPlaying: true,
        role: "guest",
        queue: [{ uid: "u1", track: manualTrack, addedById: "g1", addedByName: "G1", addedAtMs: 1 }],
        contextQueue: [contextTrack],
        prefetchedTrackId: null,
      })?.id,
      "m1",
    );

    // Manual queue empty -> prefetches context queue head
    assert.equal(
      shouldPrefetchNextJamTrack({
        currentPosSec: 168,
        durationSec: 180,
        isPlaying: true,
        role: "guest",
        queue: [],
        contextQueue: [contextTrack],
        prefetchedTrackId: null,
      })?.id,
      "c1",
    );

    // Repeat-one does NOT prefetch a different track since current track repeats
    assert.equal(
      shouldPrefetchNextJamTrack({
        currentPosSec: 168,
        durationSec: 180,
        isPlaying: true,
        role: "host",
        queue: [{ uid: "u1", track: manualTrack, addedById: "g1", addedByName: "G1", addedAtMs: 1 }],
        contextQueue: [contextTrack],
        prefetchedTrackId: null,
        repeatMode: "one",
      }),
      null,
    );
  });
});
