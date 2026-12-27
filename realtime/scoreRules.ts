import { FINISH_METRES, mostPoints, START_METRES } from "../components/game/multiplayer/raceMessages.ts";

/**
 * Seconds from Go in which nobody can have driven 1, 2, 3... km from the start line.
 * Worked out from the bends of the road: a perfect driver with 1.5 g of grip and a line up to 7 m from the middle takes
 * 325 s to the finish. These are 92% of that.
 */
const SOONEST = [0, 29.5, 57, 77.5, 99.5, 119, 141, 161.5, 178, 197.5, 221.5, 244.5, 271, 296];
const FINISH_SECONDS = 300;

/** Milliseconds from Go before which no car can be here. */
export function soonest(metres: number): number {
  const driven = Math.max(0, Math.min(metres, FINISH_METRES) - START_METRES), km = Math.floor(driven / 1000);
  const last = km === SOONEST.length - 1, from = SOONEST[km], to = last ? FINISH_SECONDS : SOONEST[km + 1];
  const length = last ? FINISH_METRES - START_METRES - km * 1000 : 1000;
  return Math.round((from + (to - from) * (driven - km * 1000) / length) * 1000);
}

/** Clocks and the network are never exact. */
export const CLOCK_ERROR_MS = 3000;
/** Reports that waited in a slow network arrive together. */
const CATCH_UP_MS = 30_000;
/** Two reports may get lost. */
const LONGEST_SILENCE = 4200;

/** A report: how far a car was, and with how many points, at a moment of the server's clock. */
export type Mark = { metres: number; points: number; at: number };

/** Whether a car that was at `from` can be at `to`. */
export function possible(from: Mark, to: Mark, go: number): boolean {
  const driven = Math.max(0, to.metres - from.metres);
  return driven <= LONGEST_SILENCE && to.points - from.points <= mostPoints(driven)
    // Many small steps add up to no more than one long one.
    && to.points <= mostPoints(Math.max(0, to.metres - START_METRES))
    && soonest(to.metres) <= to.at - go + CLOCK_ERROR_MS
    && soonest(to.metres) - soonest(from.metres) <= to.at - from.at + CATCH_UP_MS;
}
