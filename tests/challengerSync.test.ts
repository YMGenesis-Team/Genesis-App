import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type {
  TrackItem,
  YnisonDevice,
  YnisonPlayerState,
  YnisonSnapshot,
} from "../src/api/tauriApi.ts";
import {
  applyOptimisticVolumeToDevices,
  assembleQueueFromIds,
  buildRemoteQueueSlice,
  computePlaybackPositionMs,
  createPlaybackAnchor,
  createSyncCoordinatorState,
  createVolumeCoalescer,
  evaluateSnapshotRoleAndTransitions,
  findTrackInCache,
  indexTrackInCache,
  makeCompositeTrackKey,
  normalizeTrackId,
  planTrackHydrationBatches,
  resetSyncCoordinatorState,
  resolveDeviceSelectionPlan,
  resolveRemotePlaybackAnchor,
  shouldAcceptSnapshotSeq,
  shouldEmitReportLocalState,
  trackKeyMatches,
} from "../src/utils/deviceSync.ts";

function makeDevice(
  deviceId: string,
  opts?: Partial<YnisonDevice>,
): YnisonDevice {
  return {
    deviceId,
    title: opts?.title ?? deviceId,
    deviceType: opts?.deviceType ?? "desktop",
    rawDeviceType: opts?.rawDeviceType ?? "DESKTOP",
    appName: opts?.appName ?? "Genesis",
    isCurrent: opts?.isCurrent ?? false,
    isActive: opts?.isActive ?? false,
    canBePlayer: opts?.canBePlayer ?? true,
    canBeRemoteController: opts?.canBeRemoteController ?? true,
    volume: opts?.volume ?? 0.8,
    isOffline: opts?.isOffline ?? false,
    volumeTimestampMs: opts?.volumeTimestampMs ?? 0,
    volumeFromDeviceId: opts?.volumeFromDeviceId ?? null,
  };
}

function makePlayerState(
  overrides?: Partial<YnisonPlayerState>,
): YnisonPlayerState {
  return {
    trackId: "1001",
    durationMs: 210_000,
    progressMs: 30_000,
    paused: false,
    playbackSpeed: 1,
    entityId: "1001",
    entityType: "VARIOUS",
    currentIndex: 0,
    trackIds: ["1001", "1002", "1003"],
    repeatMode: "NONE",
    timestampMs: 1_700_000_000_000,
    fromDeviceId: "pc-1",
    statusTimestampMs: 1_700_000_000_000,
    queueTimestampMs: 1_700_000_000_000,
    volumeTimestampMs: 0,
    statusDeviceId: "pc-1",
    queueDeviceId: "pc-1",
    ...overrides,
  };
}

function makeSnapshot(overrides?: Partial<YnisonSnapshot>): YnisonSnapshot {
  return {
    connectionState: "connected",
    activeDeviceId: "pc-1",
    devices: [
      makeDevice("pc-1", {
        isActive: true,
        deviceType: "desktop",
        rawDeviceType: "DESKTOP",
      }),
      makeDevice("phone-1", {
        isCurrent: true,
        deviceType: "mobile",
        rawDeviceType: "ANDROID",
      }),
    ],
    playerState: makePlayerState(),
    lastError: null,
    snapshotSeq: 1,
    selfDeviceId: "phone-1",
    receivedAtMonotonicMs: 1000,
    ...overrides,
  };
}

function makeTrack(id: string, albumId: number | null = 555): TrackItem {
  return {
    id,
    albumId,
    title: `Track ${id}`,
    artist: "Artist",
    album: "Album",
    durationMs: 180_000,
    coverUrl: null,
    available: true,
    accentColor: null,
  };
}

