import type { CarId } from "../garage/catalog.ts";
import { COCKPITS } from "../cockpit/cockpits.ts";
import type { OnboardMode } from "./cameraModes.ts";

/** Metres from the ground and from the middle of the mass. `glass` is the foot of the windscreen with the bonnet under it, at its highest with any part. `front` is the foremost point, with any bumper. onboardShots.test.mjs holds them against the models. */
const BODY: Record<CarId, { glass: { y: number; z: number }; front: number }> = {
  s15: { glass: { y: 0.91, z: 0.9 }, front: 2.31 },
  s70: { glass: { y: 1.02, z: 0.9 }, front: 2.01 },
  saga: { glass: { y: 0.96, z: 0.85 }, front: 1.8 },
  x50: { glass: { y: 1.13, z: 0.95 }, front: 1.94 },
  axia: { glass: { y: 0.98, z: 0.85 }, front: 1.67 },
  myvi: { glass: { y: 0.97, z: 0.8 }, front: 1.73 },
  civic: { glass: { y: 0.99, z: 0.85 }, front: 1.96 },
  satria: { glass: { y: 0.93, z: 0.85 }, front: 1.87 },
};
/** Above the bonnet, and before the glass. */
const OVER_BONNET = 0.15, BEFORE_GLASS = 0.15;
/** How far it looks down, in radians, or the bonnet would slope away out of the picture. */
export const onboardTilt = (mode: OnboardMode, car: CarId) => mode === "bonnet" ? 0.12 : mode === "cockpit" ? COCKPITS[car]?.tilt ?? 0 : 0;
/** Before the nose, and how high over the road. */
const BEFORE_NOSE = 0.06, BUMPER = 0.55;
/** Metres that it rises for each metre that a wall pushes it back over the nose. */
const RISES = 5;

/** Where the camera is fixed to the car: to its left, up from the ground, and forward from the middle of its mass. A wall before the nose pushes the bumper camera `back`. */
export function onboardSpot(mode: OnboardMode, car: CarId, back = 0): [x: number, y: number, z: number] {
  const seat = mode === "cockpit" && COCKPITS[car];
  if (seat) return [...seat.eye];
  const { glass, front } = BODY[car];
  const over = glass.y + OVER_BONNET;
  return mode === "bonnet" ? [0, over, glass.z + BEFORE_GLASS] : [0, Math.min(over, BUMPER + RISES * back), front + BEFORE_NOSE - back];
}

/** The lens in degrees. It opens with speed, and less so inside, where the dashboard would seem to move away. */
export function onboardLens(mode: OnboardMode, kmh: number, still: boolean) {
  return (mode === "bonnet" ? 64 : mode === "cockpit" ? 60 : 66) + (still ? 0 : (mode === "cockpit" ? 4 : 8) * Math.min(1, Math.max(0, kmh) / 200));
}
