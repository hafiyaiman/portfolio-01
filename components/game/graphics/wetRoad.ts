import { Color, MathUtils, Vector2, Vector3, Vector4, type Quaternion } from "three";
import { SCREEN, SCREEN_AT } from "../environment/papanSuhu.ts";
import { roadSurfaceHeightAt } from "../environment/track.ts";
import type { Air } from "./lightingSettings.ts";
import { BEACONS, LIT, TOLL_ROOF } from "./nightLights.ts";
import { PLAIN } from "./plainShading.ts";

/** Lights near the road that shine back from it at night: the nearest rear lights, and last the Papan Suhu. */
export const GLINTS = 5;
const GLINT_REACH = 70, SCREEN_REACH = 140, SCREEN_STRENGTH = 26;

/** Shared by every material that rain wets. Lighting.tsx and StreetLamps.tsx write them. */
export const wetUniforms = {
  uWet: { value: 0 },
  uRain: { value: 0 },
  /** 1 where rings of drops are drawn. */
  uRings: { value: 0 },
  uRainTime: { value: 0 },
  uWetSky: { value: new Color() },
  uWetHorizon: { value: new Color() },
  /** Roughness of the film and of puddles. Under closed clouds there is no sun to glitter in them. */
  uWetRough: { value: new Vector2(0.3, 0.05) },
  uGlints: { value: Array.from({ length: GLINTS }, () => new Vector4()) },
};

const SHEET = new Color(0.46, 0.51, 0.55), sheet = new Color();

/** The sky that a wet road shows: the open one above, or the closed clouds. */
export function wetAir({ horizon, haze, zenith, cloud, cover }: Air) {
  wetUniforms.uWetHorizon.value.copy(horizon).lerp(haze, 0.5);
  wetUniforms.uWetSky.value.copy(zenith).lerp(sheet.copy(SHEET).multiply(cloud), cover);
  wetUniforms.uWetRough.value.set(0.3 + 0.4 * cover, 0.05 + 0.5 * cover);
}

const tails: Vector4[] = [], place = new Vector3();
let count = 0;
/** Tells the road of a rear light for the next frame. `ahead` and `up` lead there from the car's place. */
export function addTail(position: Vector3, rotation: Quaternion, ahead: number, up: number, strength: number, aside = 0) {
  place.set(aside, up, ahead).applyQuaternion(rotation).add(position);
  (tails[count++] ??= new Vector4()).set(place.x, place.y, place.z, strength);
}

const screen = new Vector3(SCREEN_AT.x, roadSurfaceHeightAt(SCREEN_AT.x, SCREEN_AT.z) + (SCREEN.bottom + SCREEN.top) / 2, SCREEN_AT.z);

/** Hands the lights nearest to the eye to the road and forgets the rest. */
export function showGlints(eye: Vector3, night: number) {
  const out = wetUniforms.uGlints.value, away = ({ x, y, z }: Vector4) => Math.hypot(x - eye.x, y - eye.y, z - eye.z);
  const near = tails.slice(0, count).filter(tail => tail.w > 0 && away(tail) < GLINT_REACH).sort((a, b) => away(a) - away(b));
  for (let i = 0; i < GLINTS - 1; i++) {
    const tail = near[i];
    // A light that comes into reach grows, so that it does not appear at once.
    if (tail) out[i].copy(tail).setW(tail.w * night * MathUtils.smoothstep(GLINT_REACH - away(tail), 0, 15));
    else out[i].set(0, 0, 0, 0);
  }
  const far = eye.distanceTo(screen);
  out[GLINTS - 1].set(screen.x, screen.y, screen.z, SCREEN_STRENGTH * night * MathUtils.smoothstep(SCREEN_REACH - far, 0, 40));
  count = 0;
}

const number = (value: number) => value.toFixed(3);

/** Declarations and functions. They stand after those of the lamps, whose places they read. `groundPool` is how easily
 * water stands on a spot of the road, or -1 on ground that drinks it. */
