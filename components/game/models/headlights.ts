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

/** Where the picture is kept as light, the shader shapes the beams itself (graphics/airFog.ts): a flat upper edge, wide at the sides and
 * brightest far ahead. The lamp then only has to look along the road and be wide enough for that. */
export const shapedBeam = (lights: Lights, night: number): Beam => {
  const { intensity, distance } = beamOf(lights, night), high = lights === "high";
  return { down: rad(high ? 0.2 : 0.75), out: rad(1.5), angle: rad(62), penumbra: 1, intensity: intensity * (high ? 1.5 : 2.4), distance: distance * (high ? 1.25 : 1.35) };
};

/** How fast a shaped beam gets weaker below the horizon, per metre down and metre ahead. The faster, the less it lights the road right before the car. */
export const LOW_FALL = 11, HIGH_FALL = 14;
/** How bright the player's own beams hang in fog and rain. The driver looks along the whole high beam, and it must not blind them. */
export const AIR_GLOW = { off: 0, low: 0.9, high: 0.32 };

/** Strength of the glow behind a car that backs up. By day only the lamps themselves show. */
export const reverseGlow = (night: number) => 1.3 * night;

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
