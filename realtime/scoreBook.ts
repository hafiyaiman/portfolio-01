import type { CarId } from "../components/game/garage/catalog.ts";
import { newId } from "../components/game/multiplayer/protocol.ts";
import type { ScoredKind, Road } from "../components/game/multiplayer/raceMessages.ts";
import { boardOf, BOARDS, finishOf, kindOf, roadOf, routeOf, START_METRES, type BoardId, type RouteId } from "../components/game/multiplayer/raceRoutes.ts";
import type { AwasReply, ListReply, OwnerRequest, ScoreList, ScoreLists, ScoreNews, ScoreRow, Standing } from "../components/game/multiplayer/scoreMessages.ts";
import { believable } from "../components/game/awas/awasRule.ts";
import { possible, soonest } from "./scoreRules.ts";

/** Runs one statement and returns its rows. */
export type Sql = <T>(query: string, ...values: (string | number | null)[]) => T[];

const SHOWN = 50;
/** For a player further down, so many above and below them. */
const AROUND = 2;
const RUN_FORGOTTEN_MS = 3_600_000, SWEEP_EVERY_MS = 600_000;
/** The game reports every kilometre, so anything closer is not from it. */
const CLOSEST_REPORT = 500;
/** How late a word about the start or the finish may arrive. A longer gap means that the game was paused. */
const LATE_MS = 10_000;
/** Players who asked to be hidden and have not driven. Real ones are few, invented ones without end. */
const MOST_UNKNOWN = 1000;

export type Result = { key: string; number: number | null; name: string; car: CarId; result: number; at: number };
export type RaceResult = { key: string; name: string; kind: ScoredKind; /** Without one it is of the full climb. */ route?: RouteId; /** Without one it is dry. */ road?: Road; car: CarId; result: number };

/** Dry results of the full climb stay in the table they were always in. The other lists share one, so that a server from before them can still open the first. */
const tableOf = (board: BoardId) => (routeOf(board) === "full" && roadOf(board) === "dry" ? "results" : "route_results");
const TABLES = ["results", "route_results"] as const;
type Kept = Result & { kind: BoardId };

const emptyBoards = () => Object.fromEntries(BOARDS.map(board => [board, [] as Result[]])) as Record<BoardId, Result[]>;
const isBetter = (board: BoardId, a: number, b: number) => (kindOf(board) === "time" ? a < b : a > b);

const rowOf = ({ key, number, name, car, result }: Result, i: number, viewer: string): ScoreRow => ({ place: i + 1, name, number, car, result, ...(key === viewer && { you: true as const }) });

/** The first rows of a list that is in order, and those around the viewer. */
function listFor(viewer: string, seen: Result[], shown: number): ScoreList {
  const at = seen.findIndex(({ key }) => key === viewer);
  const from = at - AROUND, near = at >= shown && { near: seen.slice(from, at + AROUND + 1).map((entry, i) => rowOf(entry, from + i, viewer)) };
  return { rows: seen.slice(0, shown).map((entry, i) => rowOf(entry, i, viewer)), own: at >= shown ? rowOf(seen[at], at, viewer) : null, of: seen.length, ...near };
}

/** The best result of each player, over all cars and in each car, for both kinds of race on every route. The column `kind` holds the BoardId. The order is kept in memory, so looking costs no storage. */
export class ResultTable {
  private readonly sql: Sql;
  private readonly order = emptyBoards();
  /** The best in each car, all cars in one list. Whoever is here is in `order` too. */
  private readonly inCars = emptyBoards();
  /** Known only from the results over all cars. Written with the next result, since looking must not write. */
  private unsaved: Kept[] = [];

  constructor(sql: Sql) {
    this.sql = sql;
    for (const table of TABLES) {
      sql(`CREATE TABLE IF NOT EXISTS ${table} (kind TEXT NOT NULL, key TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, car TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key)) WITHOUT ROWID`);
      for (const { kind, ...result } of sql<Result & { kind: BoardId }>(`SELECT kind, key, number, name, car, result, at FROM ${table}`)) this.order[kind]?.push(result);
    }
    sql("CREATE TABLE IF NOT EXISTS car_results (kind TEXT NOT NULL, key TEXT NOT NULL, car TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key, car)) WITHOUT ROWID");
    const cars = sql<Kept>("SELECT kind, key, number, name, car, result, at FROM car_results");
    for (const kind of BOARDS) {
      const best = new Map(this.order[kind].map(entry => [entry.key, entry]));
      // An older server may have been at work since: it renames and removes in the other tables only.
      for (const { kind: board, ...result } of cars) {
        const known = board === kind && best.get(result.key);
        if (known) this.inCars[kind].push({ ...result, name: known.name, number: known.number });
      }
      const kept = new Map(this.inCars[kind].map(entry => [`${entry.key} ${entry.car}`, entry]));
      for (const entry of this.order[kind]) {
        const old = kept.get(`${entry.key} ${entry.car}`);
        if (old && !isBetter(kind, entry.result, old.result)) continue;
        if (old) Object.assign(old, entry);
        else this.inCars[kind].push({ ...entry });
        this.unsaved.push({ ...entry, kind });
      }
      this.sort(kind);
    }
  }

