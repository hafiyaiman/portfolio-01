import type { Quaternion, Vector3 } from "three";

/** Metres. A car is loudest up to `full` and gone at `range`. */
export const ENGINE = { full: 10, range: 180 }, HORN = { full: 16, range: 500 };
/** Engines played at once, the nearest ones. Horns have no limit. */
export const MOST_ENGINES = 4;
const SPEED_OF_SOUND = 343;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function loudness(distance: number, { full, range }: { full: number; range: number }): number {
  return Math.min(1, full / Math.max(distance, 0.1)) * Math.max(0, 1 - (distance / range) ** 2);
}

export type Heard = {
  distance: number;
  /** -1 left to 1 right. */
  pan: number;
  /** Above 1 while the two come closer. */
  pitch: number;
};

/** How a car sounds from the camera, which moves along with the player's own car. */
export function hear(
  ear: { position: Vector3; rotation: Quaternion }, earVelocity: readonly number[],
  car: { position: Vector3; velocity: Vector3 }, scratch: Vector3,
): Heard {
  const to = scratch.copy(car.position).sub(ear.position), distance = to.length();
  if (distance < 0.01) return { distance, pan: 0, pitch: 1 };
  to.divideScalar(distance);
  const parting = (car.velocity.x - earVelocity[0]) * to.x + (car.velocity.y - earVelocity[1]) * to.y + (car.velocity.z - earVelocity[2]) * to.z;
  const { x } = to.applyQuaternion(ear.rotation.clone().invert());
  // One ear never goes fully silent, and a car right here has no side.
  return { distance, pan: x * 0.8 * Math.min(1, distance / 6), pitch: clamp(SPEED_OF_SOUND / (SPEED_OF_SOUND + parting), 0.8, 1.25) };
}

/** 0..1, from how fast the car slides sideways and how far the driven wheels are off the road's speed, in m/s. */
export function slideNoise(sideways: number, wheelspin: number, wheelsDown: number): number {
  if (wheelsDown < 2) return 0;
  const ramp = (value: number, low: number, high: number) => clamp((Math.abs(value) - low) / (high - low), 0, 1);
  return Math.max(ramp(sideways, 1.5, 7), ramp(wheelspin, 3, 12) * 0.7);
}
