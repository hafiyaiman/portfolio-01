/** The car as the camera sees it. Headings are Math.atan2(x, z), speeds in m/s. */
export type CarMotion = { nose: number; vx: number; vy: number; vz: number; /** Wheels on the ground. */ grounded: number };

export type Slide = {
  /** Heading of the way the car goes, smoothed. */
  way: number;
  /** From that way to the nose, at most 90 degrees. */
  slide: number;
  /** Which way round from straight behind the camera stands, to see the flank that shows. */
  side: -1 | 1;
  speed: number;
  /** Sideways acceleration in g, positive where the heading grows. */
  sideways: number;
  /** 0 to 1. */
  drift: number;
  /** 0 to 0.4, for hard bends without a slide. */
  cornering: number;
  /** Seconds of this drift. */
  lasted: number;
  /** 0 to 1, only in the frame in which the slide has gone over to the other side. */
  knock: number;
  /** How much the road shakes the car, 0 to 1. */
  rough: number;
  /** Metres that the way rises per metre. */
  slope: number;
};

const DEGREE = Math.PI / 180, G = 9.81;
/** Below the first speed the way is that of the nose, above the second that of the movement. */
const SLOW = 4, SURE = 7;
const RISES = 0.25, FADES = 0.7;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const part = (dt: number, time: number) => 1 - Math.exp(-dt / time);

/** Reads from the movement of the car how it slides. */
export class SlideReader {
  readonly now: Slide = { way: 0, slide: 0, side: -1, speed: 0, sideways: 0, drift: 0, cornering: 0, lasted: 0, knock: 0, rough: 0, slope: 0 };
  private heading: number | null = null;
  private climb = 0;
  private otherSide = 0;
  /** The last slide of more than 12 degrees, and the seconds since. */
  private last = 0;
  private since = Infinity;

  clear(nose: number) {
    Object.assign(this.now, { way: nose, slide: 0, speed: 0, sideways: 0, drift: 0, cornering: 0, lasted: 0, knock: 0, rough: 0, slope: 0 });
    this.heading = null;
    this.climb = this.otherSide = this.last = 0;
    this.since = Infinity;
  }

  step({ nose, vx, vy, vz, grounded }: CarMotion, elapsed: number): Slide {
    const { now } = this, dt = Math.min(elapsed, 0.1);
    if (!(dt > 0)) return now;
    if (this.heading === null) { now.way = nose; this.climb = vy; }
    const speed = now.speed = Math.hypot(vx, vz), moving = Math.atan2(vx, vz);
    // Backwards at speed is a spin when the car went that way before. Otherwise it is reverse gear.
    const ahead = vx * Math.sin(nose) + vz * Math.cos(nose) > 0 || Math.abs(wrapped(moving - now.way)) < Math.PI / 2;
    const sure = ahead ? clamp((speed - SLOW) / (SURE - SLOW), 0, 1) : 0;
    const heading = nose + wrapped(moving - nose) * sure;
    now.way = wrapped(now.way + wrapped(heading - now.way) * part(dt, 0.12));
    now.slide = clamp(wrapped(nose - heading), -Math.PI / 2, Math.PI / 2);

    const turn = this.heading === null ? 0 : wrapped(heading - this.heading) / dt;
    this.heading = heading;
    now.sideways += (clamp(turn * speed * sure / G, -1.2, 1.2) - now.sideways) * part(dt, 0.15);

    const degrees = Math.abs(now.slide) / DEGREE, held = grounded >= 3 && speed > 8;
    const drift = held ? clamp((degrees - 10) / 25, 0, 1) : 0, cornering = held ? 0.4 * clamp((Math.abs(now.sideways) - 0.4) / 0.5, 0, 1) : 0;
    now.drift += (drift - now.drift) * part(dt, drift > now.drift ? RISES : FADES);
    now.cornering += (cornering - now.cornering) * part(dt, cornering > now.cornering ? RISES : FADES);
    now.lasted = now.drift > 0.3 ? now.lasted + dt : 0;

    const towards = degrees > 5 ? now.slide : Math.abs(now.sideways) > 0.15 ? now.sideways : 0;
    this.otherSide = towards * now.side > 0 ? this.otherSide + dt : 0;
    // As long as it stands behind the car, there is nothing to swing round and so nothing to wait for.
    if (this.otherSide > (now.drift > 0.15 || now.cornering > 0.15 ? 0.2 : 0)) { now.side = now.side === 1 ? -1 : 1; this.otherSide = 0; }

    this.since += dt;
    now.knock = 0;
    if (degrees > 12 && speed > 8) {
      if (this.last * now.slide < 0 && this.since <= 1) now.knock = clamp(Math.abs(now.slide - this.last) / this.since / 4, 0.2, 1);
      this.last = now.slide;
      this.since = 0;
    }

    // A standing car tells nothing of the slope, and a flying one the wrong thing.
    if (speed > SLOW && grounded) now.slope += (clamp(vy / speed, -0.35, 0.35) - now.slope) * part(dt, 0.4);
    const jolt = grounded ? clamp(Math.abs(vy - this.climb) / dt / 15, 0, 1) : 0;
    this.climb = vy;
    now.rough += (jolt - now.rough) * part(dt, jolt > now.rough ? 0.08 : 0.3);
    return now;
  }
}
