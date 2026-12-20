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
  computeCycleRepeat,
  computePlaybackPositionMs,
  createPlaybackAnchor,
  createSyncCoordinatorState,
  createVolumeCoalescer,
  evaluateSnapshotRoleAndTransitions,
  findTrackInCache,
  indexTrackInCache,
  normalizeTrackId,
  planTrackHydrationBatches,
  resetSyncCoordinatorState,
  resolveAssembledQueueIndex,
  resolveDeviceCategory,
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
      makeDevice("pc-1", { isActive: true, deviceType: "desktop", rawDeviceType: "DESKTOP" }),
      makeDevice("phone-1", { isCurrent: true, deviceType: "mobile", rawDeviceType: "ANDROID" }),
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

describe("BUG-01 & BUG-02: [PC-MAIN + PHONE-CONNECTED] Startup policy vs active playback & tap-to-attach", () => {
  it("keeps Phone in solo under off startup mode even with restored_paused session and never emits ReportLocalState", () => {
    const sync = createSyncCoordinatorState();
    sync.playbackActivity = "restored_paused";

    const snap = makeSnapshot({ activeDeviceId: "pc-1", snapshotSeq: 1 });
    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      snap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
        currentControlTargetId: null,
        hasPlayedTrack: true,
        isPlaying: false,
        currentTrackId: "old-track-99",
        positionSec: 45,
        currentDurationSec: 200,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["old-track-99"],
        queueIndex: 0,
      },
      10_000,
      1000,
    );

    assert.equal(res.accepted, true);
    assert.equal(res.nextRole, "solo");
    assert.equal(res.nextTargetId, null);
    assert.equal(res.controllingRemote, false);

    assert.equal(
      shouldEmitReportLocalState({
        accountPresent: true,
        connectionState: "connected",
        role: sync.role,
        playbackActivity: sync.playbackActivity,
        hasPlayedTrack: true,
        currentTrackId: "old-track-99",
        activeAudioOrigin: "local_user",
        activeDeviceId: snap.activeDeviceId,
        controlTargetId: res.nextTargetId,
        ourDeviceId: "phone-1",
      }),
      false,
    );
  });

  it("attaches passively without pushing Phone's restored paused queue when tapping already-active PC", () => {
    const plan = resolveDeviceSelectionPlan({
      targetDeviceId: "pc-1",
      ourDeviceId: "phone-1",
      activeDeviceId: "pc-1",
      currentControlTargetId: null,
      playbackActivity: "restored_paused",
      hasPlayableTrack: true,
      currentTrackId: "old-track-99",
    });

    assert.equal(plan.action, "attach_passive");
    assert.equal(plan.shouldPushQueue, false);
    assert.equal(plan.nextRole, "passive_connected");
    assert.equal(plan.nextTargetId, "pc-1");
  });

  it("transfers queue only when Phone is actively playing and targets an inactive device or explicitly requests transfer", () => {
    const attachActivePc = resolveDeviceSelectionPlan({
      targetDeviceId: "pc-1",
      ourDeviceId: "phone-1",
      activeDeviceId: "pc-1",
      currentControlTargetId: "phone-1",
      playbackActivity: "active_playing",
      hasPlayableTrack: true,
      currentTrackId: "2001",
    });
    assert.equal(attachActivePc.shouldPushQueue, false);
    assert.equal(attachActivePc.action, "attach_passive");

    const explicitTransfer = resolveDeviceSelectionPlan({
      targetDeviceId: "pc-1",
      ourDeviceId: "phone-1",
      activeDeviceId: "pc-1",
      currentControlTargetId: "phone-1",
      playbackActivity: "active_playing",
      hasPlayableTrack: true,
      currentTrackId: "2001",
      forceTransfer: true,
    });
    assert.equal(explicitTransfer.shouldPushQueue, true);
    assert.equal(explicitTransfer.action, "transfer_playback");

    const transferToIdleSpeaker = resolveDeviceSelectionPlan({
      targetDeviceId: "glagol:station-1",
      ourDeviceId: "phone-1",
      activeDeviceId: "phone-1",
      currentControlTargetId: "phone-1",
      playbackActivity: "active_playing",
      hasPlayableTrack: true,
      currentTrackId: "2001",
    });
    assert.equal(transferToIdleSpeaker.shouldPushQueue, true);
    assert.equal(transferToIdleSpeaker.action, "transfer_playback");
  });

  it("allows explicit local play under ynisonStartupMode === 'off' to claim main and report local state", () => {
    const sync = createSyncCoordinatorState();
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
        activeDeviceId: "phone-1",
        controlTargetId: "phone-1",
        ourDeviceId: "phone-1",
      }),
      true,
    );
  });
});

