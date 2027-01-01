import { Vector3 } from "three";
import { OrbitTurn, shotFor, type MovingStyle, type Shot } from "./driftShots.ts";
import { wrapped, type Slide } from "./slideReader.ts";
import { Spring } from "./spring.ts";

/** `roll` is how far the camera leans to its left, in radians, `fov` its lens in degrees. */
export type Pose = { position: Vector3; look: Vector3; roll: number; fov: number };

export const LENS = { calm: 65, drift: 75, fast: 85 };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
/** How fast each part follows, in 1/s. The aim is quicker than the place, so that the camera lags but never loses the car. */
const FOLLOWS = { way: 6, off: 3.2, distance: 3, height: 3, aim: 7, roll: 4, lens: 3, knock: 14 };
const SHAKE = 0.03, KNOCK = 0.06;

/** Moves the camera round the car on springs. `car` is always the road under the middle of the car. */
export class DriftRig {
  readonly pose: Pose = { position: new Vector3(), look: new Vector3(), roll: 0, fov: LENS.calm };
  private readonly way = new Spring();
  private readonly off = new Spring();
  private readonly distance = new Spring();
  private readonly height = new Spring();
  private readonly ahead = new Spring();
  private readonly up = new Spring();
  private readonly roll = new Spring();
  private readonly lens = new Spring(LENS.calm);
  private readonly knock = new Spring();
  private readonly orbit = new OrbitTurn();
  private readonly shot: Shot = { off: 0, distance: 0, height: 0, aimAhead: 0, aimUp: 0, roll: 0, shake: 0 };
  private style: MovingStyle | null = null;
  private seconds = 0;

  /** Starts from where the camera is now, so that it glides to its own place. */
  takeOver(camera: Vector3, car: Vector3, slide: Slide, fov: number) {
    const x = camera.x - car.x, z = camera.z - car.z;
    this.style = null;
    this.orbit.clear();
    this.way.set(slide.way);
    this.distance.set(Math.hypot(x, z));
    this.off.set(wrapped(Math.atan2(x, z) - slide.way - Math.PI));
    this.height.set(camera.y - car.y + Math.cos(this.off.value) * this.distance.value * slide.slope);
    this.roll.set(0);
    this.knock.set(0);
    this.lens.set(fov);
  }

  /** At its place at once. */
  place(style: MovingStyle, car: Vector3, slide: Slide) {
    const { shot } = this;
    shotFor(style, slide, false, shot);
    this.style = style;
    this.orbit.clear();
    this.way.set(slide.way);
    this.off.set(shot.off);
    this.distance.set(shot.distance);
    this.height.set(shot.height);
    this.ahead.set(shot.aimAhead);
    this.up.set(shot.aimUp);
    this.roll.set(0);
    this.knock.set(0);
    this.lens.set(LENS.calm);
    this.stand(car, slide, 0);
  }

  step(style: MovingStyle, car: Vector3, slide: Slide, still: boolean, dt: number): Pose {
    if (!(dt > 0)) return this.pose;
    const { shot } = this;
    if (style !== this.style) {
      // What is left of whole turns round the car must not be unwound.
      this.off.value = wrapped(this.off.value);
      this.orbit.clear();
      if (this.style === null) { shotFor(style, slide, still, shot); this.ahead.set(shot.aimAhead); this.up.set(shot.aimUp); }
      this.style = style;
    }
    shotFor(style, slide, still, shot);
    const circling = style === "orbit" && !still ? this.orbit.step(slide, dt) : 0;
    this.way.to(this.way.value + wrapped(slide.way - this.way.value), FOLLOWS.way, dt);
    this.off.to(shot.off + circling, FOLLOWS.off, dt);
    this.distance.to(shot.distance, FOLLOWS.distance, dt);
    this.height.to(shot.height + 0.6 * Math.sin(Math.abs(circling)), FOLLOWS.height, dt);
    this.ahead.to(shot.aimAhead, FOLLOWS.aim, dt);
    this.up.to(shot.aimUp, FOLLOWS.aim, dt);
    // Seen from the front the car leans to the other side.
    this.roll.to(shot.roll * clamp(slide.sideways / 1.2, -1, 1) * Math.cos(this.off.value), FOLLOWS.roll, dt);
    const { drift } = slide;
    this.lens.to(still ? LENS.calm : LENS.calm + (LENS.drift - LENS.calm) * drift + (LENS.fast - LENS.drift) * drift * clamp((slide.speed * 3.6 - 60) / 60, 0, 1), FOLLOWS.lens, dt);
    if (slide.knock && !still) this.knock.speed -= slide.side * KNOCK * slide.knock * FOLLOWS.knock * Math.E;
    this.knock.to(0, FOLLOWS.knock, dt);
    this.seconds += Math.min(dt, 0.1);
    this.stand(car, slide, shot.shake * clamp(0.35 * clamp((slide.speed * 3.6 - 60) / 90, 0, 1) + slide.rough, 0, 1));
    return this.pose;
  }

  /** Puts the camera where the springs are now. */
  private stand(car: Vector3, { slope }: Slide, shaking: number) {
    const { pose } = this, way = this.way.value, off = this.off.value, yaw = way + Math.PI + off, distance = this.distance.value;
    pose.position.set(car.x + Math.sin(yaw) * distance, car.y + this.height.value - Math.cos(off) * distance * slope, car.z + Math.cos(yaw) * distance);
    pose.look.set(car.x + Math.sin(way) * this.ahead.value, car.y + this.up.value + this.ahead.value * slope, car.z + Math.cos(way) * this.ahead.value);
    // Sines that never meet again look like a hand that holds the camera.
    const t = this.seconds, size = shaking * SHAKE / Math.SQRT2;
    const aside = size * (0.6 * Math.sin(t * 31.7) + 0.4 * Math.sin(t * 53.3 + 1)) + clamp(this.knock.value, -KNOCK, KNOCK);
    pose.position.x += Math.cos(yaw) * aside;
    pose.position.z -= Math.sin(yaw) * aside;
    pose.position.y += size * (0.6 * Math.sin(t * 37.1 + 2) + 0.4 * Math.sin(t * 61.9));
    pose.roll = this.roll.value;
    pose.fov = Math.min(LENS.fast, this.lens.value);
  }
}
