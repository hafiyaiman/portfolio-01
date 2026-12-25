import { Color, MathUtils, Vector3 } from "three";
import { CLIMB_WIDTH_HALF, climbLegs, climbSurfaceAt } from "../environment/climb.ts";
import { roadSurfaceHeightAt } from "../environment/track.ts";
import type { Quality } from "./quality";

export const SKY = {
  hazeSempah: "#b9cfd1",
  hazeLow: "#bfd3d6",
  hazeHigh: "#d3dddd",
  horizon: "#d9e6e6",
  zenithSempah: "#4a8cc2",
  zenith: "#5b97c4",
  sunGlow: "#fff3dc",
};
export const SKY_LIGHT = "#cfe2ee";
export const GROUND_LIGHT = "#84906a";
export const SUN_DIRECTION = new Vector3(150, 350, -200).normalize();

export type SunShadow = { method: "sun"; mapSize: number; radius: number };

export const SHADOWS: Record<Quality["shadows"], { method: "none" } | { method: "blob" } | SunShadow> = {
  off: { method: "none" },
  basic: { method: "blob" },
  medium: { method: "sun", mapSize: 1024, radius: 35 },
  high: { method: "sun", mapSize: 2048, radius: 70 },
  ultra: { method: "sun", mapSize: 4096, radius: 120 },
};

/** Live cube size and pace, or null for the fixed sky. */
export const REFLECTIONS: Record<Quality["reflections"], { size: number; everyFrames: number } | null> = {
  static: null,
  basic: { size: 64, everyFrames: 4 },
  medium: { size: 128, everyFrames: 2 },
  high: { size: 256, everyFrames: 1 },
};

export const EFFECTS: Record<Quality["effects"], { smokeParticles: number }> = {
  low: { smokeParticles: 48 },
  medium: { smokeParticles: 100 },
  high: { smokeParticles: 160 },
};

/** Mist wisps drawn, as a share of those placed along the road. */
export const WISPS: Record<Quality["effects"], number> = { low: 0, medium: 0.5, high: 1 };

/** Exponential-squared fog that hides 98% of an object at the view distance. */
export function fogDensity(viewDistance: number) {
  return Math.sqrt(-Math.log(0.02)) / viewDistance;
}

// The climb runs from Genting Sempah at y = -593 to the loop, and the loop from y = 10 to the resort at y = 447.
const SEMPAH = -640, LOWEST = -10, HIGHEST = 450;
const MIST_AT_THE_JOIN = 0.0006;
const MIST_AT_THE_TOP = fogDensity(560);
// Any thicker and the next corner would be hard to see.
const THICKEST = 0.0083;

// The cloud sea fills the valleys at this height, but always stays this far below the car.
const CLOUD_SEA = -390, CLOUD_SEA_BELOW = 380;

export type Air = { haze: Color; zenith: Color; density: number; clarity: number; sea: number; sun: number; fill: number; sunColor: Color };

export function createAir(): Air {
  return { haze: new Color(), zenith: new Color(), density: 0, clarity: 0, sea: 0, sun: 0, fill: 0, sunColor: new Color() };
}

const hazeSempah = new Color(SKY.hazeSempah), hazeLow = new Color(SKY.hazeLow), hazeHigh = new Color(SKY.hazeHigh);
const zenithSempah = new Color(SKY.zenithSempah), zenithLow = new Color(SKY.zenith);
const sunSempah = new Color("#ffe3b6"), sunLow = new Color("#ffeccb"), sunHigh = new Color("#fbf3e4");

/** The air around the car: clear and warm at Sempah, pale, soft and misty at the resort. */
export function airAt(altitude: number, viewDistance: number, out: Air) {
  const climb = MathUtils.smoothstep(altitude, SEMPAH, LOWEST), height = MathUtils.smoothstep(altitude, LOWEST, HIGHEST);
  out.haze.copy(hazeSempah).lerp(hazeLow, climb).lerp(hazeHigh, height);
  out.zenith.copy(zenithSempah).lerp(zenithLow, climb).lerp(out.haze, 0.7 * height);
  // Never thinner than the view distance needs to hide where the world stops.
  const thinnest = fogDensity(viewDistance), mist = Math.max(MIST_AT_THE_JOIN * climb, MIST_AT_THE_TOP * height);
  out.density = Math.max(thinnest, Math.min(THICKEST, Math.hypot(thinnest, mist)));
  // Ridges far beyond a short view distance would look closer than the hills in front of them.
  const reach = MathUtils.clamp(Math.log(viewDistance / 200) / Math.log(1800 / 200), 0, 1);
  out.clarity = MathUtils.lerp(0.5, 1, reach) * (1.08 - 0.08 * climb - 0.12 * height);
  out.sea = Math.min(CLOUD_SEA, altitude - CLOUD_SEA_BELOW);
  out.sun = 3 - 0.1 * climb - 0.5 * height;
  out.fill = 2 + 0.1 * climb + 0.2 * height;
  out.sunColor.copy(sunSempah).lerp(sunLow, climb).lerp(sunHigh, height);
  return out;
}

