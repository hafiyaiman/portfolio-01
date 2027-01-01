import type { CarId } from "../garage/catalog.ts";

/** The driver's eye, where the camera sits: metres to the left of the middle, up from the ground, and forward from the middle of the mass. */
type Cockpit = { file: string; eye: readonly [x: number, y: number, z: number]; tilt: number };

/** The cars that one can sit in. Each file is fetched when its cockpit is first chosen. */
export const COCKPITS: Partial<Record<CarId, Cockpit>> = {
  s15: { file: "/models/cockpit/s15.glb?v=1", eye: [-0.343, 1.045, -0.25], tilt: 0.125 },
};
export const hasCockpit = (car: CarId) => car in COCKPITS;
