import { invoke } from "@tauri-apps/api/core";
import i18n from "../i18n";
import {
  LinuxAudioPauseController,
  isLinuxDesktopUserAgent,
  shouldResetPlaybackRate,
} from "./linuxAudioPause";
export const EQ_FREQUENCIES = [
  32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
] as const;

const VOLUME_DB_RANGE = 50;
const VOLUME_EXP_BASE = Math.pow(10, VOLUME_DB_RANGE / 20);

export type VolumeCurveMode = "logarithmic" | "linear";

/** Maps slider level [0, 1] to linear audio gain [0, 1] using either 50 dB logarithmic or legacy linear curve. */
export function volumeToGain(
  volume: number,
  mode: VolumeCurveMode = "logarithmic",
): number {
  const clamped = Math.max(0, Math.min(1, volume));
  if (clamped <= 0) return 0;
  if (clamped >= 1) return 1;
  if (mode === "linear") return clamped;
  return (Math.pow(VOLUME_EXP_BASE, clamped) - 1) / (VOLUME_EXP_BASE - 1);
}

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass Boost": [6, 5, 3.5, 1.5, 0, 0, 0, 0.5, 1, 1.5],
  Vocal: [-2, -1, 0, 2, 4, 4, 2.5, 1, 0, -1],
  Electronic: [4.5, 3.5, 1, 0, -1.5, 1, 2.5, 3.5, 4, 4.5],
  Rock: [4, 3, 1.5, -1, -1.5, 0.5, 2.5, 3.5, 3.5, 3],
};

export interface MediaMetadataInput {
  title: string;
  artist: string;
  album: string;
  coverUrl: string | null;
  durationSec?: number;
}

export interface AudioEngineCallbacks {
  onTimeUpdate: (currentSec: number, durationSec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onPlaying?: () => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onLikeTrack?: () => void;
  onDislikeTrack?: () => void;
  onRemotePlay?: () => void;
  onRemotePause?: () => void;
  onRemoteSeek?: (sec: number) => void;
}

export interface AudioEnergy {
  bass: number;
  mid: number;
  treble: number;
  level: number;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

export interface ActiveAudioOutput {
  id: string;
  name: string;
  kind: "bluetooth" | "wired" | "usb" | "speaker" | "desktop";
}

export interface NativeQueueSnapshotItem {
  trackId: string;
  streamUrl: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  durationMs: number;
  isLiked: boolean;
  isDisliked: boolean;
}

export interface NativeQueueSnapshot {
  hasMedia: boolean;
  trackId?: string;
  queueIndex?: number;
  repeatMode?: string;
  current?: NativeQueueSnapshotItem;
  queue?: NativeQueueSnapshotItem[];
}

declare global {
  interface Window {
    AndroidMedia?: {
      isNativePlayer?: () => boolean;
      loadSource?: (
        url: string,
        startMs: number,
        autoplay: boolean,
        title: string,
        artist: string,
        album: string,
        coverUrl: string,
        durationMs: number,
        isLiked: boolean,
        isDisliked: boolean,
      ) => void;
      play?: () => void;
      pause?: () => void;
      seek?: (positionMs: number) => void;
      setVolume?: (volume: number) => void;
      setEqualizer?: (enabled: boolean, gainsJson: string) => void;
      getActiveAudioOutputJson?: () => string;
      syncAutoCatalog?: (json: string) => void;
      syncQueue?: (
        queueJson: string,
        currentIndex: number,
        repeatMode: string,
      ) => void;
      getPlaybackSnapshot?: (consumeChanged: boolean) => string;
      getNativeQueueSnapshot?: () => string;
      setRemoteControlActive?: (active: boolean) => void;
      setRemoteMode?: (enabled: boolean) => void;
      isRemoteMode?: () => boolean;
      setSystemVolume?: (fraction: number) => void;
      update: (
        title: string,
        artist: string,
        album: string,
        coverUrl: string,
        isPlaying: boolean,
        positionMs: number,
        durationMs: number,
        isLiked: boolean,
        isDisliked: boolean,
      ) => void;
      updateRemote?: (
        title: string,
        artist: string,
        album: string,
        coverUrl: string,
        isPlaying: boolean,
        positionMs: number,
        durationMs: number,
        playbackSpeed: number,
        isLiked: boolean,
        isDisliked: boolean,
      ) => void;
    };
    __genesisMediaAction?: (action: string, seekSec: number) => void;
    __genesisAudioOutputChanged?: (json: string) => void;
    __genesisNativeAudioEvent?: (
      eventType: string,
      payload: Record<string, unknown>,
    ) => void;
  }
}

class GenesisAudioEngine {
  private audio: HTMLAudioElement;
  private lastMeta: MediaMetadataInput | null = null;
  private ctx: AudioContext | null = null;
  private filters: BiquadFilterNode[] = [];
  private gainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private pauseController = new LinuxAudioPauseController();
  private freqBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));
  private eqGains: number[] = Array(EQ_FREQUENCIES.length).fill(0);
  private eqEnabled = true;
  private volume = 0.78;
  private volumeCurve: VolumeCurveMode = "logarithmic";
  private crossfadeSec = 0;
  private fadeOutTriggered = false;
  private outputDeviceId = "";
  private isLiked = false;
  private isDisliked = false;
  private callbacks: AudioEngineCallbacks | null = null;