describe("BUG-06: Startup follow_remote & takeover_local coordination", () => {
  it("attaches follow_remote immediately to active PC without local playback", () => {
    const sync = createSyncCoordinatorState();
    sync.role = "connecting_bootstrap";
    const snap = makeSnapshot({ activeDeviceId: "pc-1", selfDeviceId: "phone-1" });
    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      snap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "follow_remote",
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
    assert.equal(res.nextRole, "passive_connected");
    assert.equal(res.nextTargetId, "pc-1");
    assert.equal(res.controllingRemote, true);
  });

  it("claims active device and pulls remote playback under takeover_local", () => {
    const sync = createSyncCoordinatorState();
    sync.role = "connecting_bootstrap";
    const snap = makeSnapshot({ activeDeviceId: "pc-1", selfDeviceId: "phone-1" });
    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      snap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "takeover_local",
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
    assert.equal(res.nextRole, "main");
    assert.equal(res.nextTargetId, "phone-1");
    assert.equal(res.shouldClaimActiveDeviceOnStartup, true);
    assert.equal(res.shouldPullRemoteOnStartup, true);
  });
});

describe("BUG-03 & BUG-05: Active Main updates, My Wave preservation, repeat & causal echo guard", () => {
  it("applies UpdateQueue, SetRepeatMode, and same-track restart on PC-MAIN without interrupting track", () => {
    const pcSync = createSyncCoordinatorState();
    pcSync.startupHandled = true;
    pcSync.role = "main";
    pcSync.playbackActivity = "active_playing";
    pcSync.lastAppliedRemoteStatusTs = 1000;
    pcSync.lastAppliedRemoteQueueTs = 1000;

    // 1. Phone sends SetRepeatMode("ONE") + UpdateQueue while PC is playing "1001" at 42s
    const snap1 = makeSnapshot({
      snapshotSeq: 2,
      selfDeviceId: "pc-1",
      activeDeviceId: "pc-1",
      playerState: makePlayerState({
        trackId: "1001",
        progressMs: 42_000,
        paused: false,
        trackIds: ["1001", "1009", "1002"],
        currentIndex: 0,
        repeatMode: "ONE",
        fromDeviceId: "phone-1",
        statusDeviceId: "pc-1",
        statusTimestampMs: 1000, // status unchanged!
        queueDeviceId: "phone-1",
        queueTimestampMs: 2000, // queue/repeat updated by Phone!
      }),
    });

    const res1 = evaluateSnapshotRoleAndTransitions(
      pcSync,
      snap1,
      {
        ourDeviceId: "pc-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 42,
        currentDurationSec: 210,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001", "1002", "1003"],
        queueIndex: 0,
      },
      20_000,
      2000,
    );

    assert.ok(res1.mainEffect);
    assert.equal(res1.mainEffect.shouldUpdateRepeat, "one");
    assert.deepEqual(res1.mainEffect.shouldUpdateQueueIds, ["1001", "1009", "1002"]);
    assert.equal(res1.mainEffect.shouldLoadTrackId, null);
    assert.equal(res1.mainEffect.shouldSeekSec, null);

    // 2. Phone sends same-track restart (progressMs = 0) on "1001"
    const snap2 = makeSnapshot({
      snapshotSeq: 3,
      selfDeviceId: "pc-1",
      activeDeviceId: "pc-1",
      playerState: makePlayerState({
        trackId: "1001",
        progressMs: 0,
        paused: false,
        trackIds: ["1001", "1009", "1002"],
        currentIndex: 0,
        repeatMode: "ONE",
        fromDeviceId: "phone-1",
        statusDeviceId: "phone-1",
        statusTimestampMs: 3000,
        queueDeviceId: "phone-1",
        queueTimestampMs: 3000,
      }),
    });

    const res2 = evaluateSnapshotRoleAndTransitions(
      pcSync,
      snap2,
      {
        ourDeviceId: "pc-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 43,
        currentDurationSec: 210,
        repeat: "one",
        waveActive: false,
        queueTrackIds: ["1001", "1009", "1002"],
        queueIndex: 0,
      },
      21_000,
      3000,
    );

    assert.ok(res2.mainEffect);
    assert.equal(res2.mainEffect.shouldLoadTrackId, null);
    assert.equal(res2.mainEffect.shouldSeekSec, 0);
  });

  it("preserves My Wave continuity on PC-MAIN across Phone skip and restricts remote repeat on RADIO targets", () => {
    const pcSync = createSyncCoordinatorState();
    pcSync.startupHandled = true;
    pcSync.role = "main";
    pcSync.playbackActivity = "active_playing";

    const snap = makeSnapshot({
      snapshotSeq: 5,
      selfDeviceId: "pc-1",
      activeDeviceId: "pc-1",
      playerState: makePlayerState({
        trackId: "wave-2",
        entityId: "user:onyourwave",
        entityType: "RADIO",
        trackIds: ["wave-1", "wave-2", "wave-3"],
        currentIndex: 1,
        progressMs: 0,
        fromDeviceId: "phone-1",
        statusDeviceId: "phone-1",
        statusTimestampMs: 5000,
        queueDeviceId: "phone-1",
        queueTimestampMs: 5000,
      }),
    });

    const res = evaluateSnapshotRoleAndTransitions(
      pcSync,
      snap,
      {
        ourDeviceId: "pc-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "wave-1",
        positionSec: 20,
        currentDurationSec: 180,
        repeat: "off",
        waveActive: true,
        queueTrackIds: ["wave-1", "wave-2", "wave-3"],
        queueIndex: 0,
      },
      30_000,
      5000,
    );

    assert.ok(res.mainEffect);
    assert.equal(res.mainEffect.shouldLoadTrackId, "wave-2");
    assert.equal(res.mainEffect.preserveWave, true);

    // Radio target repeat only toggles off <-> one (never all)
    assert.equal(computeCycleRepeat("off", true), "one");
    assert.equal(computeCycleRepeat("one", true), "off");
    assert.equal(computeCycleRepeat("off", false), "all");
    assert.equal(computeCycleRepeat("all", false), "one");
    assert.equal(computeCycleRepeat("one", false), "off");
  });

  it("supports [PHONE-MAIN + PC-CONNECTED], [PC-MAIN + PC-CONNECTED], and [PHONE-MAIN + PHONE-CONNECTED]", () => {
    for (const [mainId, connId] of [
      ["phone-1", "pc-1"],
      ["pc-1", "pc-2"],
      ["phone-1", "phone-2"],
    ]) {
      const mainSync = createSyncCoordinatorState();
      mainSync.startupHandled = true;
      mainSync.role = "main";
      mainSync.playbackActivity = "active_playing";

      const snap = makeSnapshot({
        snapshotSeq: 2,
        selfDeviceId: mainId,
        activeDeviceId: mainId,
        devices: [makeDevice(mainId, { isCurrent: true, isActive: true }), makeDevice(connId)],
        playerState: makePlayerState({
          trackId: "999",
          paused: true,
          progressMs: 12_000,
          fromDeviceId: connId,
          statusDeviceId: connId,
          statusTimestampMs: 9000,
          queueDeviceId: mainId,
          queueTimestampMs: 1000,
        }),
      });

      const res = evaluateSnapshotRoleAndTransitions(
        mainSync,
        snap,
        {
          ourDeviceId: mainId,
          ynisonStartupMode: "off",
          currentControlTargetId: mainId,
          hasPlayedTrack: true,
          isPlaying: true,
          currentTrackId: "999",
          positionSec: 12,
          currentDurationSec: 200,
          repeat: "off",
          waveActive: false,
          queueTrackIds: ["999"],
          queueIndex: 0,
        },
        40_000,
        4000,
      );

      assert.ok(res.mainEffect);
      assert.equal(res.mainEffect.shouldSetPaused, true);
    }
  });

  it("blocks echo while activeAudioOrigin === 'remote_sync' regardless of duration (>900ms)", () => {
    assert.equal(
      shouldEmitReportLocalState({
        accountPresent: true,
        connectionState: "connected",
        role: "main",
        playbackActivity: "active_playing",
        hasPlayedTrack: true,
        currentTrackId: "1001",
        activeAudioOrigin: "remote_sync",
        activeDeviceId: "pc-1",
        controlTargetId: "pc-1",
        ourDeviceId: "pc-1",
      }),
      false,
    );
  });
});

