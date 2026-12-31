"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DynamicDrawUsage,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  ShaderMaterial,
  Vector3,
  type Texture,
} from "three";
import { BytesLoader } from "../world/BytesLoader";
import { air } from "./airFog";
import { AS_SEEN, pictureUniforms } from "./film";
import { createRidgeCull, createRidgeOrder, decodeRidges, noisePixels, REFLECTION_LAYER, RIDGE_MOVE, RIDGE_RISE, SKY } from "./lightingSettings";
import { decodeSkyline, joinSkyline } from "./skyline";
import { sunlight } from "./sunlight";

export const RIDGES = "/maps/genting/scenery/ridges.bin?v=13";
export const SKYLINE = "/maps/genting/scenery/skyline.bin?v=10";
// Preloads start every scenery file at once instead of one after another.
useLoader.preload(BytesLoader, [RIDGES, SKYLINE]);
// After every solid object, so hidden sky costs nothing.
const SKY_ORDER = 1000;

/** Shared by the sky, the ridges and the mist; Lighting updates it every frame. */
export function createSkyUniforms() {
  const size = 256, noise: Texture = new DataTexture(noisePixels(size), size, size);
  noise.wrapS = noise.wrapT = RepeatWrapping;
  noise.magFilter = LinearFilter;
  noise.minFilter = LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.anisotropy = 4;
  noise.needsUpdate = true;
  return {
    ...pictureUniforms,
    /** The same air that all materials have; its clouds drift. */
    uAir: { value: air },
    uNoise: { value: noise },
    uHaze: { value: new Color(SKY.hazeLow) },
    /** The haze with the sun behind one and against the sun. */
    uAway: { value: new Color(SKY.hazeLow) },
    uToward: { value: new Color(SKY.hazeLow) },
    uHorizon: { value: new Color(SKY.horizon) },
    uZenith: { value: new Color(SKY.zenith) },
    uGlow: { value: new Color(SKY.sunGlow) },
    /** Where the light comes from, where the sky glows, and how much. */
    uSun: { value: sunlight.direction },
    uGlowAt: { value: sunlight.glow },
    uShine: { value: 1 },
    /** 0 with the usual loose clouds, 1 where they close the sky. */
    uCover: { value: 0 },
    uDensity: { value: 0.003 },
    uClarity: { value: 1 },
    uSea: { value: -390 },
    uView: { value: 650 },
    /** How strong the wisps beside the road are. 1 on a fine day. */
    uWisps: { value: 1 },
    /** 0 on a fine day, 1 where cloud hides the sky. */
    uKabus: { value: 0 },
    /** 0 by day, 1 at night, and what the colours of clouds and of far land are multiplied by. */
    uNight: { value: 0 },
    uCloud: { value: new Color(1, 1, 1) },
    uLand: { value: new Color(1, 1, 1) },
    uStars: { value: 0 },
    /** Lightning, and the side of the sky it is on. */
    uFlash: { value: 0 },
    uFlashAt: { value: new Vector3(0, 0.3, -1).normalize() },
  };
}
export type SkyUniforms = ReturnType<typeof createSkyUniforms>;

const SHARED = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uHaze, uHorizon, uZenith, uGlow, uSun, uGlowAt, uCloud, uLand, uAway, uToward;
uniform vec4 uAir[5];
uniform float uDensity, uClarity, uSea, uView, uKabus, uNight, uStars, uShine, uCover;

${AS_SEEN}
/** How much a direction has of the light of a low sun. airColor() in airFog.ts does the same. */
float sunward(vec3 dir) {
  float toward = clamp(dot(dir, uGlowAt), 0.0, 1.0), wide = 0.5 + 0.5 * dot(dir.xz, uGlowAt.xz);
  return clamp(0.62 * wide * wide + 0.6 * toward * toward * toward * toward, 0.0, 1.25);
}
vec3 hazeTo(vec3 dir) { return uAsLight > 0.5 ? mix(uAway, uToward, sunward(dir)) : uHaze; }

