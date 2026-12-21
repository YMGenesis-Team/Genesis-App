export interface Env {
  JAM_ROOMS: DurableObjectNamespace;
}

interface JamTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId: number | null;
  durationSec: number;
  coverUrl: string | null;
}

interface JamMember {
  id: string;
  name: string;
  role: "host" | "guest";
}

interface JamPlaybackState {
  track: JamTrack | null;
  isPlaying: boolean;
  positionSec: number;
  updatedAtMs: number;
  updatedById: string;
}

interface RoomSnapshot {
  type: "room_state";
  roomCode: string;
  hostId: string | null;
  guestCanControl: boolean;
  members: JamMember[];
  playback: JamPlaybackState | null;
  queue: JamTrack[];
  serverNowMs: number;
}

interface SocketAttachment {
  clientId: string;
  name: string;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return new Response(
        JSON.stringify({ ok: true, service: "genesis-jam-relay" }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ...CORS_HEADERS,
          },
        },
      );
    }

    const match = url.pathname.match(/^\/ws\/([A-Za-z0-9]{4,12})$/);
    if (match) {
      const roomCode = match[1].toUpperCase();
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected WebSocket upgrade", {
          status: 426,
          headers: CORS_HEADERS,
        });
      }
      const id = env.JAM_ROOMS.idFromName(roomCode);
      const stub = env.JAM_ROOMS.get(id);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set("room", roomCode);
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
  },
};

export class JamRoom implements DurableObject {
  private roomCode = "";
  private hostId: string | null = null;
  private guestCanControl = false;
  private playback: JamPlaybackState | null = null;
  private queue: JamTrack[] = [];

  constructor(private readonly state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const code = (url.searchParams.get("room") || "").toUpperCase();
    if (code) this.roomCode = code;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const attachment: SocketAttachment = {
      clientId: "",
      name: "Listener",
    };
    server.serializeAttachment(attachment);
    this.state.acceptWebSocket(server);

    return new Response(null, { status: 101, webSocket: client });
  }

  private getSockets(): WebSocket[] {
    return this.state.getWebSockets();
  }

  private readAttachment(ws: WebSocket): SocketAttachment {
    const raw = ws.deserializeAttachment() as Partial<SocketAttachment> | null;
    return {
      clientId: typeof raw?.clientId === "string" ? raw.clientId : "",
      name: typeof raw?.name === "string" && raw.name.trim() ? raw.name.trim() : "Listener",
    };
  }

  private buildMembers(): JamMember[] {
    const seen = new Set<string>();
    const members: JamMember[] = [];
    for (const ws of this.getSockets()) {
      const att = this.readAttachment(ws);
      if (!att.clientId || seen.has(att.clientId)) continue;
      seen.add(att.clientId);
      members.push({
        id: att.clientId,
        name: att.name,
        role: att.clientId === this.hostId ? "host" : "guest",
      });
    }
    return members;
  }

  private ensureHost(): void {
    const members = this.buildMembers();
    if (members.length === 0) {
      this.hostId = null;
      this.playback = null;
      this.queue = [];
      this.guestCanControl = false;
      return;
    }
    if (!this.hostId || !members.some((m) => m.id === this.hostId)) {
      this.hostId = members[0].id;
    }
  }

  private broadcastState(): void {
    this.ensureHost();
    const snapshot: RoomSnapshot = {
      type: "room_state",
      roomCode: this.roomCode,
      hostId: this.hostId,
      guestCanControl: this.guestCanControl,
      members: this.buildMembers(),
      playback: this.playback,
      queue: this.queue.slice(0, 100),
      serverNowMs: Date.now(),
    };
    const payload = JSON.stringify(snapshot);
    for (const ws of this.getSockets()) {
      try {
        ws.send(payload);
      } catch {
        // Ignore broken sockets; close handler will clean them up
      }
    }
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    const msgType = typeof data.type === "string" ? data.type : "";

    if (msgType === "ping") {
      try {
        ws.send(
          JSON.stringify({
            type: "pong",
            clientNowMs: typeof data.clientNowMs === "number" ? data.clientNowMs : Date.now(),
            serverNowMs: Date.now(),
          }),
        );
      } catch {
        // ignore
      }
      return;
    }

    if (msgType === "join") {
      const clientId = String(data.clientId || "").trim().slice(0, 64);
      if (!clientId) return;
      const name = String(data.name || "Listener").trim().slice(0, 48) || "Listener";
      ws.serializeAttachment({ clientId, name } satisfies SocketAttachment);
      if (!this.hostId) {
        this.hostId = clientId;
      }
      this.broadcastState();
      return;
    }

    const att = this.readAttachment(ws);
    if (!att.clientId) return;
    const isHost = att.clientId === this.hostId;
    const canControl = isHost || this.guestCanControl;

    if (msgType === "set_permissions") {
      if (!isHost) return;
      this.guestCanControl = Boolean(data.guestCanControl);
      this.broadcastState();
      return;
    }

    if (msgType === "queue_add") {
      const track = data.track as Partial<JamTrack> | undefined;
      if (!track?.id || !track?.title) return;
      const entry: JamTrack = {
        id: String(track.id),
        title: String(track.title).slice(0, 180),
        artist: String(track.artist || "").slice(0, 180),
        album: String(track.album || "").slice(0, 180),
        albumId: typeof track.albumId === "number" ? track.albumId : null,
        durationSec: typeof track.durationSec === "number" ? Math.max(0, track.durationSec) : 0,
        coverUrl: typeof track.coverUrl === "string" ? track.coverUrl : null,
      };
      this.queue = [...this.queue, entry].slice(-100);
      this.broadcastState();
      return;
    }

    if (msgType === "state_update") {
      if (!canControl) return;
      const rawTrack = data.track as Partial<JamTrack> | null | undefined;
      const track: JamTrack | null =
        rawTrack && rawTrack.id && rawTrack.title
          ? {
              id: String(rawTrack.id),
              title: String(rawTrack.title).slice(0, 180),
              artist: String(rawTrack.artist || "").slice(0, 180),
              album: String(rawTrack.album || "").slice(0, 180),
              albumId: typeof rawTrack.albumId === "number" ? rawTrack.albumId : null,
              durationSec:
                typeof rawTrack.durationSec === "number"
                  ? Math.max(0, rawTrack.durationSec)
                  : 0,
              coverUrl: typeof rawTrack.coverUrl === "string" ? rawTrack.coverUrl : null,
            }
          : null;

      this.playback = {
        track,
        isPlaying: Boolean(data.isPlaying),
        positionSec:
          typeof data.positionSec === "number" && Number.isFinite(data.positionSec)
            ? Math.max(0, data.positionSec)
            : 0,
        updatedAtMs: Date.now(),
        updatedById: att.clientId,
      };
      this.broadcastState();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close(1000, "bye");
    } catch {
      // already closed
    }
    this.broadcastState();
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "error");
    } catch {
      // already closed
    }
    this.broadcastState();
  }
}
