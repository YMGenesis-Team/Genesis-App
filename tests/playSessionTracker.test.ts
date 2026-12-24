import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PlaySessionTracker } from "../src/utils/playSessionTracker.ts";

describe("PlaySessionTracker", () => {
  it("tracks actual elapsed playback time across play/pause segments", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("t1", 200, false, 1000);

    // Paused for 60s -> 0s elapsed
    tracker.setPlaying(false, 61_000);
    assert.equal(tracker.getElapsedSec(61_000), 0);

    // Play 30s
    tracker.setPlaying(true, 61_000);
    assert.equal(tracker.getElapsedSec(91_000), 30);

    // Pause for 120s
    tracker.setPlaying(false, 91_000);
    assert.equal(tracker.getElapsedSec(211_000), 30);

    // Play another 45s
    tracker.setPlaying(true, 211_000);
    const consumed = tracker.consume(256_000);
    assert.deepEqual(consumed, { trackId: "t1", elapsedSec: 75 });
  });

  it("prevents double-counting when consume() is called multiple times", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("t1", 180, true, 0);

    // Simulates onEnded recording once
    const first = tracker.consume(180_000);
    assert.deepEqual(first, { trackId: "t1", elapsedSec: 180 });
    assert.equal(tracker.isRecorded(), true);

    // Simulates playNext / sleepTimer / Jam calling consume again
    assert.equal(tracker.consume(180_500), null);
    assert.equal(tracker.consume(300_000), null);

    // setPlaying after consume is a no-op
    tracker.setPlaying(true, 300_000);
    assert.equal(tracker.consume(310_000), null);
  });

  it("caps elapsed time at track duration to protect against clock jumps and runaway timers", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("t1", 180, true, 0);

    // Simulate 12-hour clock jump / stuck playing state
    const consumed = tracker.consume(12 * 3600 * 1000);
    assert.deepEqual(consumed, { trackId: "t1", elapsedSec: 180 });
  });

  it("caps unknown duration at fallback 3600s", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("t-unknown", 0, true, 0);

    const consumed = tracker.consume(10 * 3600 * 1000);
    assert.deepEqual(consumed, { trackId: "t-unknown", elapsedSec: 3600 });
  });

  it("is idempotent on repeated setPlaying calls and ignores negative time deltas", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("t1", 200, true, 10_000);
    tracker.setPlaying(true, 20_000); // should NOT reset start time
    assert.equal(tracker.getElapsedSec(30_000), 20);

    // Backward clock jump
    assert.equal(tracker.getElapsedSec(5_000), 0);
    tracker.setPlaying(false, 5_000);
    tracker.setPlaying(false, 6_000);
    assert.equal(tracker.getElapsedSec(60_000), 0);
  });

  it("supports repeat-one by starting a fresh session after consume", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("t1", 120, true, 0);
    assert.deepEqual(tracker.consume(120_000), { trackId: "t1", elapsedSec: 120 });

    tracker.startSession("t1", 120, true, 120_000);
    assert.equal(tracker.isRecorded(), false);
    assert.deepEqual(tracker.consume(240_000), { trackId: "t1", elapsedSec: 120 });
  });

  it("syncTrack discards previous session on external track switch without double-recording", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("t1", 180, true, 0);
    tracker.syncTrack("t2", 200, true, 190_000);

    assert.equal(tracker.getCurrentTrackId(), "t2");
    assert.equal(tracker.isRecorded(), false);
    assert.deepEqual(tracker.consume(220_000), { trackId: "t2", elapsedSec: 30 });
  });

  it("ignores idle and empty track IDs", () => {
    const tracker = new PlaySessionTracker();
    tracker.startSession("idle", 180, true, 0);
    assert.equal(tracker.getCurrentTrackId(), null);
    assert.equal(tracker.consume(10_000), null);

    tracker.startSession("", 180, true, 0);
    assert.equal(tracker.getCurrentTrackId(), null);
    assert.equal(tracker.consume(10_000), null);
  });
});
