import {
  ClockSyncEstimator,
  computeTargetPositionFromState,
  type ClockSyncStats,
} from "./jamSyncEngine.ts";

const envRelayUrl = (
  import.meta as unknown as { env?: Record<string, string | undefined> }
)?.env?.VITE_GENESIS_RELAY_URL;

export const DEFAULT_GENESIS_RELAY_URL =
  envRelayUrl && envRelayUrl.trim()
    ? envRelayUrl.trim()
    : "https://genesis-room-server.rozkoc9.workers.dev";

export const DEFAULT_GENESIS_SITE_URL = "https://genesis.ikuza.space";

export type JamRoomMode = "radio" | "party" | "round_robin";
export type JamRoomVisibility = "public" | "friends" | "private";
export type JamMemberRole = "host" | "dj" | "guest";
export type JamRepeatMode = "off" | "all" | "one";
export type JamContextSourceKind = "wave" | "playlist";

export interface JamPartyPoolSummary {
  clientId: string;
  name: string;
  count: number;
  enabled: boolean;
  sourceKind: JamContextSourceKind;
}

export interface GenesisProUser {
  id: string;
  yandexUid?: string | null;
  email?: string | null;
  displayName: string;
  avatarUrl?: string | null;
  friendCode?: string | null;
  isPro: boolean;
  proUntilMs: number;
}

export interface JamTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId: number | null;
  durationSec: number;
  coverUrl: string | null;
  sourceClientId?: string;
  sourceName?: string;
  sourceKind?: JamContextSourceKind;
}

export interface JamQueueItem {
  uid: string;
  track: JamTrack;
  addedById: string;
  addedByName: string;
  addedByAvatarUrl?: string | null;
  addedAtMs: number;
}

export interface JamMember {
  id: string;
  userId?: string | null;
  name: string;
  avatarUrl?: string | null;
  role: JamMemberRole;
}

export interface JamPlaybackState {
  track: JamTrack | null;
  isPlaying: boolean;
  positionSec: number;
  stateUpdatedAtMs?: number;
  updatedAtMs: number;
  updatedById: string;
  version?: number;
  seq?: number;
}

export interface JamRoomSettings {
  title: string;
  mode: JamRoomMode;
  repeatMode?: JamRepeatMode;
  visibility: JamRoomVisibility;
  hasPin: boolean;
  maxMembers: number;
  locked: boolean;
  guestCanControl: boolean;
  guestCanAddQueue: boolean;
  allowVoteSkip: boolean;
}

export interface JamRoomSettingsInput {
  title?: string;
  mode?: JamRoomMode;
  repeatMode?: JamRepeatMode;
  visibility?: JamRoomVisibility;
  pin?: string | null;
  maxMembers?: number;
  locked?: boolean;
  guestCanControl?: boolean;
  guestCanAddQueue?: boolean;
  allowVoteSkip?: boolean;
}

export interface JamPublicRoom {
  roomCode: string;
  title: string;
  hostUserId: string;
  hostName: string;
  mode: JamRoomMode;
  visibility: JamRoomVisibility;
  hasPin: boolean;
  locked: boolean;
  memberCount: number;
  maxMembers: number;
  currentTrack: {
    title: string;
    artist: string;
    coverUrl: string | null;
  } | null;
  updatedAtMs: number;
}

export interface JamFriend {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  friendCode: string | null;
  activeRoom: JamPublicRoom | null;
  updatedAtMs: number;
}

export interface JamFriendsPayload {
  friendCode: string;
  friends: JamFriend[];
  incoming: JamFriend[];
  outgoing: JamFriend[];
}

export interface JamRoomState {
  type: "room_state";
  roomCode: string;
  version?: number;
  hostId: string | null;
  hostGraceUntilMs?: number | null;
  guestCanControl: boolean;
  settings?: JamRoomSettings;
  members: JamMember[];
  playback: JamPlaybackState | null;
  queue: Array<JamQueueItem | JamTrack>;
  contextQueue?: JamTrack[];
  partyPools?: JamPartyPoolSummary[];
  pausedAtQueueEnd?: boolean;
  historyCount?: number;
  voteSkipIds?: string[];
  serverNowMs: number;
}

export type JamConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