describe("BUG-07 & BUG-16: Full >50-track queue hydration & composite ID matching", () => {
  it("preserves 120-track queues without truncating at 50 and hydrates window + background batches", () => {
    const ids = Array.from({ length: 120 }, (_, i) => `${1000 + i}:777`);
    const slice = buildRemoteQueueSlice(ids, 75, ids[75], false);
    assert.equal(slice.trackIds.length, 120);
    assert.equal(slice.currentIndex, 75);

    const cache = new Map<string, TrackItem>();
    const { windowMissingIds, backgroundMissingIds } = planTrackHydrationBatches(
      ids,
      75,
      cache,
      undefined,
      60,
    );
    assert.equal(windowMissingIds.length, 60);
    assert.equal(backgroundMissingIds.length, 60);
    assert.ok(windowMissingIds.includes("1075:777"));

    for (const id of [...windowMissingIds, ...backgroundMissingIds]) {
      const base = normalizeTrackId(id);
      indexTrackInCache(cache, makeTrack(base, 777));
    }
    const assembled = assembleQueueFromIds(ids, cache);
    assert.equal(assembled.length, 120);
    assert.equal(assembled[75].id, "1075");
  });

  it("normalizes composite IDs while preserving local/cast prefixes", () => {
    assert.equal(normalizeTrackId("12345:67890"), "12345");
    assert.equal(normalizeTrackId("12345"), "12345");
    assert.equal(normalizeTrackId("local:C:\\music\\song.mp3"), "local:C:\\music\\song.mp3");
    assert.equal(trackKeyMatches("12345:67890", "12345"), true);
    assert.equal(trackKeyMatches("12345:111", "12345:222"), true);
    assert.equal(trackKeyMatches("12345", "99999"), false);

    const cache = new Map<string, TrackItem>();
    indexTrackInCache(cache, makeTrack("54321", 888));
    assert.equal(findTrackInCache(cache, "54321:888")?.id, "54321");
    assert.equal(findTrackInCache(cache, "54321")?.id, "54321");
  });

  it("clears remote UI when playerState.trackId becomes null", () => {
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "passive_connected";
    const snap = makeSnapshot({
      snapshotSeq: 4,
      activeDeviceId: "pc-1",
      playerState: makePlayerState({ trackId: null, trackIds: [] }),
    });
    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      snap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "follow_remote",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 20,
        currentDurationSec: 200,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001"],
        queueIndex: 0,
      },
      15_000,
      2000,
    );
    assert.equal(res.shouldClearRemoteUi, true);
  });
});

