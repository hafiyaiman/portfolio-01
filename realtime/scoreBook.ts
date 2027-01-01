import { classOf, readRide, type CarClass, type Ride } from "../components/game/garage/carClass.ts";
import type { CarId, SetupId } from "../components/game/garage/catalog.ts";
import { newId } from "../components/game/multiplayer/protocol.ts";
import type { Mode, ScoredKind, Road } from "../components/game/multiplayer/raceMessages.ts";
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

export type Result = { key: string; number: number | null; name: string; car: CarId; /** This and `mode` are not known of results from before the classes and from older pages. */ setup?: SetupId | null; mode?: Mode | null; result: number; at: number };
export type RaceResult = { key: string; name: string; kind: ScoredKind; /** Without one it is of the full climb. */ route?: RouteId; /** Without one it is dry. */ road?: Road; car: CarId; setup?: SetupId | null; mode?: Mode | null; result: number };

/** Dry results of the full climb stay in the table they were always in. The other lists share one, so that a server from before them can still open the first. */
const tableOf = (board: BoardId) => (routeOf(board) === "full" && roadOf(board) === "dry" ? "results" : "route_results");
const TABLES = ["results", "route_results"] as const;
type Kept = Result & { kind: BoardId };

/** Only adds, so that a server from before the columns still runs on the same tables. */
function addColumns(sql: Sql, table: string, ...columns: string[]) {
  const known = sql<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`).map(({ name }) => name);
  for (const column of columns) if (!known.includes(column)) sql(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
}

const emptyBoards = () => Object.fromEntries(BOARDS.map(board => [board, [] as Result[]])) as Record<BoardId, Result[]>;
const isBetter = (board: BoardId, a: number, b: number) => (kindOf(board) === "time" ? a < b : a > b);

/** Who is not to be seen takes no place. */
function placeIn(list: Result[], key: string, hidden?: (key: string) => boolean) {
  let place = 1;
  for (const entry of list) {
    if (entry.key === key) break;
    if (!hidden?.(entry.key)) place++;
  }
  return place;
}

const rowOf = ({ key, number, name, car, setup, mode, result }: Result, i: number, viewer: string): ScoreRow => ({ place: i + 1, name, number, car, ...(setup && { setup }), ...(mode && { mode }), result, ...(key === viewer && { you: true as const }) });

/** The first rows of a list that is in order, and those around the viewer. */
function listFor(viewer: string, seen: Result[], shown: number): ScoreList {
  const at = seen.findIndex(({ key }) => key === viewer);
  const from = at - AROUND, near = at >= shown && { near: seen.slice(from, at + AROUND + 1).map((entry, i) => rowOf(entry, from + i, viewer)) };
  return { rows: seen.slice(0, shown).map((entry, i) => rowOf(entry, i, viewer)), own: at >= shown ? rowOf(seen[at], at, viewer) : null, of: seen.length, ...near };
}

/** The best result of each player, over all cars, in each car and in each setup of a car, for both kinds of race on every route. The column `kind` holds the BoardId. The order is kept in memory, so looking costs no storage. */
export class ResultTable {
  private readonly sql: Sql;
  private readonly classRule: (ride: Ride) => CarClass;
  private readonly order = emptyBoards();
  /** The best in each car, all cars in one list. Whoever is here is in `order` too. */
  private readonly inCars = emptyBoards();
  /** The best in each car and setup, for time only. The class lists are worked out from it, so a car may change its class. */
  private readonly inSetups = emptyBoards();
  /** What the last result has changed in `inSetups`, if anything. */
  private latest: Result | null = null;
  /** Known only from the results over all cars. Written with the next result, since looking must not write. */
  private unsaved: Kept[] = [];

  constructor(sql: Sql, classRule = classOf) {
    this.sql = sql;
    this.classRule = classRule;
    for (const table of TABLES) {
      sql(`CREATE TABLE IF NOT EXISTS ${table} (kind TEXT NOT NULL, key TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, car TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key)) WITHOUT ROWID`);
      addColumns(sql, table, "setup", "mode");
      for (const { kind, ...result } of sql<Result & { kind: BoardId }>(`SELECT kind, key, number, name, car, setup, mode, result, at FROM ${table}`)) this.order[kind]?.push(result);
    }
    sql("CREATE TABLE IF NOT EXISTS car_results (kind TEXT NOT NULL, key TEXT NOT NULL, car TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key, car)) WITHOUT ROWID");
    addColumns(sql, "car_results", "setup", "mode");
    sql("CREATE TABLE IF NOT EXISTS setup_results (kind TEXT NOT NULL, key TEXT NOT NULL, car TEXT NOT NULL, setup TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, mode TEXT, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key, car, setup)) WITHOUT ROWID");
    const cars = sql<Kept>("SELECT kind, key, number, name, car, setup, mode, result, at FROM car_results");
    // A later server may have stored cars and setups that this one does not know.
    const setups = sql<Kept>("SELECT kind, key, number, name, car, setup, mode, result, at FROM setup_results").filter(({ car, setup }) => readRide(car, setup));
    for (const kind of BOARDS) {
      const best = new Map(this.order[kind].map(entry => [entry.key, entry]));
      // An older server may have been at work since: it renames and removes in the other tables only.
      for (const { kind: board, ...result } of cars) {
        const known = board === kind && best.get(result.key);
        if (known) this.inCars[kind].push({ ...result, name: known.name, number: known.number });
      }
      const kept = new Map(this.inCars[kind].map(entry => [`${entry.key} ${entry.car}`, entry]));
      for (const { kind: board, ...result } of setups) {
        const known = board === kind && best.get(result.key), inCar = kept.get(`${result.key} ${result.car}`);
        // Better than the best over all cars or in its own car: an older server has removed it there.
        if (known && inCar && ![known, inCar].some(one => isBetter(kind, result.result, one.result))) this.inSetups[kind].push({ ...result, name: known.name, number: known.number });
      }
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

  put(kind: BoardId, result: Result): Standing {
    // Without a setup or mode, none may stay from the result before.
    const next = { ...result, setup: result.setup ?? null, mode: result.mode ?? null };
    for (const entry of this.unsaved) this.saveInCar(entry);
    this.unsaved = [];
    const list = this.order[kind], old = list.find(({ key }) => key === next.key), improved = !old || isBetter(kind, next.result, old.result);
    this.rename(next.key, next.name, next.number);
    // Only an older server leaves these behind, when it removes a player. They must not come back with this result.
    if (improved) this.sql("DELETE FROM setup_results WHERE kind = ? AND key = ? AND result < ?", kind, next.key, old?.result ?? Number.MAX_VALUE);
    const inCar = this.inCars[kind].find(({ key, car }) => key === next.key && car === next.car);
    if (!inCar || isBetter(kind, next.result, inCar.result)) {
      const entry = { ...next, number: next.number ?? old?.number ?? null };
      if (inCar) Object.assign(inCar, entry);
      else this.inCars[kind].push(entry);
      this.saveInCar({ ...entry, kind });
      this.sort(kind);
    }
    this.latest = null;
    if (kindOf(kind) === "time" && next.setup) {
      const inSetup = this.inSetups[kind].find(({ key, car, setup }) => key === next.key && car === next.car && setup === next.setup);
      if (!inSetup || isBetter(kind, next.result, inSetup.result)) {
        this.latest = Object.assign(inSetup ?? {}, next, { number: next.number ?? old?.number ?? null });
        if (!inSetup) this.inSetups[kind].push(this.latest);
        this.saveInSetup({ ...this.latest, kind });
        this.sort(kind);
      }
    }
    if (improved) {
      if (old) Object.assign(old, next, { number: next.number ?? old.number });
      else list.push({ ...next });
      this.sort(kind);
      const { key, number, name, car, setup, mode, result, at } = old ?? next;
      this.sql(`INSERT OR REPLACE INTO ${tableOf(kind)} (kind, key, number, name, car, setup, mode, result, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, kind, key, number, name, car, setup ?? null, mode ?? null, result, at);
    }
    return { place: this.placeOf(kind, next.key), best: improved ? next.result : old!.result, improved };
  }

  /** Gives the results of a player this name, and the number if it is known. */
  rename(key: string, name: string, number: number | null) {
    const renamed = <R extends Result>(entries: R[]) => entries
      .filter(entry => entry.key === key && (entry.name !== name || entry.number !== (number ?? entry.number)))
      .map(entry => Object.assign(entry, { name, number: number ?? entry.number }));
    for (const kind of BOARDS) {
      for (const entry of renamed(this.order[kind])) this.sql(`UPDATE ${tableOf(kind)} SET name = ?, number = ? WHERE kind = ? AND key = ?`, entry.name, entry.number, kind, key);
      for (const entry of renamed(this.inCars[kind])) this.saveInCar({ ...entry, kind });
      for (const entry of renamed(this.inSetups[kind])) this.saveInSetup({ ...entry, kind });
    }
    renamed(this.unsaved);
  }

  /** The class whose list a result belongs to. Null for drift, and when the setup is not known. */
  classFor(kind: BoardId, car: CarId, setup?: SetupId | null): CarClass | null {
    return kindOf(kind) === "time" && setup ? this.classRule({ car, setup }) : null;
  }

  /** The best of each player in the cars of a class, best first. */
  private inClass(kind: BoardId, cls: CarClass): Result[] {
    const seen = new Set<string>();
    return this.inSetups[kind].filter(({ key, car, setup }) => this.classFor(kind, car, setup) === cls && !seen.has(key) && seen.add(key));
  }

  /** Where the result that was put last leaves its player among the cars of its class. */
  classStanding(board: BoardId, key: string, cls: CarClass, result: number, hidden?: (key: string) => boolean): Standing {
    const list = this.inClass(board, cls), own = list.find(entry => entry.key === key);
    return { place: placeIn(list, key, hidden), best: own?.result ?? result, improved: !!own && own === this.latest };
  }

  /** Without the players who are not to be seen. With a car, the best of each player in that car, and with a class in the cars of that class. */
  lists(viewer: string, hidden?: (key: string) => boolean, shown = SHOWN, route: RouteId = "full", inCar?: CarId, road: Road = "dry", cls?: CarClass): ScoreLists {
    const list = (kind: BoardId): ScoreList => {
      const all = cls ? this.inClass(kind, cls) : inCar ? this.inCars[kind].filter(({ car }) => car === inCar) : this.order[kind], seen = hidden ? all.filter(({ key }) => !hidden(key)) : all;
      return listFor(viewer, seen, shown);
    };
    return { time: list(boardOf("time", route, road)), drift: list(boardOf("drift", route, road)) };
  }

  placeOf(kind: BoardId, key: string, hidden?: (key: string) => boolean) {
    return placeIn(this.order[kind], key, hidden);
  }

  remove(key: string, only?: BoardId) {
    for (const kind of BOARDS) {
      if (only && only !== kind) continue;
      for (const boards of [this.order, this.inCars, this.inSetups]) boards[kind] = boards[kind].filter(entry => entry.key !== key);
      for (const table of [tableOf(kind), "car_results", "setup_results"]) this.sql(`DELETE FROM ${table} WHERE kind = ? AND key = ?`, kind, key);
    }
    this.unsaved = this.unsaved.filter(entry => entry.key !== key || (only && only !== entry.kind));
  }

  clear() {
    for (const kind of BOARDS) { this.order[kind] = []; this.inCars[kind] = []; this.inSetups[kind] = []; }
    this.unsaved = [];
    for (const table of [...TABLES, "car_results", "setup_results"]) this.sql(`DELETE FROM ${table}`);
  }

  private saveInCar({ kind, key, car, number, name, setup, mode, result, at }: Kept) {
    this.sql("INSERT OR REPLACE INTO car_results (kind, key, car, number, name, setup, mode, result, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", kind, key, car, number, name, setup ?? null, mode ?? null, result, at);
  }

  private saveInSetup({ kind, key, car, setup, number, name, mode, result, at }: Kept) {
    this.sql("INSERT OR REPLACE INTO setup_results (kind, key, car, setup, number, name, mode, result, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", kind, key, car, setup ?? null, number, name, mode ?? null, result, at);
  }

  private sort(kind: BoardId) {
    for (const boards of [this.order, this.inCars, this.inSetups]) boards[kind].sort((a, b) => (kindOf(kind) === "time" ? a.result - b.result : b.result - a.result) || a.at - b.at);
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
type Run = { key: string; id: string; kind: BoardId; car: CarId; setup: SetupId | null; began: number; metres: number; points: number; at: number; fair: number };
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
    addColumns(sql, "runs", "setup");
    for (const player of sql<Player>("SELECT key, number, name, hidden, blocked FROM players")) this.players.set(player.key, player);
    this.results = new ResultTable(sql);
    this.speeds = new SpeedTable(sql);
  }

  list(key: string, route: RouteId = "full", car?: CarId, road: Road = "dry", cls?: CarClass): ListReply {
    return { global: this.results.lists(key, this.hidden, SHOWN, route, car, road, cls), shown: !this.hidden(key), road, classes: true, ...(cls && { cls }) };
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

  start(key: string, kind: ScoredKind, car: CarId, now: number, route: RouteId = "full", road: Road = "dry", setup?: SetupId): string {
    const id = newId();
    // This reads every run, so not each time.
    if (now - this.swept >= SWEEP_EVERY_MS) {
      this.swept = now;
      this.sql("DELETE FROM runs WHERE began < ?", now - RUN_FORGOTTEN_MS);
    }
    this.sql("INSERT OR REPLACE INTO runs (key, id, kind, car, setup, began, metres, points, at, fair) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 1)", key, id, boardOf(kind, route, road), car, setup ?? null, now, START_METRES, now);
    return id;
  }

  progress(key: string, id: string, metres: number, points: number, now: number) {
    const run = this.runOf(key, id);
    if (!run || metres < run.metres + CLOSEST_REPORT) return;
    const route = routeOf(run.kind), fair = run.fair && metres < finishOf(route) && possible(run, { metres, points, at: now }, run.began, route) ? 1 : 0;
    this.sql("UPDATE runs SET metres = ?, points = ?, at = ?, fair = ? WHERE key = ?", metres, points, now, fair, key);
  }

  finish(key: string, id: string, name: string, time: number, points: number, now: number, mode?: Mode): ScoreNews {
    const run = this.runOf(key, id);
    if (!run) return { counted: false, why: "unchecked" };
    this.sql("DELETE FROM runs WHERE key = ?", key);
    const { car, setup, began, fair } = run, kind = kindOf(run.kind), route = routeOf(run.kind), finish = finishOf(route), passed = now - began;
    if (!fair || time < soonest(finish, route) || time > passed + LATE_MS || !possible(run, { metres: finish, points, at: now }, began, route)) return { counted: false, why: "unchecked" };
    // The game's clock stands still in the menu, and this one does not.
    if (time < passed - LATE_MS) return { counted: false, why: "paused" };
    if (kind === "drift" && points < 1) return { counted: false, why: "points" };
    const { blocked, standing, inClass } = this.race({ key, name, kind, route, road: roadOf(run.kind), car, setup, mode, result: kind === "time" ? time : points }, now);
    if (blocked) return { counted: false, why: "blocked" };
    const cls = this.results.classFor(run.kind, car, setup);
    return { counted: true, global: standing, room: null, ...(cls && { inClass: { cls, global: inClass, room: null } }) };
  }

  /** A result that has been checked. `standing` is null for who does not want to be shown, and `inClass` also when the result has no class. */
  race({ key, name, kind, route = "full", road = "dry", car, setup, mode, result }: RaceResult, now: number): { number: number; blocked: boolean; standing: Standing | null; inClass: Standing | null } {
    const player = { ...this.playerOf(key), name }, { number } = player, board = boardOf(kind, route, road);
    if (player.blocked) return { number, blocked: true, standing: null, inClass: null };
    this.change(player);
    const standing = this.results.put(board, { key, number, name, car, setup, mode, result, at: now }), cls = this.results.classFor(board, car, setup);
    if (player.hidden) return { number, blocked: false, standing: null, inClass: null };
    return {
      number, blocked: false, standing: { ...standing, place: this.results.placeOf(board, key, this.hidden) },
      inClass: cls && this.results.classStanding(board, key, cls, result, this.hidden),
    };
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
    this.results.rename(key, name, player.number);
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
