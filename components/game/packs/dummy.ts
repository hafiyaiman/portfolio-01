import { FINISH_METRES, placeOf } from "../multiplayer/raceRoutes.ts";
import type { RoadPlace } from "./pathOf.ts";

/** The straw dummy's place in the packs of a race driven alone. It is no racer. */
export const DUMMY = 1;
/** It drives this many metres ahead: the least before a standing car, the most before one at `fast` m/s. */
const AHEAD = { least: 40, most: 80, fast: 45 };
/** It has another Turbo this long after it lost one. */
const TURBO_AGAIN = 5000;
/** Seconds in which it takes up the speed of the car, and in which it makes good a wrong distance. */
const EASES = 0.6, CLOSES = 1.3;
/** Share of its speed while it spins. */
const SPINNING = 0.5;
/** It weaves so many metres to each side, once in so many metres of road. */
const WEAVE = { wide: 1.1, long: 250 };

/** A straw dummy on a cart that drives ahead of a player who practises alone, so that there is somebody to hit. */
export class Dummy {
  /** As in the race. */
  progress: number;
  private speed = 0;
  private car: number;
  private at: number;
  private lost: number | null = null;

  constructor(car: number, now: number) {
    this.car = car;
    this.at = now;
    this.progress = car + AHEAD.least;
  }

  /** Call each frame with the progress of the player's car. The clock stands still in a pause, and so does the dummy. */
  follow(car: number, spinning: boolean, now: number) {
    const dt = (now - this.at) / 1000;
    if (dt <= 0) return;
    const driven = Math.max(0, car - this.car) / dt;
    this.at = now;
    this.car = car;
    this.speed += (driven - this.speed) * (1 - Math.exp(-dt / EASES));
    const wanted = AHEAD.least + (AHEAD.most - AHEAD.least) * Math.min(1, this.speed / AHEAD.fast);
    const speed = Math.max(0, this.speed + (wanted - (this.progress - car)) / CLOSES) * (spinning ? SPINNING : 1);
    const far = Math.max(this.progress, car + AHEAD.most);
    this.progress = Math.max(car + AHEAD.least, Math.min(far, this.progress + speed * dt));
  }

  /** Whether it finds another Turbo now, after its last one was taken. */
  finds(held: boolean, now: number): boolean {
    if (held) this.lost = null;
    else this.lost ??= now;
    return this.lost !== null && now - this.lost >= TURBO_AGAIN;
  }

  get place(): RoadPlace {
    return { metres: placeOf("loop", this.progress) - FINISH_METRES, across: WEAVE.wide * Math.sin(this.progress / WEAVE.long * Math.PI * 2) };
  }
}
