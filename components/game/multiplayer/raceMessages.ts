import { isClass, readRide, type CarClass } from "../garage/carClass.ts";
import { isCar, type CarId, type SetupId } from "../garage/catalog.ts";
import { parsePackRequest, type PackRequest } from "../packs/packMessages.ts";
import { isRaceRoute, type RaceRouteId } from "./raceRoutes.ts";

export { FINISH_METRES, START_METRES } from "./raceRoutes.ts";
export const JOIN_MS = 15_000, COUNTDOWN_MS = 8000, HELD_SEAT_MS = 60_000;
const MOST_RACERS = 8, MOST_ROWS = 16, CLOCK_WRAP = 2 ** 32;

const KINDS = ["time", "drift", "pack"] as const;
const ROADS = ["dry", "wet"] as const;
const PHASES = ["joining", "countdown", "racing", "finished"] as const;
const OUTCOMES = ["racing", "finished", "late", "out"] as const;
/** How much the car helps its driver. Easiest first. */
export const MODES = ["arcade", "sport", "pro"] as const;
export type Mode = (typeof MODES)[number];
export type RaceKind = (typeof KINDS)[number];
/** Those with leaderboards and best results. */
export type ScoredKind = Exclude<RaceKind, "pack">;
export const isScoredKind = (kind: RaceKind): kind is ScoredKind => kind !== "pack";
/** Packs are raced for on the loop, and everything else on the climb. */
const fits = (kind: RaceKind, route: RaceRouteId) => (kind === "pack") === (route === "loop");
/** What everybody in a race drives on, whatever the weather of each. */
export type Road = (typeof ROADS)[number];
export type RacePhase = (typeof PHASES)[number];
/** "late": still driving when the race ended. "out": left, stood still or lost the connection. */
export type Outcome = (typeof OUTCOMES)[number];
export type Racer = {
  /** Place on the start line. Tells racers apart for the whole race. */
  grid: number;
  /** Null once the seat may belong to someone else. */
  slot: number | null;
  name: string;
  /** Farthest metre reached properly, counted from START_METRES on every route. */
  progress: number;
  points: number;
  /** Milliseconds from Go. */
  time: number | null;
  outcome: Outcome;
  /** This, `setup` and `mode` are left out in a pack race, whose message is long already. */
  car?: CarId;
  setup?: SetupId;
  /** The easiest one used, told once finished. */
  mode?: Mode;
};
/** How often a driver was hit, and has hit others. */
export type HitTotals = { grid: number; got: number; gave: number };
/** The pack races of this room added up. `grid` is null for who was not in this one. */
export type EveningRow = { grid: number | null; name: string; points: number; added: number };
/** `closes` and `go` are server clock in ms, unsigned 32 bit. `racers` are in order, best first. */
export type RaceView = { id: number; kind: RaceKind; route: RaceRouteId; road: Road; phase: RacePhase; by: string; closes: number; go: number; /** Only cars of this class. None: Open. */ cls?: CarClass; racers: Racer[]; /** Best first. This and `hits` come with a pack race that is over. */ evening?: EveningRow[]; hits?: HitTotals[] };
export type RaceRequest =
  | { t: "race-start"; kind: RaceKind; route: RaceRouteId; road: Road; cls?: CarClass; car?: CarId; setup?: SetupId }
  | { t: "race-answer"; id: number; join: boolean; car?: CarId; setup?: SetupId }
  | { t: "race-leave"; id: number }
  | { t: "race-progress"; id: number; metres: number; points: number }
  | { t: "race-finish"; id: number; time: number; points: number; mode?: Mode }
  | PackRequest;

export function inOrder<T extends Racer>(kind: RaceKind, racers: T[]): T[] {
  const group = ({ outcome }: T) => outcome === "out" ? 2 : kind !== "drift" && outcome !== "finished" ? 1 : 0;
  const slower = (a: T, b: T) => (a.time ?? Number.MAX_VALUE) - (b.time ?? Number.MAX_VALUE);
  return [...racers].sort((a, b) =>
    group(a) - group(b) || (kind === "drift" ? b.points - a.points || slower(a, b) : slower(a, b)) || b.progress - a.progress || a.grid - b.grid);
}

/** More than anyone can score up to a place, in case a game was changed. */
export const mostPoints = (metres: number) => 60 * (1.5 * metres + 60);

type Fields = Record<string, unknown>;
const isPositive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isCount = (value: unknown, below = Infinity): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < below;
const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);