describe("BUG-08 & BUG-13: Skew-free progress interpolation & foreground resume", () => {
  it("ignores 10s cross-device wall-clock skew and keeps continuous anchor across duplicate background snapshots", () => {
    const sync = createSyncCoordinatorState();
    // PC clock is +10,000ms ahead of Phone wall clock
    const pcFutureTs = Date.now() + 10_000;
    const ps = makePlayerState({
      trackId: "1001",
      progressMs: 30_000,
      durationMs: 200_000,
      paused: false,
      playbackSpeed: 1,
      statusTimestampMs: pcFutureTs,
      timestampMs: pcFutureTs,
    });

    // Phone receives snapshot at monotonic 1000ms
    const first = resolveRemotePlaybackAnchor(sync, "pc-1", ps, 500, 1000, 200_000);
    assert.equal(first.isDuplicate, false);
    assert.equal(computePlaybackPositionMs(first.anchor, 4500), 33_500);

    // Phone wakes from background 30s later; ynisonSyncNow returns duplicate cached snapshot
    const second = resolveRemotePlaybackAnchor(sync, "pc-1", ps, 500, 31_000, 200_000);
    assert.equal(second.isDuplicate, true);
    assert.equal(computePlaybackPositionMs(second.anchor, 31_000), 60_000);

    // Paused anchor does not advance
    const pausedAnchor = createPlaybackAnchor(45_000, true, 1, 200_000, 31_000);
    assert.equal(computePlaybackPositionMs(pausedAnchor, 41_000), 45_000);
  });
});