// The cloud sea fills the valleys as one level sheet, whatever ground is under it.
vec3 cloudSea(vec3 dir) {
  float t = (cameraPosition.y - uSea) / max(-dir.y, 0.004);
  vec2 p = cameraPosition.xz + dir.xz * t;
  vec2 q = p / 7500.0, sun = normalize(uSun.xz) * 0.035;
  float body = texture2D(uNoise, q).r;
  float lit = body - texture2D(uNoise, q + sun).r;
  float fine = texture2D(uNoise, p / 2300.0).g;
  float bright = clamp(0.55 + lit * 1.5 + (body - 0.5) * 0.55 + (fine - 0.5) * 0.45 * exp(-t / 9000.0), 0.0, 1.0);
  vec3 color = mix(vec3(0.44, 0.58, 0.65), vec3(0.88, 0.92, 0.92), bright) * uCloud;
  float far = 1.0 - exp(-t / 16000.0);
  return mix(color, hazeTo(dir), 1.0 - (1.0 - far) * uClarity * 0.85);
}
`;

const SKY_VERTEX = /* glsl */ `
varying vec3 vRay;
void main() {
  vec4 ray = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vRay = transpose(mat3(viewMatrix)) * (ray.xyz / ray.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
varying vec3 vRay;
uniform float uFlash;
uniform vec3 uFlashAt;
${SHARED}
// One star in some of the cells of a grid on the faces of a cube around the camera.
float stars(vec3 dir) {
  vec3 a = abs(dir);
  float side = max(a.x, max(a.y, a.z));
  vec2 at = (a.y > max(a.x, a.z) ? dir.xz : a.x > a.z ? dir.yz : dir.xy) / side * 70.0 + (a.y > max(a.x, a.z) ? 0.0 : a.x > a.z ? 311.0 : 733.0);
  vec2 cell = floor(at);
  vec3 chance = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
  float d = length(at - cell - 0.2 - 0.6 * chance.xy), soft = max(fwidth(at.x), fwidth(at.y));
  soft = min(soft, 0.5);
  return step(0.9, chance.z) * (chance.x * 0.8 + 0.2) * smoothstep(0.05 + soft, 0.0, d);
}
void main() {
  vec3 dir = normalize(vRay);
  float up = max(dir.y, 0.0);
  vec3 haze = hazeTo(dir), horizon = uHorizon;
  float climb = 4.8, side = 0.0;
  if (uAsLight > 0.5) {
    // Light that has come a long way through the air: warm low down towards the sun, blue behind one and above.
    side = sunward(dir);
    horizon = mix(mix(uHorizon, uAway, 0.55), mix(uHorizon, uToward, 0.6), side);
    climb = mix(5.6, 3.4, side);
  }
  vec3 color = mix(haze, horizon, smoothstep(0.02, 0.14, up));
  color = mix(color, uZenith, 1.0 - exp(-climb * max(up - 0.05, 0.0)));

  if (uStars > 0.0) color += uStars * stars(dir) * smoothstep(0.05, 0.4, up) * vec3(0.8, 0.88, 1.0);

  // Broken cumulus on a level sheet, which rain clouds close, lit from the sun's side.
  vec2 p = dir.xz / (up + 0.22) * 0.26 + cameraPosition.xz / 60000.0 + uAir[3].w * vec2(0.00006, 0.000024);
  float veil = 0.0;
  if (uAsLight > 0.5) {
    // Thin ice clouds, far above the others and drawn out by the wind.
    vec2 q = dir.xz / (up + 0.3) * vec2(0.16, 0.55);
    q = vec2(q.x + 0.25 * q.y, q.y);
    veil = smoothstep(0.5, 0.95, texture2D(uNoise, q).g * 0.6 + texture2D(uNoise, q * vec2(2.7, 4.3)).r * 0.4) * smoothstep(0.06, 0.3, up) * (1.0 - uCover) * 0.5;
    color = mix(color, mix(vec3(0.9, 0.93, 0.96), uToward * 1.15, 0.5 * side) * uCloud, veil);
  }
  vec2 toSun = normalize(uSun.xz) * 0.03;
  float edge = (texture2D(uNoise, p * 3.1).g - 0.5) * 0.26 + (texture2D(uNoise, p * 9.0).r - 0.5) * 0.09;
  float body = texture2D(uNoise, p).r + edge;
  float behind = texture2D(uNoise, p + toSun).r + edge * 0.5;
  float cover = smoothstep(mix(0.54, -0.25, uCover), mix(0.7, 0.1, uCover), body) * smoothstep(0.02, 0.16, up);
  float bright = clamp(0.85 - (behind - 0.5) * 1.5 + (body - behind) * 0.8, 0.0, 1.0);
  // From below a closed sheet is grey, darker where it is thicker.
  float under = clamp(0.62 - (body - 0.5) * 1.1 + (body - behind) * 1.2, 0.0, 1.0);
  vec3 sheet = mix(mix(vec3(0.42, 0.53, 0.62), vec3(0.98, 0.97, 0.94), bright), mix(vec3(0.3, 0.35, 0.4), vec3(0.62, 0.67, 0.71), under), uCover);
  vec3 lit = sheet * uCloud;
  if (uAsLight > 0.5) {
    // Edges that the sun shines through are the brightest, and undersides take the colour of the air below them.
    float through = pow(max(dot(dir, uGlowAt), 0.0), 7.0) * uShine * (1.0 - 0.8 * uCover);
    lit = mix(lit, lit * mix(vec3(0.8), uAway * 1.25, 0.6), (1.0 - bright) * 0.6 * (1.0 - uCover));
    lit += uGlow * through * (0.55 * (1.0 - smoothstep(0.25, 1.0, cover)) + 0.16 * bright);
  }
  color = mix(color, lit, cover * mix(0.94, 0.8, uCover));

  // Lightning glows inside the clouds: thin places let more of it through.
  if (uFlash > 0.0) {
    float near = max(dot(dir, uFlashAt), 0.0), thin = 0.25 + 0.95 * clamp(1.15 - body + (body - behind) * 1.5, 0.0, 1.0);
    color += uFlash * cover * thin * (0.05 + 0.2 * pow(near, 3.0) + 0.55 * pow(near, 14.0)) * vec3(0.74, 0.8, 1.0);
  }

  float toward = max(dot(dir, uGlowAt), 0.0);
  color = mix(color, haze, uKabus);
  float shine = uShine * (1.0 - 0.9 * uKabus);
  color = mix(color, uGlow, shine * 0.22 * pow(toward, 5.0) + shine * shine * 0.6 * pow(toward, 90.0));

  color = mix(color, cloudSea(dir), smoothstep(-0.004, -0.05, dir.y));
  color = asSeen(color);
  // The sun itself is far brighter than anything a screen can show, so it glows.
  if (uAsLight > 0.5) color += uGlow * uGlow * shine * shine * (1.0 - 0.96 * cover) * smoothstep(0.0, 0.03, dir.y + 0.02) * (26.0 * smoothstep(0.99986, 0.99993, toward) + 0.9 * pow(toward, 900.0)) * (1.0 - uNight * 0.85);
  gl_FragColor = vec4(color, 1.0);
}
`;

const RIDGE_VERTEX = /* glsl */ `
attribute float light;
attribute vec4 paint;
varying vec3 vWorld;
varying float vLight;
varying vec4 vPaint;
void main() {
  vWorld = position;
  vLight = light;
  vPaint = paint;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (position - cameraPosition), 1.0);
  // Real direction, drawn at the far limit whatever the view distance is.
  gl_Position.z = gl_Position.w * 0.99998;
}
`;

const RIDGE_FRAGMENT = /* glsl */ `
varying vec3 vWorld;
varying float vLight;
varying vec4 vPaint;
${SHARED}
// A third of the rooms of a distant tower have light.
float rooms(vec3 p) {
  vec3 room = floor(p / vec3(5.0, 3.4, 5.0));
  return step(0.68, fract(sin(dot(room, vec3(12.9898, 78.233, 37.719))) * 43758.5453));
}
vec3 shown(vec3 color) { return asSeen(color); }

void main() {
  vec3 offset = vWorld - cameraPosition;
  float d = length(offset);
  // Nearer than this, streamed ground covers everything. Its edge is at least 620 m from every road.
  if (d < min(0.7 * uView, 550.0)) discard;
  vec3 dir = offset / d;

  float canopy = texture2D(uNoise, vWorld.xz / 900.0).g - 0.5;
  float spurs = texture2D(uNoise, vWorld.xz / 3600.0 + vWorld.y / 1500.0).r - 0.5;
  float lit = clamp(vLight + canopy * 0.35 + spurs * 0.5, 0.0, 1.0);
  vec3 color = mix(vec3(0.018, 0.055, 0.03), vec3(0.13, 0.22, 0.06), lit);
  vec3 blue = mix(vec3(0.036, 0.115, 0.14), vec3(0.085, 0.215, 0.225), lit);
  color = mix(color, blue, smoothstep(300.0, 4500.0, d));
  // The resort's towers have their own display colour.
  bool built = vPaint.a > 0.5;
  if (built) color = mix(pow((vPaint.rgb + 0.055) / 1.055, vec3(2.4)), vPaint.rgb / 12.92, vec3(lessThanEqual(vPaint.rgb, vec3(0.04045))));
  color *= uLand;
  vec3 lamps = built && uNight > 0.0 ? uNight * vec3(0.62, 0.4, 0.2) * mix(rooms(vWorld), 0.3, smoothstep(500.0, 1800.0, d)) : vec3(0.0);
  color += lamps;

  float air = mix(0.0, 0.74, smoothstep(6.0, 10.7, log(d)));
  // Far ridges stand clear above the mist of the course.
  float ridgeHaze = max(0.0, 1.0 - (1.0 - air) * uClarity);
  vec3 haze = hazeTo(dir);
  if (uAsLight > 0.5) {
    // Mist lies between the ranges, so that each stands out against the next.
    float layer = texture2D(uNoise, vWorld.xz / 5200.0 + uAir[3].w * 0.00003).g, foot = exp(-max(vWorld.y - uSea - 120.0, 0.0) / 260.0);
    ridgeHaze = clamp(ridgeHaze + (1.0 - ridgeHaze) * foot * (0.25 + 0.6 * layer) * smoothstep(900.0, 5000.0, d), 0.0, 1.0);
  }
  vec3 distant = shown(mix(color, haze, ridgeHaze));

  // Close by, the canopy and the fog of the streamed ground, so that its edge does not show. Fog blends in display colours there.
  vec3 forest = mix(vec3(0.044, 0.099, 0.014), vec3(0.075, 0.152, 0.022), lit) * (1.0 + canopy * 0.9) * uLand;
  float fog = 1.0 - exp(-uDensity * uDensity * d * d * (uAsLight > 0.5 ? 0.74 : 1.0));
  vec3 near = mix(built ? (uNight + uLand.r == 1.0 && uAsLight < 0.5 ? vPaint.rgb : shown(color)) : shown(forest), shown(haze), fog);

  float billow = (texture2D(uNoise, vWorld.xz / 2600.0).r - 0.5) * 190.0;
  float sea = smoothstep(70.0, -60.0, vWorld.y - uSea + billow);
  vec3 result = mix(near, distant, smoothstep(0.0, 2400.0, d - max(1000.0, 0.8 * uView)));
  gl_FragColor = vec4(mix(result, shown(cloudSea(dir)), sea * smoothstep(0.004, -0.004, dir.y)), 1.0);
}
`;

function createSkyMaterial(uniforms: SkyUniforms) {
  return new ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, uniforms, depthWrite: false, toneMapped: false });
}

function createRidgeMaterial(uniforms: SkyUniforms) {
  return new ShaderMaterial({ vertexShader: RIDGE_VERTEX, fragmentShader: RIDGE_FRAGMENT, uniforms, depthWrite: false, toneMapped: false });
}

function createSkyGeometry() {
  const geometry = new BufferGeometry();
  // One triangle that covers the screen.
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return geometry;
}

function createRidgeGeometry(data: ReturnType<typeof joinSkyline>) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(data.positions, 3));
  geometry.setAttribute("light", new BufferAttribute(data.light, 1, true));
  geometry.setAttribute("paint", new BufferAttribute(data.paint, 4, true));
  geometry.setIndex(new BufferAttribute(data.triangles.slice(), 1).setUsage(DynamicDrawUsage));
  return geometry;
}

export function Sky({ uniforms }: { uniforms: SkyUniforms }) {
  const [geometry] = useState(createSkyGeometry);
  const [material] = useState(() => createSkyMaterial(uniforms));
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={SKY_ORDER} layers-mask={1 | (1 << REFLECTION_LAYER)} />;
}

type RidgeChoice = { order: ReturnType<typeof createRidgeOrder>; cull: ReturnType<typeof createRidgeCull>; shown: Uint8Array };

function chooseRidges(geometry: BufferGeometry, { order, cull, shown }: RidgeChoice, x: number, y: number, z: number) {
  const index = geometry.index!, count = cull(x, y, z, shown);
  order(x, z, index.array as Uint16Array, shown);
  index.clearUpdateRanges();
  index.addUpdateRange(0, count * 3);
  index.needsUpdate = true;
  geometry.setDrawRange(0, count * 3);
}

// The two shortest view distances draw the lighter land. Their presets have the least room for triangles.
const COARSE_VIEW = 400;

/** The real land around the course and the resort's towers, one mesh in its real place, so nothing changes shape while
 * driving. It lies behind everything streamed, so a tower's real cells replace its distant copy as soon as they draw. */
export function Ridges({ uniforms, viewDistance }: { uniforms: SkyUniforms; viewDistance: number }) {
  const [land, resort] = useLoader(BytesLoader, [RIDGES, SKYLINE]) as unknown as ArrayBuffer[];
  const coarse = viewDistance <= COARSE_VIEW;
  const { geometry, choice } = useMemo(() => {
    const joined = joinSkyline(decodeRidges(land), decodeSkyline(resort)), data = coarse ? { ...joined, triangles: joined.coarse } : joined;
    return { geometry: createRidgeGeometry(data), choice: { order: createRidgeOrder(data), cull: createRidgeCull(data), shown: new Uint8Array(data.triangles.length / 3) } };
  }, [land, resort, coarse]);
  const [material] = useState(() => createRidgeMaterial(uniforms));
  const ordered = useRef({ geometry: null as BufferGeometry | null, x: 0, y: 0, z: 0 });
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  // After the follow camera (-2).
  useFrame(({ camera }) => {
    const { x, y, z } = camera.position, last = ordered.current;
    if (last.geometry === geometry && Math.hypot(x - last.x, z - last.z) < RIDGE_MOVE && Math.abs(y - last.y) < RIDGE_RISE) return;
    ordered.current = { geometry, x, y, z };
    chooseRidges(geometry, choice, x, y, z);
  }, -0.5);

  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={SKY_ORDER + 1} />;
}
