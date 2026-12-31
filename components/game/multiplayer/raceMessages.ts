import { parsePackRequest, type PackRequest } from "../packs/packMessages.ts";
import { isRaceRoute, type RaceRouteId } from "./raceRoutes.ts";

export { FINISH_METRES, START_METRES } from "./raceRoutes.ts";
export const JOIN_MS = 15_000, COUNTDOWN_MS = 8000, HELD_SEAT_MS = 60_000;
const MOST_RACERS = 8, MOST_ROWS = 16, CLOCK_WRAP = 2 ** 32;

const KINDS = ["time", "drift", "pack"] as const;
const ROADS = ["dry", "wet"] as const;
const PHASES = ["joining", "countdown", "racing", "finished"] as const;
const OUTCOMES = ["racing", "finished", "late", "out"] as const;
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
};
/** How often a driver was hit, and has hit others. */
export type HitTotals = { grid: number; got: number; gave: number };
/** The pack races of this room added up. `grid` is null for who was not in this one. */
export type EveningRow = { grid: number | null; name: string; points: number; added: number };
/** `closes` and `go` are server clock in ms, unsigned 32 bit. `racers` are in order, best first. */
export type RaceView = { id: number; kind: RaceKind; route: RaceRouteId; road: Road; phase: RacePhase; by: string; closes: number; go: number; racers: Racer[]; /** Best first. This and `hits` come with a pack race that is over. */ evening?: EveningRow[]; hits?: HitTotals[] };
export type RaceRequest =
  | { t: "race-start"; kind: RaceKind; route: RaceRouteId; road: Road }
  | { t: "race-answer"; id: number; join: boolean }
  | { t: "race-leave"; id: number }
  | { t: "race-progress"; id: number; metres: number; points: number }
  | { t: "race-finish"; id: number; time: number; points: number }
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

export function parseRaceRequest(value: Fields): RaceRequest | null {
  const { t, id, kind, route = "full", road = "dry", join, metres, points, time } = value;
  if (t === "race-start") return isOneOf(KINDS, kind) && isRaceRoute(route) && fits(kind, route) && isRoad(road) ? { t, kind, route, road } : null;
  if (typeof t === "string" && t.startsWith("race-pack-")) return parsePackRequest(value);
  if (!isCount(id)) return null;
  if (t === "race-answer") return typeof join === "boolean" ? { t, id, join } : null;
  if (t === "race-leave") return { t, id };
  if (!isPositive(points)) return null;
  if (t === "race-progress") return isPositive(metres) ? { t, id, metres, points } : null;
  return t === "race-finish" && isPositive(time) ? { t, id, time, points } : null;
}

function readRacer(value: unknown): Racer | null {
  if (!value || typeof value !== "object") return null;
  const { grid, slot, name, progress, points, time, outcome } = value as Fields;
  if (!isCount(grid, MOST_RACERS) || !(slot === null || isCount(slot, MOST_RACERS)) || typeof name !== "string") return null;
  if (!isPositive(progress) || !isPositive(points) || !(time === null || isPositive(time)) || !isOneOf(OUTCOMES, outcome)) return null;
  return { grid, slot, name, progress, points, time, outcome };
}

const areRows = (value: unknown): value is EveningRow[] => Array.isArray(value) && value.length <= MOST_ROWS && value.every(row =>
  !!row && (row.grid === null || isCount(row.grid, MOST_RACERS)) && typeof row.name === "string" && isCount(row.points) && isCount(row.added));
const areHits = (value: unknown): value is HitTotals[] => Array.isArray(value) && value.length <= MOST_RACERS && value.every(row =>
  !!row && isCount(row.grid, MOST_RACERS) && isCount(row.got) && isCount(row.gave));

export function parseRace(value: unknown): RaceView | null {
  if (!value || typeof value !== "object") return null;
  // A server from before the routes knows the full climb only, and one from before the rain only dry roads.
  const { id, kind, route = "full", road = "dry", phase, by, closes, go, racers, evening, hits } = value as Fields;
  if (!isCount(id) || !isOneOf(KINDS, kind) || !isRaceRoute(route) || !fits(kind, route) || !isRoad(road) || !isOneOf(PHASES, phase) || typeof by !== "string") return null;
  if (!isCount(closes, CLOCK_WRAP) || !isCount(go, CLOCK_WRAP) || !Array.isArray(racers) || racers.length > MOST_RACERS) return null;
  if ((evening !== undefined && !areRows(evening)) || (hits !== undefined && !areHits(hits))) return null;
  const read = racers.map(readRacer);
  return read.every(racer => racer !== null) ? { id, kind, route, road, phase, by, closes, go, racers: read, ...(evening && { evening }), ...(hits && { hits }) } : null;
}
