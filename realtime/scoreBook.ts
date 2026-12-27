import type { CarId } from "../components/game/garage/catalog.ts";
import { newRoomCode } from "../components/game/multiplayer/protocol.ts";
import { FINISH_METRES, START_METRES, type RaceKind } from "../components/game/multiplayer/raceMessages.ts";
import type { ListReply, OwnerRequest, ScoreList, ScoreLists, ScoreNews, ScoreRow, Standing } from "../components/game/multiplayer/scoreMessages.ts";
import { possible, soonest } from "./scoreRules.ts";

/** Runs one statement and returns its rows. */
export type Sql = <T>(query: string, ...values: (string | number | null)[]) => T[];

const SHOWN = 50;
const RUN_FORGOTTEN_MS = 3_600_000, SWEEP_EVERY_MS = 600_000;
/** The game reports every kilometre, so anything closer is not from it. */
const CLOSEST_REPORT = 500;
/** How late a word about the start or the finish may arrive. A longer gap means that the game was paused. */
const LATE_MS = 10_000;
/** Players who asked to be hidden and have not driven. Real ones are few, invented ones without end. */
const MOST_UNKNOWN = 1000;
const KINDS = ["time", "drift"] as const;

export type Result = { key: string; number: number | null; name: string; car: CarId; result: number; at: number };
export type RaceResult = { key: string; name: string; kind: RaceKind; car: CarId; result: number };

const isBetter = (kind: RaceKind, a: number, b: number) => (kind === "time" ? a < b : a > b);

/** The best result of each player, for both kinds. The order is kept in memory, so looking costs no storage. */
export class ResultTable {
  private readonly sql: Sql;
  private readonly order: Record<RaceKind, Result[]> = { time: [], drift: [] };

  constructor(sql: Sql) {
    this.sql = sql;
    sql("CREATE TABLE IF NOT EXISTS results (kind TEXT NOT NULL, key TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, car TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key)) WITHOUT ROWID");
    for (const { kind, ...result } of sql<Result & { kind: RaceKind }>("SELECT kind, key, number, name, car, result, at FROM results")) this.order[kind].push(result);
    for (const kind of KINDS) this.sort(kind);
  }

  put(kind: RaceKind, next: Result): Standing {
    const list = this.order[kind], old = list.find(({ key }) => key === next.key), improved = !old || isBetter(kind, next.result, old.result);
    for (const other of KINDS) for (const entry of this.order[other]) if (entry.key === next.key && (entry.name !== next.name || entry.number !== (next.number ?? entry.number))) {
      entry.name = next.name;
      entry.number = next.number ?? entry.number;
      this.sql("UPDATE results SET name = ?, number = ? WHERE kind = ? AND key = ?", entry.name, entry.number, other, entry.key);
    }
    if (improved) {
      if (old) Object.assign(old, next, { number: next.number ?? old.number });
      else list.push({ ...next });
      this.sort(kind);
      const { key, number, name, car, result, at } = old ?? next;
      this.sql("INSERT OR REPLACE INTO results (kind, key, number, name, car, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)", kind, key, number, name, car, result, at);
    }
    return { place: this.placeOf(kind, next.key), best: improved ? next.result : old!.result, improved };
  }

  /** Without the players who are not to be seen. */
  lists(viewer: string, hidden?: (key: string) => boolean, shown = SHOWN): ScoreLists {
    const list = (kind: RaceKind): ScoreList => {
      const seen = hidden ? this.order[kind].filter(({ key }) => !hidden(key)) : this.order[kind];
      const row = ({ key, number, name, car, result }: Result, i: number): ScoreRow => ({ place: i + 1, name, number, car, result, ...(key === viewer && { you: true as const }) });
      const at = seen.findIndex(({ key }) => key === viewer);
      return { rows: seen.slice(0, shown).map(row), own: at >= shown ? row(seen[at], at) : null };
    };
    return { time: list("time"), drift: list("drift") };
  }

  placeOf(kind: RaceKind, key: string, hidden?: (key: string) => boolean) {
    let place = 1;
    for (const entry of this.order[kind]) {
      if (entry.key === key) break;
      if (!hidden?.(entry.key)) place++;
    }
    return place;
  }