describe("Challenger Probe 1: Role transitions, handoffs & startup modes", () => {
  it("handles rapid connecting_bootstrap -> follow_remote / takeover_local / off transitions", () => {
    for (const mode of ["off", "follow_remote", "takeover_local"] as const) {
      const sync = createSyncCoordinatorState();
      sync.role = "connecting_bootstrap";

      // Connecting frame keeps connecting_bootstrap
      const connectingSnap = makeSnapshot({
        connectionState: "connecting",
        activeDeviceId: null,
        devices: [],
        playerState: null,
        snapshotSeq: 1,
      });
      const r0 = evaluateSnapshotRoleAndTransitions(
        sync,
        connectingSnap,
        {
          ourDeviceId: "phone-1",
          ynisonStartupMode: mode,
          currentControlTargetId: null,
          hasPlayedTrack: false,
          isPlaying: false,
          currentTrackId: "idle",
          positionSec: 0,
          currentDurationSec: 0,
          repeat: "off",
          waveActive: false,
          queueTrackIds: [],
          queueIndex: -1,
        },
        10_000,
        1000,
      );
      assert.equal(r0.nextRole, "connecting_bootstrap");
      assert.equal(sync.startupHandled, false);

      // Connected frame resolves mode deterministically
      const connectedSnap = makeSnapshot({
        connectionState: "connected",
        activeDeviceId: "pc-1",
        snapshotSeq: 2,
      });
      const r1 = evaluateSnapshotRoleAndTransitions(
        sync,
        connectedSnap,
        {
          ourDeviceId: "phone-1",
          ynisonStartupMode: mode,
          currentControlTargetId: null,
          hasPlayedTrack: false,
          isPlaying: false,
          currentTrackId: "idle",
          positionSec: 0,
          currentDurationSec: 0,
          repeat: "off",
          waveActive: false,
          queueTrackIds: [],
          queueIndex: -1,
        },
        10_100,
        1100,
      );
      assert.equal(sync.startupHandled, true);
      if (mode === "off") {
        assert.equal(r1.nextRole, "solo");
        assert.equal(r1.nextTargetId, null);
      } else if (mode === "follow_remote") {
        assert.equal(r1.nextRole, "passive_connected");
        assert.equal(r1.nextTargetId, "pc-1");
      } else {
        assert.equal(r1.nextRole, "main");
        assert.equal(r1.nextTargetId, "phone-1");
        assert.equal(r1.shouldClaimActiveDeviceOnStartup, true);
      }
    }
  });

  it("handles tapping active PC while restored_paused and explicit local play claiming main under off", () => {
    const plan = resolveDeviceSelectionPlan({
      targetDeviceId: "pc-1",
      ourDeviceId: "phone-1",
      activeDeviceId: "pc-1",
      currentControlTargetId: null,
      playbackActivity: "restored_paused",
      hasPlayableTrack: true,
      currentTrackId: "old-99",
    });
    assert.equal(plan.action, "attach_passive");
    assert.equal(plan.shouldPushQueue, false);
    assert.equal(plan.shouldSendSetActiveDevice, false);

    // Explicit local play under "off" claims main and passes ReportLocalState guard
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "main";
    sync.playbackActivity = "active_playing";
    sync.activeAudioOrigin = "local_user";
    assert.equal(
      shouldEmitReportLocalState({
        accountPresent: true,
        connectionState: "connected",
        role: sync.role,
        playbackActivity: sync.playbackActivity,
        hasPlayedTrack: true,
        currentTrackId: "2001",
        activeAudioOrigin: sync.activeAudioOrigin,
        activeDeviceId: "pc-1", // before server confirms ourId
        controlTargetId: "phone-1",
        ourDeviceId: "phone-1",
      }),
      true,
    );
  });

  it("handles vanished target -> solo + clear UI, and resetSyncCoordinatorState clears all fields", () => {
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "passive_connected";
    sync.knownRosterEverPopulated = true;
    sync.lastRemoteAnchorSig = {
      deviceId: "pc-1",
      trackId: "1001",
      progressMs: 12_000,
      paused: false,
      statusTimestampMs: 1000,
      receivedAtMonotonicMs: 500,
    };
    sync.pendingRemoteVolume["pc-1"] = {
      volume: 0.5,
      untilMonotonicMs: 9999,
      setAtWallMs: 5000,
    };

    // Offline target in roster also triggers vanished when activeDeviceId clears
    const offlineSnap = makeSnapshot({
      snapshotSeq: 5,
      activeDeviceId: null,
      devices: [
        makeDevice("pc-1", { isOffline: true }),
        makeDevice("phone-1", { isCurrent: true }),
      ],
      playerState: null,
    });
    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      offlineSnap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 12,
        currentDurationSec: 210,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001"],
        queueIndex: 0,
      },
      20_000,
      2000,
    );
    assert.equal(res.targetVanished, true);
    assert.equal(res.shouldClearRemoteUi, true);
    assert.equal(res.nextRole, "solo");
    assert.equal(res.nextTargetId, null);

    // Full reset on setAccount(null)
    sync.lastAppliedRemoteQueueTs = 999;
    sync.lastRemoteVolumeTs = 888;
    sync.localMutationEpoch = 7;
    sync.localMutationTs = 777;
    resetSyncCoordinatorState(sync);
    assert.equal(sync.role, "solo");
    assert.equal(sync.playbackActivity, "idle");
    assert.equal(sync.lastAppliedRemoteQueueTs, 0);
    assert.equal(sync.lastRemoteVolumeTs, 0);
    assert.equal(sync.localMutationEpoch, 0);
    assert.equal(sync.localMutationTs, 0);
    assert.deepEqual(sync.pendingRemoteVolume, {});
    assert.equal(sync.lastRemoteAnchorSig, null);
    assert.equal(sync.positionAnchor, null);
  });

  it("DEFECT-1: remote-initiated PC -> Phone handoff must load active track on Phone audioEngine", () => {
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "passive_connected";
    sync.knownRosterEverPopulated = true;

    // Phone was passively displaying PC's playing track "1001" (Phone audioEngine was never loaded with "1001")
    const handoffSnap = makeSnapshot({
      snapshotSeq: 10,
      selfDeviceId: "phone-1",
      activeDeviceId: "phone-1",
      devices: [
        makeDevice("pc-1", { isActive: false }),
        makeDevice("phone-1", { isCurrent: true, isActive: true }),
      ],
      playerState: makePlayerState({
        trackId: "1001",
        progressMs: 42_000,
        paused: false,
        fromDeviceId: "pc-1",
        statusDeviceId: "pc-1",
        statusTimestampMs: 5000,
        queueDeviceId: "pc-1",
        queueTimestampMs: 5000,
      }),
    });

    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      handoffSnap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "follow_remote",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true, // set by remote UI display!
        isPlaying: true, // remote UI state!
        currentTrackId: "1001", // remote UI track!
        positionSec: 42,
        currentDurationSec: 210,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001", "1002", "1003"],
        queueIndex: 0,
      },
      30_000,
      5000,
    );

    assert.equal(res.nextRole, "main");
    assert.equal(res.nextTargetId, "phone-1");
    assert.ok(
      res.mainEffect && res.mainEffect.shouldLoadTrackId === "1001",
      `Expected mainEffect.shouldLoadTrackId === "1001" on PC->Phone handoff, got ${JSON.stringify(res.mainEffect)}`,
    );
  });

  it("DEFECT-2: off startup mode with restored_paused must stay solo on 2nd snapshot even if server cached activeDeviceId === ourId", () => {
    const sync = createSyncCoordinatorState();
    sync.playbackActivity = "restored_paused";

    const cachedSelfSnap1 = makeSnapshot({
      snapshotSeq: 1,
      selfDeviceId: "phone-1",
      activeDeviceId: "phone-1",
      devices: [
        makeDevice("phone-1", { isCurrent: true, isActive: true }),
      ],
      playerState: makePlayerState({
        trackId: "1001",
        fromDeviceId: "phone-1",
        statusDeviceId: "phone-1",
        queueDeviceId: "phone-1",
      }),
    });

    const r1 = evaluateSnapshotRoleAndTransitions(
      sync,
      cachedSelfSnap1,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
        currentControlTargetId: null,
        hasPlayedTrack: true,
        isPlaying: false,
        currentTrackId: "old-99",
        positionSec: 10,
        currentDurationSec: 180,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["old-99"],
        queueIndex: 0,
      },
      10_000,
      1000,
    );
    assert.equal(r1.nextRole, "solo");
    assert.equal(r1.nextTargetId, null);

    // 2nd snapshot arrives while user STILL has not initiated local playback
    const cachedSelfSnap2 = { ...cachedSelfSnap1, snapshotSeq: 2 };
    const r2 = evaluateSnapshotRoleAndTransitions(
      sync,
      cachedSelfSnap2,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
        currentControlTargetId: r1.nextTargetId,
        hasPlayedTrack: true,
        isPlaying: false,
        currentTrackId: "old-99",
        positionSec: 10,
        currentDurationSec: 180,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["old-99"],
        queueIndex: 0,
      },
      11_000,
      2000,
    );
    assert.equal(
      r2.nextRole,
      "solo",
      `Expected idle/restored_paused client under 'off' to remain 'solo' on 2nd snapshot, got '${r2.nextRole}'`,
    );
    assert.equal(r2.nextTargetId, null);
  });

  it("DEFECT-5: claiming main after local user playback must not let older remote player_state hijack local track", () => {
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "main";
    sync.playbackActivity = "active_playing";
    sync.localMutationEpoch = 1;
    sync.localMutationTs = 60_000; // Local user started playing track "2001" at t=60_000

    // Server confirms activeDeviceId = "phone-1", still carrying PC's older playerState at statusTs=50_000
    const snap = makeSnapshot({
      snapshotSeq: 3,
      selfDeviceId: "phone-1",
      activeDeviceId: "phone-1",
      playerState: makePlayerState({
        trackId: "1001",
        fromDeviceId: "pc-1",
        statusDeviceId: "pc-1",
        statusTimestampMs: 50_000,
        queueDeviceId: "pc-1",
        queueTimestampMs: 50_000,
        timestampMs: 50_000,
      }),
    });

    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      snap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "phone-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "2001",
        positionSec: 1,
        currentDurationSec: 180,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["2001"],
        queueIndex: 0,
      },
      60_050,
      3000,
    );

    assert.equal(
      res.mainEffect?.shouldLoadTrackId ?? null,
      null,
      `Stale remote state (ts=50_000 < localMutationTs=60_000) hijacked local track with ${res.mainEffect?.shouldLoadTrackId}`,
    );
  });
});