export function normalizeJamQueueItem(item: JamQueueItem | JamTrack, fallbackIdx = 0): JamQueueItem {
  if ("track" in item && item.track) {
    return item;
  }
  const tr = item as JamTrack;
  return {
    uid: `legacy-${tr.id}-${fallbackIdx}`,
    track: tr,
    addedById: "",
    addedByName: "",
    addedAtMs: 0,
  };
}

export function interleaveRoundRobinQueue<T extends { addedById: string }>(queue: T[]): T[] {
  if (queue.length <= 1) return queue.slice();
  const order: string[] = [];
  const buckets = new Map<string, T[]>();
  for (const item of queue) {
    const key = item.addedById;
    if (!buckets.has(key)) {
      buckets.set(key, []);
      order.push(key);
    }
    buckets.get(key)!.push(item);
  }
  const result: T[] = [];
  let added = true;
  let round = 0;
  while (added) {
    added = false;
    for (const key of order) {
      const list = buckets.get(key)!;
      if (round < list.length) {
        result.push(list[round]);
        added = true;
      }
    }
    round += 1;
  }
  return result;
}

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

export function parseJamInviteInput(raw: string): { code: string; pin?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // ymgenesis://jam/CODE?pin=1234
  if (/^ymgenesis:\/\//i.test(trimmed)) {
    try {
      const normalized = trimmed.replace(/^ymgenesis:\/\//i, "https://");
      const url = new URL(normalized);
      const segments = url.pathname.split("/").filter(Boolean);
      const candidate =
        url.hostname.toLowerCase() === "jam"
          ? segments[0] || url.searchParams.get("code") || ""
          : segments[0]?.toLowerCase() === "jam"
            ? segments[1] || url.searchParams.get("code") || ""
            : url.searchParams.get("code") || "";
      const code = normalizeJamRoomCode(candidate);
      if (code.length < 4) return null;
      const pin = url.searchParams.get("pin")?.trim() || undefined;
      return pin ? { code, pin } : { code };
    } catch {
      return null;
    }
  }

  // https://.../jam?code=CODE&pin=1234 or https://.../jam/CODE
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      let candidate = url.searchParams.get("code") || "";
      if (!candidate) {
        const match = url.pathname.match(/\/jam\/([A-Za-z0-9-]{4,12})/i);
        if (match) candidate = match[1];
      }
      const code = normalizeJamRoomCode(candidate);
      if (code.length < 4) return null;
      const pin = url.searchParams.get("pin")?.trim() || undefined;
      return pin ? { code, pin } : { code };
    } catch {
      return null;
    }
  }

  // Raw room code
  const code = normalizeJamRoomCode(trimmed);
  if (code.length < 4) return null;
  return { code };
}

export function buildJamInviteUrl(roomCode: string, pin?: string | null): string {
  const cleanCode = normalizeJamRoomCode(roomCode);
  const url = new URL(`${DEFAULT_GENESIS_SITE_URL}/jam`);
  url.searchParams.set("code", cleanCode);
  if (pin && pin.trim()) {
    url.searchParams.set("pin", pin.trim());
  }
  return url.toString();
}

export function buildJamHttpBase(relayUrl: string): string | null {
  const trimmed = relayUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^wss:\/\//i.test(trimmed)) return trimmed.replace(/^wss:\/\//i, "https://");
  if (/^ws:\/\//i.test(trimmed)) return trimmed.replace(/^ws:\/\//i, "http://");
  return `https://${trimmed}`;
}

export function buildJamWsUrl(
  relayUrl: string,
  roomCode: string,
  token?: string | null,
  pin?: string | null,
): string | null {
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

  const params = new URLSearchParams();
  if (token && token.trim()) params.set("token", token.trim());
  if (pin && pin.trim()) params.set("pin", pin.trim());
  const qs = params.toString();
  return `${wsBase}/ws/${cleanCode}${qs ? `?${qs}` : ""}`;
}

export async function createLavaProCheckout(
  relayUrl: string,
  token: string,
  email: string,
): Promise<{ contractId: string; paymentUrl: string }> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const res = await fetch(`${base}/api/billing/lava/checkout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ email: email.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    contractId?: string;
    paymentUrl?: string;
    error?: string;
  };
  if (!res.ok || !data.paymentUrl) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return {
    contractId: data.contractId || "",
    paymentUrl: data.paymentUrl,
  };
}

export async function redeemProKey(
  relayUrl: string,
  key: string,
  clientName?: string,
  existingToken?: string | null,
): Promise<{ token: string; user: GenesisProUser }> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (existingToken) headers.Authorization = `Bearer ${existingToken}`;
  const res = await fetch(`${base}/api/auth/redeem`, {
    method: "POST",
    headers,
    body: JSON.stringify({ key, clientName }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    user?: GenesisProUser;
    error?: string;
  };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return { token: data.token, user: data.user };
}

export async function fetchProProfile(
  relayUrl: string,
  token: string,
): Promise<{ user: GenesisProUser; refreshedToken: string }> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const res = await fetch(`${base}/api/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: GenesisProUser;
    refreshedToken?: string;
    error?: string;
  };
  if (!res.ok || !data.user || !data.refreshedToken) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return { user: data.user, refreshedToken: data.refreshedToken };
}