describe("BUG-12, BUG-14, BUG-15: Volume coalesce/lease, vanished target & state reset", () => {
  it("coalesces burst volume changes into leading + trailing RPCs and protects slider with optimistic lease", async () => {
    const sent: Array<{ deviceId: string; volume: number }> = [];
    const coalescer = createVolumeCoalescer((deviceId, volume) => {
      sent.push({ deviceId, volume });
    }, 30);

    coalescer.schedule("pc-1", 0.2);
    coalescer.schedule("pc-1", 0.4);
    coalescer.schedule("pc-1", 0.6);
    coalescer.schedule("pc-1", 0.9);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].volume, 0.2);

    await new Promise((r) => setTimeout(r, 60));
    coalescer.cancelAll();
    assert.equal(sent.length, 2);
    assert.equal(sent[1].volume, 0.9);

    const pending: Record<string, { volume: number; untilMonotonicMs: number; setAtWallMs: number }> = {
      "pc-1": { volume: 0.9, untilMonotonicMs: 5000, setAtWallMs: 10_000 },
    };
    const merged = applyOptimisticVolumeToDevices(
      [makeDevice("pc-1", { volume: 0.2, volumeTimestampMs: 9000 })],
      pending,
      2000,
    );
    assert.equal(merged[0].volume, 0.9);

    // Converged snapshot clears lease
    const converged = applyOptimisticVolumeToDevices(
      [makeDevice("pc-1", { volume: 0.9, volumeTimestampMs: 10_100 })],
      pending,
      2500,
    );
    assert.equal(converged[0].volume, 0.9);
    assert.equal(pending["pc-1"], undefined);
  });

  it("transitions cleanly to solo and clears phantom remote UI when target vanishes", () => {
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "passive_connected";
    sync.knownRosterEverPopulated = true;

    const snap = makeSnapshot({
      snapshotSeq: 8,
      activeDeviceId: null,
      devices: [makeDevice("phone-1", { isCurrent: true })], // pc-1 vanished!
      playerState: null,
    });

    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      snap,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 50,
        currentDurationSec: 200,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001"],
        queueIndex: 0,
      },
      25_000,
      5000,
    );

    assert.equal(res.targetVanished, true);
    assert.equal(res.shouldClearRemoteUi, true);
    assert.equal(res.nextRole, "solo");
    assert.equal(res.nextTargetId, null);
  });

  it("resets all coordinator state cleanly on logout", () => {
    const sync = createSyncCoordinatorState();
    sync.role = "passive_connected";
    sync.startupHandled = true;
    sync.lastSnapshotSeq = 42;
    sync.lastAppliedRemoteStatusTs = 9999;
    sync.lastFetchedRemoteTrackId = "1001";
    sync.fullRemoteQueueIds = ["1001", "1002"];
    indexTrackInCache(sync.trackCache, makeTrack("1001"));

    resetSyncCoordinatorState(sync);
    assert.equal(sync.role, "solo");
    assert.equal(sync.startupHandled, false);
    assert.equal(sync.lastSnapshotSeq, 0);
    assert.equal(sync.lastAppliedRemoteStatusTs, 0);
    assert.equal(sync.lastFetchedRemoteTrackId, null);
    assert.equal(sync.fullRemoteQueueIds.length, 0);
    assert.equal(sync.trackCache.size, 0);
  });
});

