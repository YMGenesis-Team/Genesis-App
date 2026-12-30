import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LinuxAudioPauseController,
  isLinuxDesktopUserAgent,
  shouldResetPlaybackRate,
  type AudioContextLike,
  type AudioElementLike,
  type GainNodeLike,
} from "../src/audio/linuxAudioPause.ts";

function createMocks(initial: {
  ctxState?: string;
  playbackRate?: number;
  gainValue?: number;
  resumePromise?: () => Promise<void>;
} = {}) {
  const events: string[] = [];
  let playbackRateWrites = 0;
  let rate = initial.playbackRate ?? 1.0;

  const ctx: AudioContextLike & { state: string } = {
    state: initial.ctxState ?? "running",
    currentTime: 10,
    suspend: async () => {
      events.push("ctx.suspend");
      ctx.state = "suspended";
    },
    resume: async () => {
      events.push("ctx.resume");
      if (initial.resumePromise) {
        await initial.resumePromise();
      }
      ctx.state = "running";
    },
  };

  const gainNode: GainNodeLike = {
    gain: {
      value: initial.gainValue ?? 0.5,
      cancelScheduledValues: (t: number) => {
        events.push(`gain.cancel(${t})`);
      },
      setValueAtTime: (v: number, t: number) => {
        gainNode.gain.value = v;
        events.push(`gain.set(${v},${t})`);
      },
      linearRampToValueAtTime: (v: number, t: number) => {
        gainNode.gain.value = v;
        events.push(`gain.ramp(${v},${t})`);
      },
    },
  };

  const audio: AudioElementLike = {
    get playbackRate() {
      return rate;
    },
    set playbackRate(v: number) {
      playbackRateWrites += 1;
      rate = v;
      events.push(`audio.rate(${v})`);
    },
    pause: () => {
      events.push("audio.pause");
    },
  };

  return {
    ctx,
    gainNode,
    audio,
    events,
    getPlaybackRateWrites: () => playbackRateWrites,
  };
}

describe("linuxAudioPause", () => {
  it("detects Linux desktop user agents and excludes Android/Windows/macOS", () => {
    assert.equal(
      isLinuxDesktopUserAgent(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
      ),
      true,
    );
    assert.equal(
      isLinuxDesktopUserAgent(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36",
      ),
      false,
    );
    assert.equal(
      isLinuxDesktopUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"),
      false,
    );
    assert.equal(
      isLinuxDesktopUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)"),
      false,
    );
    assert.equal(isLinuxDesktopUserAgent(null), false);
    assert.equal(isLinuxDesktopUserAgent(undefined), false);
  });

  it("shouldResetPlaybackRate avoids redundant 1.0 writes", () => {
    assert.equal(shouldResetPlaybackRate(1.0), false);
    assert.equal(shouldResetPlaybackRate(1.0002), false);
    assert.equal(shouldResetPlaybackRate(1.02), true);
    assert.equal(shouldResetPlaybackRate(0.98), true);
    assert.equal(shouldResetPlaybackRate(Number.NaN), false);
  });

  it("mutes gain, pauses audio without redundant rate write, and suspends ctx on Linux", () => {
    const controller = new LinuxAudioPauseController();
    const mocks = createMocks({ ctxState: "running", playbackRate: 1.0, gainValue: 0.7 });

    controller.pause({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      audio: mocks.audio,
      isLinux: true,
    });

    assert.equal(controller.isMutedForPause(), true);
    assert.equal(mocks.gainNode.gain.value, 0);
    assert.equal(mocks.ctx.state, "suspended");
    assert.equal(mocks.getPlaybackRateWrites(), 0);
    assert.deepEqual(mocks.events, [
      "gain.cancel(10)",
      "gain.set(0,10)",
      "audio.pause",
      "ctx.suspend",
    ]);
  });

  it("resets playbackRate on pause only when it drifted from 1.0", () => {
    const controller = new LinuxAudioPauseController();
    const mocks = createMocks({ ctxState: "running", playbackRate: 1.03 });

    controller.pause({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      audio: mocks.audio,
      isLinux: true,
    });

    assert.equal(mocks.getPlaybackRateWrites(), 1);
    assert.equal(mocks.audio.playbackRate, 1.0);
  });

  it("does not mute gain or suspend ctx on non-Linux platforms", () => {
    const controller = new LinuxAudioPauseController();
    const mocks = createMocks({ ctxState: "running", playbackRate: 1.0, gainValue: 0.6 });

    controller.pause({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      audio: mocks.audio,
      isLinux: false,
    });

    assert.equal(controller.isMutedForPause(), false);
    assert.equal(mocks.gainNode.gain.value, 0.6);
    assert.equal(mocks.ctx.state, "running");
    assert.deepEqual(mocks.events, ["audio.pause"]);
  });

  it("awaits ctx.resume, clears mutedForPause, and ramps gain back on preparePlay", async () => {
    const controller = new LinuxAudioPauseController();
    const mocks = createMocks({ ctxState: "running", gainValue: 0.8 });

    controller.pause({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      audio: mocks.audio,
      isLinux: true,
    });
    assert.equal(controller.isMutedForPause(), true);
    mocks.events.length = 0;

    const result = await controller.preparePlay({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      targetGain: 0.8,
    });

    assert.equal(result.cancelled, false);
    assert.equal(controller.isMutedForPause(), false);
    assert.equal(mocks.ctx.state, "running");
    assert.equal(mocks.gainNode.gain.value, 0.8);
    assert.deepEqual(mocks.events, [
      "ctx.resume",
      "gain.cancel(10)",
      "gain.set(0.0001,10)",
      "gain.ramp(0.8,10.015)",
    ]);
  });

  it("cancels preparePlay if pause is called while ctx.resume is pending", async () => {
    const controller = new LinuxAudioPauseController();
    let resolveResume!: () => void;
    const mocks = createMocks({
      ctxState: "running",
      gainValue: 0.5,
      resumePromise: () =>
        new Promise<void>((resolve) => {
          resolveResume = resolve;
        }),
    });

    controller.pause({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      audio: mocks.audio,
      isLinux: true,
    });

    const playPromise = controller.preparePlay({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      targetGain: 0.5,
    });

    // User presses pause again while ctx.resume() is still resolving.
    controller.pause({
      ctx: mocks.ctx,
      gainNode: mocks.gainNode,
      audio: mocks.audio,
      isLinux: true,
    });

    resolveResume();
    const result = await playPromise;

    assert.equal(result.cancelled, true);
    assert.equal(controller.isMutedForPause(), true);
    assert.equal(mocks.gainNode.gain.value, 0);
  });
});
