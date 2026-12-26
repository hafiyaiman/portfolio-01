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
  type Texture,
} from "three";
import { BytesLoader } from "../world/BytesLoader";
import { createRidgeCull, createRidgeOrder, decodeRidges, noisePixels, RIDGE_MOVE, RIDGE_RISE, SKY, SUN_DIRECTION } from "./lightingSettings";
import { decodeSkyline, joinSkyline } from "./skyline";

export const REFLECTION_LAYER = 1;
export const RIDGES = "/maps/genting/scenery/ridges.bin?v=6";
export const SKYLINE = "/maps/genting/scenery/skyline.bin?v=5";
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
    uNoise: { value: noise },
    uHaze: { value: new Color(SKY.hazeLow) },
    uHorizon: { value: new Color(SKY.horizon) },
    uZenith: { value: new Color(SKY.zenith) },
    uGlow: { value: new Color(SKY.sunGlow) },
    uSun: { value: SUN_DIRECTION },
    uDensity: { value: 0.003 },
    uClarity: { value: 1 },
    uSea: { value: -390 },
    uView: { value: 650 },
  };
}
export type SkyUniforms = ReturnType<typeof createSkyUniforms>;

const SHARED = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uHaze, uHorizon, uZenith, uGlow, uSun;
uniform float uDensity, uClarity, uSea, uView;

// The cloud sea fills the valleys as one level sheet, whatever ground is under it.
vec3 cloudSea(vec3 dir) {
  float t = (cameraPosition.y - uSea) / max(-dir.y, 0.004);
  vec2 p = cameraPosition.xz + dir.xz * t;
  vec2 q = p / 7500.0, sun = normalize(uSun.xz) * 0.035;
  float body = texture2D(uNoise, q).r;
  float lit = body - texture2D(uNoise, q + sun).r;
  float fine = texture2D(uNoise, p / 2300.0).g;
  float bright = clamp(0.55 + lit * 1.5 + (body - 0.5) * 0.55 + (fine - 0.5) * 0.45 * exp(-t / 9000.0), 0.0, 1.0);
  vec3 color = mix(vec3(0.44, 0.58, 0.65), vec3(0.88, 0.92, 0.92), bright);
  float far = 1.0 - exp(-t / 16000.0);
  return mix(color, uHaze, 1.0 - (1.0 - far) * uClarity * 0.85);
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
${SHARED}
void main() {
  vec3 dir = normalize(vRay);
  float up = max(dir.y, 0.0);
  vec3 color = mix(uHaze, uHorizon, smoothstep(0.02, 0.14, up));
  color = mix(color, uZenith, 1.0 - exp(-4.8 * max(up - 0.05, 0.0)));

  // Broken cumulus on a level sheet, lit from the sun's side.
  vec2 p = dir.xz / (up + 0.22) * 0.26 + cameraPosition.xz / 60000.0;
  vec2 toSun = normalize(uSun.xz) * 0.03;
  float edge = (texture2D(uNoise, p * 3.1).g - 0.5) * 0.26 + (texture2D(uNoise, p * 9.0).r - 0.5) * 0.09;
  float body = texture2D(uNoise, p).r + edge;
  float behind = texture2D(uNoise, p + toSun).r + edge * 0.5;
  float cover = smoothstep(0.54, 0.7, body) * smoothstep(0.02, 0.16, up);
  float bright = clamp(0.85 - (behind - 0.5) * 1.5 + (body - behind) * 0.8, 0.0, 1.0);
  color = mix(color, mix(vec3(0.42, 0.53, 0.62), vec3(0.98, 0.97, 0.94), bright), cover * 0.94);

  float toward = max(dot(dir, uSun), 0.0);
  color = mix(color, uGlow, 0.22 * pow(toward, 5.0) + 0.6 * pow(toward, 90.0));

  color = mix(color, cloudSea(dir), smoothstep(-0.004, -0.05, dir.y));
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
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
vec3 shown(vec3 color) {
  return linearToOutputTexel(vec4(color, 1.0)).rgb;
}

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

  float air = mix(0.0, 0.74, smoothstep(6.0, 10.7, log(d)));
  // Far ridges stand clear above the mist of the course.
  float ridgeHaze = max(0.0, 1.0 - (1.0 - air) * uClarity);
  vec3 distant = shown(mix(color, uHaze, ridgeHaze));

  // Close by, the canopy and the fog of the streamed ground, so that its edge does not show. Fog blends in display colours there.
  vec3 forest = mix(vec3(0.044, 0.099, 0.014), vec3(0.075, 0.152, 0.022), lit) * (1.0 + canopy * 0.9);
  float fog = 1.0 - exp(-uDensity * uDensity * d * d);
  vec3 near = mix(built ? vPaint.rgb : shown(forest), shown(uHaze), fog);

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
