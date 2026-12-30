export interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  suspend(): Promise<void>;
  resume(): Promise<void>;
}

export interface GainParamLike {
  value: number;
  cancelScheduledValues(cancelTime: number): unknown;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
}

export interface GainNodeLike {
  readonly gain: GainParamLike;
}

export interface AudioElementLike {
  playbackRate: number;
  pause(): void;
}

export function isLinuxDesktopUserAgent(ua: string | undefined | null): boolean {
  if (!ua) return false;
  return /Linux/i.test(ua) && !/Android/i.test(ua);
}

export function shouldResetPlaybackRate(rate: number): boolean {
  return Number.isFinite(rate) && Math.abs(rate - 1.0) > 0.0005;
}

/**
 * Coordinates instant mute + AudioContext suspend/resume around HTMLAudioElement
 * pause/play so WebKitGTK/GStreamer on Linux doesn't drain a large ring buffer
 * (causing ~1s pause delay and stutter) while avoiding race conditions between
 * rapid pause/play toggles.
 */
export class LinuxAudioPauseController {
  private opSeq = 0;
  private mutedForPause = false;

  isMutedForPause(): boolean {
    return this.mutedForPause;
  }

  isCurrentOp(seq: number): boolean {
    return seq === this.opSeq;
  }

  nextOp(): number {
    return ++this.opSeq;
  }

  clearMutedForPause(): void {
    this.mutedForPause = false;
  }

  pause(params: {
    ctx: AudioContextLike | null;
    gainNode: GainNodeLike | null;
    audio: AudioElementLike;
    isLinux: boolean;
  }): number {
    const { ctx, gainNode, audio, isLinux } = params;
    const seq = ++this.opSeq;

    if (isLinux && gainNode && ctx) {
      this.mutedForPause = true;
      const now = ctx.currentTime;
      try {
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(0, now);
      } catch {
        gainNode.gain.value = 0;
      }
    }

    audio.pause();

    if (shouldResetPlaybackRate(audio.playbackRate)) {
      audio.playbackRate = 1.0;
    }

    if (isLinux && ctx && ctx.state === "running") {
      void ctx.suspend().catch(() => {});
    }

    return seq;
  }

  suspendIfIdle(ctx: AudioContextLike | null, isLinux: boolean): void {
    if (isLinux && ctx && ctx.state === "running") {
      void ctx.suspend().catch(() => {});
    }
  }

  async preparePlay(params: {
    ctx: AudioContextLike | null;
    gainNode: GainNodeLike | null;
    targetGain: number;
    resumeTimeoutMs?: number;
  }): Promise<{ seq: number; cancelled: boolean }> {
    const { ctx, gainNode, targetGain, resumeTimeoutMs = 500 } = params;
    const seq = ++this.opSeq;

    if (ctx && ctx.state === "suspended") {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, resumeTimeoutMs);
      });
      try {
        await Promise.race([ctx.resume().catch(() => {}), timeoutPromise]);
      } finally {
        if (timer !== null) {
          clearTimeout(timer);
        }
      }
    }

    if (seq !== this.opSeq) {
      return { seq, cancelled: true };
    }

    if (this.mutedForPause) {
      this.mutedForPause = false;
      const clamped = Math.max(0, Math.min(1, targetGain));
      if (gainNode && ctx) {
        const now = ctx.currentTime;
        try {
          gainNode.gain.cancelScheduledValues(now);
          if (clamped > 0) {
            gainNode.gain.setValueAtTime(0.0001, now);
            gainNode.gain.linearRampToValueAtTime(clamped, now + 0.015);
          } else {
            gainNode.gain.setValueAtTime(0, now);
          }
        } catch {
          gainNode.gain.value = clamped;
        }
      } else if (gainNode) {
        gainNode.gain.value = clamped;
      }
    }

    return { seq, cancelled: false };
  }
}