  private nativePlaying = false;
  private nativePositionSec = 0;
  private nativePositionStampMs = 0;
  private nativeDurationSec = 0;
  private nativeStreamOrigin = "";
  private nativeStreamToken = "";
  private streamProxyReadyListeners = new Set<() => void>();
  private stallRecoveryTimer: number | null = null;

  private nowMs(): number {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  constructor() {
    this.audio = new Audio();
    this.audio.crossOrigin = "anonymous";
    this.audio.preload = "auto";
    this.audio.volume = volumeToGain(this.volume, this.volumeCurve);

    this.audio.addEventListener("timeupdate", () => {
      if (this.useNativeAndroid()) return;
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      const cur = this.audio.currentTime;
      this.callbacks?.onTimeUpdate(cur, dur);
      if (
        this.crossfadeSec > 0 &&
        !this.audio.paused &&
        !this.fadeOutTriggered &&
        dur > this.crossfadeSec + 4 &&
        dur - cur <= this.crossfadeSec
      ) {
        this.fadeOutTriggered = true;
        this.rampGain(0.0001, Math.max(0.4, dur - cur));
      }
    });
    this.audio.addEventListener("play", () => {
      if (this.useNativeAndroid()) return;
      this.callbacks?.onPlayStateChange(true);
      this.updateMediaSessionState("playing");
    });
    this.audio.addEventListener("pause", () => {
      if (this.useNativeAndroid()) return;
      const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      this.callbacks?.onTimeUpdate(this.audio.currentTime, dur);
      this.callbacks?.onPlayStateChange(false);
      this.updateMediaSessionState("paused");
    });
    this.audio.addEventListener("ended", () => {
      if (this.useNativeAndroid()) return;
      this.callbacks?.onEnded();
    });
    this.audio.addEventListener("stalled", () => {
      if (this.useNativeAndroid() || this.audio.paused || !this.audio.src) return;
      if (this.stallRecoveryTimer !== null) return;
      this.stallRecoveryTimer = window.setTimeout(() => {
        this.stallRecoveryTimer = null;
        if (!this.audio.paused && this.audio.readyState < 3 && this.audio.src) {
          const t = this.audio.currentTime;
          this.audio.load();
          this.audio.currentTime = t;
          void this.audio.play().catch(() => {});
        }
      }, 4000);
    });
    this.audio.addEventListener("playing", () => {
      if (this.stallRecoveryTimer !== null) {
        window.clearTimeout(this.stallRecoveryTimer);
        this.stallRecoveryTimer = null;
      }
      if (!this.useNativeAndroid()) {
        if (this.outputDeviceId && this.outputDeviceId !== "default" && !this.hasWebSinkIdSupport()) {
          void this.applySinkId(this.outputDeviceId);
        }
        const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
        this.callbacks?.onTimeUpdate(this.audio.currentTime, dur);
        this.callbacks?.onPlaying?.();
      }
    });
    this.audio.addEventListener("error", () => {
      if (this.useNativeAndroid()) return;
      const code = this.audio.error?.code;
      this.callbacks?.onError(i18n.t("audio.oshibka_dekodirovaniya_audio_kod_arg0", { arg0: code ?? "unknown" }));
    });
  }

  private useNativeAndroid(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof window.AndroidMedia?.isNativePlayer === "function" &&
      window.AndroidMedia.isNativePlayer()
    );
  }

  bindCallbacks(cb: AudioEngineCallbacks): void {
    this.callbacks = cb;
    this.audio.addEventListener("loadedmetadata", () => {
      if (!this.useNativeAndroid()) {
        this.syncAndroidMedia(!this.audio.paused);
      }
    });
    this.installMediaSessionHandlers();
    this.installAndroidMediaBridge();
  }

