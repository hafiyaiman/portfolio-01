import type { RapierRigidBody } from "@react-three/rapier";
import type { RoutePlace } from "./routeTracker";

/** The car's live rigid body, set and cleared by CarController. */
export const carBody: { current: RapierRigidBody | null } = { current: null };

/** Set when something outside CarController puts the car on the route, so a large
 * move downhill is not mistaken for falling off the mountain. Distance is from Sempah.
 * A `jump` is a real change of place, a step of a guided drive is not. */
export const movedCar: { place: { distance: number; direction: 1 | -1; jump: boolean } | null } = { place: null };

/** Where the car is on the route now, or null before it has loaded. Set by CarController. */
export const carPlace: { read: () => RoutePlace | null } = { read: () => null };
