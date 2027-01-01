import type { DriftMode } from "./cameraModes.ts";
import type { Slide } from "./slideReader.ts";
import { Spring } from "./spring.ts";

export type MovingStyle = Exclude<DriftMode, "replay">;

/** Where a style wants to stand and look. Angles are in radians, lengths in metres, heights from the road under the car. */
export type Shot = {
  /** Round the car from straight behind the way it goes. */
  off: number;
  distance: number;
  height: number;
  aimAhead: number;
  aimUp: number;
  /** The most that it leans, and its share of the shaking. */
  roll: number;
  shake: number;
};

const DEGREE = Math.PI / 180;
/** `view` is how far round from the tail it stands in a full drift, `limit` how far from straight behind the way. Pairs are calm driving and full drift. */
const STYLES: Record<MovingStyle, { view: number; limit: number; distance: [number, number]; height: [number, number]; aimAhead: number; aimUp: number; roll: number; shake: number }> = {
  chase: { view: 45, limit: 25, distance: [7.5, 9.5], height: [2.4, 2], aimAhead: 1.6, aimUp: 0.9, roll: 2.5, shake: 0.5 },
  sideways: { view: 85, limit: 60, distance: [6.5, 8], height: [1.5, 1.2], aimAhead: 0.8, aimUp: 0.7, roll: 4, shake: 0.7 },
  low: { view: 50, limit: 30, distance: [5, 6.5], height: [0.55, 0.45], aimAhead: 1, aimUp: 0.75, roll: 4, shake: 1 },
  orbit: { view: 45, limit: 25, distance: [8, 9], height: [2.2, 2.2], aimAhead: 0, aimUp: 0.7, roll: 3, shake: 0.5 },
};
const mix = ([calm, full]: [number, number], amount: number) => calm + (full - calm) * amount;

/** `still` is for players who want less motion. */
export function shotFor(style: MovingStyle, slide: Slide, still: boolean, out: Shot): Shot {
  const { view, limit, distance, height, aimAhead, aimUp, roll, shake } = STYLES[style === "orbit" && still ? "chase" : style];
  const amount = Math.max(slide.drift, slide.cornering);
  out.off = slide.side * Math.min(limit * DEGREE, Math.max(0, view * DEGREE * amount - Math.abs(slide.slide))) * (still ? 0.5 : 1);
  out.distance = mix(distance, amount);
  out.height = mix(height, amount);
  out.aimAhead = aimAhead;
  out.aimUp = aimUp;
  out.roll = still ? 0 : roll * DEGREE;
  out.shake = still ? 0 : shake;
  return out;
}

const TURN = 45 * DEGREE, FULL = 2 * Math.PI;
/** The way round the car in a long drift. */
export class OrbitTurn {
  private readonly turn = new Spring();
  private direction = 0;
  get angle() { return this.turn.value; }

  step({ lasted, side }: Slide, dt: number) {
    const t = Math.min(dt, 0.1);
    if (lasted > 1.2) {
      this.direction ||= side;
      this.turn.speed += (this.direction * TURN - this.turn.speed) * (1 - Math.exp(-2 * t));
      this.turn.value += this.turn.speed * t;
    } else if (lasted === 0) {
      this.direction = 0;
      this.turn.to(Math.round(this.turn.value / FULL) * FULL, 2.4, t);
    }
    return this.turn.value;
  }

  clear() {
    this.turn.set(0);
    this.direction = 0;
  }
}