describe("Challenger Probe 2: computePlaybackPositionMs & anchor edge cases", () => {
  it("handles negative progress, durationMs === 0, playbackSpeed === 0, paused vs playing, negative monotonic delta, huge elapsed, and NaN", () => {
    assert.equal(computePlaybackPositionMs(null, 5000), 0);

    // Negative progress clamped to 0
    const negProg = createPlaybackAnchor(-5000, false, 1, 200_000, 1000);
    assert.equal(negProg.anchorProgressMs, 0);
    assert.equal(computePlaybackPositionMs(negProg, 1000), 0);
    assert.equal(computePlaybackPositionMs(negProg, 3500), 2500);

    // durationMs === 0 (unbounded forward progress, non-negative)
    const zeroDur = createPlaybackAnchor(10_000, false, 1, 0, 1000);
    assert.equal(computePlaybackPositionMs(zeroDur, 6000), 15_000);

    // playbackSpeed === 0 (normalized to 1x to match Rust preserve_target_status_json; paused=true stops advance)
    const speedZeroPlaying = createPlaybackAnchor(10_000, false, 0, 200_000, 1000);
    assert.equal(speedZeroPlaying.playbackSpeed, 1);
    assert.equal(computePlaybackPositionMs(speedZeroPlaying, 3000), 12_000);
    const speedZeroPaused = createPlaybackAnchor(10_000, true, 0, 200_000, 1000);
    assert.equal(computePlaybackPositionMs(speedZeroPaused, 9000), 10_000);

    // playbackSpeed === 1.5
    const fast = createPlaybackAnchor(10_000, false, 1.5, 200_000, 1000);
    assert.equal(computePlaybackPositionMs(fast, 3000), 13_000);

    // Negative monotonic delta (now < anchor) never rewinds below anchorProgressMs
    assert.equal(computePlaybackPositionMs(fast, 500), 10_000);

    // Huge elapsed time clamped to durationMs
    assert.equal(computePlaybackPositionMs(fast, 1_000_000_000), 200_000);

    // NaN / Infinity safety
    const nanAnchor = createPlaybackAnchor(Number.NaN, false, Number.NaN, Number.NaN, Number.NaN);
    assert.equal(computePlaybackPositionMs(nanAnchor, Number.NaN), 0);
    assert.equal(computePlaybackPositionMs(fast, Number.POSITIVE_INFINITY), 10_000);
  });

  it("handles foreground duplicate re-anchoring and out-of-order statusTimestampMs", () => {
    const sync = createSyncCoordinatorState();
    const ps1 = makePlayerState({
      trackId: "1001",
      progressMs: 20_000,
      durationMs: 180_000,
      paused: false,
      statusTimestampMs: 5000,
    });
    const r1 = resolveRemotePlaybackAnchor(sync, "pc-1", ps1, 900, 1000, 180_000);
    assert.equal(r1.isDuplicate, false);
    assert.equal(r1.isOlderOutOfOrder, false);

    // Older out-of-order snapshot (statusTimestampMs 4000 < 5000) keeps existing anchor
    const olderPs = makePlayerState({
      trackId: "1001",
      progressMs: 19_000,
      durationMs: 180_000,
      paused: false,
      statusTimestampMs: 4000,
    });
    const rOlder = resolveRemotePlaybackAnchor(sync, "pc-1", olderPs, 950, 2000, 180_000);
    assert.equal(rOlder.isOlderOutOfOrder, true);
    assert.equal(computePlaybackPositionMs(rOlder.anchor, 2000), 21_000);

    // Duplicate snapshot after 15s foreground resume preserves anchor continuity
    const rDup = resolveRemotePlaybackAnchor(sync, "pc-1", ps1, 900, 16_000, 180_000);
    assert.equal(rDup.isDuplicate, true);
    assert.equal(computePlaybackPositionMs(rDup.anchor, 16_000), 35_000);

    // shouldAcceptSnapshotSeq edge cases
    assert.equal(shouldAcceptSnapshotSeq(0, undefined), true);
    assert.equal(shouldAcceptSnapshotSeq(10, 0), true);
    assert.equal(shouldAcceptSnapshotSeq(10, Number.NaN), true);
    assert.equal(shouldAcceptSnapshotSeq(10, 10), false);
    assert.equal(shouldAcceptSnapshotSeq(10, 9), false);
    assert.equal(shouldAcceptSnapshotSeq(10, 11), true);
  });
});