  put(kind: BoardId, next: Result): Standing {
    for (const entry of this.unsaved) this.saveInCar(entry);
    this.unsaved = [];
    const list = this.order[kind], old = list.find(({ key }) => key === next.key), improved = !old || isBetter(kind, next.result, old.result);
    for (const other of BOARDS) for (const entry of this.order[other]) if (entry.key === next.key && (entry.name !== next.name || entry.number !== (next.number ?? entry.number))) {
      entry.name = next.name;
      entry.number = next.number ?? entry.number;
      this.sql(`UPDATE ${tableOf(other)} SET name = ?, number = ? WHERE kind = ? AND key = ?`, entry.name, entry.number, other, entry.key);
    }
    for (const other of BOARDS) for (const entry of this.inCars[other]) if (entry.key === next.key && (entry.name !== next.name || entry.number !== (next.number ?? entry.number))) {
      entry.name = next.name;
      entry.number = next.number ?? entry.number;
      this.saveInCar({ ...entry, kind: other });
    }
    const inCar = this.inCars[kind].find(({ key, car }) => key === next.key && car === next.car);
    if (!inCar || isBetter(kind, next.result, inCar.result)) {
      const entry = { ...next, number: next.number ?? old?.number ?? null };
      if (inCar) Object.assign(inCar, entry);
      else this.inCars[kind].push(entry);
      this.saveInCar({ ...entry, kind });
      this.sort(kind);
    }
    if (improved) {
      if (old) Object.assign(old, next, { number: next.number ?? old.number });
      else list.push({ ...next });
      this.sort(kind);
      const { key, number, name, car, result, at } = old ?? next;
      this.sql(`INSERT OR REPLACE INTO ${tableOf(kind)} (kind, key, number, name, car, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)`, kind, key, number, name, car, result, at);
    }
    return { place: this.placeOf(kind, next.key), best: improved ? next.result : old!.result, improved };
  }

  /** Without the players who are not to be seen. With a car, the best of each player in that car. */
  lists(viewer: string, hidden?: (key: string) => boolean, shown = SHOWN, route: RouteId = "full", inCar?: CarId, road: Road = "dry"): ScoreLists {
    const list = (kind: BoardId): ScoreList => {
      const all = inCar ? this.inCars[kind].filter(({ car }) => car === inCar) : this.order[kind], seen = hidden ? all.filter(({ key }) => !hidden(key)) : all;
      return listFor(viewer, seen, shown);
    };
    return { time: list(boardOf("time", route, road)), drift: list(boardOf("drift", route, road)) };
  }

  placeOf(kind: BoardId, key: string, hidden?: (key: string) => boolean) {
    let place = 1;
    for (const entry of this.order[kind]) {
      if (entry.key === key) break;
      if (!hidden?.(entry.key)) place++;
    }
    return place;
  }

  remove(key: string, only?: BoardId) {
    for (const kind of BOARDS) {
      if (only && only !== kind) continue;
      for (const boards of [this.order, this.inCars]) boards[kind] = boards[kind].filter(entry => entry.key !== key);
      for (const table of [tableOf(kind), "car_results"]) this.sql(`DELETE FROM ${table} WHERE kind = ? AND key = ?`, kind, key);
    }
    this.unsaved = this.unsaved.filter(entry => entry.key !== key || (only && only !== entry.kind));
  }

  clear() {
    for (const kind of BOARDS) { this.order[kind] = []; this.inCars[kind] = []; }
    this.unsaved = [];
    for (const table of [...TABLES, "car_results"]) this.sql(`DELETE FROM ${table}`);
  }

  private saveInCar({ kind, key, car, number, name, result, at }: Kept) {
    this.sql("INSERT OR REPLACE INTO car_results (kind, key, car, number, name, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)", kind, key, car, number, name, result, at);
  }

  private sort(kind: BoardId) {
    for (const boards of [this.order, this.inCars]) boards[kind].sort((a, b) => (kindOf(kind) === "time" ? a.result - b.result : b.result - a.result) || a.at - b.at);
  }
}

type Speed = Pick<Result, "key" | "car" | "result" | "at">;
/** The top speed of each player at the AWAS cameras, the fastest first. Names are those of the players and so never old. */
class SpeedTable {
  private readonly sql: Sql;
  private order: Speed[];