export async function createProJamRoom(
  relayUrl: string,
  token: string,
  settings?: JamRoomSettingsInput,
): Promise<{ roomCode: string; settings?: JamRoomSettings }> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const res = await fetch(`${base}/api/rooms`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(settings || {}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    roomCode?: string;
    settings?: JamRoomSettings;
    error?: string;
  };
  if (!res.ok || !data.roomCode) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return { roomCode: data.roomCode, settings: data.settings };
}

export async function fetchPublicJamRooms(relayUrl: string): Promise<JamPublicRoom[]> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) return [];
  const res = await fetch(`${base}/api/rooms/public`);
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { rooms?: JamPublicRoom[] };
  return Array.isArray(data.rooms) ? data.rooms : [];
}

export async function fetchJamRoomPreview(
  relayUrl: string,
  roomCode: string,
): Promise<JamPublicRoom | null> {
  const base = buildJamHttpBase(relayUrl);
  const code = normalizeJamRoomCode(roomCode);
  if (!base || code.length < 4) return null;
  const res = await fetch(`${base}/api/rooms/${code}/preview`);
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { room?: JamPublicRoom };
  return data.room || null;
}

export async function fetchFriends(
  relayUrl: string,
  token: string,
): Promise<JamFriendsPayload> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const res = await fetch(`${base}/api/friends`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => ({}))) as Partial<JamFriendsPayload> & {
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return {
    friendCode: data.friendCode || "",
    friends: Array.isArray(data.friends) ? data.friends : [],
    incoming: Array.isArray(data.incoming) ? data.incoming : [],
    outgoing: Array.isArray(data.outgoing) ? data.outgoing : [],
  };
}

export async function sendFriendRequest(
  relayUrl: string,
  token: string,
  params: { query?: string; targetUserId?: string },
): Promise<{ ok: boolean; status: string; alreadyFriends?: boolean }> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const res = await fetch(`${base}/api/friends/request`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    status?: string;
    alreadyFriends?: boolean;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return { ok: true, status: data.status || "pending", alreadyFriends: data.alreadyFriends };
}

export async function respondFriendRequest(
  relayUrl: string,
  token: string,
  userId: string,
  action: "accept" | "decline",
): Promise<void> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const res = await fetch(`${base}/api/friends/respond`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ userId, action }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `HTTP ${res.status}`);
  }
}

