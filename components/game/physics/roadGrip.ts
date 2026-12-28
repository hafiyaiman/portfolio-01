import type { Road } from "../multiplayer/raceMessages";

/** Share of its dry grip that a tire keeps on a road this wet: nine tenths when damp, three quarters when wet. */
export function gripOf(wet: number) {
  const water = Math.min(1, Math.max(0, wet));
  return water <= 0.5 ? 1 - 0.2 * water : 0.9 - 0.3 * (water - 0.5);
}

// The most that grip changes in a second, so that a car in a bend feels the rain come.
const RATE = 0.05;

/** The grip of the road under the player's car. */
export class RoadGrip {
  grip = 1;
  private known = false;

  /** `wet` is the road's wetness now. `race` is the road that everybody in the race has, or null. */
  follow(wet: number, seconds: number, standing: boolean, race: Road | null) {
    const target = race ? gripOf(race === "wet" ? 1 : 0) : gripOf(wet), step = RATE * seconds;
    if (race || standing || !this.known || Math.abs(target - this.grip) <= step) this.grip = target;
    else this.grip += Math.sign(target - this.grip) * step;
    this.known = true;
    return this.grip;
  }
}

/** What the driving screen adds beside the temperature. */
export const wetWords = (grip: number) => (grip < 0.99 ? ", wet road" : "");
