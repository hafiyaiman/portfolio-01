import { easiest, isScoredKind, type Mode, type RaceKind, type Road, type ScoredKind } from "../multiplayer/raceMessages.ts";
import { directionOf, finishOf, placeOf, progressNear, START_METRES, isRoute, type RaceRouteId, type RouteId } from "../multiplayer/raceRoutes.ts";

/** A place this far beyond the farthest one was not driven to. */
const SHORT_CUT = 60;
/** Metres of sliding that count without new road, and how many each new metre gives back. A wide line is longer than the road. */
const SPARE = 30, PER_METRE = 1.5;

/** One player's way from the start line to the finish. */
export class RaceRun {
  /** Progress, counted from START_METRES on every route. */
  farthest: number;
  points = 0;
  /** The car has left out a part of the road. */
  missed = false;
  wrongWay = false;
  private previous: number | null = null;
  private backwards = 0;
  /** Milliseconds from Go, once the finish is crossed. */
  time: number | null = null;
  /** The easiest handling mode used between Go and the finish. */
  mode: Mode | null = null;
  readonly kind: RaceKind;
  readonly route: RaceRouteId;
  readonly road: Road;
  private started = false;
  private spare = SPARE;

  constructor(kind: RaceKind, route: RaceRouteId = "full", from = START_METRES, road: Road = "dry") {
    this.kind = kind;
    this.route = route;
    this.road = road;
    this.farthest = from;
  }

  /** Where to put a car back that has left out a part: metres from Sempah, and the way it faces. */
  get place() { return { distance: placeOf(this.route, this.farthest), direction: directionOf(this.route) }; }

  /** Whether a car at this distance from Sempah has left out a part of the road. */
  leftOut(distance: number) {
    const progress = progressNear(this.route, distance, this.farthest);
    return progress === null || progress > this.farthest + SHORT_CUT;
  }

  resetDirection() {
    this.previous = null;
    this.backwards = 0;
    this.wrongWay = false;
  }

  /** After each look at the route. `metres` are from Sempah, `elapsed` is ms from Go, `speed` in m/s. */
  follow(metres: number, speed: number, elapsed: number) {
    if (this.time !== null) return;
    const distance = progressNear(this.route, metres, this.farthest), finish = finishOf(this.route);
    this.started = elapsed >= 0;
    this.missed = this.leftOut(metres);
    if (!this.started || this.missed || distance === null) return this.resetDirection();
    // Allow a short slide, then clear after two metres back on course.
    const delta = distance - (this.previous ?? distance);
    this.previous = distance;
    this.backwards = Math.max(0, Math.min(8, this.backwards - delta));
    if (this.backwards === 8) this.wrongWay = true;
    if (this.backwards <= 6) this.wrongWay = false;
    if (distance <= this.farthest) return;
    this.spare = Math.min(SPARE, this.spare + (distance - this.farthest) * PER_METRE);
    this.farthest = Math.min(distance, finish);
    if (distance >= finish) this.time = elapsed - (distance - finish) / Math.max(1, speed) * 1000;
  }

  /** The handling mode the car is driven with now. */
  noteMode(mode: Mode) {
    if (this.started && this.time === null) this.mode = easiest(this.mode, mode);
  }

  /** The points of one physics step, in which the car moved this many metres. */
  slide(points: number, metres: number) {
    if (this.kind !== "drift" || !this.started || this.missed || this.time !== null || points <= 0 || metres <= 0) return;
    const counted = Math.min(metres, this.spare);
    this.spare -= counted;
    this.points += points * counted / metres;
  }
}

/** A run whose result belongs on a list. */
export type ScoredRun = RaceRun & { kind: ScoredKind; route: RouteId };
export const isScored = (run: RaceRun): run is ScoredRun => isScoredKind(run.kind) && isRoute(run.route);

/** The run being driven, for the physics step. Null while driving freely. */
export const activeRun: { current: RaceRun | null } = { current: null };
