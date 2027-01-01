import type { CarId } from "../garage/catalog.ts";

/** The driver's eye, where the camera sits: metres to the left of the middle, up from the ground, and forward from the middle of the mass. */
/** `revs` and `speed` are where its dials end, `megabytes` what the player downloads with the shared textures. */
type Cockpit = { file: string; eye: readonly [x: number, y: number, z: number]; tilt: number; revs: number; speed: number; megabytes: number };

/** Each file is fetched once the player asks for it (useCockpitFiles.ts). */
export const COCKPITS: Record<CarId, Cockpit> = {
  s15: { file: "/models/cockpit/s15.glb?v=2", eye: [-0.343, 1.045, -0.25], tilt: 0.125, revs: 9000, speed: 260, megabytes: 2.4 },
  saga: { file: "/models/cockpit/saga.glb?v=1", eye: [-0.332, 1.11, -0.333], tilt: 0.125, revs: 8000, speed: 220, megabytes: 2.3 },
  x50: { file: "/models/cockpit/x50.glb?v=1", eye: [-0.358, 1.251, -0.229], tilt: 0.125, revs: 8000, speed: 240, megabytes: 1.4 },
  s70: { file: "/models/cockpit/s70.glb?v=1", eye: [-0.37, 1.199, -0.225], tilt: 0.125, revs: 8000, speed: 240, megabytes: 2.3 },
  axia: { file: "/models/cockpit/axia.glb?v=1", eye: [-0.409, 1.179, -0.293], tilt: 0.125, revs: 8000, speed: 200, megabytes: 1.9 },
  myvi: { file: "/models/cockpit/myvi.glb?v=1", eye: [-0.389, 1.153, -0.288], tilt: 0.125, revs: 8000, speed: 220, megabytes: 2.4 },
  civic: { file: "/models/cockpit/civic.glb?v=1", eye: [-0.362, 1.153, -0.324], tilt: 0.125, revs: 9000, speed: 300, megabytes: 2.0 },
  satria: { file: "/models/cockpit/satria.glb?v=1", eye: [-0.335, 1.135, -0.373], tilt: 0.125, revs: 10000, speed: 220, megabytes: 2.5 },
};
