import type { CarId } from "../garage/catalog.ts";

/** The driver's eye, where the camera sits: metres to the left of the middle, up from the ground, and forward from the middle of the mass. */
/** `revs` and `speed` are where its dials end, `megabytes` what the player downloads with the shared textures. */
type Cockpit = { file: string; eye: readonly [x: number, y: number, z: number]; tilt: number; revs: number; speed: number; megabytes: number };

/** The cars that one can sit in. Each file is fetched once the player asks for it (useCockpitFiles.ts). */
export const COCKPITS: Partial<Record<CarId, Cockpit>> = {
  s15: { file: "/models/cockpit/s15.glb?v=2", eye: [-0.343, 1.045, -0.25], tilt: 0.125, revs: 9000, speed: 260, megabytes: 2.4 },
  saga: { file: "/models/cockpit/saga.glb?v=1", eye: [-0.332, 1.11, -0.333], tilt: 0.125, revs: 8000, speed: 220, megabytes: 2.3 },
};
export const hasCockpit = (car: CarId) => car in COCKPITS;
