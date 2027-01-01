import { DurableObject } from "cloudflare:workers";
import { carIn } from "../components/game/garage/buildCode.ts";
import { readRide, type CarClass } from "../components/game/garage/carClass.ts";
import type { CarId, SetupId } from "../components/game/garage/catalog.ts";
import { EMOTE_DISPLAY_MS } from "../components/game/multiplayer/emotes.ts";
import type { Mode, Road, RaceRequest, ScoredKind } from "../components/game/multiplayer/raceMessages.ts";
import { boardOf, type RouteId } from "../components/game/multiplayer/raceRoutes.ts";
import { CLOSE, decodeState, isRoomCode, parseClientMessage, PROTOCOL, STATE_BYTES, type ClientMessage, type Player, readPlace, type ServerMessage } from "../components/game/multiplayer/protocol.ts";
import { parseScoreRequest, type ListReply, type OwnerRequest, type ScoreLists, type ScoreNews, type ScoreRequest } from "../components/game/multiplayer/scoreMessages.ts";
import type { Evening } from "./evening.ts";
import { Chase, type ChaseSave } from "./chase.ts";
import type { ChaseMode } from "../components/game/chase/chaseMessages.ts";
import { policeCode } from "../components/game/chase/chaseCars.ts";
import { encodeUnits } from "../components/game/chase/chasePackets.ts";
import { RoomRace, viewFor, type Race } from "./raceRules.ts";
import { closeReply, Headcount, isDailyLimit, originAllowed, RateLimit as MessageLimit, takeSeat, type Seat } from "./roomRules.ts";
import { ResultTable, ScoreBook, type RaceResult, type Sql } from "./scoreBook.ts";
import { fetchAir, fetchForecast, WeatherDesk, type Saved } from "./weatherDesk.ts";

type Env = {
  ROOMS: DurableObjectNamespace<Room>; LOBBY: DurableObjectNamespace<Lobby>; SCORES: DurableObjectNamespace<Scores>;
  MOST_ONLINE: string; ALLOWED_ORIGINS: string; VISITORS: RateLimit; ASKS: RateLimit;
  /** A secret. Without it nobody can use the owner's commands. */
  OWNER_KEY?: string;
};

/** Connections to one room, joined or not. Reloading players hold two for a moment. */
const MOST_SOCKETS = 24;
const HELLO_WITHIN_MS = 10_000;
const RECOUNT_AFTER_MS = 30_000;
/** Progress in a race is stored and passed on no more often. */
const PROGRESS_EVERY_MS = 2000;
const NEAR_PLAYERS = { locationHint: "apac-se" } as const;
/** The list of a room is kept this long after its last race. */
const ROOM_LIST_MS = 90 * 24 * 3_600_000;

const scoresOf = (env: Env) => env.SCORES.get(env.SCORES.idFromName("all"), NEAR_PLAYERS);
const sqlOf = (storage: DurableObjectStorage): Sql => <T>(query: string, ...values: (string | number | null)[]) => storage.sql.exec(query, ...values).toArray() as T[];

async function isOwner(env: Env, given: string) {
  if (!env.OWNER_KEY) return false;
  const [a, b] = await Promise.all([given, env.OWNER_KEY].map(text => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
  return crypto.subtle.timingSafeEqual(a, b);
}

async function answer(request: ScoreRequest, env: Env): Promise<Response> {
  const scores = scoresOf(env);
  if (request.t === "owner") return await isOwner(env, request.owner) ? Response.json(await scores.owner({ ...request, owner: "" })) : new Response("Forbidden", { status: 403 });
  if (request.t === "list") {
    const { room, route, car, road, cls } = request;
    if (!room) return Response.json(await scores.list(request.key, route, car, road, cls) satisfies ListReply);
    const [list, blocked] = await Promise.all([scores.list(request.key, route, car, road, cls), scores.blocked()]);
    return Response.json({ ...list, room: await env.ROOMS.get(env.ROOMS.idFromName(room), NEAR_PLAYERS).scores(request.key, blocked, route, car, road, cls) } satisfies ListReply);
  }
  if (request.t === "awas-list") return Response.json(await scores.awasList(request.key));
  if (request.t === "awas") return Response.json(await scores.awas(request.key, request.name, request.car, request.kmh));
  if (request.t === "start") return Response.json({ run: await scores.start(request.key, request.kind, request.car, request.route, request.road, request.setup), road: request.road });
  if (request.t === "progress") await scores.progress(request.key, request.run, request.metres, request.points);
  else if (request.t === "show") {
    if (!await scores.show(request.key, request.show)) return new Response("No place left", { status: 503 });
  }
  else return Response.json(await scores.finish(request.key, request.run, request.name, request.time, request.points, request.mode));
  return Response.json({});
}

/** Answers a page of the game that asks with plain HTTP. */
async function fetchAnswer(request: Request, env: Env, answered: () => Promise<Response>): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (!originAllowed(origin, env.ALLOWED_ORIGINS)) return new Response("Forbidden", { status: 403 });
  const reply = async () => {
    const { success } = await env.ASKS.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
    if (!success) return new Response("Too many requests", { status: 429 });
    try {
      return await answered();
    } catch (error) {
      if (!isDailyLimit(error)) throw error;
      return Response.json({ error: "daily" }, { status: 503 });
    }
  };
  const response = await reply();
  response.headers.set("Cache-Control", "no-store");
  if (origin) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
  }
  return response;
}