export const isRoad = (value: unknown): value is Road => isOneOf(ROADS, value);
export const isMode = (value: unknown): value is Mode => isOneOf(MODES, value);
export const easiest = (a: Mode | null, b: Mode): Mode => a && MODES.indexOf(a) < MODES.indexOf(b) ? a : b;
/** A car without its setup, or the reverse, or a pair that does not exist. */
const isHalfRide = (car: unknown, setup: unknown) => (car !== undefined || setup !== undefined) && !readRide(car, setup);

export function parseRaceRequest(value: Fields): RaceRequest | null {
  const { t, id, kind, route = "full", road = "dry", join, metres, points, time, cls, car, setup, mode } = value;
  if (t === "race-start") {
    if (!isOneOf(KINDS, kind) || !isRaceRoute(route) || !fits(kind, route) || !isRoad(road) || isHalfRide(car, setup)) return null;
    const ride = readRide(car, setup);
    // Classes are for timed races, and who starts one says what they drive.
    if (cls !== undefined && !(isClass(cls) && kind === "time" && ride)) return null;
    return { t, kind, route, road, ...(isClass(cls) && { cls }), ...ride };
  }
  if (typeof t === "string" && t.startsWith("race-pack-")) return parsePackRequest(value);
  if (!isCount(id)) return null;
  if (t === "race-answer") {
    // Who stays out needs no car.
    if (join === false) return { t, id, join };
    return join === true && !isHalfRide(car, setup) ? { t, id, join, ...readRide(car, setup) } : null;
  }
  if (t === "race-leave") return { t, id };
  if (!isPositive(points)) return null;
  if (t === "race-progress") return isPositive(metres) ? { t, id, metres, points } : null;
  if (t !== "race-finish" || !isPositive(time) || (mode !== undefined && !isMode(mode))) return null;
  return { t, id, time, points, ...(mode && { mode }) };
}

function readRacer(value: unknown): Racer | null {
  if (!value || typeof value !== "object") return null;
  const { grid, slot, name, progress, points, time, outcome, car, setup, mode } = value as Fields;
  if (!isCount(grid, MOST_RACERS) || !(slot === null || isCount(slot, MOST_RACERS)) || typeof name !== "string") return null;
  if (!isPositive(progress) || !isPositive(points) || !(time === null || isPositive(time)) || !isOneOf(OUTCOMES, outcome)) return null;
  if (car !== undefined && !isCar(car)) return null;
  // A later server may know setups and modes that this page does not. They are left out.
  const ride = readRide(car, setup);
  return { grid, slot, name, progress, points, time, outcome, ...(car && { car }), ...(ride && { setup: ride.setup }), ...(isMode(mode) && { mode }) };
}

const areRows = (value: unknown): value is EveningRow[] => Array.isArray(value) && value.length <= MOST_ROWS && value.every(row =>
  !!row && (row.grid === null || isCount(row.grid, MOST_RACERS)) && typeof row.name === "string" && isCount(row.points) && isCount(row.added));
const areHits = (value: unknown): value is HitTotals[] => Array.isArray(value) && value.length <= MOST_RACERS && value.every(row =>
  !!row && isCount(row.grid, MOST_RACERS) && isCount(row.got) && isCount(row.gave));

export function parseRace(value: unknown): RaceView | null {
  if (!value || typeof value !== "object") return null;
  // A server from before the routes knows the full climb only, and one from before the rain only dry roads.
  const { id, kind, route = "full", road = "dry", phase, by, closes, go, racers, evening, hits, cls } = value as Fields;
  if (!isCount(id) || !isOneOf(KINDS, kind) || !isRaceRoute(route) || !fits(kind, route) || !isRoad(road) || !isOneOf(PHASES, phase) || typeof by !== "string") return null;
  if (!isCount(closes, CLOCK_WRAP) || !isCount(go, CLOCK_WRAP) || !Array.isArray(racers) || racers.length > MOST_RACERS) return null;
  // Not left out when unknown: the page would show the rules of an Open race.
  if (cls !== undefined && !isClass(cls)) return null;
  if ((evening !== undefined && !areRows(evening)) || (hits !== undefined && !areHits(hits))) return null;
  const read = racers.map(readRacer);
  return read.every(racer => racer !== null) ? { id, kind, route, road, phase, by, closes, go, racers: read, ...(cls && { cls }), ...(evening && { evening }), ...(hits && { hits }) } : null;
}