export const WET_ROAD = /* glsl */ `
uniform float uWet, uRain, uRings, uRainTime;
uniform vec2 uWetRough;
uniform vec3 uWetSky, uWetHorizon;
uniform vec4 uGlints[${GLINTS}];
float groundPool = -1.0;

float wetHash(vec2 cell) { return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453); }

/** Darkens and smooths a wet place. Returns how much water covers it, and how much of that stands as a puddle. */
vec2 wetSurface(vec3 p, vec3 n, inout vec3 color, inout vec2 surface) {
  vec3 toll = abs(tollPlace(p));
  float film = uWet * max(smoothstep(-0.7, 0.4, toll.x - ${number(TOLL_ROOF.across)}), smoothstep(-0.9, 0.5, toll.z - ${number(TOLL_ROOF.along)}));
  if (groundPool < 0.0) {
    color *= 1.0 - 0.2 * film;
    return vec2(0.0);
  }
  float level = smoothstep(0.55, 0.85, abs(n.y));
  color *= 1.0 - mix(0.18, 0.45, level) * film;
  surface.x = mix(surface.x, uWetRough.x, film * level);
  float pool = 0.0;
#ifndef ${PLAIN}
  if (film > 0.6) {
    float low = mix(1.1, 0.67, smoothstep(0.6, 1.0, film));
    pool = smoothstep(low, low + 0.13, groundPool) * level;
    color *= 1.0 - 0.25 * pool;
    surface = mix(surface, vec2(uWetRough.y, 0.0), pool);
  }
#endif
  return vec2(film * level, pool);
}

/** Rings where drops fall into a puddle, as a slope of the water. */
vec2 rainRings(vec2 p) {
  vec2 slope = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    vec2 at = p * (2.3 + 1.1 * float(i)) + float(i) * 17.3, cell = floor(at);
    float chance = wetHash(cell), turn = uRainTime * 1.5 + chance * 7.0, t = fract(turn);
    float other = wetHash(cell + floor(turn) + 0.5);
    vec2 off = at - cell - 0.5 - (vec2(other, fract(other * 57.0)) - 0.5) * 0.45;
    float d = length(off), ring = d - 0.34 * t;
    slope += off / max(d, 0.02) * sin(ring * 42.0) * smoothstep(0.1, 0.0, abs(ring)) * (1.0 - t) * step(fract(chance * 31.0), uRain * 1.1);
  }
  return slope;
}

/** What a wet place shows of the sky, and at night of the lights around it. */
vec3 wetMirror(vec3 p, vec3 face, vec3 even, vec2 water) {
  vec3 look = p - cameraPosition;
  float away = length(look);
  look /= away;
  // Kerbs and stripes are open sheets, some of them turned over.
  if (dot(even, look) > 0.0) even = -even;
  if (dot(face, even) < 0.0) face = -face;
  // Water fills the grain of the asphalt.
  face = normalize(mix(face, even, 0.45 + 0.55 * water.y));
#ifndef ${PLAIN}
  if (uRings > 0.0 && water.y > 0.05 && uRain > 0.0 && away < 26.0) {
    vec2 slope = rainRings(p.xz) * 0.16 * water.y * smoothstep(26.0, 12.0, away);
    face = normalize(face + vec3(slope.x, 0.0, slope.y));
  }
#endif
  float mirror = water.x * mix(0.55, 1.0, water.y), glance = 1.0 - clamp(dot(-look, face), 0.0, 1.0);
  vec3 ray = reflect(look, face);
  float up = max(ray.y, 0.0);
  // Trees and slopes stand beside the road, so low rays seldom reach the bright horizon.
  vec3 sky = mix(uWetHorizon * 0.62, uWetSky, smoothstep(0.04, 0.5, up));
#ifndef ${PLAIN}
  if (water.y > 0.0) {
    // Still water shows their dark outline against the sky.
    vec2 to = p.xz + ray.xz * 9.0 / max(up, 0.12);
    float crowns = 0.3 + 0.13 * sin(to.x * 0.31 + sin(to.y * 0.23) * 1.7) + 0.09 * sin(to.y * 0.67 + to.x * 0.41);
    sky = mix(sky, mix(uWetSky * vec3(0.16, 0.21, 0.15), uWetSky * 1.15, smoothstep(crowns - 0.1, crowns + 0.1, up)), 0.85 * water.y);
  }
#endif
  vec3 shine = sky * (mix(0.035, 0.09, water.y) + 0.9 * pow(glance, 4.0));
#ifndef ${PLAIN}
  if (uNight > 0.0) {
    // Narrow in still water, a long soft streak towards the eye on rough wet asphalt.
    float tight = 1.0 / mix(0.012, 0.0012, water.y);
    vec3 lights = vec3(0.0);
    for (int i = 0; i < ${LIT + GLINTS}; i++) {
      bool lamp = i < ${LIT};
      vec4 light = lamp ? uLamps[min(i, ${LIT - 1})] : uGlints[max(i - ${LIT}, 0)];
      if (light.w <= 0.0) continue;
      vec3 way = light.xyz - p;
      float squared = dot(way, way);
      if (lamp && way.y < 0.0) continue;
      vec3 half_ = normalize(way / sqrt(squared) - look);
      float straight = max(dot(half_, face), 0.02), tilt = 1.0 / (straight * straight) - 1.0;
      float strength = light.w * exp(-tilt * tight) * (0.04 + 0.96 * pow(1.0 - clamp(dot(half_, -look), 0.0, 1.0), 5.0));
      if (lamp) lights += strength * 900.0 / (squared + 40.0) * uLampColor;
      else lights += strength * 40.0 / (squared + 8.0) * (i == ${LIT + GLINTS - 1} ? vec3(0.62, 0.8, 1.0) * 12.0 : vec3(1.0, 0.045, 0.02));
    }
    vec4 ceiling = tollLight(p);
    lights += ceiling.w * 240.0 * pow(max(dot(reflect(look, face), ceiling.xyz), 0.0), 24.0) * vec3(0.9, 0.97, 1.0);
    shine += lights * mix(0.35, 1.0, water.y) * uNight;
  }
  // The roof lights of police cars draw long blue streaks.
  for (int i = 0; i < ${BEACONS}; i++) {
    if (uBeacons[i].w <= 0.0) continue;
    vec4 flash = beaconLight(i, p);
    vec3 half_ = normalize(flash.xyz - look);
    float straight = max(dot(half_, face), 0.02), tilt = 1.0 / (straight * straight) - 1.0;
    shine += flash.w * 9.0 * exp(-tilt / mix(0.016, 0.0016, water.y)) * (0.04 + 0.96 * pow(1.0 - clamp(dot(half_, -look), 0.0, 1.0), 5.0)) * beaconBlue;
  }
#endif
  return shine * mirror;
}
`;