/** What a player enters a race with. An older page does not say. */
const rideIn = ({ car, setup }: { car?: CarId; setup?: SetupId }) => readRide(car, setup) ?? undefined;

/** The body is plain text, so browsers need not ask for permission first. */
async function fetchScores(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return new Response("Expected a POST", { status: 405 });
  return fetchAnswer(request, env, async () => {
    if (Number(request.headers.get("Content-Length") ?? Infinity) > 2048) return new Response("Too long", { status: 413 });
    const message = parseScoreRequest(await request.text());
    return message ? answer(message, env) : new Response("Not understood", { status: 400 });
  });
}

/** The weather at Genting, the same for every player. `now` corrects a device whose clock is wrong. */
async function fetchWeather(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") return new Response("Expected a GET", { status: 405 });
  return fetchAnswer(request, env, async () => {
    const weather = await env.LOBBY.get(env.LOBBY.idFromName("all"), NEAR_PLAYERS).weather();
    return Response.json({ now: Date.now(), weather });
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/scores") return fetchScores(request, env);
    if (pathname === "/weather") return fetchWeather(request, env);
    const code = pathname.match(/^\/room\/([^/]+)$/)?.[1];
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
/** What others may know. The token and the key stay here. */
const playerOf = ({ slot, name, build, plate, setup }: Seat): Player => ({ slot, name, build, ...(plate && { plate }), ...(setup && { setup }) });

function send(socket: WebSocket, message: ServerMessage | ArrayBuffer) {
  try {
    socket.send(message instanceof ArrayBuffer ? message : JSON.stringify(message));
  } catch {
    // Already gone. Its close event follows.
  }
}

/** Counts the people in all rooms, and knows the weather. There is one, and it hears only of arrivals, departures and questions about the weather. */
export class Lobby extends DurableObject<Env> {
  private people = new Headcount(Number(this.env.MOST_ONLINE), this.ctx.storage.kv.get<Record<string, number>>("rooms"));
  private recounted = -Infinity;
  private recounting: Promise<void> | null = null;
  private desk = new WeatherDesk(this.ctx.storage.kv.get<Saved>("weather"), fetchForecast, Date.now, state => this.ctx.storage.kv.put("weather", state), fetchAir);

  weather() { return this.desk.ask(); }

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

/** Everyone's results. There is one, and it hears only of finished races and of runs driven alone. */
export class Scores extends DurableObject<Env> {
  private book = new ScoreBook(sqlOf(this.ctx.storage));

  list(key: string, route: RouteId, car: CarId | undefined, road: Road, cls?: CarClass) { return this.book.list(key, route, car, road, cls); }
  blocked() { return this.book.blockedKeys(); }
  show(key: string, show: boolean) { return this.book.show(key, show); }
  start(key: string, kind: ScoredKind, car: CarId, route: RouteId, road: Road, setup?: SetupId) { return this.book.start(key, kind, car, Date.now(), route, road, setup); }
  progress(key: string, run: string, metres: number, points: number) { this.book.progress(key, run, metres, points, Date.now()); }
  finish(key: string, run: string, name: string, time: number, points: number, mode?: Mode) { return this.book.finish(key, run, name, time, points, Date.now(), mode); }
  awasList(key: string) { return this.book.awasList(key); }
  awas(key: string, name: string, car: CarId, kmh: number) { return this.book.awas(key, name, car, kmh, Date.now()); }
  race(result: RaceResult) { return { ...this.book.race(result, Date.now()), away: this.book.blockedKeys() }; }
  owner(request: OwnerRequest) { return this.book.owner(request); }
}

/** One room. Idle and racing rooms can hibernate between requests. A pursuit uses a timer only while its countdown or simulation is active. */
export class Room extends DurableObject<Env> {
  private limits = new WeakMap<WebSocket, { all: MessageLimit; profiles: MessageLimit; nextEmote: number }>();
  /** Waiting for the lobby. */
  private arriving = new Set<WebSocket>();
  private race = new RoomRace(this.ctx.storage.kv.get<Race>("race"), this.ctx.storage.kv.get<Evening>("evening"));
  private chase = this.loadChase();
  private chaseTimer: ReturnType<typeof setInterval> | null = null;
  private chaseViewAt = 0;
  private chaseTrafficAt = 0;
  private chaseSaveAt = 0;
  private chaseProfiles = new Map<number, string>();
  private eveningKept = this.race.evening;

  private loadChase() {
    const saved = this.ctx.storage.kv.get<ChaseSave>("chase");
    return saved ? new Chase(saved.mode, saved) : null;
  }

  private presented(seat: Seat): Player {
    const role = this.chase?.state.entries.find(person => person.token === seat.token)?.role;
    const usePolice = this.chase?.active && role === "police";
    return playerOf(usePolice ? { ...seat, build: policeCode, plate: "POLIS", setup: "modded" } : seat);
  }

  private tellChase(now: number, force = false) {
    const chase = this.chase;
    if (!chase) return;
    const seats = this.seated();
    if (!seats.length && !chase.active) {
      this.closeChase();
      return;
    }
    if (force || now >= this.chaseViewAt) {
      this.chaseViewAt = now + 250;
      const word = JSON.stringify({ t: "chase", chase: chase.view(now) } satisfies ServerMessage);
      for (const { socket } of seats) try { socket.send(word); } catch { /* Already gone. */ }
    }
    if (force || now >= this.chaseSaveAt) {
      this.chaseSaveAt = now + 2000;
      this.ctx.storage.kv.put("chase", chase.state);
    }
    const batch = chase.state.phase === "running" && now >= this.chaseTrafficAt ? encodeUnits(chase.traffic(now)) : null;
    if (batch) this.chaseTrafficAt = now + 95;
    for (const { socket, seat } of seats) {
      const player = this.presented(seat);
      if (this.chaseProfiles.get(seat.slot) !== player.build) {
        this.chaseProfiles.set(seat.slot, player.build);
        this.tellOthers(socket, { t: "profile", player });
      }
      if (batch) send(socket, batch);
      for (const hit of chase.takeImpacts(seat.slot)) if (chase.state.phase === "running") send(socket, hit);
    }
    if (force) this.wakeForNext();
  }

  private setupChase(seat: Seat, mode: ChaseMode, now: number) {
    if (this.chase?.active || this.race.next() !== null) return;
    if (this.chase?.state.host && this.chase.state.host !== seat.token && this.everyone().some(other => other.token === this.chase?.state.host)) return;
    if (this.chase?.state.phase === "lobby" && this.chase.state.mode === mode) return;
    this.chase = new Chase(mode);
    this.chase.arrive(seat, now);
    for (const other of this.everyone()) if (other.token !== seat.token) this.chase.arrive(other, now);
    this.tellChase(now, true);
  }

  private closeChase() {
    if (!this.chase) return;
    this.chase = null;
    this.chaseProfiles.clear();
    this.ctx.storage.kv.delete("chase");
    this.watchChase();
    for (const { socket } of this.seated()) send(socket, { t: "chase", chase: null });
  }

  private stepChase() {
    if (!this.chase) return;
    const now = Date.now(), phase = this.chase.state.phase;
    this.chase.step(now);
    this.tellChase(now, phase !== this.chase.state.phase);
    this.watchChase();
  }

  private watchChase() {
    if (this.chase?.active) this.chaseTimer ??= setInterval(() => this.stepChase(), 50);
    else if (this.chaseTimer !== null) {
      clearInterval(this.chaseTimer);
      this.chaseTimer = null;
    }
  }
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
    this.watchChase();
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
    const race = this.race.saved;
    if (race) this.ctx.storage.kv.put("race", race);
    else this.ctx.storage.kv.delete("race");
    const { evening } = this.race;
    if (evening !== this.eveningKept) {
      if (evening) this.ctx.storage.kv.put("evening", evening);
      else this.ctx.storage.kv.delete("evening");
      this.eveningKept = evening;
    }
    this.raceTold = Date.now();
    const view = this.race.view();
    for (const { socket, seat } of this.seated()) send(socket, { t: "race", race: viewFor(view, seat) });
    this.tellPacks();
    this.wakeForNext();
  }

  /** Tells what is new about the packs. They are stored with the race, which changes every 2 s while anyone drives. */
  private tellPacks() {
    const packs = this.race.packNews(Date.now());
    if (packs) for (const { socket, seat } of this.seated()) if (seat.packs) send(socket, { t: "packs", packs });
  }

  /** When the results of this room are thrown away. Null when there are none. */
  private listUntil() {
    return this.ctx.storage.kv.get<number>("listUntil") ?? null;
  }

  /** The results of this room's races, without the players the owner has blocked. */
  scores(viewer: string, blocked: string[], route: RouteId, car: CarId | undefined, road: Road, cls?: CarClass): ScoreLists {
    // A room without any stays without a table, also when somebody invents its name.
    if (this.listUntil() === null) return { time: { rows: [], own: null, of: 0 }, drift: { rows: [], own: null, of: 0 } };
    return this.results().lists(viewer, key => blocked.includes(key), undefined, route, car, road, cls);
  }

  private table: ResultTable | null = null;
  private results() {
    return (this.table ??= new ResultTable(sqlOf(this.ctx.storage)));
  }

  /** Puts a finished race on both leaderboards and tells the player. */
  private async score(socket: WebSocket, { key, token, name, build }: Seat, race: number) {
    if (!key) return;
    const fair = this.race.fairResult(token), at = Date.now();
    let news: ScoreNews = { counted: false, why: "unchecked" };
    if (fair) {
      const { kind, route, road, setup, mode, result } = fair, board = boardOf(kind, route, road), car = fair.car ?? carIn(build);
      let known: Awaited<ReturnType<Scores["race"]>> | null = null;
      // The room keeps its own list also when the other one cannot be reached. Told twice, a result counts once.
      for (let tries = 0; tries < 2 && !known; tries++) known = await scoresOf(this.env).race({ key, name, kind, route, road, car, setup, mode, result }).catch(() => null);
      if (known?.blocked) news = { counted: false, why: "blocked" };
      else {
        const table = this.results(), away = (other: string) => !!known?.away.includes(other);
        const room = table.put(board, { key, number: known?.number ?? null, name, car, setup, mode, result, at }), cls = table.classFor(board, car, setup);
        this.ctx.storage.kv.put("listUntil", at + ROOM_LIST_MS);
        this.wakeForNext();
        room.place = table.placeOf(board, key, away);
        const inClass = cls && { cls, global: known?.inClass ?? null, room: table.classStanding(board, key, cls, result, away) };
        news = { counted: true, global: known?.standing ?? null, room, ...(!known && { missed: true }), ...(inClass && { inClass }) };
      }
    }
    send(socket, { t: "scored", race, news });
  }

  /** An alarm that comes too early only looks and sets the next one. That costs less than moving it each time. */
  private wakeForNext() {
    const next = Math.min(this.race.next() ?? this.listUntil() ?? Infinity,
      this.chase?.active ? this.chase.state.ends : Infinity);
    if (!Number.isFinite(next) || (this.wakes !== null && this.wakes <= next)) return;
    this.wakes = next;
    this.ctx.waitUntil(this.ctx.storage.setAlarm(next));
  }

  async alarm() {
    this.wakes = null;
    this.stepChase();
    const until = this.listUntil();
    if (until !== null && Date.now() >= until) {
      this.results().clear();
      this.ctx.storage.kv.delete("listUntil");
    }
    if (this.race.tick(this.everyone(), Date.now())) this.raceChanged();
    else {
      this.tellPacks();
      this.wakeForNext();
    }
  }

  /** Messages about another race or at the wrong moment were on their way when it changed, so they are passed over. */
  private hearRace(socket: WebSocket, seat: Seat, message: RaceRequest) {
    const now = Date.now(), { token } = seat;
    if (message.t === "race-progress") {
      if (this.race.progress(message.id, token, message.metres, message.points, now) && now - this.raceTold >= PROGRESS_EVERY_MS) this.raceChanged();
      return;
    }
    if (message.t === "race-pack-claim" || message.t === "race-pack-use" || message.t === "race-pack-touch" || message.t === "race-pack-durian") {
      if (this.race.pack(message, token, now)) this.tellPacks();
      return;
    }
    const changed = message.t === "race-start" ? this.race.start(message.kind, seat, this.everyone(), now, message.route, message.road, { ride: rideIn(message), cls: message.cls })
      : message.t === "race-answer" ? this.race.answer(message.id, seat, message.join, this.everyone(), now, rideIn(message))
      : message.t === "race-leave" ? this.race.leave(message.id, token, now)
      : this.race.finish(message.id, token, message.time, message.points, now, message.mode);
    if (changed && message.t === "race-start") this.closeChase();
    if (changed) this.raceChanged();
    if (changed && message.t === "race-finish") this.ctx.waitUntil(this.score(socket, seat, message.id));
  }

  /** The referee of a pack race sees where every racer is. */
  private watchPacks({ token }: Seat, data: ArrayBuffer) {
    const place = readPlace(data);
    if (place) this.race.see(token, place, Date.now());
    this.tellPacks();
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer) {
    if (attached(socket) === REFUSED) return;
    let limit = this.limits.get(socket);
    // A new build makes every other player put a car together, so there are few of those.
    if (!limit) this.limits.set(socket, (limit = { all: new MessageLimit(), profiles: new MessageLimit(1, 20), nextEmote: 0 }));
    if (!limit.all.take(Date.now())) return this.refuse(socket, CLOSE.tooFast, "too fast");

    const seat = seatOf(socket);
    if (typeof data !== "string") {
      if (data.byteLength !== STATE_BYTES || !seat) return this.refuse(socket, CLOSE.invalid, "invalid");
      new Uint8Array(data)[1] = seat.slot;
      if (this.chase?.active && this.chase.includes(seat.token)) {
        const state = decodeState(data), now = Date.now();
        if (state && this.chase.see(seat.token, state, now)) {
          new DataView(data).setUint32(4, now % 2 ** 32, true);
          this.tellOthers(socket, data);
        } else if (state?.status === "driving") {
          const correction = this.chase.correct(seat.token, now);
          if (correction) send(socket, correction);
        }
        this.watchChase();
        return;
      }
      if (this.race.hasPacks) this.watchPacks(seat, data);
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
      if (message.t === "emote") {
        const now = Date.now();
        if (now < limit.nextEmote) return;
        limit.nextEmote = now + EMOTE_DISPLAY_MS;
        this.tellOthers(socket, { ...message, slot: seat.slot });
        return;
      }
      if (message.t === "chase-setup") {
        if (limit.profiles.take(Date.now())) this.setupChase(seat, message.mode, Date.now());
        return;
      }
      if (message.t === "chase-ready" || message.t === "chase-start" || message.t === "chase-forfeit" || message.t === "chase-grid") {
        if (limit.profiles.take(Date.now()) && this.chase?.ask(message, seat, this.everyone(), Date.now())) {
          this.tellChase(Date.now(), true);
          this.watchChase();
        }
        return;
      }
      const costly = message.t === "profile" || message.t === "race-start" || message.t === "race-answer";
      if (costly && !limit.profiles.take(Date.now())) return this.refuse(socket, CLOSE.tooFast, "too fast");
      if (message.t !== "profile") {
        if (!this.chase?.active) this.hearRace(socket, seat, message);
        return;
      }
      const changed: Seat = { ...seat, name: message.name || seat.name, build: message.build, plate: message.plate, setup: message.setup };
      socket.serializeAttachment(changed);
      this.chase?.profile(changed);
      this.tellOthers(socket, { t: "profile", player: this.presented(changed) });
    }
  }

  private async join(socket: WebSocket, { token, name, build, plate, setup, race, key, wet, packs, classes }: Extract<ClientMessage, { t: "hello" }>) {
    const find = () => takeSeat(this.everyone(), token, [...(this.chase?.held() ?? []), ...this.race.held(Date.now())]);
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
    const seat: Seat = { slot: place.slot, token, name: name || `Driver ${place.slot + 1}`, build, ...(plate && { plate }), ...(setup && { setup }), ...(key && { key }), ...(wet && { wet }), ...(packs && { packs }), ...(classes && { classes }) };
    const players = this.seated().map(other => this.presented(other.seat));
    socket.serializeAttachment(seat);
    const returned = this.race.back(token, race ?? null, Date.now(), seat.slot);
    send(socket, { t: "welcome", slot: seat.slot, players, race: viewFor(this.race.view(), seat), emotes: true, classes: true, chases: true });
    if (seat.packs && this.race.packs) send(socket, { t: "packs", packs: this.race.packs });
    this.chase?.arrive(seat, Date.now());
    this.tellOthers(socket, { t: "join", player: this.presented(seat) });
    this.tellChase(Date.now(), true);
    this.watchChase();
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
    this.chaseProfiles.delete(seat.slot);
    this.chase?.depart(seat.token, Date.now());
    this.tellChase(Date.now(), true);
    this.watchChase();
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