describe("BUG-11, BUG-17, BUG-20: snapshotSeq ordering, local:* filtering & device categories", () => {
  it("drops out-of-order and duplicate snapshotSeq frames", () => {
    assert.equal(shouldAcceptSnapshotSeq(0, 1), true);
    assert.equal(shouldAcceptSnapshotSeq(5, 6), true);
    assert.equal(shouldAcceptSnapshotSeq(5, 5), false);
    assert.equal(shouldAcceptSnapshotSeq(5, 4), false);

    const sync = createSyncCoordinatorState();
    sync.lastSnapshotSeq = 10;
    const stale = makeSnapshot({ snapshotSeq: 9 });
    const res = evaluateSnapshotRoleAndTransitions(
      sync,
      stale,
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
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
    assert.equal(res.accepted, false);
  });

  it("excludes local:* tracks for Ynison remote queues while allowing them for Cast", () => {
    const ids = ["local:a.mp3", "1001", "local:b.mp3", "1002"];
    const ynisonSlice = buildRemoteQueueSlice(ids, 2, "local:b.mp3", false);
    assert.deepEqual(ynisonSlice.trackIds, ["1001", "1002"]);

    const castSlice = buildRemoteQueueSlice(ids, 2, "local:b.mp3", true);
    assert.deepEqual(castSlice.trackIds, ids);
    assert.equal(castSlice.currentIndex, 2);
  });

  it("maps rawDeviceType and deviceType variants accurately", () => {
    assert.equal(resolveDeviceCategory("desktop", "DESKTOP"), "desktop");
    assert.equal(resolveDeviceCategory("desktop", "ANDROID"), "mobile");
    assert.equal(resolveDeviceCategory("desktop", "IOS"), "mobile");
    assert.equal(resolveDeviceCategory("desktop", "WEB"), "web");
    assert.equal(resolveDeviceCategory("desktop", "SMART_TV"), "tv");
    assert.equal(resolveDeviceCategory("desktop", "APPLE_TV"), "tv");
    assert.equal(resolveDeviceCategory("speaker", "SPEAKER"), "speaker");
    assert.equal(resolveDeviceCategory("chromecast", "CHROMECAST"), "cast");
    assert.equal(resolveDeviceCategory("dlna", "DLNA"), "cast");
  });
});

describe("Reviewer 2 Regression: External takeover, takeoverToLocal, hydration seqs & duplicate queue index", () => {
  it("yields main -> passive_connected and pauses local audio on external PC-MAIN -> PHONE-MAIN and PHONE-MAIN -> PC-MAIN takeover", () => {
    for (const [ourId, newMainId] of [
      ["pc-1", "phone-1"],
      ["phone-1", "pc-1"],
    ]) {
      const sync = createSyncCoordinatorState();
      sync.startupHandled = true;
      sync.role = "main";
      sync.playbackActivity = "active_playing";

      const snap = makeSnapshot({
        snapshotSeq: 4,
        selfDeviceId: ourId,
        activeDeviceId: newMainId,
        devices: [
          makeDevice("pc-1", { isCurrent: ourId === "pc-1", isActive: newMainId === "pc-1" }),
          makeDevice("phone-1", { isCurrent: ourId === "phone-1", isActive: newMainId === "phone-1" }),
        ],
        playerState: makePlayerState({
          trackId: "2002",
          fromDeviceId: newMainId,
          statusDeviceId: newMainId,
          queueDeviceId: newMainId,
          statusTimestampMs: 50_000,
          queueTimestampMs: 50_000,
        }),
      });

      const res = evaluateSnapshotRoleAndTransitions(
        sync,
        snap,
        {
          ourDeviceId: ourId,
          ynisonStartupMode: "off",
          currentControlTargetId: ourId,
          hasPlayedTrack: true,
          isPlaying: true,
          currentTrackId: "1001",
          positionSec: 25,
          currentDurationSec: 200,
          repeat: "off",
          waveActive: false,
          queueTrackIds: ["1001"],
          queueIndex: 0,
        },
        30_000,
        3000,
      );

      assert.equal(res.nextRole, "passive_connected");
      assert.equal(res.nextTargetId, newMainId);
      assert.equal(res.controllingRemote, true);
      assert.equal(res.shouldPauseLocalAudio, true);
      assert.equal(sync.playbackActivity, "idle");
    }
  });

  it("holds main during pending takeover_to_self lease and yields to solo if external target is invalid/offline", () => {
    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = "main";
    sync.playbackActivity = "active_playing";
    sync.pendingTargetSwitch = {
      deviceId: "pc-1",
      untilWallMs: 15_000,
      mode: "takeover_to_self",
    };

    // Before server confirms pc-1 and before lease expires, pc-1 holds main
    const pendingRes = evaluateSnapshotRoleAndTransitions(
      sync,
      makeSnapshot({ snapshotSeq: 2, selfDeviceId: "pc-1", activeDeviceId: "phone-1" }),
      {
        ourDeviceId: "pc-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 1,
        currentDurationSec: 180,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001"],
        queueIndex: 0,
      },
      12_000,
      2000,
    );
    assert.equal(pendingRes.nextRole, "main");
    assert.equal(pendingRes.nextTargetId, "pc-1");
    assert.equal(pendingRes.shouldPauseLocalAudio, false);

    // Invalid/offline external target yields main -> solo with shouldPauseLocalAudio = true
    sync.pendingTargetSwitch = null;
    const invalidRes = evaluateSnapshotRoleAndTransitions(
      sync,
      makeSnapshot({
        snapshotSeq: 3,
        selfDeviceId: "pc-1",
        activeDeviceId: "offline-dev",
        devices: [
          makeDevice("pc-1", { isCurrent: true }),
          makeDevice("offline-dev", { isOffline: true, isActive: true }),
        ],
      }),
      {
        ourDeviceId: "pc-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "pc-1",
        hasPlayedTrack: true,
        isPlaying: true,
        currentTrackId: "1001",
        positionSec: 1,
        currentDurationSec: 180,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001"],
        queueIndex: 0,
      },
      13_000,
      3000,
    );
    assert.equal(invalidRes.nextRole, "solo");
    assert.equal(invalidRes.nextTargetId, null);
    assert.equal(invalidRes.shouldPauseLocalAudio, true);
  });

  it("promotes takeoverToLocal from passive_connected to main and keeps main across pending takeover confirmation", () => {
    const plan = resolveDeviceSelectionPlan({
      targetDeviceId: "phone-1",
      ourDeviceId: "phone-1",
      activeDeviceId: "pc-1",
      currentControlTargetId: "pc-1",
      playbackActivity: "idle",
      hasPlayableTrack: true,
      currentTrackId: "1001",
    });

    assert.equal(plan.action, "takeover_local");
    assert.equal(plan.shouldPushQueue, false);
    assert.equal(plan.shouldSendSetActiveDevice, true);
    assert.equal(plan.nextRole, "main");
    assert.equal(plan.nextTargetId, "phone-1");

    const sync = createSyncCoordinatorState();
    sync.startupHandled = true;
    sync.role = plan.nextRole;
    sync.pendingTargetSwitch = {
      deviceId: "phone-1",
      untilWallMs: 25_000,
      mode: "takeover_to_self",
    };

    const confirmed = evaluateSnapshotRoleAndTransitions(
      sync,
      makeSnapshot({
        snapshotSeq: 6,
        selfDeviceId: "phone-1",
        activeDeviceId: "phone-1",
      }),
      {
        ourDeviceId: "phone-1",
        ynisonStartupMode: "off",
        currentControlTargetId: "phone-1",
        hasPlayedTrack: true,
        isPlaying: false,
        currentTrackId: "1001",
        positionSec: 30,
        currentDurationSec: 210,
        repeat: "off",
        waveActive: false,
        queueTrackIds: ["1001", "1002", "1003"],
        queueIndex: 0,
      },
      21_000,
      2000,
    );
    assert.equal(confirmed.nextRole, "main");
    assert.equal(confirmed.nextTargetId, "phone-1");
  });

  it("maintains independent queue/track/main hydration seqs and resolves duplicate track indices accurately", () => {
    const sync = createSyncCoordinatorState();
    sync.remoteQueueHydrationSeq += 1;
    sync.remoteTrackHydrationSeq += 1;
    assert.equal(sync.remoteQueueHydrationSeq, 1);
    assert.equal(sync.remoteTrackHydrationSeq, 1);
    assert.equal(sync.mainQueueHydrationSeq, 0);

    // Incrementing track hydration does not invalidate queue hydration
    sync.remoteTrackHydrationSeq += 1;
    assert.equal(sync.remoteQueueHydrationSeq, 1);

    // Duplicate tracks in queue resolve exact occurrence even under partial hydration
    const remoteIds = ["1001", "1002", "1001", "1003"];
    const cache = new Map<string, TrackItem>();
    indexTrackInCache(cache, makeTrack("1001", 10));
    indexTrackInCache(cache, makeTrack("1003", 10));
    const partialAssembled = assembleQueueFromIds(remoteIds, cache);
    assert.equal(partialAssembled.length, 3);
    assert.equal(
      resolveAssembledQueueIndex(remoteIds, partialAssembled, 2, "1001"),
      1,
    );

    indexTrackInCache(cache, makeTrack("1002", 10));
    const fullAssembled = assembleQueueFromIds(remoteIds, cache);
    assert.equal(
      resolveAssembledQueueIndex(remoteIds, fullAssembled, 2, "1001"),
      2,
    );
  });
});
