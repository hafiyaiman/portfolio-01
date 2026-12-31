import { Color, MathUtils } from "three";
import type { Air } from "./lightingSettings.ts";

/** Half of the contrast is left at this many metres. */
const HALF_AT = 20;
export const THICK = Math.sqrt(Math.log(2)) / HALF_AT;
/** Edge lines, kerbs and walls keep this share of theirs up to CLEAR metres from the eye, which rides 7 m behind the car. It fades out by GONE. */
const KEPT = 0.34, CLEAR = 47, GONE = 65;
/** In ms, how long it takes to close in and to lift. */
const EASE = 400;
const WHITE = new Color("#dfe5e6"), white = new Color();

/** How thick the mist round this driver is, 0 to 1. The materials of the road read it. */
export const thickUniforms = { uThick: { value: 0 } };

/** From the milliseconds since it came and until it ends. */
export const mistShare = (since: number, left: number) => MathUtils.clamp(Math.min(since, left) / EASE, 0, 1);

/** The pack Kabus closes in on one driver. By day it is white, and at night as dark as the air is. */
export function thickenAir(air: Air, share: number) {
  thickUniforms.uThick.value = share;
  if (share <= 0) return;
  const light = Math.max(air.haze.r, air.haze.g, air.haze.b);
  air.haze.lerp(white.copy(WHITE).multiplyScalar(Math.min(1, light * 1.15)), 0.8 * share);
  air.horizon.lerp(air.haze, share);
  air.zenith.lerp(air.haze, share);
  air.density = Math.max(air.density, MathUtils.lerp(air.density, THICK, share));
  air.clarity *= 1 - share;
  air.wisps *= 1 - share;
  air.sun *= 1 - 0.7 * share;
}

/** What is left of the fog on edge lines, kerbs and walls. The same as EDGE_FOG below. */
export const edgeFog = (fog: number, away: number, thick: number) =>
  Math.min(fog, 1 - thick * KEPT * (1 - MathUtils.smoothstep(away, CLEAR, GONE)));

const number = (value: number) => value.toFixed(3);
/** Stands in for fog_fragment of three. `edge` says in GLSL what is an edge. */
export const edgeFogFragment = (edge: string) => /* glsl */ `
#ifdef USE_FOG
  float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  if (uThick > 0.0 && ${edge}) fogFactor = min(fogFactor, 1.0 - uThick * ${number(KEPT)} * (1.0 - smoothstep(${number(CLEAR)}, ${number(GONE)}, vFogDepth)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif
`;