/** The land around the course as one mesh: metres, light 0-255, and corners of upward-facing triangles. `coarse` is the
 * same land in fewer triangles, for short view distances. */
export type RidgeData = {
  positions: Float32Array<ArrayBuffer>;
  light: Uint8Array<ArrayBuffer>;
  triangles: Uint16Array<ArrayBuffer>;
  coarse: Uint16Array<ArrayBuffer>;
};

/** ridges.bin holds five Float32 (vertices, triangles, x and z of the grid's corner, grid step), then per vertex
 * Uint16 column, Uint16 row, Int16 height, Uint16 light, then Uint16 corners, then Uint16 corners of the coarse land. */
export function decodeRidges(buffer: ArrayBuffer): RidgeData {
  const [vertices, count, left, bottom, step] = new Float32Array(buffer, 0, 5);
  const values = new Int16Array(buffer, 20, vertices * 4), positions = new Float32Array(vertices * 3), light = new Uint8Array(vertices);
  for (let i = 0; i < vertices; i++) {
    positions.set([left + values[i * 4] * step, values[i * 4 + 2], bottom + values[i * 4 + 1] * step], i * 3);
    light[i] = values[i * 4 + 3];
  }
  const fine = 20 + vertices * 8, coarse = fine + count * 6;
  return { positions, light, triangles: new Uint16Array(buffer.slice(fine, coarse)), coarse: new Uint16Array(buffer.slice(coarse)) };
}

/** Metres the camera may move sideways and in height before the ridges are chosen and ordered again. */
export const RIDGE_MOVE = 100, RIDGE_RISE = 40;

/** Returns cull(x, y, z, shown), which marks the triangles that may face a camera near that place and counts them.
 * About half of the land faces away, and the graphics card would only throw it away. */
export function createRidgeCull({ positions, triangles }: Pick<RidgeData, "positions" | "triangles">) {
  const count = triangles.length / 3, planes = new Float64Array(count * 4), reach = new Float64Array(count);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < count; i++) {
    a.fromArray(positions, triangles[i * 3] * 3);
    b.fromArray(positions, triangles[i * 3 + 1] * 3).sub(a);
    c.fromArray(positions, triangles[i * 3 + 2] * 3).sub(a);
    b.cross(c).normalize();
    planes.set([b.x, b.y, b.z, -b.dot(a)], i * 4);
    // A little over the limits, for rounding.
    reach[i] = 1 + RIDGE_MOVE * Math.hypot(b.x, b.z) + RIDGE_RISE * Math.abs(b.y);
  }
  return (x: number, y: number, z: number, shown: Uint8Array) => {
    let sum = 0;
    for (let i = 0; i < count; i++) sum += shown[i] = planes[i * 4] * x + planes[i * 4 + 1] * y + planes[i * 4 + 2] * z + planes[i * 4 + 3] > -reach[i] ? 1 : 0;
    return sum;
  };
}

const BUCKETS = 2048;

/** Returns order(x, z, out, shown), which writes the shown triangles, or all, from the farthest to the nearest, so that
 * nearer ridges paint over farther ones. The depth buffer has no precision left for them. */
export function createRidgeOrder({ positions, triangles }: Pick<RidgeData, "positions" | "triangles">) {
  const count = triangles.length / 3, middles = new Float32Array(count * 2);
  for (let i = 0; i < triangles.length; i++) for (const axis of [0, 2]) middles[Math.floor(i / 3) * 2 + axis / 2] += positions[triangles[i] * 3 + axis] / 3;
  const bucket = new Uint16Array(count), next = new Uint32Array(BUCKETS);
  return (x: number, z: number, out: Uint16Array, shown?: Uint8Array) => {
    next.fill(0);
    for (let i = 0; i < count; i++) {
      if (shown && !shown[i]) continue;
      const squared = (middles[i * 2] - x) ** 2 + (middles[i * 2 + 1] - z) ** 2;
      // Even steps of 0.35% in distance, from 100 km inwards.
      const b = MathUtils.clamp(Math.floor((Math.log(1e10) - Math.log(squared + 1)) * 142), 0, BUCKETS - 1);
      bucket[i] = b;
      next[b]++;
    }
    for (let b = 0, at = 0; b < BUCKETS; b++) {
      const size = next[b];
      next[b] = at;
      at += size;
    }
    for (let i = 0; i < count; i++) {
      if (shown && !shown[i]) continue;
      const to = next[bucket[i]]++ * 3;
      out[to] = triangles[i * 3];
      out[to + 1] = triangles[i * 3 + 1];
      out[to + 2] = triangles[i * 3 + 2];
    }
    return out;
  };
}

const noises = new Map<number, Uint8Array<ArrayBuffer>>();

