export interface JamTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId: number | null;
  durationSec: number;
  coverUrl: string | null;
}

export interface JamMember {
  id: string;
  name: string;
  role: "host" | "guest";
}

export interface JamPlaybackState {
  track: JamTrack | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAtMs: number;
  updatedById: string;
}

export interface JamRoomState {
  type: "room_state";
  roomCode: string;
  hostId: string | null;
  guestCanControl: boolean;
  members: JamMember[];
  playback: JamPlaybackState | null;
  queue: JamTrack[];
  serverNowMs: number;
}

export type JamConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateJamRoomCode(length = 6): string {
  const chars: string[] = [];
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    chars.push(ROOM_CODE_ALPHABET[idx]);
  }
  return chars.join("");
}

export function normalizeJamRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

export function buildJamWsUrl(relayUrl: string, roomCode: string): string | null {
  const cleanCode = normalizeJamRoomCode(roomCode);
  if (cleanCode.length < 4) return null;

  const trimmed = relayUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;

  let wsBase: string;
  if (/^wss?:\/\//i.test(trimmed)) {
    wsBase = trimmed;
  } else if (/^https:\/\//i.test(trimmed)) {
    wsBase = trimmed.replace(/^https:\/\//i, "wss://");
  } else if (/^http:\/\//i.test(trimmed)) {
    wsBase = trimmed.replace(/^http:\/\//i, "ws://");
  } else {
    wsBase = `wss://${trimmed}`;
  }

  return `${wsBase}/ws/${cleanCode}`;
}

export function computeJamTargetPositionSec(
  playback: JamPlaybackState,
  nowMs: number,
  serverClockOffsetMs: number,
): number {
  const base = Number.isFinite(playback.positionSec) ? Math.max(0, playback.positionSec) : 0;
  if (!playback.isPlaying) return base;

  const estimatedServerNow = nowMs + serverClockOffsetMs;
  const elapsedSec = Math.max(0, (estimatedServerNow - playback.updatedAtMs) / 1000);
  const rawPos = base + elapsedSec;
  const duration = playback.track?.durationSec ?? 0;
  return duration > 0 ? Math.min(duration, rawPos) : rawPos;
}

export interface JamClientCallbacks {
  onStatusChange?: (status: JamConnectionStatus, error?: string | null) => void;
  onRoomState?: (state: JamRoomState, serverClockOffsetMs: number) => void;
}

export class JamClient {
  private ws: WebSocket | null = null;
  private callbacks: JamClientCallbacks = {};
  private relayUrl = "";
  private roomCode = "";
  private clientId = "";
  private clientName = "Listener";
  private manualClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private serverClockOffsetMs = 0;

  setCallbacks(callbacks: JamClientCallbacks): void {
    this.callbacks = callbacks;
  }

  getClientId(): string {
    return this.clientId;
  }

  getServerClockOffsetMs(): number {
    return this.serverClockOffsetMs;
  }

  connect(params: {
    relayUrl: string;
    roomCode: string;
    clientId: string;
    clientName: string;
  }): boolean {
    const wsUrl = buildJamWsUrl(params.relayUrl, params.roomCode);
    if (!wsUrl) {
      this.callbacks.onStatusChange?.("error", "Invalid relay URL or room code");
      return false;
    }

    this.disconnect(false);
    this.relayUrl = params.relayUrl;
    this.roomCode = normalizeJamRoomCode(params.roomCode);
    this.clientId = params.clientId;
    this.clientName = params.clientName || "Listener";
    this.manualClose = false;
    this.reconnectAttempts = 0;

    this.openSocket(wsUrl, false);
    return true;
  }

  private openSocket(wsUrl: string, isReconnect: boolean): void {
    this.callbacks.onStatusChange?.(isReconnect ? "reconnecting" : "connecting", null);

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch (err) {
      this.callbacks.onStatusChange?.("error", String(err));
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this.callbacks.onStatusChange?.("connected", null);
      this.sendRaw({
        type: "join",
        clientId: this.clientId,
        name: this.clientName,
      });
      this.startPing();
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws || typeof event.data !== "string") return;
      try {
        const msg = JSON.parse(event.data) as Record<string, unknown>;
        if (msg.type === "pong") {
          const clientNow = typeof msg.clientNowMs === "number" ? msg.clientNowMs : Date.now();
          const serverNow = typeof msg.serverNowMs === "number" ? msg.serverNowMs : Date.now();
          const rtt = Math.max(0, Date.now() - clientNow);
          this.serverClockOffsetMs = serverNow + rtt / 2 - Date.now();
          return;
        }
        if (msg.type === "room_state") {
          const state = msg as unknown as JamRoomState;
          this.callbacks.onRoomState?.(state, this.serverClockOffsetMs);
        }
      } catch {
        // ignore malformed packets
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect / error state
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopPing();
      this.ws = null;
      if (this.manualClose) {
        this.callbacks.onStatusChange?.("disconnected", null);
        return;
      }
      if (this.reconnectAttempts < 5) {
        const delayMs = Math.min(8000, 1000 * Math.pow(2, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.callbacks.onStatusChange?.("reconnecting", null);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          const nextUrl = buildJamWsUrl(this.relayUrl, this.roomCode);
          if (nextUrl && !this.manualClose) {
            this.openSocket(nextUrl, true);
          }
        }, delayMs);
      } else {
        this.callbacks.onStatusChange?.("error", "Connection lost");
      }
    };
  }

  private startPing(): void {
    this.stopPing();
    this.sendRaw({ type: "ping", clientNowMs: Date.now() });
    this.pingTimer = window.setInterval(() => {
      this.sendRaw({ type: "ping", clientNowMs: Date.now() });
    }, 15_000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient send errors
      }
    }
  }

  sendStateUpdate(state: {
    track: JamTrack | null;
    isPlaying: boolean;
    positionSec: number;
  }): void {
    this.sendRaw({
      type: "state_update",
      ...state,
    });
  }

  sendQueueAdd(track: JamTrack): void {
    this.sendRaw({
      type: "queue_add",
      track,
    });
  }

  sendSetPermissions(guestCanControl: boolean): void {
    this.sendRaw({
      type: "set_permissions",
      guestCanControl,
    });
  }

  disconnect(notify = true): void {
    this.manualClose = true;
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        sock.close(1000, "leave");
      } catch {
        // ignore
      }
    }
    if (notify) {
      this.callbacks.onStatusChange?.("disconnected", null);
    }
  }
}

export const jamClient = new JamClient();