  constructor(sql: Sql) {
    this.sql = sql;
    sql("CREATE TABLE IF NOT EXISTS speeds (key TEXT PRIMARY KEY, car TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID");
    this.order = sql<Speed>("SELECT key, car, result, at FROM speeds ORDER BY result DESC, at");
  }

  put(next: Speed): { best: number; improved: boolean } {
    const old = this.order.find(({ key }) => key === next.key);
    if (old && old.result >= next.result) return { best: old.result, improved: false };
    this.order = [...this.order.filter(entry => entry !== old), next].sort((a, b) => b.result - a.result || a.at - b.at);
    this.sql("INSERT OR REPLACE INTO speeds (key, car, result, at) VALUES (?, ?, ?, ?)", next.key, next.car, next.result, next.at);
    return { best: next.result, improved: true };
  }

  all(): readonly Speed[] { return this.order; }

  remove(key: string) {
    this.order = this.order.filter(entry => entry.key !== key);
    this.sql("DELETE FROM speeds WHERE key = ?", key);
  }
}

type Player = { key: string; number: number; name: string; hidden: number; blocked: number };
type Run = { key: string; id: string; kind: BoardId; car: CarId; began: number; metres: number; points: number; at: number; fair: number };
type OwnerReply = { done: boolean; time: ScoreRow[]; drift: ScoreRow[]; blocked: { number: number; name: string }[] };

/** Everyone's results, who they belong to, and the runs being driven alone. */
export class ScoreBook {
  private readonly sql: Sql;
  private readonly random: () => number;
  private readonly results: ResultTable;
  private readonly speeds: SpeedTable;
  private readonly players = new Map<string, Player>();
  private swept = -Infinity;
  private readonly hidden = (key: string) => !!this.players.get(key)?.hidden;

  constructor(sql: Sql, random = Math.random) {
    this.sql = sql;
    this.random = random;
    sql("CREATE TABLE IF NOT EXISTS players (key TEXT PRIMARY KEY, number INTEGER NOT NULL UNIQUE, name TEXT NOT NULL, hidden INTEGER NOT NULL, blocked INTEGER NOT NULL) WITHOUT ROWID");
    sql("CREATE TABLE IF NOT EXISTS runs (key TEXT PRIMARY KEY, id TEXT NOT NULL, kind TEXT NOT NULL, car TEXT NOT NULL, began INTEGER NOT NULL, metres REAL NOT NULL, points REAL NOT NULL, at INTEGER NOT NULL, fair INTEGER NOT NULL) WITHOUT ROWID");
    for (const player of sql<Player>("SELECT key, number, name, hidden, blocked FROM players")) this.players.set(player.key, player);
    this.results = new ResultTable(sql);
    this.speeds = new SpeedTable(sql);
  }

  list(key: string, route: RouteId = "full", car?: CarId, road: Road = "dry"): ListReply {
    return { global: this.results.lists(key, this.hidden, SHOWN, route, car, road), shown: !this.hidden(key), road };
  }

  /** Who the owner has blocked. Only for the server itself: these are the players' secrets. */
  blockedKeys(): string[] {
    return [...this.players.values()].filter(({ blocked }) => blocked).map(({ key }) => key);
  }

  /** False when there is no more place for players who have not driven. */
  show(key: string, show: boolean): boolean {
    const known = this.players.get(key);
    // Everyone is shown until they say otherwise.
    if (!known && show) return true;
    if (!known && [...this.players.values()].filter(({ name }) => !name).length >= MOST_UNKNOWN) return false;
    this.change({ ...(known ?? this.playerOf(key)), hidden: show ? 0 : 1 });
    return true;
  }

  start(key: string, kind: ScoredKind, car: CarId, now: number, route: RouteId = "full", road: Road = "dry"): string {
    const id = newId();
    // This reads every run, so not each time.
    if (now - this.swept >= SWEEP_EVERY_MS) {
      this.swept = now;
      this.sql("DELETE FROM runs WHERE began < ?", now - RUN_FORGOTTEN_MS);
    }
    this.sql("INSERT OR REPLACE INTO runs (key, id, kind, car, began, metres, points, at, fair) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1)", key, id, boardOf(kind, route, road), car, now, START_METRES, now);
    return id;
  }

  progress(key: string, id: string, metres: number, points: number, now: number) {
    const run = this.runOf(key, id);
    if (!run || metres < run.metres + CLOSEST_REPORT) return;
    const route = routeOf(run.kind), fair = run.fair && metres < finishOf(route) && possible(run, { metres, points, at: now }, run.began, route) ? 1 : 0;
    this.sql("UPDATE runs SET metres = ?, points = ?, at = ?, fair = ? WHERE key = ?", metres, points, now, fair, key);
  }