describe("Challenger Probe 3: Queue & ID normalization edge cases", () => {
  it("normalizes composite IDs, handles duplicates, out-of-bounds indices, >300 & >500 queues, and null trackId", () => {
    assert.equal(normalizeTrackId(" 123:456 "), "123");
    assert.equal(normalizeTrackId(null), "");
    assert.equal(normalizeTrackId("dlna:living-room:1"), "dlna:living-room:1");
    assert.equal(normalizeTrackId("chromecast:tv"), "chromecast:tv");
    assert.equal(normalizeTrackId("glagol:station"), "glagol:station");
    assert.equal(makeCompositeTrackKey({ id: "123:456", albumId: 789 }), "123:789");
    assert.equal(makeCompositeTrackKey({ id: "local:a.mp3", albumId: 789 }), "local:a.mp3");
    assert.equal(trackKeyMatches("123:456", "123"), true);
    assert.equal(trackKeyMatches("", "123"), false);

    // Cache handles two different album variants under composite key + base fallback
    const cache = new Map<string, TrackItem>();
    indexTrackInCache(cache, makeTrack("1001", 111));
    assert.equal(findTrackInCache(cache, "1001:111")?.albumId, 111);
    assert.equal(findTrackInCache(cache, "1001")?.albumId, 111);

    // Duplicates in queue preserve exact duplicate index
    const dupIds = ["1001", "1002", "1001", "1003"];
    const dupSlice = buildRemoteQueueSlice(dupIds, 2, "1001", false);
    assert.deepEqual(dupSlice.trackIds, dupIds);
    assert.equal(dupSlice.currentIndex, 2);

    // Empty queue & out-of-bounds index (-1, 999)
    assert.deepEqual(buildRemoteQueueSlice([], -1, "idle", false), {
      trackIds: [],
      currentIndex: 0,
    });
    assert.deepEqual(buildRemoteQueueSlice([], 5, "1001", false), {
      trackIds: ["1001"],
      currentIndex: 0,
    });
    const oobNeg = buildRemoteQueueSlice(["1001", "1002", "1003"], -1, "1002", false);
    assert.equal(oobNeg.currentIndex, 1);
    const oobHigh = buildRemoteQueueSlice(["1001", "1002", "1003"], 999, "1003", false);
    assert.equal(oobHigh.currentIndex, 2);

    // >300 track queue (420 tracks) preserved without truncation
    const ids420 = Array.from({ length: 420 }, (_, i) => `${2000 + i}:1`);
    const slice420 = buildRemoteQueueSlice(ids420, 350, ids420[350], false);
    assert.equal(slice420.trackIds.length, 420);
    assert.equal(slice420.currentIndex, 350);

    // >500 track queue (650 tracks) windows around currentIndex
    const ids650 = Array.from({ length: 650 }, (_, i) => `${3000 + i}:1`);
    const slice650 = buildRemoteQueueSlice(ids650, 580, ids650[580], false, 500);
    assert.equal(slice650.trackIds.length, 500);
    assert.equal(slice650.trackIds[slice650.currentIndex], ids650[580]);

    // Hydration planning + assembly with duplicate IDs
    const cache2 = new Map<string, TrackItem>();
    indexTrackInCache(cache2, makeTrack("1001", 10));
    const batches = planTrackHydrationBatches(dupIds, 2, cache2);
    assert.deepEqual(batches.windowMissingIds, ["1002", "1003"]);
    indexTrackInCache(cache2, makeTrack("1002", 10));
    indexTrackInCache(cache2, makeTrack("1003", 10));
    const assembled = assembleQueueFromIds(dupIds, cache2);
    assert.equal(assembled.length, 4);
    assert.equal(assembled[2].id, "1001");

    // trackId === null resets remote UI
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "passive_connected";
    const nullSnap = makeSnapshot({
      snapshotSeq: 9,
      activeDeviceId: "pc-1",
      playerState: makePlayerState({ trackId: null, trackIds: [] }),
    });
    const nullRes = evaluateSnapshotRoleAndTransitions(
      sync,
      nullSnap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "follow_remote",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 15,
        currentDurationSec: 210,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001"],
        queueIndex: 0,
      },
      12_000,
      1500,
    );
    assert.equal(nullRes.shouldClearRemoteUi, true);
  });
});