/** Tileable cloud noise: two unrelated patterns in red and green. Made once, because React may build the sky several times while files load. */
export function noisePixels(size: number) {
  const made = noises.get(size);
  if (made) return made;
  const pixels = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number, seed: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ h >>> 13, 1103515245);
    return ((h ^ h >>> 16) >>> 0) / 4294967296;
  };
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const layer = (u: number, v: number, cells: number, seed: number) => {
    const x = Math.floor(u * cells), y = Math.floor(v * cells);
    const corner = (i: number, j: number) => hash((x + i) % cells, (y + j) % cells, seed);
    const fx = smooth(u * cells - x), fy = smooth(v * cells - y);
    return MathUtils.lerp(MathUtils.lerp(corner(0, 0), corner(1, 0), fx), MathUtils.lerp(corner(0, 1), corner(1, 1), fx), fy);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (const channel of [0, 1]) {
    let sum = 0, weight = 0;
    for (let octave = 0; octave < 5; octave++) {
      const strength = 0.55 ** octave;
      sum += strength * layer(x / size, y / size, 5 * 2 ** octave, channel * 10 + octave);
      weight += strength;
    }
    pixels[(y * size + x) * 4 + channel] = 255 * MathUtils.clamp((sum / weight - 0.5) * 1.9 + 0.5, 0, 1);
  }
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  noises.set(size, pixels);
  return pixels;
}

export function cameraFar(viewDistance: number) {
  return viewDistance + 100;
}

// The axes Matrix4.lookAt gives the shadow camera when up is +Y.
const shadowRight = new Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
const shadowUp = new Vector3().crossVectors(SUN_DIRECTION, shadowRight);

/** Moves a shadow camera target only in whole texels, so edges do not shimmer. */
export function snapToTexel(target: Vector3, texel: number, out: Vector3) {
  const right = Math.round(target.dot(shadowRight) / texel) * texel;
  const up = Math.round(target.dot(shadowUp) / texel) * texel;
  const depth = target.dot(SUN_DIRECTION);
  return out.set(0, 0, 0)
    .addScaledVector(shadowRight, right)
    .addScaledVector(shadowUp, up)
    .addScaledVector(SUN_DIRECTION, depth);
}

/** Per frame: which cube face to draw, if any, and whether a finished cube is
 * waiting to be prefiltered. Filter before drawing, or face 0 is already newer. */
export function createFaceSchedule(everyFrames: number) {
  let frame = 0, nextFace = 0;
  const step: { filter: boolean; face: number | null } = { filter: false, face: null };
  return () => {
    step.filter = step.face === 5;
    step.face = null;
    if (frame++ % everyFrames === 0) {
      step.face = nextFace;
      nextFace = (nextFace + 1) % 6;
    }
    return step;
  };
}

/** Height of the pavement at a position on the climb or the loop, NaN beside them. */
export function pavementHeightAt(x: number, z: number) {
  const leg = climbLegs(x, z, CLIMB_WIDTH_HALF + 1)[0];
  return leg ? climbSurfaceAt(leg.distance, x, z) : roadSurfaceHeightAt(x, z);
}

const BLOB_FADE_HEIGHT = 1.5;
const ON_ROAD = 0.35;

/** Puts the soft shadow on the ground under the car and returns its opacity.
 * `heightAt` knows only the road, so off it the wheels' own plane is used. */
export function placeBlob(
  out: { point: Vector3; normal: Vector3 },
  car: Vector3,
  carUp: Vector3,
  grounded: number,
  heightAt: (x: number, z: number) => number,
  cgHeight: number,
) {
  const road = heightAt(car.x, car.z);
  const gap = car.y - cgHeight - road;
  if (grounded >= 2 && !(Math.abs(gap) <= ON_ROAD)) {
    out.normal.copy(carUp);
    out.point.copy(car).addScaledVector(carUp, -cgHeight);
    return 1;
  }
  if (!(gap >= -ON_ROAD)) return 0;
  out.point.set(car.x, road, car.z);
  const reach = 1.5;
  out.normal.set(
    heightAt(car.x - reach, car.z) - heightAt(car.x + reach, car.z),
    2 * reach,
    heightAt(car.x, car.z - reach) - heightAt(car.x, car.z + reach),
  ).normalize();
  return grounded >= 2 ? 1 : Math.max(0, 1 - Math.max(0, gap) / BLOB_FADE_HEIGHT);
}

/** RGBA sRGB pixels of a hazy equirectangular sky. Row 0 looks straight down. */
export function skyPixels(width: number, height: number) {
  const pixels = new Uint8Array(width * height * 4);
  const ground = new Color(GROUND_LIGHT), zenith = new Color(SKY.zenith), white = new Color("#ffffff");
  const haze = hazeLow.clone().lerp(new Color(SKY.horizon), 0.5);
  const color = new Color(), direction = new Vector3();
  for (let y = 0; y < height; y++) {
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    for (let x = 0; x < width; x++) {
      const azimuth = ((x + 0.5) / width - 0.5) * Math.PI * 2;
      direction.set(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
      if (direction.y < 0) color.copy(haze).lerp(ground, Math.min(1, -direction.y * 5));
      else color.copy(haze).lerp(zenith, direction.y ** 0.8 * 0.9);
      color.lerp(white, Math.max(0, direction.dot(SUN_DIRECTION)) ** 48);
      const hex = color.getHex();
      pixels.set([hex >> 16, (hex >> 8) & 255, hex & 255, 255], (y * width + x) * 4);
    }
  }
  return pixels;
}
