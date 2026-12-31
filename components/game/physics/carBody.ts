import type { RapierRigidBody } from "@react-three/rapier";
import type { RoutePlace } from "./routeTracker";
import { S15 } from "./s15Physics.ts";

/** The car's live rigid body, set and cleared by CarController. */
export const carBody: {
  current: RapierRigidBody | null;
  /** Height of the middle of its mass above the ground. */
  cgHeight: number;
  /** Middle of its length, from the middle of its mass. */
  middle: number;
  /** Whether a pack turns it round now. */
  spins: boolean;
} = { current: null, cgHeight: S15.cgHeight, middle: 0, spins: false };

/** Set when something outside CarController puts the car on the route, so a large
 * move downhill is not mistaken for falling off the mountain. Distance is from Sempah.
 * A `jump` is a real change of place, a step of a guided drive is not. */
export const movedCar: { place: { distance: number; direction: 1 | -1; jump: boolean } | null } = { place: null };

/** Where the car is on the route now, or null before it has loaded. Set by CarController. */
export const carPlace: { read: () => RoutePlace | null } = { read: () => null };
