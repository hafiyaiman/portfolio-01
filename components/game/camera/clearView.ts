import { Vector3 } from "three";
import { wrapped } from "./slideReader.ts";

/** What the camera may ask about the world around it. */
export type Probes = {
  /** Height of the first ground below `from`, or null. */
  ground(x: number, from: number, z: number): number | null;
  /** The share of the way between two places that nothing solid stands in, 1 for all of it. Rails do not count. */
  free(from: Vector3, to: Vector3): number;
  /** Moves the camera out of the walls and roof of a tunnel, towards the car. */
  tunnel(camera: Vector3, car: Vector3): Vector3;
};
/** Half its length and width, the height of its roof over the road, and where its nose points. */
export type CarBox = { half: number; wide: number; roof: number; yaw: number };

/** Metres that the camera keeps from the body of the car, from the ground and from a wall. */
const FROM_CAR = 0.8, OVER_GROUND = 0.35, FROM_WALL = 0.5;
/** It looks for the ground from so far above itself. More would reach through the ceiling of a car park. */
const LOOKS_DOWN = 0.4;
/** Nearer than this it rises, up to this height. */
const NEAR = 3.5, RISES_TO = 2.5;
/** Seconds in which it gives way, and comes back. */
const GIVES_WAY = 0.1, RETURNS = 1;

/** Keeps the camera where it can see the car. Without room it first turns to behind the car, then comes nearer, then rises. */
export class ClearView {
  /** How far it has turned towards straight behind, 0 to 1. */
  private turned = 0;
  /** How far round that is. Remembered, so that it never changes over to the other way round. */
  private round = 0;
  /** The share of its distance that it may use. */
  private near = 1;
  private readonly eye = new Vector3();
  private readonly at = new Vector3();
  private readonly probe = new Vector3();

  clear() {
    this.turned = this.round = 0;
    this.near = 1;
  }

  /** Moves the camera, which comes in at the place it wants. `behind` is the heading from the car to straight behind it. False when there is no room at all. */
  fit(camera: Vector3, car: Vector3, box: CarBox, behind: number, probes: Probes, elapsed: number): boolean {
    const dt = Math.min(elapsed, 0.1), { eye, at, probe } = this;
    const x = camera.x - car.x, z = camera.z - car.z, distance = Math.hypot(x, z), yaw = Math.atan2(x, z);
    eye.set(car.x, car.y + box.roof, car.z);
    const round = wrapped(behind - yaw);
    this.round = this.turned > 0.01 ? this.round + wrapped(round - this.round) : round;
    const put = (turned: number) => at.set(car.x + Math.sin(yaw + this.round * turned) * distance, camera.y, car.z + Math.cos(yaw + this.round * turned) * distance);
    const clear = () => {
      // Looks a little past the place, for the room behind the camera. What comes back is the share of the way to the place itself.
      const whole = Math.max(0.01, at.distanceTo(eye)), past = whole + FROM_WALL;
      const free = probes.free(eye, probe.copy(at).sub(eye).multiplyScalar(past / whole).add(eye));
      return Math.min(free > 0.999 ? 1 : Math.max(0, free * past - FROM_WALL) / whole, probes.tunnel(probe.copy(at), eye).distanceTo(eye) / whole);
    };

    const less = this.turned < 0.001 ? 0 : this.turned * Math.exp(-dt / RETURNS);
    put(less);
    let share = clear();
    if (share > 0.999) this.turned = less;
    else {
      put(this.turned);
      if (less !== this.turned) share = clear();
      if (share <= 0.999 && this.turned < 1) {
        this.turned = Math.min(1, this.turned + dt / GIVES_WAY);
        put(this.turned);
        share = clear();
      }
    }

    const may = share > 0.999 ? 1 : share;
    this.near = may < this.near ? may : this.near + (may - this.near) * (1 - Math.exp(-dt / RETURNS));
    if (this.near > 0.999) this.near = 1;
    const squeezed = this.near < 1;
    if (squeezed) {
      at.sub(eye).multiplyScalar(this.near).add(eye);
      const close = Math.hypot(at.x - car.x, at.z - car.z), high = car.y + RISES_TO;
      if (close < NEAR && at.y < high) at.y += (high - at.y) * Math.min(1, (NEAR - close) / 1.5);
    }
    const ground = probes.ground(at.x, Math.max(at.y + LOOKS_DOWN, eye.y), at.z);
    if (ground !== null) at.y = Math.max(at.y, ground + OVER_GROUND);

    // Out of the car, straight away from its middle.
    const dx = at.x - car.x, dz = at.z - car.z, away = Math.hypot(dx, dz), turn = away > 0.01 ? Math.atan2(dx, dz) : behind, seen = turn - box.yaw;
    const reach = Math.min((box.wide + FROM_CAR) / Math.max(1e-6, Math.abs(Math.sin(seen))), (box.half + FROM_CAR) / Math.max(1e-6, Math.abs(Math.cos(seen))));
    // Squeezed over the roof it would only see the roof.
    const inside = away < reach && (squeezed || at.y < car.y + box.roof + FROM_CAR);
    if (inside) { at.x = car.x + Math.sin(turn) * reach; at.z = car.z + Math.cos(turn) * reach; }
    if (this.turned || squeezed || inside || at.y !== camera.y) camera.copy(at);
    return !(inside && squeezed);
  }
}
