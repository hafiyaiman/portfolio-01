import { DurableObject } from "cloudflare:workers";
import { CLOSE, isRoomCode, parseClientMessage, PROTOCOL, STATE_BYTES, type Player, type ServerMessage } from "../components/game/multiplayer/protocol.ts";
import { closeReply, originAllowed, RateLimit as MessageLimit, takeSeat, type Seat } from "./roomRules.ts";

type Env = { ROOMS: DurableObjectNamespace<Room>; VISITORS: RateLimit; ALLOWED_ORIGINS: string };

/** Connections to one room, joined or not. Reloading players hold two for a moment. */
const MOST_SOCKETS = 24;
const HELLO_WITHIN_MS = 10_000;

export default {
  async fetch(request, env) {
    const code = new URL(request.url).pathname.match(/^\/room\/([^/]+)$/)?.[1];
    if (!isRoomCode(code)) return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    if (!originAllowed(request.headers.get("Origin"), env.ALLOWED_ORIGINS)) return new Response("Forbidden", { status: 403 });
    const { success } = await env.VISITORS.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
    if (!success) return new Response("Too many connections", { status: 429 });
    return env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: "apac-se" }).fetch(request);
  },
} satisfies ExportedHandler<Env>;

/** Marks a socket the server has closed. A program can ignore that and go on sending. */
const REFUSED = "refused";
/** A socket that has not joined remembers when it connected. */
const attached = (socket: WebSocket) => socket.deserializeAttachment() as Seat | typeof REFUSED | number | null;
function seatOf(socket: WebSocket): Seat | null {
  const seat = attached(socket);
  return typeof seat === "object" ? seat : null;
}
/** Connected a while ago and never joined. */
function isSilent(socket: WebSocket) {
  const since = attached(socket);
  return typeof since === "number" && Date.now() - since > HELLO_WITHIN_MS;
}
const playerOf = ({ slot, name, build }: Seat): Player => ({ slot, name, build });

function send(socket: WebSocket, message: ServerMessage | ArrayBuffer) {
  try {
    socket.send(message instanceof ArrayBuffer ? message : JSON.stringify(message));
  } catch {
    // Already gone. Its close event follows.
  }
}

/** One room. It keeps nothing but the sockets, so it can sleep whenever nobody sends. */
export class Room extends DurableObject<Env> {
  private limits = new WeakMap<WebSocket, { all: MessageLimit; profiles: MessageLimit }>();

  async fetch(): Promise<Response> {
    const open = this.ctx.getWebSockets().filter(socket => attached(socket) !== REFUSED && !isSilent(socket));
    if (open.length >= MOST_SOCKETS) return new Response("Too many connections", { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(Date.now());
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Sockets with a seat. One without is new, refused or replaced. */
  private seated() {
    return this.ctx.getWebSockets().flatMap(socket => {
      const seat = seatOf(socket);
      return seat ? [{ socket, seat }] : [];
    });
  }

  private tellOthers(from: WebSocket, message: ServerMessage | ArrayBuffer) {
    for (const { socket } of this.seated()) if (socket !== from) send(socket, message);
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    if (attached(socket) === REFUSED) return;
    let limit = this.limits.get(socket);
    // A new build makes every other player put a car together, so there are few of those.
    if (!limit) this.limits.set(socket, (limit = { all: new MessageLimit(), profiles: new MessageLimit(1, 20) }));
    if (!limit.all.take(Date.now())) return this.refuse(socket, CLOSE.tooFast, "too fast");

    const seat = seatOf(socket);
    if (typeof data !== "string") {
      if (data.byteLength !== STATE_BYTES || !seat) return this.refuse(socket, CLOSE.invalid, "invalid");
      new Uint8Array(data)[1] = seat.slot;
      this.tellOthers(socket, data);
      return;
    }

    const message = parseClientMessage(data);
    if (!message) return this.refuse(socket, CLOSE.invalid, "invalid");
    if (message.t === "ping") {
      send(socket, { t: "pong", at: message.at, server: Date.now() % 2 ** 32 });
    } else if (message.t === "hello") {
      if (message.v !== PROTOCOL) return this.refuse(socket, CLOSE.version, "version");
      if (seat) return this.refuse(socket, CLOSE.invalid, "invalid");
      this.join(socket, message);
    } else {
      if (!seat) return this.refuse(socket, CLOSE.invalid, "invalid");
      if (!limit.profiles.take(Date.now())) return this.refuse(socket, CLOSE.tooFast, "too fast");
      const changed: Seat = { ...seat, name: message.name || seat.name, build: message.build };
      socket.serializeAttachment(changed);
      this.tellOthers(socket, { t: "profile", player: playerOf(changed) });
    }
  }

  private join(socket: WebSocket, { token, name, build }: { token: string; name: string; build: string }) {
    const seated = this.seated(), place = takeSeat(seated.map(({ seat }) => seat), token);
    if (!place) return this.refuse(socket, CLOSE.full, "full");
    if (place.replaces) for (const old of seated) if (old.seat.token === token) this.refuse(old.socket, CLOSE.replaced, "replaced", false);
    const seat: Seat = { slot: place.slot, token, name: name || `Driver ${place.slot + 1}`, build };
    const players = this.seated().map(other => playerOf(other.seat));
    socket.serializeAttachment(seat);
    send(socket, { t: "welcome", slot: seat.slot, players });
    this.tellOthers(socket, { t: "join", player: playerOf(seat) });
    // Nothing else would ever close them, since a sleeping room has no timers.
    for (const other of this.ctx.getWebSockets()) if (isSilent(other)) this.refuse(other, CLOSE.invalid, "no hello");
  }

  private refuse(socket: WebSocket, code: number, reason: string, announce = true) {
    this.leave(socket, announce);
    try {
      socket.serializeAttachment(REFUSED);
      socket.close(code, reason);
    } catch {
      // Already closed.
    }
  }

  /** A closing socket is still listed for a while, so its seat is given up here. */
  private leave(socket: WebSocket, announce = true) {
    const seat = seatOf(socket);
    if (!seat) return;
    socket.serializeAttachment(null);
    if (announce) this.tellOthers(socket, { t: "leave", slot: seat.slot });
  }

  async webSocketClose(socket: WebSocket, code: number, reason: string) {
    this.leave(socket);
    try {
      socket.close(closeReply(code), reason);
    } catch {
      // Already closed.
    }
  }

  async webSocketError(socket: WebSocket) {
    this.leave(socket);
  }
}
