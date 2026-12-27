"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { BufferAttribute, FileLoader, InstancedBufferAttribute, InstancedBufferGeometry, ShaderMaterial } from "three";
import { WISPS } from "./lightingSettings";
import type { Quality } from "./quality";
import type { SkyUniforms } from "./Sky";

const PLACES = "/maps/genting/scenery/wisps.json?v=7";
useLoader.preload(FileLoader, PLACES);

const VERTEX = /* glsl */ `
attribute vec3 place;
attribute vec3 shape;
uniform float uTime, uWisps;
varying vec2 vUv;
varying vec2 vDrift;
varying float vStrength;
void main() {
  float seed = fract(place.x * 0.137 + place.z * 0.311);
  vec3 centre = place;
  centre.xz += vec2(sin(uTime * 0.05 + seed * 40.0), cos(uTime * 0.04 + seed * 70.0)) * 4.0;
  centre.y += sin(uTime * 0.09 + seed * 50.0) * 0.4;
  float d = distance(centre, cameraPosition);
  // Gone before it reaches the camera, and before the end of its range.
  vStrength = shape.z * smoothstep(12.0, 38.0, d) * smoothstep(190.0, 110.0, d)
    * mix(mix(0.1, 0.35, smoothstep(-600.0, 0.0, place.y)), 1.0, smoothstep(0.0, 420.0, place.y)) * uWisps;
  if (vStrength < 0.004) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vec2 toCamera = normalize(cameraPosition.xz - centre.xz);
  centre += vec3(toCamera.y, 0.0, -toCamera.x) * position.x * shape.x;
  centre.y += position.y * shape.y;
  vUv = position.xy * 2.0;
  vDrift = vec2(seed * 7.0 + uTime * 0.006, seed * 3.0) + position.xy * vec2(shape.x, shape.y) * vec2(0.008, 0.014);
  gl_Position = projectionMatrix * viewMatrix * vec4(centre, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uHaze, uCloud;
varying vec2 vUv;
varying vec2 vDrift;
varying float vStrength;
void main() {
  float edge = max(0.0, 1.0 - dot(vUv, vUv));
  float noise = texture2D(uNoise, vDrift).r * 0.7 + texture2D(uNoise, vDrift * 2.7).g * 0.3;
  float alpha = 0.62 * vStrength * edge * edge * smoothstep(0.18, 0.8, noise + edge * 0.18);
  gl_FragColor = vec4(mix(uHaze, vec3(0.88, 0.92, 0.92) * uCloud, 0.5), alpha);
  #include <colorspace_fragment>
}
`;

function createWispGeometry(wisps: number[]) {
  const count = wisps.length / 6, place = new Float32Array(count * 3), shape = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    place.set(wisps.slice(i * 6, i * 6 + 3), i * 3);
    shape.set(wisps.slice(i * 6 + 3, i * 6 + 6), i * 3);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  geometry.setAttribute("place", new InstancedBufferAttribute(place, 3));
  geometry.setAttribute("shape", new InstancedBufferAttribute(shape, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

function createWispMaterial(uniforms: SkyUniforms) {
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uNoise: uniforms.uNoise, uHaze: uniforms.uHaze, uCloud: uniforms.uCloud, uWisps: uniforms.uWisps, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

function setShare(geometry: InstancedBufferGeometry, share: number) {
  geometry.instanceCount = Math.ceil(share * geometry.getAttribute("place").count);
}

function advance(material: ShaderMaterial, seconds: number) {
  material.uniforms.uTime.value += Math.min(seconds, 0.1);
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function useReducedMotion() {
  return useSyncExternalStore(
    listener => {
      const query = window.matchMedia(REDUCED_MOTION);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
}

/** Drifting wisps along the road, all in one draw call. The vertex shader drops those out of range. */
export function Mist({ uniforms, effects }: { uniforms: SkyUniforms; effects: Quality["effects"] }) {
  const json = useLoader(FileLoader, PLACES) as string;
  const geometry = useMemo(() => createWispGeometry(JSON.parse(json) as number[]), [json]);
  const [material] = useState(() => createWispMaterial(uniforms));
  const invalidate = useThree(state => state.invalidate);
  const still = useReducedMotion();

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);
  useEffect(() => {
    setShare(geometry, WISPS[effects]);
    invalidate();
  }, [geometry, effects, invalidate]);

  useFrame((_, delta) => {
    if (!still) advance(material, delta);
  });

  // Before the tyre smoke, which is always closer.
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-1} visible={WISPS[effects] > 0} />;
}
