import { FINISH_METRES, type RaceKind } from "../multiplayer/raceMessages.ts";

/** A place this far beyond the farthest one was not driven to. */
export const SHORT_CUT = 60;
/** Metres of sliding that count without new road, and how many each new metre gives back. A wide line is longer than the road. */
const SPARE = 30, PER_METRE = 1.5;

/** One player's way from the start line to the finish. */
export class RaceRun {
  farthest: number;
  points = 0;
  /** The car has left out a part of the road. */
  missed = false;
  /** Milliseconds from Go, once the finish is crossed. */
  time: number | null = null;
  readonly kind: RaceKind;
  private started = false;
  private spare = SPARE;

  constructor(kind: RaceKind, from: number) {
    this.kind = kind;
    this.farthest = from;
  }

  /** After each look at the route. `elapsed` is ms from Go, `speed` in m/s. */
  follow(distance: number, speed: number, elapsed: number) {
    if (this.time !== null) return;
    this.started = elapsed >= 0;
    this.missed = distance > this.farthest + SHORT_CUT;
    if (!this.started || this.missed || distance <= this.farthest) return;
    this.spare = Math.min(SPARE, this.spare + (distance - this.farthest) * PER_METRE);
    this.farthest = Math.min(distance, FINISH_METRES);
    if (distance >= FINISH_METRES) this.time = elapsed - (distance - FINISH_METRES) / Math.max(1, speed) * 1000;
  }

  /** The points of one physics step, in which the car moved this many metres. */
  slide(points: number, metres: number) {
    if (this.kind !== "drift" || !this.started || this.missed || this.time !== null || points <= 0 || metres <= 0) return;
    const counted = Math.min(metres, this.spare);
    this.spare -= counted;
    this.points += points * counted / metres;
  }
}

/** The run being driven, for the physics step. Null while driving freely. */
export const activeRun: { current: RaceRun | null } = { current: null };