  finish(key: string, id: string, name: string, time: number, points: number, now: number): ScoreNews {
    const run = this.runOf(key, id);
    if (!run) return { counted: false, why: "unchecked" };
    this.sql("DELETE FROM runs WHERE key = ?", key);
    const { car, began, fair } = run, kind = kindOf(run.kind), route = routeOf(run.kind), finish = finishOf(route), passed = now - began;
    if (!fair || time < soonest(finish, route) || time > passed + LATE_MS || !possible(run, { metres: finish, points, at: now }, began, route)) return { counted: false, why: "unchecked" };
    // The game's clock stands still in the menu, and this one does not.
    if (time < passed - LATE_MS) return { counted: false, why: "paused" };
    if (kind === "drift" && points < 1) return { counted: false, why: "points" };
    const { blocked, standing } = this.race({ key, name, kind, route, road: roadOf(run.kind), car, result: kind === "time" ? time : points }, now);
    return blocked ? { counted: false, why: "blocked" } : { counted: true, global: standing, room: null };
  }

  /** A result that has been checked. `standing` is null for who does not want to be shown. */
  race({ key, name, kind, route = "full", road = "dry", car, result }: RaceResult, now: number): { number: number; blocked: boolean; standing: Standing | null } {
    const player = { ...this.playerOf(key), name }, { number } = player, board = boardOf(kind, route, road);
    if (player.blocked) return { number, blocked: true, standing: null };
    this.change(player);
    const standing = this.results.put(board, { key, number, name, car, result, at: now });
    return { number, blocked: false, standing: player.hidden ? null : { ...standing, place: this.results.placeOf(board, key, this.hidden) } };
  }

  private fastest(): Result[] {
    return this.speeds.all().filter(({ key }) => !this.hidden(key)).map(speed => { const { name, number } = this.playerOf(speed.key); return { ...speed, name, number }; });
  }

  awasList(key: string): AwasReply {
    return { speeds: listFor(key, this.fastest(), SHOWN), shown: !this.hidden(key) };
  }

  /** A speed that a camera has caught. The server cannot see the car, so it only refuses what no car can do. */
  awas(key: string, name: string, car: CarId, kmh: number, now: number): ScoreNews {
    if (!believable(car, kmh)) return { counted: false, why: "unchecked" };
    const player = { ...this.playerOf(key), name };
    if (player.blocked) return { counted: false, why: "blocked" };
    this.change(player);
    const kept = this.speeds.put({ key, car, result: Math.round(kmh * 10) / 10, at: now });
    return { counted: true, global: player.hidden ? null : { ...kept, place: this.fastest().findIndex(entry => entry.key === key) + 1 }, room: null };
  }

  owner({ route = "full", road = "dry", ...request }: Pick<OwnerRequest, "act"> & { number?: number; kind?: ScoredKind; route?: RouteId; road?: Road }): OwnerReply {
    const player = [...this.players.values()].find(({ number }) => number === request.number);
    if (player) {
      if (request.act === "block" || request.act === "unblock") this.change({ ...player, blocked: request.act === "block" ? 1 : 0 });
      if (request.act === "block" || request.act === "remove") this.results.remove(player.key, request.act === "remove" && request.kind ? boardOf(request.kind, route, road) : undefined);
      if (request.act === "block" || (request.act === "remove" && !request.kind)) this.speeds.remove(player.key);
    }
    const { time, drift } = this.results.lists("", undefined, Infinity, route, undefined, road);
    return {
      done: request.act === "list" || !!player, time: time.rows, drift: drift.rows,
      blocked: [...this.players.values()].filter(({ blocked }) => blocked).map(({ number, name }) => ({ number, name })),
    };
  }

  private runOf(key: string, id: string): Run | undefined {
    return this.sql<Run>("SELECT * FROM runs WHERE key = ? AND id = ?", key, id)[0];
  }

  private playerOf(key: string): Player {
    return this.players.get(key) ?? { key, number: this.freeNumber(), name: "", hidden: 0, blocked: 0 };
  }

  private change(player: Player) {
    const { key, number, name, hidden, blocked } = player, old = this.players.get(key);
    if (old && old.name === name && old.hidden === hidden && old.blocked === blocked) return;
    this.players.set(key, player);
    this.sql("INSERT OR REPLACE INTO players (key, number, name, hidden, blocked) VALUES (?, ?, ?, ?, ?)", key, number, name, hidden, blocked);
  }

  /** Four digits, and more once those are getting scarce. */
  private freeNumber(): number {
    const taken = new Set([...this.players.values()].map(({ number }) => number));
    for (let most = 10_000; ; most *= 10) for (let i = 0; i < 20; i++) {
      const number = most / 10 + Math.floor(this.random() * most * 0.9);
      if (!taken.has(number)) return number;
    }
  }
}
