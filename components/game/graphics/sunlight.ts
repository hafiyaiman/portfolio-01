import { MathUtils, Vector3 } from "three";
import type { SunState } from "../weather/sun.ts";
import { SUN_DIRECTION } from "./lightingSettings.ts";

/** Degrees: the light never comes from lower, where shadows would have no end, nor from straight above, where they have no way. */
const LOWEST = 10, HIGHEST = 86;
/** The light moves in steps of this many degrees, so that shadows stand still between them. */
const STEP = 0.5;
/** Slow things, like the fixed reflections, are made again when the sun has moved this far. */
const FAR = 10;

const RAD = Math.PI / 180;
/** East is +x and north is -z. */
const towards = (azimuth: number, height: number, out: Vector3) =>
  out.set(Math.sin(azimuth * RAD) * Math.cos(height * RAD), Math.sin(height * RAD), -Math.cos(azimuth * RAD) * Math.cos(height * RAD));

const axis = new Vector3();
/** Where the light comes from: the sun, and as night falls more and more the moon, which stands where the sun of the fixed
 * afternoon does. `null` is that afternoon. */
export function sunDirection(sun: SunState | null, out: Vector3): Vector3 {
  if (!sun) return out.copy(SUN_DIRECTION);
  towards(sun.azimuth, MathUtils.clamp(sun.height, LOWEST, HIGHEST), out);
  if (sun.night > 0) out.applyAxisAngle(axis.crossVectors(out, SUN_DIRECTION).normalize(), out.angleTo(SUN_DIRECTION) * sun.night);
  return out;
}

/** The sun or the moon of now. Lighting.tsx moves them every frame. */
export const sunlight = {
  /** Where the light comes from. */
  direction: SUN_DIRECTION.clone(),
  /** Where the sky glows, which is the true place of the sun, or the moon. */
  glow: SUN_DIRECTION.clone(),
  /** 0 to 1: gone for a moment while the glow of the sun ends and that of the moon begins. */
  shine: 1,
  /** Counts up whenever the light has moved far. */
  step: 0,
};
const wanted = new Vector3(), marked = SUN_DIRECTION.clone();

/** `share` below 1 only lets the light glide towards its place, as after a choice, and 1 moves it there in steps. `now` puts it there at once. */
export function turnSun(sun: SunState | null, now: boolean, share = 1) {
  const { direction, glow } = sunlight;
  sunDirection(sun, wanted);
  if (now || (share === 1 && wanted.angleTo(direction) > STEP * RAD)) direction.copy(wanted);
  else if (share < 1) direction.lerp(wanted, share).normalize();
  if (!sun || sun.night > 0.5) glow.copy(SUN_DIRECTION);
  else towards(sun.azimuth, sun.height, glow);
  sunlight.shine = sun ? Math.abs(1 - 2 * sun.night) : 1;
  if (direction.angleTo(marked) > FAR * RAD) {
    marked.copy(direction);
    sunlight.step++;
  }
}
