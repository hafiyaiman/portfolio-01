import { DurableObject } from "cloudflare:workers";
import type { RaceRequest } from "../components/game/multiplayer/raceMessages.ts";
import { CLOSE, isRoomCode, parseClientMessage, PROTOCOL, STATE_BYTES, type Player, type ServerMessage } from "../components/game/multiplayer/protocol.ts";
import { RoomRace, type Race } from "./raceRules.ts";
import { closeReply, Headcount, isDailyLimit, originAllowed, RateLimit as MessageLimit, takeSeat, type Seat } from "./roomRules.ts";

type Env = { ROOMS: DurableObjectNamespace<Room>; LOBBY: DurableObjectNamespace<Lobby>; MOST_ONLINE: string; VISITORS: RateLimit; ALLOWED_ORIGINS: string };

/** Connections to one room, joined or not. Reloading players hold two for a moment. */
const MOST_SOCKETS = 24;
const HELLO_WITHIN_MS = 10_000;
const RECOUNT_AFTER_MS = 30_000;
/** Progress in a race is stored and passed on no more often. */
const PROGRESS_EVERY_MS = 2000;
const NEAR_PLAYERS = { locationHint: "apac-se" } as const;

export default {
  async fetch(request, env) {
    const code = new URL(request.url).pathname.match(/^\/room\/([^/]+)$/)?.[1];
    if (!isRoomCode(code)) return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    if (!originAllowed(request.headers.get("Origin"), env.ALLOWED_ORIGINS)) return new Response("Forbidden", { status: 403 });
    const { success } = await env.VISITORS.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
    if (!success) return new Response("Too many connections", { status: 429 });
    try {
      return await env.ROOMS.get(env.ROOMS.idFromName(code), NEAR_PLAYERS).fetch(request);
    } catch (error) {
      if (!isDailyLimit(error)) throw error;
      // A browser only learns why through an open connection.
      const { 0: client, 1: server } = new WebSocketPair();
      server.accept();
      server.close(CLOSE.daily, "daily limit");
      return new Response(null, { status: 101, webSocket: client });
    }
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

/** Counts the people in all rooms. There is one, and it hears only of arrivals and departures. */
export class Lobby extends DurableObject<Env> {
  private people = new Headcount(Number(this.env.MOST_ONLINE), this.ctx.storage.kv.get<Record<string, number>>("rooms"));
  private recounted = -Infinity;
  private recounting: Promise<void> | null = null;

  async enter(room: string, people: number): Promise<boolean> {
    // A room that broke down could not say that its people left.
    if (!this.people.enter(room, people)) {
      if (!this.recounting && Date.now() - this.recounted < RECOUNT_AFTER_MS) return false;
      // Everyone who arrives meanwhile waits for the same answers.
      await (this.recounting ??= this.recount().finally(() => { this.recounting = null; }));
      if (!this.people.enter(room, people)) return false;
    }
    this.save();
    return true;
  }

  report(room: string, people: number) {
    this.people.report(room, people);
    this.save();
  }

  private async recount() {
    const asked = this.people.now;
    await Promise.all(Object.keys(this.people.rooms).map(async room => {
      try {
        this.people.correct(room, asked, await this.env.ROOMS.get(this.env.ROOMS.idFromString(room)).people());
      } catch {
        // Not known, so the old count stays.
      }
    }));
    this.recounted = Date.now();
    this.save();
  }

  private save() {
    this.ctx.storage.kv.put("rooms", this.people.rooms);
  }
}

/** One room. It keeps nothing but the sockets and the race, so it can sleep whenever nobody sends. */
export class Room extends DurableObject<Env> {
  private limits = new WeakMap<WebSocket, { all: MessageLimit; profiles: MessageLimit }>();
  /** Waiting for the lobby. */
  private arriving = new Set<WebSocket>();
  private race = new RoomRace(this.ctx.storage.kv.get<Race>("race"));
  private raceTold = -Infinity;
  /** When the room wakes for the race. Unknown after it slept, and then set again. */
  private wakes: number | null = null;
  private id = this.ctx.id.toString();
  // Calls on one stub arrive in the order they were made.
  private lobby = this.findLobby();

  private findLobby() {
    return this.env.LOBBY.get(this.env.LOBBY.idFromName("all"), NEAR_PLAYERS);
  }

  people() {
    return this.seated().length + this.arriving.size;
  }

  /** Tells the lobby once the current change is complete. */
  private report() {
    this.ctx.waitUntil(Promise.resolve().then(() => this.lobby.report(this.id, this.people())).catch(() => { this.lobby = this.findLobby(); }));
  }

  /** Whether the server has a place for one more. */
  private async admit(socket: WebSocket): Promise<boolean> {
    this.arriving.add(socket);
    try {
      return await this.lobby.enter(this.id, this.people());
    } catch {
      // Counting is there to save the allowance. It must not keep anyone out by itself.
      this.lobby = this.findLobby(); // One that failed may stay broken.
      return true;
    } finally {
      this.arriving.delete(socket);
    }
  }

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

  private everyone() {
    return this.seated().map(({ seat }) => seat);
  }

  /** The race has changed. */
  private raceChanged() {
    const { race } = this.race;
    if (race) this.ctx.storage.kv.put("race", race);
    else this.ctx.storage.kv.delete("race");
    this.raceTold = Date.now();
    const message: ServerMessage = { t: "race", race: this.race.view() };
    for (const { socket } of this.seated()) send(socket, message);
    this.wakeForRace();
  }

  /** An alarm that comes too early only looks and sets the next one. That costs less than moving it each time. */
  private wakeForRace() {
    const next = this.race.next();
    if (next === null || (this.wakes !== null && this.wakes <= next)) return;
    this.wakes = next;
    this.ctx.waitUntil(this.ctx.storage.setAlarm(next));
  }

  async alarm() {
    this.wakes = null;
    if (this.race.tick(this.everyone(), Date.now())) this.raceChanged();
    else this.wakeForRace();
  }

  /** Messages about another race or at the wrong moment were on their way when it changed, so they are passed over. */
  private hearRace(seat: Seat, message: RaceRequest) {
    const now = Date.now(), { token } = seat;
    if (message.t === "race-progress") {
      if (this.race.progress(message.id, token, message.metres, message.points, now) && now - this.raceTold >= PROGRESS_EVERY_MS) this.raceChanged();
      return;
    }
    const changed = message.t === "race-start" ? this.race.start(message.kind, seat, this.everyone(), now)
      : message.t === "race-answer" ? this.race.answer(message.id, seat, message.join, this.everyone(), now)
      : message.t === "race-leave" ? this.race.leave(message.id, token, now)
      : this.race.finish(message.id, token, message.time, message.points, now);
    if (changed) this.raceChanged();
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
      if (seat || this.arriving.has(socket)) return this.refuse(socket, CLOSE.invalid, "invalid");
      await this.join(socket, message);
    } else {
      if (!seat) return this.refuse(socket, CLOSE.invalid, "invalid");
      const costly = message.t === "profile" || message.t === "race-start" || message.t === "race-answer";
      if (costly && !limit.profiles.take(Date.now())) return this.refuse(socket, CLOSE.tooFast, "too fast");
      if (message.t !== "profile") return this.hearRace(seat, message);
      const changed: Seat = { ...seat, name: message.name || seat.name, build: message.build };
      socket.serializeAttachment(changed);
      this.tellOthers(socket, { t: "profile", player: playerOf(changed) });
    }
  }

  private async join(socket: WebSocket, { token, name, build, race }: { token: string; name: string; build: string; race?: number }) {
    const find = () => takeSeat(this.everyone(), token, this.race.held(Date.now()));
    let place = find();
    if (place && !place.replaces) {
      const admitted = await this.admit(socket);
      // The socket and the room may have changed while the lobby answered.
      place = find();
      const here = socket.readyState === WebSocket.OPEN && attached(socket) !== REFUSED;
      // Others may have come and gone too, so the lobby hears how it ended.
      this.report();
      if (!here) return;
      if (!admitted) return this.refuse(socket, CLOSE.busy, "busy");
    }
    if (!place) return this.refuse(socket, CLOSE.full, "full");
    const seated = this.seated();
    if (place.replaces) for (const old of seated) if (old.seat.token === token) this.refuse(old.socket, CLOSE.replaced, "replaced", false);
    const seat: Seat = { slot: place.slot, token, name: name || `Driver ${place.slot + 1}`, build };
    const players = this.seated().map(other => playerOf(other.seat));
    socket.serializeAttachment(seat);
    const returned = this.race.back(token, race ?? null, Date.now(), seat.slot);
    send(socket, { t: "welcome", slot: seat.slot, players, race: this.race.view() });
    this.tellOthers(socket, { t: "join", player: playerOf(seat) });
    if (returned) this.raceChanged();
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
    this.report();
    if (!announce) return;
    this.tellOthers(socket, { t: "leave", slot: seat.slot });
    if (this.race.lost(seat.token, this.everyone(), Date.now())) this.raceChanged();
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