  private ensureGraph(): void {
    if (this.useNativeAndroid()) return;
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(this.audio);
    let prev: AudioNode = source;

    this.filters = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type =
        idx === 0
          ? "lowshelf"
          : idx === EQ_FREQUENCIES.length - 1
            ? "highshelf"
            : "peaking";
      filter.frequency.value = freq;
      filter.Q.value = 1.4;
      filter.gain.value = this.eqEnabled ? this.eqGains[idx] : 0;
      prev.connect(filter);
      prev = filter;
      return filter;
    });

    const gain = ctx.createGain();
    gain.gain.value = volumeToGain(this.volume, this.volumeCurve);

    // Soft brickwall limiter prevents digital clipping/hiss when EQ bands are boosted
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.0;
    limiter.knee.value = 6.0;
    limiter.ratio.value = 12.0;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.82;

    prev.connect(gain);
    gain.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(ctx.destination);

    this.audio.volume = 1.0;
    this.gainNode = gain;
    this.analyser = analyser;
    this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.ctx = ctx;

    if (this.outputDeviceId) {
      void this.applySinkId(this.outputDeviceId);
    }
  }

  private rampGain(target: number, durationSec: number): void {
    if (!this.gainNode || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, now);
      this.gainNode.gain.linearRampToValueAtTime(
        Math.max(0, Math.min(1, target)),
        now + Math.max(0.05, durationSec),
      );
    } catch {
      this.gainNode.gain.value = target;
    }
  }

  setCrossfadeSec(sec: number): void {
    this.crossfadeSec = Math.max(0, Math.min(12, sec));
  }

  private hasWebSinkIdSupport(): boolean {
    const audioAny = this.audio as HTMLAudioElement & {
      setSinkId?: (sinkId: string) => Promise<void>;
    };
    const ctxAny = this.ctx as (AudioContext & {
      setSinkId?: (sinkId: string) => Promise<void>;
    }) | null;
    return (
      (ctxAny !== null && typeof ctxAny.setSinkId === "function") ||
      typeof audioAny.setSinkId === "function"
    );
  }

  private async listLinuxOutputsViaTauri(): Promise<AudioOutputDevice[]> {
    try {
      const linuxOutputs = await invoke<
        Array<{ deviceId: string; label: string; isDefault: boolean }>
      >("list_linux_audio_outputs");
      if (!Array.isArray(linuxOutputs) || linuxOutputs.length === 0) {
        return [];
      }
      return [
        {
          deviceId: "default",
          label: i18n.t("audio.sistemnoe_ustroystvo_po_umolchaniyu"),
        },
        ...linuxOutputs.map((d) => ({
          deviceId: d.deviceId,
          label: d.label || d.deviceId,
        })),
      ];
    } catch {
      return [];
    }
  }

  async listAudioOutputs(): Promise<AudioOutputDevice[]> {
    if (this.useNativeAndroid()) {
      return [];
    }
    try {
      if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const outputs = devices.filter((d) => d.kind === "audiooutput");
        if (outputs.length > 0) {
          return outputs.map((d, idx) => ({
            deviceId: d.deviceId,
            label:
              d.label ||
              (d.deviceId === "default"
                ? i18n.t("audio.sistemnoe_ustroystvo_po_umolchaniyu")
                : i18n.t("audio.audiovykhod_arg0", { arg0: idx + 1 })),
          }));
        }
      }
    } catch {
      // fall through to Linux Tauri fallback
    }
    return this.listLinuxOutputsViaTauri();
  }

  private async applySinkId(deviceId: string): Promise<void> {
    const id = deviceId || "default";
    const audioAny = this.audio as HTMLAudioElement & {
      setSinkId?: (sinkId: string) => Promise<void>;
    };
    const ctxAny = this.ctx as (AudioContext & {
      setSinkId?: (sinkId: string) => Promise<void>;
    }) | null;
    try {
      if (ctxAny && typeof ctxAny.setSinkId === "function") {
        await ctxAny.setSinkId(id === "default" ? "" : id);
      } else if (typeof audioAny.setSinkId === "function") {
        await audioAny.setSinkId(id);
      } else {
        await invoke("set_linux_audio_output", { deviceId: id });
      }
    } catch {
      // ignore unsupported sinkId errors
    }
  }

  private outputListeners = new Set<(device: ActiveAudioOutput) => void>();

  private parseActiveAudioOutput(raw: string | undefined | null): ActiveAudioOutput | null {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<ActiveAudioOutput>;
      if (!parsed.id || !parsed.name) return null;
      const kind =
        parsed.kind === "bluetooth" ||
        parsed.kind === "wired" ||
        parsed.kind === "usb" ||
        parsed.kind === "speaker" ||
        parsed.kind === "desktop"
          ? parsed.kind
          : "speaker";
      return { id: String(parsed.id), name: String(parsed.name), kind };
    } catch {
      return null;
    }
  }

  private emitAudioOutput(device: ActiveAudioOutput | null): void {
    if (!device) return;
    for (const cb of this.outputListeners) {
      try {
        cb(device);
      } catch {
        // ignore listener errors
      }
    }
  }

  async getActiveAudioOutput(): Promise<ActiveAudioOutput | null> {
    if (this.useNativeAndroid()) {
      const raw = window.AndroidMedia?.getActiveAudioOutputJson?.();
      return this.parseActiveAudioOutput(raw);
    }
    try {
      const devices = await navigator.mediaDevices?.enumerateDevices?.();
      const outputs = (devices ?? []).filter((d) => d.kind === "audiooutput");
      if (outputs.length === 0) {
        const fallbackOutputs = await this.listAudioOutputs();
        if (fallbackOutputs.length > 0) {
          const targetId = this.outputDeviceId || "default";
          const match =
            fallbackOutputs.find((d) => d.deviceId === targetId) ??
            fallbackOutputs.find((d) => d.deviceId === "default") ??
            fallbackOutputs[0];
          return {
            id: match.deviceId || "default",
            name: match.label || "Default",
            kind: "desktop",
          };
        }
        return { id: "default", name: "Default", kind: "desktop" };
      }
      const targetId = this.outputDeviceId || "default";
      const match =
        outputs.find((d) => d.deviceId === targetId) ??
        outputs.find((d) => d.deviceId === "default") ??
        outputs[0];
      return {
        id: match.deviceId || "default",
        name: match.label || "Default",
        kind: "desktop",
      };
    } catch {
      return { id: this.outputDeviceId || "default", name: "Default", kind: "desktop" };
    }
  }

  subscribeAudioOutputChanges(listener: (device: ActiveAudioOutput) => void): () => void {
    this.outputListeners.add(listener);
    void this.getActiveAudioOutput().then((dev) => {
      if (dev && this.outputListeners.has(listener)) {
        listener(dev);
      }
    });

    if (this.useNativeAndroid()) {
      const prev = window.__genesisAudioOutputChanged;
      window.__genesisAudioOutputChanged = (json: string) => {
        prev?.(json);
        this.emitAudioOutput(this.parseActiveAudioOutput(json));
      };
      return () => {
        this.outputListeners.delete(listener);
      };
    }

    const onChange = () => {
      void this.getActiveAudioOutput().then((dev) => this.emitAudioOutput(dev));
    };
    try {
      navigator.mediaDevices?.addEventListener?.("devicechange", onChange);
    } catch {
      // ignore unsupported event
    }
    return () => {
      this.outputListeners.delete(listener);
      try {
        navigator.mediaDevices?.removeEventListener?.("devicechange", onChange);
      } catch {
        // ignore
      }
    };
  }

  async setOutputDevice(deviceId: string): Promise<void> {
    this.outputDeviceId = deviceId;
    if (!this.useNativeAndroid()) {
      await this.applySinkId(deviceId);
    }
    const active = await this.getActiveAudioOutput();
    this.emitAudioOutput(active);
  }

  async loadAndPlay(url: string, meta?: MediaMetadataInput): Promise<void> {
    await this.loadSource(url, 0, true, meta);
  }

  async loadSource(
    url: string,
    startSec: number,
    autoplay: boolean,
    meta?: MediaMetadataInput,
  ): Promise<void> {
    if (this.useNativeAndroid() && window.AndroidMedia?.loadSource) {
      this.captureStreamProxyParams(url);
      if (meta) {
        this.lastMeta = meta;
        if (typeof meta.durationSec === "number" && meta.durationSec > 0) {
          this.nativeDurationSec = meta.durationSec;
        }
      }
      this.nativePositionSec = Math.max(0, startSec);
      this.nativePositionStampMs = this.nowMs();
      this.nativePlaying = autoplay;
      const m = this.lastMeta ?? {
        title: "Genesis",
        artist: "",
        album: "",
        coverUrl: null,
      };
      window.AndroidMedia.setVolume?.(volumeToGain(this.volume, this.volumeCurve));
      window.AndroidMedia.loadSource(
        url,
        Math.max(0, Math.round(startSec * 1000)),
        autoplay,
        m.title,
        m.artist,
        m.album || "",
        m.coverUrl || "",
        Math.max(0, Math.round((m.durationSec ?? this.nativeDurationSec ?? 0) * 1000)),
        this.isLiked,
        this.isDisliked,
      );
      return;
    }

    if (this.stallRecoveryTimer !== null) {
      window.clearTimeout(this.stallRecoveryTimer);
      this.stallRecoveryTimer = null;
    }
    if (this.audio.src && shouldResetPlaybackRate(this.audio.playbackRate)) {
      this.audio.playbackRate = 1.0;
    }
    if (autoplay) {
      this.ensureGraph();
    }
    this.fadeOutTriggered = false;
    this.audio.src = url;
    if (startSec > 0) {
      const applySeek = () => {
        const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
        const safeTime = dur > 2 ? Math.min(startSec, dur - 1.5) : startSec;
        this.audio.currentTime = Math.max(0, safeTime);
      };
      if (this.audio.readyState >= 1) {
        applySeek();
      } else {
        this.audio.addEventListener("loadedmetadata", applySeek, { once: true });
      }
    } else {
      this.audio.currentTime = 0;
    }

    if (meta) {
      this.updateMediaSessionMetadata(meta);
    }

    if (this.audio.src && shouldResetPlaybackRate(this.audio.playbackRate)) {
      this.audio.playbackRate = 1.0;
    }
    if (autoplay) {
      const targetGain = volumeToGain(this.volume, this.volumeCurve);
      const { seq, cancelled } = await this.pauseController.preparePlay({
        ctx: this.ctx,
        gainNode: this.gainNode,
        targetGain,
      });
      if (cancelled) return;
      this.pauseController.clearMutedForPause();
      if (this.crossfadeSec > 0 && startSec === 0 && this.gainNode && this.ctx) {
        const now = this.ctx.currentTime;
        this.gainNode.gain.cancelScheduledValues(now);
        this.gainNode.gain.setValueAtTime(0.0001, now);
        await this.audio.play();
        if (!this.pauseController.isCurrentOp(seq)) {
          this.pause();
          return;
        }
        this.rampGain(targetGain, Math.min(this.crossfadeSec, 4));
      } else {
        if (this.gainNode && this.ctx) {
          this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
          this.gainNode.gain.setValueAtTime(targetGain, this.ctx.currentTime);
        }
        await this.audio.play();
        if (!this.pauseController.isCurrentOp(seq)) {
          this.pause();
          return;
        }
      }
    } else {
      this.pauseController.nextOp();
      this.audio.load();
      this.pauseController.suspendIfIdle(this.ctx, this.isLinuxDesktop());
      this.updateMediaSessionState("paused");
    }
  }

  async play(): Promise<void> {
    if (this.useNativeAndroid() && window.AndroidMedia?.play) {
      window.AndroidMedia.play();
      return;
    }
    this.ensureGraph();
    if (!this.audio.src) return;
    const { seq, cancelled } = await this.pauseController.preparePlay({
      ctx: this.ctx,
      gainNode: this.gainNode,
      targetGain: volumeToGain(this.volume, this.volumeCurve),
    });
    if (cancelled) return;
    await this.audio.play();
    if (!this.pauseController.isCurrentOp(seq)) {
      this.pause();
    }
  }

  pause(): void {
    if (this.useNativeAndroid() && window.AndroidMedia?.pause) {
      window.AndroidMedia.pause();
      return;
    }
    this.pauseController.pause({
      ctx: this.ctx,
      gainNode: this.gainNode,
      audio: this.audio,
      isLinux: this.isLinuxDesktop(),
    });
  }

  supportsPlaybackRate(): boolean {
    return !this.useNativeAndroid();
  }

  getPlaybackRate(): number {
    if (this.useNativeAndroid()) return 1.0;
    return Number.isFinite(this.audio.playbackRate) ? this.audio.playbackRate : 1.0;
  }

  setPlaybackRate(rate: number): void {
    if (this.useNativeAndroid()) return;
    const clamped = Number.isFinite(rate) ? Math.max(0.9, Math.min(1.1, rate)) : 1.0;
    if (Math.abs(this.audio.playbackRate - clamped) < 0.0005) return;
    const el = this.audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ("preservesPitch" in el) el.preservesPitch = true;
    if ("webkitPreservesPitch" in el) el.webkitPreservesPitch = true;
    this.audio.playbackRate = clamped;
  }

  seek(seconds: number): void {
    const clamped = Math.max(0, seconds);
    if (this.useNativeAndroid() && window.AndroidMedia?.seek) {
      this.nativePositionSec = clamped;
      this.nativePositionStampMs = this.nowMs();
      window.AndroidMedia.seek(Math.round(clamped * 1000));
      return;
    }
    if (!this.audio.src) return;
    this.audio.currentTime = clamped;
    this.fadeOutTriggered = false;
    if (this.gainNode && this.ctx && !this.pauseController.isMutedForPause()) {
      this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gainNode.gain.setValueAtTime(
        volumeToGain(this.volume, this.volumeCurve),
        this.ctx.currentTime,
      );
    }
    this.syncAndroidMedia(!this.audio.paused);
  }

  setVolumeCurve(mode: VolumeCurveMode): void {
    this.volumeCurve = mode === "linear" ? "linear" : "logarithmic";
    this.setVolume(this.volume);
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    const gain = volumeToGain(this.volume, this.volumeCurve);
    if (this.useNativeAndroid() && window.AndroidMedia?.setVolume) {
      window.AndroidMedia.setVolume(gain);
      return;
    }
    if (this.pauseController.isMutedForPause()) {
      return;
    }
    if (this.gainNode && this.ctx) {
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(this.gainNode.gain.value, now);
      this.gainNode.gain.linearRampToValueAtTime(gain, now + 0.015);
    } else if (this.gainNode) {
      this.gainNode.gain.value = gain;
    } else {
      this.audio.volume = gain;
    }
  }

  private syncAndroidEq(): void {
    if (this.useNativeAndroid()) {
      try {
        window.AndroidMedia?.setEqualizer?.(this.eqEnabled, JSON.stringify(this.eqGains));
      } catch {
        // ignore bridge errors
      }
    }
  }

  setEqBand(index: number, gainDb: number): void {
    if (index < 0 || index >= this.eqGains.length) return;
    const clamped = Math.max(-12, Math.min(12, gainDb));
    this.eqGains[index] = clamped;
    if (this.filters[index] && this.eqEnabled) {
      this.filters[index].gain.value = clamped;
    }
    this.syncAndroidEq();
  }

  setEqAll(gains: number[]): void {
    gains.forEach((g, idx) => {
      if (idx < 0 || idx >= this.eqGains.length) return;
      const clamped = Math.max(-12, Math.min(12, g));
      this.eqGains[idx] = clamped;
      if (this.filters[idx] && this.eqEnabled) {
        this.filters[idx].gain.value = clamped;
      }
    });
    this.syncAndroidEq();
  }

  setEqEnabled(enabled: boolean): void {
    this.eqEnabled = enabled;
    this.filters.forEach((f, idx) => {
      f.gain.value = enabled ? this.eqGains[idx] : 0;
    });
    this.syncAndroidEq();
  }

  currentTime(): number {
    if (this.useNativeAndroid()) {
      if (this.nativePlaying && this.nativePositionStampMs > 0) {
        const elapsed = Math.max(0, (this.nowMs() - this.nativePositionStampMs) / 1000);
        const interpolated = this.nativePositionSec + elapsed;
        return this.nativeDurationSec > 0
          ? Math.min(this.nativeDurationSec, interpolated)
          : interpolated;
      }
      return this.nativePositionSec;
    }
    return this.audio.currentTime || 0;
  }

  /** Real-time normalized frequency bands (0..1) for 3D audio-reactive scenes. */
  getAudioEnergy(): AudioEnergy {
    if (this.useNativeAndroid()) {
      if (!this.nativePlaying) {
        return { bass: 0, mid: 0, treble: 0, level: 0 };
      }
      const t = (typeof performance !== "undefined" ? performance.now() : 0) * 0.004;
      const bass = 0.28 + Math.sin(t) * 0.12;
      const mid = 0.22 + Math.cos(t * 1.4) * 0.08;
      const treble = 0.16 + Math.sin(t * 2.1) * 0.06;
      return { bass, mid, treble, level: bass * 0.5 + mid * 0.35 + treble * 0.15 };
    }
    if (!this.analyser || this.audio.paused) {
      return { bass: 0, mid: 0, treble: 0, level: 0 };
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    const n = this.freqBins.length;
    if (n === 0) return { bass: 0, mid: 0, treble: 0, level: 0 };

    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;
    const bassEnd = Math.max(1, Math.floor(n * 0.16));
    const midEnd = Math.max(bassEnd + 1, Math.floor(n * 0.55));

    for (let i = 0; i < n; i++) {
      const v = this.freqBins[i] / 255;
      if (i < bassEnd) bassSum += v;
      else if (i < midEnd) midSum += v;
      else trebleSum += v;
    }

    const bass = bassSum / bassEnd;
    const mid = midSum / (midEnd - bassEnd);
    const treble = trebleSum / Math.max(1, n - midEnd);
    const level = bass * 0.5 + mid * 0.35 + treble * 0.15;
    return { bass, mid, treble, level };
  }

  /** Returns normalized (0..255) FFT frequency bins for addon visualizers. */
  getFrequencyData(): number[] {
    if (this.useNativeAndroid()) {
      if (!this.nativePlaying) return new Array(32).fill(0);
      const t = (typeof performance !== "undefined" ? performance.now() : 0) * 0.005;
      return Array.from({ length: 32 }, (_, i) => {
        const wave = Math.sin(t + i * 0.45) * 0.5 + 0.5;
        const falloff = 1 - (i / 32) * 0.65;
        return Math.round(wave * falloff * 180);
      });
    }
    if (!this.analyser || this.audio.paused) {
      return [];
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    return Array.from(this.freqBins);
  }

  private isLinuxDesktop(): boolean {
    return typeof navigator !== "undefined" && isLinuxDesktopUserAgent(navigator.userAgent);
  }

  private isWindowsDesktopTauri(): boolean {
    if (typeof window === "undefined") return false;
    const hasTauri = "__TAURI_INTERNALS__" in window;
    const isWin = /Windows/i.test(navigator.userAgent);
    return hasTauri && isWin;
  }

  private installMediaSessionHandlers(): void {
    if (this.useNativeAndroid() || this.isWindowsDesktopTauri() || !("mediaSession" in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => {
      if (this.callbacks?.onRemotePlay) this.callbacks.onRemotePlay();
      else void this.play();
    });
    ms.setActionHandler("pause", () => {
      if (this.callbacks?.onRemotePause) this.callbacks.onRemotePause();
      else this.pause();
    });
    ms.setActionHandler("previoustrack", () => this.callbacks?.onPrevTrack());
    ms.setActionHandler("nexttrack", () => this.callbacks?.onNextTrack());
    ms.setActionHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        if (this.callbacks?.onRemoteSeek) this.callbacks.onRemoteSeek(details.seekTime);
        else this.seek(details.seekTime);
      }
    });
  }

  private installAndroidMediaBridge(): void {
    if (typeof window === "undefined") return;
    window.__genesisMediaAction = (action: string, seekSec: number) => {
      if (action === "play") {
        if (this.callbacks?.onRemotePlay) this.callbacks.onRemotePlay();
        else void this.play();
      } else if (action === "pause") {
        if (this.callbacks?.onRemotePause) this.callbacks.onRemotePause();
        else this.pause();
      } else if (action === "next") this.callbacks?.onNextTrack();
      else if (action === "prev") this.callbacks?.onPrevTrack();
      else if (action === "like") this.callbacks?.onLikeTrack?.();
      else if (action === "dislike") this.callbacks?.onDislikeTrack?.();
      else if (action === "seek" && Number.isFinite(seekSec)) {
        if (this.callbacks?.onRemoteSeek) this.callbacks.onRemoteSeek(seekSec);
        else this.seek(seekSec);
      }
    };

    window.__genesisNativeAudioEvent = (
      eventType: string,
      payload: Record<string, unknown>,
    ) => {
      if (eventType === "playState") {
        const playing = Boolean(payload?.playing);
        if (!playing && this.nativePlaying) {
          this.nativePositionSec = this.currentTime();
        }
        this.nativePlaying = playing;
        this.nativePositionStampMs = this.nowMs();
        this.callbacks?.onPlayStateChange(playing);
        if (playing) {
          this.callbacks?.onPlaying?.();
        }
      } else if (eventType === "timeUpdate") {
        const cur = Number(payload?.currentSec ?? 0);
        const dur = Number(payload?.durationSec ?? 0);
        if (Number.isFinite(cur)) {
          this.nativePositionSec = cur;
          this.nativePositionStampMs = this.nowMs();
        }
        if (Number.isFinite(dur) && dur > 0) this.nativeDurationSec = dur;
        this.callbacks?.onTimeUpdate(this.nativePositionSec, this.nativeDurationSec);
      } else if (eventType === "ended") {
        this.nativePlaying = false;
        this.nativePositionStampMs = this.nowMs();
        this.callbacks?.onEnded();
      } else if (eventType === "reconcile") {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("genesis:foreground-reconcile"));
        }
      } else if (eventType === "error") {
        this.nativePlaying = false;
        this.nativePositionStampMs = this.nowMs();
        const message =
          typeof payload?.message === "string" && payload.message
            ? payload.message
            : i18n.t("audio.oshibka_nativnogo_audiopleera");
        this.callbacks?.onError(message);
      }
    };
  }

  setReactionState(isLiked: boolean, isDisliked: boolean): void {
    this.isLiked = isLiked;
    this.isDisliked = isDisliked;
    this.syncAndroidMedia(this.useNativeAndroid() ? this.nativePlaying : !this.audio.paused);
  }

  onStreamProxyReady(cb: () => void): () => void {
    this.streamProxyReadyListeners.add(cb);
    return () => {
      this.streamProxyReadyListeners.delete(cb);
    };
  }

  private captureStreamProxyParams(url: string): void {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
        const token = parsed.searchParams.get("token") ?? "";
        if (token) {
          const changed =
            this.nativeStreamOrigin !== parsed.origin ||
            this.nativeStreamToken !== token;
          this.nativeStreamOrigin = parsed.origin;
          this.nativeStreamToken = token;
          if (changed) {
            for (const cb of this.streamProxyReadyListeners) {
              try {
                cb();
              } catch {
                // ignore listener errors
              }
            }
          }
        }
      }
    } catch {
      // ignore non-standard URLs
    }
  }

  buildNativeStreamUrl(trackId: string): string | null {
    if (!this.nativeStreamOrigin || !this.nativeStreamToken || !trackId) {
      return null;
    }
    const encodedId = encodeURIComponent(trackId);
    const tok = encodeURIComponent(this.nativeStreamToken);
    if (trackId.startsWith("local:")) {
      return `${this.nativeStreamOrigin}/local/${encodedId}?token=${tok}`;
    }
    return `${this.nativeStreamOrigin}/stream/${encodedId}?token=${tok}`;
  }

  syncNativeQueue(
    items: Array<{
      trackId: string;
      streamUrl: string;
      title: string;
      artist: string;
      album: string;
      coverUrl: string;
      durationMs: number;
      isLiked: boolean;
      isDisliked: boolean;
    }>,
    currentIndex: number,
    repeatMode: "off" | "all" | "one",
  ): void {
    if (!this.useNativeAndroid() || typeof window.AndroidMedia?.syncQueue !== "function") {
      return;
    }
    try {
      window.AndroidMedia.syncQueue(
        JSON.stringify(items),
        currentIndex,
        repeatMode,
      );
    } catch {
      // ignore bridge errors
    }
  }

  getNativePlaybackSnapshot(consumeChanged = false): {
    hasMedia: boolean;
    trackId?: string;
    queueIndex?: number;
    positionMs?: number;
    durationMs?: number;
    isPlaying?: boolean;
    changedWhileHeadless?: boolean;
    completedPlays?: Array<{
      trackId: string;
      title: string;
      artist: string;
      album: string;
      coverUrl: string;
      playedSec: number;
      dayKey: string;
      hour: number;
    }>;
  } | null {
    if (!this.useNativeAndroid() || typeof window.AndroidMedia?.getPlaybackSnapshot !== "function") {
      return null;
    }
    try {
      const raw = window.AndroidMedia.getPlaybackSnapshot(consumeChanged);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  getNativeQueueSnapshot(): NativeQueueSnapshot | null {
    if (!this.useNativeAndroid() || typeof window.AndroidMedia?.getNativeQueueSnapshot !== "function") {
      return null;
    }
    try {
      const raw = window.AndroidMedia.getNativeQueueSnapshot();
      if (!raw) return null;
      return JSON.parse(raw) as NativeQueueSnapshot;
    } catch {
      return null;
    }
  }

  syncNativePlaybackState(params: {
    isPlaying: boolean;
    positionSec: number;
    durationSec: number;
    streamUrl?: string | null;
    meta?: MediaMetadataInput | null;
    isLiked?: boolean;
    isDisliked?: boolean;
  }): void {
    this.nativePlaying = params.isPlaying;
    this.nativePositionSec = Math.max(0, params.positionSec);
    if (Number.isFinite(params.durationSec) && params.durationSec > 0) {
      this.nativeDurationSec = params.durationSec;
    }
    this.nativePositionStampMs = this.nowMs();
    if (params.meta) {
      this.lastMeta = params.meta;
    }
    if (typeof params.isLiked === "boolean") {
      this.isLiked = params.isLiked;
    }
    if (typeof params.isDisliked === "boolean") {
      this.isDisliked = params.isDisliked;
    }
    if (params.streamUrl) {
      this.captureStreamProxyParams(params.streamUrl);
    }
  }

  setRemoteMode(enabled: boolean): void {
    if (enabled && !this.useNativeAndroid() && !this.audio.paused) {
      this.pause();
    }
    if (typeof window === "undefined" || !window.AndroidMedia) return;
    try {
      if (typeof window.AndroidMedia.setRemoteMode === "function") {
        window.AndroidMedia.setRemoteMode(enabled);
      } else {
        window.AndroidMedia.setRemoteControlActive?.(enabled);
      }
    } catch {
      // ignore bridge errors
    }
  }

  syncRemoteAndroidMedia(meta: {
    title: string;
    artist: string;
    album: string;
    coverUrl: string;
    durationSec: number;
    positionSec: number;
    playbackSpeed?: number;
    isPlaying: boolean;
    isLiked: boolean;
    isDisliked: boolean;
  }): void {
    this.lastMeta = {
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      coverUrl: meta.coverUrl,
    };
    this.isLiked = meta.isLiked;
    this.isDisliked = meta.isDisliked;
    if (typeof window === "undefined" || !window.AndroidMedia) return;
    const posMs = Math.max(0, Math.round(meta.positionSec * 1000));
    const durMs = Math.max(0, Math.round(meta.durationSec * 1000));
    const speed =
      typeof meta.playbackSpeed === "number" &&
      Number.isFinite(meta.playbackSpeed) &&
      meta.playbackSpeed > 0
        ? meta.playbackSpeed
        : 1.0;
    try {
      if (typeof window.AndroidMedia.updateRemote === "function") {
        window.AndroidMedia.updateRemote(
          meta.title,
          meta.artist,
          meta.album || "",
          meta.coverUrl || "",
          meta.isPlaying,
          posMs,
          durMs,
          speed,
          meta.isLiked,
          meta.isDisliked,
        );
      } else {
        window.AndroidMedia.update(
          meta.title,
          meta.artist,
          meta.album || "",
          meta.coverUrl || "",
          meta.isPlaying,
          posMs,
          durMs,
          meta.isLiked,
          meta.isDisliked,
        );
      }
    } catch {
      // ignore bridge errors
    }
  }

  private syncAndroidMedia(playing: boolean): void {
    if (typeof window === "undefined" || !window.AndroidMedia || !this.lastMeta) {
      return;
    }
    const posMs = Math.max(0, Math.round(this.currentTime() * 1000));
    const durSec = this.useNativeAndroid()
      ? this.nativeDurationSec
      : Number.isFinite(this.audio.duration)
        ? this.audio.duration
        : 0;
    const durMs = Math.max(0, Math.round(durSec * 1000));
    try {
      window.AndroidMedia.update(
        this.lastMeta.title,
        this.lastMeta.artist,
        this.lastMeta.album || "",
        this.lastMeta.coverUrl || "",
        playing,
        posMs,
        durMs,
        this.isLiked,
        this.isDisliked,
      );
    } catch {
      // ignore bridge errors
    }
  }

  private updateMediaSessionMetadata(meta: MediaMetadataInput): void {
    this.lastMeta = meta;
    this.syncAndroidMedia(this.useNativeAndroid() ? this.nativePlaying : !this.audio.paused);
    if (
      this.useNativeAndroid() ||
      this.isWindowsDesktopTauri() ||
      !("mediaSession" in navigator) ||
      typeof MediaMetadata === "undefined"
    ) {
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      artwork: meta.coverUrl
        ? [{ src: meta.coverUrl, sizes: "400x400", type: "image/jpeg" }]
        : [],
    });
  }

  private updateMediaSessionState(state: "playing" | "paused"): void {
    this.syncAndroidMedia(state === "playing");
    if (this.useNativeAndroid() || this.isWindowsDesktopTauri() || !("mediaSession" in navigator)) {
      return;
    }
    navigator.mediaSession.playbackState = state;
  }
}

export const audioEngine = new GenesisAudioEngine();