describe("Challenger Probe 4: Volume coalescer & lease edge cases", () => {
  it("coalesces 20-event slider burst per device, supports flush & cancelAll", async () => {
    const sent: Array<{ deviceId: string; volume: number }> = [];
    const coalescer = createVolumeCoalescer((deviceId, volume) => {
      sent.push({ deviceId, volume });
    }, 25);

    // 20-event burst on pc-1 + interleaved burst on glagol:1
    for (let i = 1; i <= 20; i++) {
      coalescer.schedule("pc-1", i / 20);
      if (i % 4 === 0) {
        coalescer.schedule("glagol:1", i / 20);
      }
    }

    // Only leading edges sent synchronously
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[0], { deviceId: "pc-1", volume: 0.05 });
    assert.deepEqual(sent[1], { deviceId: "glagol:1", volume: 0.2 });

    await new Promise((r) => setTimeout(r, 80));
    // Trailing edges sent once each
    assert.equal(sent.length, 4);
    assert.deepEqual(sent[2], { deviceId: "pc-1", volume: 1 });
    assert.deepEqual(sent[3], { deviceId: "glagol:1", volume: 1 });

    // cancelAll prevents pending trailing send
    coalescer.schedule("pc-1", 0.3);
    coalescer.schedule("pc-1", 0.7);
    coalescer.cancelAll();
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(sent.length, 5);
    assert.equal(sent[4].volume, 0.3);

    // flush sends buffered immediately
    coalescer.schedule("pc-1", 0.4);
    coalescer.schedule("pc-1", 0.85);
    coalescer.flush("pc-1");
    assert.equal(sent.length, 7);
    assert.equal(sent[6].volume, 0.85);
    coalescer.cancelAll();
  });

  it("handles lease expiration and convergence", () => {
    const pending: Record<
      string,
      { volume: number; untilMonotonicMs: number; setAtWallMs: number }
    > = {
      "pc-1": { volume: 0.85, untilMonotonicMs: 2000, setAtWallMs: 10_000 },
    };

    // Active lease overrides stale snapshot
    const activeRes = applyOptimisticVolumeToDevices(
      [makeDevice("pc-1", { volume: 0.3, volumeTimestampMs: 9000 })],
      pending,
      1500,
    );
    assert.equal(activeRes[0].volume, 0.85);
    assert.ok(pending["pc-1"]);

    // Expired lease clears and reverts to snapshot volume
    const expiredRes = applyOptimisticVolumeToDevices(
      [makeDevice("pc-1", { volume: 0.3, volumeTimestampMs: 9000 })],
      pending,
      2000,
    );
    assert.equal(expiredRes[0].volume, 0.3);
    assert.equal(pending["pc-1"], undefined);
  });

  it("DEFECT-7: cross-device clock skew must not let stale remote volume snapshot cancel active optimistic lease", () => {
    // Phone clock is 10_000; PC clock is +5s ahead (15_000)
    // PC previously emitted volume=0.2 at PC_wall=14_500 before Phone dragged to 0.9 at Phone_wall=10_000
    const pending: Record<
      string,
      { volume: number; untilMonotonicMs: number; setAtWallMs: number }
    > = {
      "pc-1": { volume: 0.9, untilMonotonicMs: 2500, setAtWallMs: 10_000 },
    };

    const res = applyOptimisticVolumeToDevices(
      [makeDevice("pc-1", { volume: 0.2, volumeTimestampMs: 14_500 })],
      pending,
      1200,
    );

    assert.equal(
      res[0].volume,
      0.9,
      `Expected optimistic lease (0.9) to survive skewed stale snapshot (0.2), got ${res[0].volume}`,
    );
  });

  it("DEFECT-8: volume coalescer must ignore NaN instead of emitting NaN", () => {
    const sent: number[] = [];
    const coalescer = createVolumeCoalescer((_id, vol) => sent.push(vol), 30);
    coalescer.schedule("pc-1", Number.NaN);
    coalescer.cancelAll();
    assert.equal(
      sent.some((v) => !Number.isFinite(v)),
      false,
      `Expected NaN volume not to be emitted, got ${JSON.stringify(sent)}`,
    );
  });
});
