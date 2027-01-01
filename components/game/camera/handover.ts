/** Seconds in which the view turns over from one camera to the next. */
export const TURNS_OVER = 0.8;
/** Seconds that a reset holds: the event comes before the physics has moved the car. */
const HOLDS = 0.05;

/** From 0 to 1, slow at both ends, `seconds` after the turn began. */
export function turned(seconds: number) {
  const t = Math.min(1, seconds / TURNS_OVER);
  return t * t * (3 - 2 * t);
}

type Now = {
  /** A drift camera is in charge. */
  holds: boolean;
  paused: boolean;
  /** A drift style is chosen. */
  drift: boolean;
  /** The next camera stands somewhere else altogether. */
  far: boolean;
  dt: number;
};

/** Gives the view back from a drift camera to the one behind the car. */
export class GivingBack {
  /** In this frame the picture jumped. */
  cut = false;
  private held = false;
  private since = Infinity;

  /** How much of the view belongs to the next camera, 0 to 1. */
  step({ holds, paused, drift, far, dt }: Now): number {
    this.cut = false;
    if (paused) {
      // The other camera moves in pause too, so a turn would be left hanging.
      if (!drift && (this.held || this.since < TURNS_OVER)) {
        this.cut = true;
        this.held = false;
        this.since = Infinity;
      }
      return turned(this.since);
    }
    if (holds) { this.held = true; this.since = Infinity; return 0; }
    if (this.held) {
      this.held = false;
      this.cut = far;
      this.since = far ? Infinity : 0;
    }
    this.since += dt;
    return turned(this.since);
  }
}

/** A reset that lasts until the car has surely been put in its place. */
export class ResetHold {
  private left = HOLDS;
  ask() { this.left = HOLDS; }
  step(dt: number) {
    const holds = this.left > 0;
    this.left -= dt;
    return holds;
  }
}