  remove(key: string, only?: RaceKind) {
    for (const kind of KINDS) {
      if (only && only !== kind) continue;
      this.order[kind] = this.order[kind].filter(entry => entry.key !== key);
      this.sql("DELETE FROM results WHERE kind = ? AND key = ?", kind, key);
    }
  }

  clear() {
    for (const kind of KINDS) this.order[kind] = [];
    this.sql("DELETE FROM results");
  }

  private sort(kind: RaceKind) {
    this.order[kind].sort((a, b) => (kind === "time" ? a.result - b.result : b.result - a.result) || a.at - b.at);
  }
}

type Player = { key: string; number: number; name: string; hidden: number; blocked: number };
type Run = { key: string; id: string; kind: RaceKind; car: CarId; began: number; metres: number; points: number; at: number; fair: number };
type OwnerReply = { done: boolean; time: ScoreRow[]; drift: ScoreRow[]; blocked: { number: number; name: string }[] };

/** Everyone's results, who they belong to, and the runs being driven alone. */
export class ScoreBook {
  private readonly sql: Sql;
  private readonly random: () => number;
  private readonly results: ResultTable;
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
  }

  list(key: string): ListReply {
    return { global: this.results.lists(key, this.hidden), shown: !this.hidden(key) };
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

  start(key: string, kind: RaceKind, car: CarId, now: number): string {
    const id = newRoomCode();
    // This reads every run, so not each time.
    if (now - this.swept >= SWEEP_EVERY_MS) {
      this.swept = now;
      this.sql("DELETE FROM runs WHERE began < ?", now - RUN_FORGOTTEN_MS);
    }
    this.sql("INSERT OR REPLACE INTO runs (key, id, kind, car, began, metres, points, at, fair) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1)", key, id, kind, car, now, START_METRES, now);
    return id;
  }

  progress(key: string, id: string, metres: number, points: number, now: number) {
    const run = this.runOf(key, id);
    if (!run || metres < run.metres + CLOSEST_REPORT) return;
    const fair = run.fair && metres < FINISH_METRES && possible(run, { metres, points, at: now }, run.began) ? 1 : 0;
    this.sql("UPDATE runs SET metres = ?, points = ?, at = ?, fair = ? WHERE key = ?", metres, points, now, fair, key);
  }

  finish(key: string, id: string, name: string, time: number, points: number, now: number): ScoreNews {
    const run = this.runOf(key, id);
    if (!run) return { counted: false, why: "unchecked" };
    this.sql("DELETE FROM runs WHERE key = ?", key);
    const { kind, car, began, fair } = run, passed = now - began;
    if (!fair || time < soonest(FINISH_METRES) || time > passed + LATE_MS || !possible(run, { metres: FINISH_METRES, points, at: now }, began)) return { counted: false, why: "unchecked" };
    // The game's clock stands still in the menu, and this one does not.
    if (time < passed - LATE_MS) return { counted: false, why: "paused" };
    if (kind === "drift" && points < 1) return { counted: false, why: "points" };
    const { blocked, standing } = this.race({ key, name, kind, car, result: kind === "time" ? time : points }, now);
    return blocked ? { counted: false, why: "blocked" } : { counted: true, global: standing, room: null };
  }

  /** A result that has been checked. `standing` is null for who does not want to be shown. */
  race({ key, name, kind, car, result }: RaceResult, now: number): { number: number; blocked: boolean; standing: Standing | null } {
    const player = { ...this.playerOf(key), name }, { number } = player;
    if (player.blocked) return { number, blocked: true, standing: null };
    this.change(player);
    const standing = this.results.put(kind, { key, number, name, car, result, at: now });
    return { number, blocked: false, standing: player.hidden ? null : { ...standing, place: this.results.placeOf(kind, key, this.hidden) } };
  }

  owner(request: Pick<OwnerRequest, "act"> & { number?: number; kind?: RaceKind }): OwnerReply {
    const player = [...this.players.values()].find(({ number }) => number === request.number);
    if (player) {
      if (request.act === "block" || request.act === "unblock") this.change({ ...player, blocked: request.act === "block" ? 1 : 0 });
      if (request.act === "block" || request.act === "remove") this.results.remove(player.key, request.act === "remove" ? request.kind : undefined);
    }
    const { time, drift } = this.results.lists("", undefined, Infinity);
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