export async function removeFriend(
  relayUrl: string,
  token: string,
  userId: string,
): Promise<void> {
  const base = buildJamHttpBase(relayUrl);
  if (!base) throw new Error("Invalid server URL");
  const res = await fetch(`${base}/api/friends/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `HTTP ${res.status}`);
  }
}

export function computeJamTargetPositionSec(
  playback: JamPlaybackState,
  nowMs: number,
  serverClockOffsetMs: number,
): number {
  return computeTargetPositionFromState(playback, nowMs, serverClockOffsetMs);
}

export interface JamClientCallbacks {
  onStatusChange?: (status: JamConnectionStatus, error?: string | null, errorCode?: string | null) => void;
  onRoomState?: (state: JamRoomState, serverClockOffsetMs: number) => void;
  onClockSync?: (stats: ClockSyncStats) => void;
  onQueueEmptyFallback?: (info?: {
    mode?: JamRoomMode;
    repeatMode?: JamRepeatMode;
    lastTrackId?: string | null;
  }) => void;
  onPartyPoolLow?: (remaining: number) => void;
}

const FATAL_CLOSE_MESSAGES: Record<number, { code: string; message: string }> = {
  4001: { code: "room_not_found", message: "Комната не найдена или закрыта хостом" },
  4002: { code: "room_locked", message: "Вход в комнату закрыт хостом" },
  4003: { code: "banned", message: "Вы заблокированы в этой комнате" },
  4004: { code: "kicked", message: "Вы были исключены из комнаты" },
  4005: { code: "invalid_pin", message: "Неверный PIN-код комнаты" },
  4006: { code: "room_full", message: "Комната заполнена" },
  4010: { code: "room_closed", message: "Хост закрыл комнату" },
};

export class JamClient {
  private ws: WebSocket | null = null;
  private callbacks: JamClientCallbacks = {};
  private relayUrl = "";
  private roomCode = "";
  private clientId = "";
  private clientName = "Listener";
  private clientAvatarUrl: string | null = null;
  private authToken: string | null = null;
  private pin: string | null = null;
  private manualClose = false;
  private fatalCloseError: { code: string; message: string } | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private burstTimers: number[] = [];
  private clockSync = new ClockSyncEstimator(8);

  setCallbacks(callbacks: JamClientCallbacks): void {
    this.callbacks = callbacks;
  }

  getClientId(): string {
    return this.clientId;
  }

  getServerClockOffsetMs(): number {
    return this.clockSync.getOffsetMs();
  }

  getClockSyncStats(): ClockSyncStats {
    return this.clockSync.getStats();
  }

  connect(params: {
    relayUrl: string;
    roomCode: string;
    clientId: string;
    clientName: string;
    avatarUrl?: string | null;
    token?: string | null;
    pin?: string | null;
  }): boolean {
    const wsUrl = buildJamWsUrl(params.relayUrl, params.roomCode, params.token, params.pin);
    if (!wsUrl) {
      this.callbacks.onStatusChange?.("error", "Invalid relay URL or room code", "invalid_input");
      return false;
    }

    this.disconnect(false);
    this.relayUrl = params.relayUrl;
    this.roomCode = normalizeJamRoomCode(params.roomCode);
    this.clientId = params.clientId;
    this.clientName = params.clientName || "Listener";
    this.clientAvatarUrl = params.avatarUrl ?? null;
    this.authToken = params.token ?? null;
    this.pin = params.pin ?? null;
    this.manualClose = false;
    this.fatalCloseError = null;
    this.reconnectAttempts = 0;
    this.clockSync.reset();

    this.openSocket(wsUrl, false);
    return true;
  }

  private openSocket(wsUrl: string, isReconnect: boolean): void {
    this.callbacks.onStatusChange?.(isReconnect ? "reconnecting" : "connecting", null, null);

    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch (err) {
      this.callbacks.onStatusChange?.("error", String(err), "socket_error");
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this.fatalCloseError = null;
      this.callbacks.onStatusChange?.("connected", null, null);
      this.sendRaw({
        type: "join",
        clientId: this.clientId,
        name: this.clientName,
        ...(this.clientAvatarUrl ? { avatarUrl: this.clientAvatarUrl } : {}),
        pin: this.pin || undefined,
      });
      this.startPing();
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws || typeof event.data !== "string") return;
      try {
        const msg = JSON.parse(event.data) as Record<string, unknown>;
        if (msg.type === "pong") {
          const recvNow = Date.now();
          const clientSent = typeof msg.clientNowMs === "number" ? msg.clientNowMs : recvNow;
          const serverNow = typeof msg.serverNowMs === "number" ? msg.serverNowMs : recvNow;
          const stats = this.clockSync.addSample(clientSent, serverNow, recvNow);
          this.callbacks.onClockSync?.(stats);
          return;
        }
        if (msg.type === "error") {
          this.fatalCloseError = {
            code: typeof msg.code === "string" ? msg.code : "error",
            message: typeof msg.message === "string" ? msg.message : "Ошибка комнаты",
          };
          return;
        }
        if (msg.type === "room_state") {
          const state = msg as unknown as JamRoomState;
          if (typeof state.serverNowMs === "number" && Number.isFinite(state.serverNowMs)) {
            this.clockSync.seedOffset(state.serverNowMs, Date.now());
          }
          this.callbacks.onRoomState?.(state, this.clockSync.getOffsetMs());
          return;
        }
        if (msg.type === "queue_empty_fallback") {
          this.callbacks.onQueueEmptyFallback?.({
            mode:
              msg.mode === "radio" || msg.mode === "party" || msg.mode === "round_robin"
                ? msg.mode
                : undefined,
            repeatMode:
              msg.repeatMode === "off" || msg.repeatMode === "all" || msg.repeatMode === "one"
                ? msg.repeatMode
                : undefined,
            lastTrackId: typeof msg.lastTrackId === "string" ? msg.lastTrackId : null,
          });
          return;
        }
        if (msg.type === "party_pool_low") {
          const remaining = typeof msg.remaining === "number" ? msg.remaining : 0;
          this.callbacks.onPartyPoolLow?.(remaining);
        }
      } catch {
        // ignore malformed packets
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect / error state
    };

    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.stopPing();
      this.ws = null;
      if (this.manualClose) {
        this.callbacks.onStatusChange?.("disconnected", null, null);
        return;
      }
      const fatal =
        this.fatalCloseError ||
        FATAL_CLOSE_MESSAGES[event.code] ||
        null;
      if (fatal) {
        this.fatalCloseError = null;
        this.manualClose = true;
        this.callbacks.onStatusChange?.(
          fatal.code === "room_closed" ? "disconnected" : "error",
          fatal.message,
          fatal.code,
        );
        return;
      }
      if (this.reconnectAttempts < 8) {
        const delayMs = Math.min(8000, 800 * Math.pow(1.6, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.callbacks.onStatusChange?.("reconnecting", null, null);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          const nextUrl = buildJamWsUrl(
            this.relayUrl,
            this.roomCode,
            this.authToken,
            this.pin,
          );
          if (nextUrl && !this.manualClose) {
            this.openSocket(nextUrl, true);
          }
        }, delayMs);
      } else {
        this.callbacks.onStatusChange?.("error", "Потеряно соединение с комнатой", "connection_lost");
      }
    };
  }

  private startPing(): void {
    this.stopPing();
    // 4-sample startup burst for fast NTP clock convergence
    this.sendRaw({ type: "ping", clientNowMs: Date.now() });
    for (const delay of [250, 550, 900]) {
      const id = window.setTimeout(() => {
        this.sendRaw({ type: "ping", clientNowMs: Date.now() });
      }, delay);
      this.burstTimers.push(id);
    }
    this.pingTimer = window.setInterval(() => {
      this.sendRaw({ type: "ping", clientNowMs: Date.now() });
    }, 25_000);
  }

  private stopPing(): void {
    for (const id of this.burstTimers) {
      window.clearTimeout(id);
    }
    this.burstTimers = [];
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

  sendPlay(positionSec?: number): void {
    this.sendRaw({
      type: "play",
      ...(typeof positionSec === "number" && Number.isFinite(positionSec) ? { positionSec } : {}),
    });
  }

  sendPause(positionSec?: number): void {
    this.sendRaw({
      type: "pause",
      ...(typeof positionSec === "number" && Number.isFinite(positionSec) ? { positionSec } : {}),
    });
  }

  sendSeek(positionSec: number): void {
    this.sendRaw({ type: "seek", positionSec });
  }

  sendPlayTrack(
    track: JamTrack,
    opts?: { positionSec?: number; isPlaying?: boolean; contextQueue?: JamTrack[] },
  ): void {
    this.sendRaw({
      type: "play_track",
      track,
      positionSec: opts?.positionSec ?? 0,
      isPlaying: opts?.isPlaying ?? true,
      ...(opts?.contextQueue ? { contextQueue: opts.contextQueue } : {}),
    });
  }

  sendNextTrack(): void {
    this.sendRaw({ type: "next_track" });
  }

  sendPrevTrack(): void {
    this.sendRaw({ type: "prev_track" });
  }

  sendContextSync(tracks: JamTrack[]): void {
    this.sendRaw({ type: "context_sync", tracks });
  }

  sendContextAppend(
    tracks: JamTrack[],
    opts?: { allowDuplicates?: boolean; autoAdvanceIfPaused?: boolean },
  ): void {
    this.sendRaw({
      type: "context_append",
      tracks,
      ...(opts?.allowDuplicates ? { allowDuplicates: true } : {}),
      ...(opts?.autoAdvanceIfPaused ? { autoAdvanceIfPaused: true } : {}),
    });
  }

  sendSetRepeatMode(repeatMode: JamRepeatMode): void {
    this.sendRaw({ type: "set_repeat_mode", repeatMode });
  }

  sendPartyPoolSync(params: {
    tracks?: JamTrack[];
    sourceKind?: JamContextSourceKind;
    mode?: "replace" | "append";
    enabled?: boolean;
    allowDuplicates?: boolean;
    autoAdvanceIfPaused?: boolean;
  }): void {
    this.sendRaw({
      type: "party_pool_sync",
      ...(params.tracks !== undefined ? { tracks: params.tracks } : {}),
      ...(params.sourceKind !== undefined ? { sourceKind: params.sourceKind } : {}),
      ...(params.mode !== undefined ? { mode: params.mode } : {}),
      ...(params.enabled !== undefined ? { enabled: params.enabled } : {}),
      ...(params.allowDuplicates ? { allowDuplicates: true } : {}),
      ...(params.autoAdvanceIfPaused ? { autoAdvanceIfPaused: true } : {}),
    });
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
    this.sendRaw({ type: "queue_add", track });
  }

  sendQueueRemove(uid: string): void {
    this.sendRaw({ type: "queue_remove", uid });
  }

  sendQueueReorder(uid: string, toIndex: number): void {
    this.sendRaw({ type: "queue_reorder", uid, toIndex });
  }

  sendQueuePlayNow(uid: string): void {
    this.sendRaw({ type: "queue_play_now", uid });
  }

  sendTrackEnded(trackId: string, version?: number): void {
    this.sendRaw({
      type: "track_ended",
      trackId,
      ...(typeof version === "number" && version > 0 ? { version } : {}),
    });
  }

  sendTrackUnavailable(trackId: string, version?: number): void {
    this.sendRaw({
      type: "track_unavailable",
      trackId,
      ...(typeof version === "number" && version > 0 ? { version } : {}),
    });
  }

  sendVoteSkip(): void {
    this.sendRaw({ type: "vote_skip" });
  }

  sendSetPermissions(guestCanControl: boolean): void {
    this.sendRaw({ type: "set_permissions", guestCanControl });
  }

  sendUpdateSettings(settings: JamRoomSettingsInput): void {
    this.sendRaw({ type: "update_settings", settings });
  }

  sendSetRole(targetClientId: string, role: "dj" | "guest"): void {
    this.sendRaw({ type: "set_role", targetClientId, role });
  }

  sendKickMember(targetClientId: string): void {
    this.sendRaw({ type: "kick_member", targetClientId });
  }

  sendBanMember(targetClientId: string): void {
    this.sendRaw({ type: "ban_member", targetClientId });
  }

  sendTransferHost(targetClientId: string): void {
    this.sendRaw({ type: "transfer_host", targetClientId });
  }

  sendCloseRoom(): void {
    this.sendRaw({ type: "close_room" });
  }

  /**
   * Sends `close_room` and immediately detaches locally so the host exits cleanly
   * without receiving a "Host closed room" error banner.
   */
  closeRoomAndDisconnect(): void {
    this.sendRaw({ type: "close_room" });
    this.manualClose = true;
    this.fatalCloseError = null;
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const sock = this.ws;
    this.ws = null;
    if (sock) {
      window.setTimeout(() => {
        try {
          if (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING) {
            sock.close(1000, "close_room");
          }
        } catch {
          // ignore
        }
      }, 1500);
    }
  }

  disconnect(notify = true): void {
    this.manualClose = true;
    this.fatalCloseError = null;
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
      this.callbacks.onStatusChange?.("disconnected", null, null);
    }
  }
}

export const jamClient = new JamClient();
