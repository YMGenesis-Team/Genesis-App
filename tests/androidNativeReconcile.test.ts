import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildRestoredAndroidPlaybackState } from "../src/utils/androidNativeReconcile.ts";
import type { TrackItem } from "../src/api/tauriApi.ts";

function makeTrack(overrides: Partial<TrackItem> & { id: string }): TrackItem {
  return {
    albumId: null,
    title: `Title ${overrides.id}`,
    artist: `Artist ${overrides.id}`,
    album: `Album ${overrides.id}`,
    durationMs: 180_000,
    coverUrl: `https://example.com/${overrides.id}.jpg`,
    available: true,
    accentColor: null,
    ...overrides,
  };
}

describe("buildRestoredAndroidPlaybackState", () => {
  it("returns null when playbackSnap.hasMedia is false", () => {
    const res = buildRestoredAndroidPlaybackState({
      playbackSnap: { hasMedia: false, trackId: "1", isPlaying: false },
      nativeQueueSnap: {
        hasMedia: true,
        trackId: "1",
        queueIndex: 0,
        repeatMode: "all",
        queue: [
          {
            trackId: "1",
            streamUrl: "http://127.0.0.1:9999/stream/1?token=abc",
            title: "One",
            artist: "A",
            album: "AL",
            coverUrl: "",
            durationMs: 180_000,
            isLiked: false,
            isDisliked: false,
          },
        ],
      },
      savedSession: null,
    });
    assert.equal(res, null);
  });

  it("restores full queue, index, track, repeat, and streamUrl from nativeQueueSnap when savedSession is empty", () => {
    const res = buildRestoredAndroidPlaybackState({
      playbackSnap: {
        hasMedia: true,
        trackId: "t2",
        queueIndex: 1,
        positionMs: 45_500,
        durationMs: 200_000,
        isPlaying: true,
      },
      nativeQueueSnap: {
        hasMedia: true,
        trackId: "t2",
        queueIndex: 1,
        repeatMode: "all",
        queue: [
          {
            trackId: "t1",
            streamUrl: "http://127.0.0.1:8123/stream/t1?token=tok1",
            title: "Track 1",
            artist: "Artist 1",
            album: "Album 1",
            coverUrl: "https://example.com/1.jpg",
            durationMs: 180_000,
            isLiked: false,
            isDisliked: false,
          },
          {
            trackId: "t2",
            streamUrl: "http://127.0.0.1:8123/stream/t2?token=tok1",
            title: "Track 2",
            artist: "Artist 2",
            album: "Album 2",
            coverUrl: "https://example.com/2.jpg",
            durationMs: 200_000,
            isLiked: true,
            isDisliked: false,
          },
        ],
      },
      savedSession: null,
    });

    assert.ok(res);
    assert.equal(res.queue.length, 2);
    assert.equal(res.queueIndex, 1);
    assert.equal(res.currentTrackRaw.id, "t2");
    assert.equal(res.currentTrackRaw.title, "Track 2");
    assert.equal(res.isPlaying, true);
    assert.equal(res.positionSec, 45.5);
    assert.equal(res.durationSec, 200);
    assert.equal(res.repeat, "all");
    assert.equal(res.isLiked, true);
    assert.equal(res.isDisliked, false);
    assert.equal(res.streamUrl, "http://127.0.0.1:8123/stream/t2?token=tok1");
    assert.equal(res.waveActive, false);
    assert.equal(res.waveStationId, null);
  });

  it("trusts native trackId/index when advanced in background, enriches from savedSession, and preserves wave metadata", () => {
    const t1 = makeTrack({
      id: "t1",
      albumId: 101,
      artists: [{ id: 1, name: "Saved Artist 1" }],
      explicit: true,
      accentColor: "#ff0000",
    });
    const t2 = makeTrack({
      id: "t2",
      albumId: 202,
      artists: [{ id: 2, name: "Saved Artist 2" }],
      explicit: false,
      accentColor: "#00ff00",
    });

    const res = buildRestoredAndroidPlaybackState({
      playbackSnap: {
        hasMedia: true,
        trackId: "t2",
        queueIndex: 1,
        positionMs: 12_000,
        durationMs: 0,
        isPlaying: true,
      },
      nativeQueueSnap: {
        hasMedia: true,
        trackId: "t2",
        queueIndex: 1,
        repeatMode: "off",
        queue: [
          {
            trackId: "t1",
            streamUrl: "http://127.0.0.1:8123/stream/t1?token=tok2",
            title: "Native T1",
            artist: "Native A1",
            album: "Native AL1",
            coverUrl: "",
            durationMs: 180_000,
            isLiked: false,
            isDisliked: false,
          },
          {
            trackId: "t2",
            streamUrl: "http://127.0.0.1:8123/stream/t2?token=tok2",
            title: "Native T2",
            artist: "Native A2",
            album: "Native AL2",
            coverUrl: "",
            durationMs: 210_000,
            isLiked: false,
            isDisliked: false,
          },
        ],
      },
      savedSession: {
        track: t1,
        queue: [t1, t2],
        waveActive: true,
        waveStationId: "user:onyourwave",
      },
    });

    assert.ok(res);
    assert.equal(res.queueIndex, 1);
    assert.equal(res.currentTrackRaw.id, "t2");
    assert.equal(res.currentTrackRaw.albumId, 202);
    assert.deepEqual(res.currentTrackRaw.artists, [{ id: 2, name: "Saved Artist 2" }]);
    assert.equal(res.currentTrackRaw.accentColor, "#00ff00");
    assert.equal(res.currentTrackRaw.coverUrl, "https://example.com/t2.jpg");
    assert.equal(res.durationSec, 210);
    assert.equal(res.waveActive, true);
    assert.equal(res.waveStationId, "user:onyourwave");
  });

  it("falls back to single-item queue from nativeQueueSnap.current when native queue is empty", () => {
    const res = buildRestoredAndroidPlaybackState({
      playbackSnap: {
        hasMedia: true,
        trackId: "solo1",
        queueIndex: -1,
        positionMs: 30_000,
        durationMs: 150_000,
        isPlaying: true,
      },
      nativeQueueSnap: {
        hasMedia: true,
        trackId: "solo1",
        queueIndex: -1,
        repeatMode: "one",
        queue: [],
        current: {
          trackId: "solo1",
          streamUrl: "http://127.0.0.1:8123/stream/solo1?token=tok3",
          title: "Solo Track",
          artist: "Solo Artist",
          album: "Solo Album",
          coverUrl: "https://example.com/solo1.jpg",
          durationMs: 150_000,
          isLiked: true,
          isDisliked: false,
        },
      },
      savedSession: null,
    });

    assert.ok(res);
    assert.equal(res.queue.length, 1);
    assert.equal(res.queueIndex, 0);
    assert.equal(res.currentTrackRaw.id, "solo1");
    assert.equal(res.currentTrackRaw.title, "Solo Track");
    assert.equal(res.repeat, "one");
    assert.equal(res.isLiked, true);
    assert.equal(res.streamUrl, "http://127.0.0.1:8123/stream/solo1?token=tok3");
  });
});
