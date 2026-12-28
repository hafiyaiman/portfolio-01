import type { Lights } from "../multiplayer/protocol.ts";

/** The two beams of a car. `down` and `angle` are in radians: how far the beam looks below the horizon, and half its width. */
export type Beam = { down: number; out: number; angle: number; penumbra: number; intensity: number; distance: number };

const rad = (degrees: number) => degrees * Math.PI / 180;
// The upper edge of the low beam lies on the horizon, like the cut-off of a real lamp.
const LOW = { down: rad(12), out: rad(5), angle: rad(14), penumbra: 0.9 };
const HIGH = { down: rad(1), out: rad(3), angle: rad(17), penumbra: 0.9 };

export const beamOf = (lights: Lights, night: number): Beam => lights === "high"
  ? { ...HIGH, intensity: 160 + 740 * night, distance: 80 + 80 * night }
  : { ...LOW, intensity: lights === "off" ? 0 : 60 + 360 * night, distance: 70 };

/** Both headlights as one beam from the middle of the car, which leaves the other light for the reverse lamps. */
export const joined = (beam: Beam): Beam => ({ ...beam, out: 0, angle: beam.angle * 1.25, intensity: beam.intensity * 2 });

/** The reverse lamps: two small bulbs that show others the car is backing up, and just reach the road behind it. */
export const reverseBeamOf = (night: number): Beam => ({ down: rad(28), out: 0, angle: rad(52), penumbra: 1, intensity: 0.8 + 3.2 * night, distance: 12 });

/** Half the width in metres of the light in the eyes of someone else. */
export const GLARE = { low: 0.4, high: 1.3 };

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How much a lamp dazzles, 0 to 1. `facing` is 1 for someone straight ahead of it and -1 behind it. */
export const glareOf = (lights: Lights, night: number, facing: number) => lights === "off" ? 0 : lights === "high"
  ? (0.6 + 0.4 * night) * smooth(0.3, 0.97, facing)
  : 0.45 * night * smooth(0.2, 0.95, facing);
