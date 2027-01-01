"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BackSide, CylinderGeometry, DoubleSide, type Group, Mesh, ShaderMaterial, Vector3, type InstancedBufferGeometry } from "three";
import { seat } from "../cockpit/useCockpitStore";
import { underRoof } from "../environment/roofs";
import { localCar } from "../multiplayer/localCar";
import { carBody } from "../physics/carBody";
import { AS_SEEN, pictureUniforms } from "./film";
import { forPicture } from "./picture";
import { EFFECTS } from "./lightingSettings";
import { BEACONS_AT, LAMPS_AT, nightUniforms, TOLL_ROOF } from "./nightLights";
import type { Quality } from "./quality";
import { BOX, LOOP, rainGeometry, STREAK } from "./rainDrops";
import type { SkyUniforms } from "./Sky";
import { useReducedMotion } from "./useReducedMotion";
import { wetUniforms } from "./wetRoad";

// Below this much rain nothing is drawn.
const LEAST = 0.02;
// A camera that moves faster than any car has jumped.
const JUMP = 120;

const VERTEX = /* glsl */ `
attribute vec4 drop;
attribute vec3 falls;
uniform vec3 uPass, uBeamAt, uBeamWay, uWind, uBlown;
uniform float uLoop, uOpen, uPixel, uBeam, uNear;
varying float vStrength;
varying float vLit;
varying float vBeacon;
varying vec2 vPlace;
${LAMPS_AT}${BEACONS_AT}
void main() {
  const vec3 box = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
  vec3 low = cameraPosition - box * 0.5, way = vec3(falls.y, -falls.x, falls.z), place = (drop.xyz + way * uLoop) * box;
  // Each time it comes in again from above, a drop falls somewhere else.
  float turn = floor(mod(floor((place.y - low.y) / box.y), falls.x) + 0.5);
  // Fine drops go with the gusts, heavy ones less.
  float light = 1.25 - 0.6 * drop.w;
  place.xz += fract(turn * vec2(0.7548777, 0.5698403)) * box.xz + uBlown.xz * floor(light * 8.0) / 8.0;
  place = low + mod(place - low, box);
  float d = distance(place, cameraPosition);
  vec3 toll = abs(tollPlace(place));
  // Gone before the end of the box, right before the eye, and under the roof of the toll.
  vStrength = uOpen * smoothstep(${(BOX.x / 2).toFixed(1)}, ${(BOX.x / 2 - 5).toFixed(1)}, d) * smoothstep(uNear, uNear + 1.5, d) * (0.5 + 0.5 * drop.w);
  if (toll.x < ${TOLL_ROOF.across.toFixed(3)} && toll.z < ${TOLL_ROOF.along.toFixed(3)}) vStrength = 0.0;
  if (vStrength < 0.01) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  // Its way through the air as the eye sees it: it falls, the wind takes it, and the car drives into it.
  way = uPass - way * box / ${LOOP.toFixed(1)} - uWind * light;
  float speed = length(way);
  way *= clamp(speed * ${STREAK.exposure}, ${STREAK.shortest}, ${STREAK.longest}) / max(speed, 0.001);
  vec3 eye = place - cameraPosition;
  vec3 aside = cross(way, eye);
  // Never thinner than a pixel, only fainter.
  float real = 0.0028 + 0.006 * drop.w, wide = max(real, 0.85 * uPixel * d);
  vStrength *= min(1.0, 0.3 + 0.7 * real / wide);
  // A drop that smears farther in one picture covers each place for a shorter time.
  vStrength *= mix(1.0, 0.62, smoothstep(0.4, 2.2, length(way)));
  vLit = lampsAt(place);
  vBeacon = beaconsAt(place);
  vec3 lamp = place - uBeamAt;
  float far = length(lamp);
  vLit += uBeam * smoothstep(0.86, 0.985, dot(lamp / max(far, 0.1), uBeamWay)) * exp(-far * 0.14) * 1.6;
  vPlace = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(place + way * position.y + aside / max(length(aside), 0.001) * wide * position.x, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uHaze, uCloud, uLampColor;
varying float vStrength;
varying float vLit;
varying float vBeacon;
varying vec2 vPlace;
${AS_SEEN}
void main() {
  // Rounder at its head, thin at its tail, and lit like water: bright along the middle.
  float body = (1.0 - vPlace.x * vPlace.x) * smoothstep(0.0, 0.25, vPlace.y) * smoothstep(1.0, 0.45, vPlace.y);
  vec3 color = mix(uHaze, vec3(0.92, 0.96, 0.98) * uCloud, 0.7) + vLit * uLampColor + vBeacon * vec3(0.03, 0.2, 1.0);
  gl_FragColor = vec4(color, min(1.0, body * vStrength * (0.7 + 0.8 * min(vLit + vBeacon, 1.0))));
  gl_FragColor.rgb = asSeen(gl_FragColor.rgb);
}
`;

function createRainMaterial({ uHaze, uCloud }: SkyUniforms) {
  return new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
    uniforms: {
      ...pictureUniforms, ...nightUniforms, uHaze, uCloud, uWind: { value: new Vector3() }, uBlown: { value: new Vector3() }, uOpen: { value: 1 }, uPixel: { value: 0.001 }, uNear: { value: 0.7 }, uBeam: { value: 0 },
      uLoop: { value: 0 }, uPass: { value: new Vector3() }, uBeamAt: { value: new Vector3() }, uBeamWay: { value: new Vector3(0, 0, 1) },
    },
  });
}

const turn = { x: 0, y: 0, z: 0, w: 1 }, moved = new Vector3();

function setBeam({ uBeam, uBeamAt, uBeamWay }: ShaderMaterial["uniforms"]) {
  const body = carBody.current, { lightsOff, highBeam } = localCar.state;
  uBeam.value = !body || lightsOff ? 0 : nightUniforms.uNight.value * (highBeam ? 1.5 : 1);
  if (!body) return;
  Object.assign(turn, body.rotation());
  (uBeamWay.value as Vector3).set(0, -0.03, 1).normalize().applyQuaternion(turn as never);
  (uBeamAt.value as Vector3).copy(body.translation()).addScaledVector(uBeamWay.value, 1.6);
}

function setFall({ uLoop, uPass }: ShaderMaterial["uniforms"], dt: number, speed: Vector3) {
  uLoop.value = (uLoop.value + dt / LOOP) % 1;
  uPass.value.copy(speed);
}

/** The wind over the road: it turns slowly, and its gusts come and go. More rain brings more of it. */
function setWind({ uWind, uBlown }: ShaderMaterial["uniforms"], seconds: number, rain: number, dt: number) {
  const gust = 0.5 + 0.32 * Math.sin(seconds * 0.43) + 0.18 * Math.sin(seconds * 1.13 + 1), way = 0.5 + 0.5 * Math.sin(seconds * 0.05), strong = gust * (0.6 + 3.2 * rain);
  uWind.value.set(Math.cos(way) * strong, 0, Math.sin(way) * strong);
  uBlown.value.addScaledVector(uWind.value, dt);
  // Eight whole boxes, since the drops go along by eighths: nothing jumps.
  for (const [axis, box] of [["x", BOX.x], ["z", BOX.z]] as const) uBlown.value[axis] %= box * 8;
}

/** Curtains of rain farther away than single drops, on two drums round the eye. */
const FAR_VERTEX = /* glsl */ `
varying vec3 vWay;
varying vec2 vOn;
void main() {
  vWay = position;
  vOn = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);
}
`;
const FAR_FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uHaze, uCloud, uWind;
uniform float uRain, uOpen, uSeconds;
varying vec3 vWay;
varying vec2 vOn;
${AS_SEEN}
void main() {
  float far = length(vWay.xz), side = vOn.x * floor(far * 1.1) , lean = dot(uWind, normalize(vec3(-vWay.z, 0.0, vWay.x))) * 0.11;
  vec2 p = vec2(side - vWay.y * lean / 5.6, vWay.y);
  float sheets = 0.0;
  for (int i = 0; i < 2; i++) {
    float fine = i == 0 ? 0.33 : 0.61, fall = uSeconds * (i == 0 ? 8.5 : 7.0);
    sheets += smoothstep(0.52, 0.86, texture2D(uNoise, vec2(p.x * fine + 0.37 * float(i), (p.y + fall) * 0.024 * (1.0 + 0.4 * float(i)))).r);
  }
  // Swathes of more and less rain drift past.
  float swathe = 0.35 + 0.9 * smoothstep(0.3, 0.7, texture2D(uNoise, vec2(vOn.x * 2.0 + uSeconds * 0.012, 0.3 + uSeconds * 0.05)).g);
  float alpha = sheets * swathe * uRain * uRain * uOpen * 0.085 * smoothstep(0.0, 0.2, vOn.y) * smoothstep(1.0, 0.6, vOn.y);
  gl_FragColor = vec4(asSeen(mix(uHaze, vec3(0.94, 0.97, 0.98) * uCloud, 0.45)), alpha);
}
`;
function createSheets({ uHaze, uCloud, uNoise }: SkyUniforms, drops: ShaderMaterial) {
  return new ShaderMaterial({
    vertexShader: FAR_VERTEX, fragmentShader: FAR_FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, side: BackSide,
    uniforms: { ...pictureUniforms, uHaze, uCloud, uNoise, uWind: drops.uniforms.uWind, uOpen: drops.uniforms.uOpen, uRain: wetUniforms.uRain, uSeconds: { value: 0 } },
  });
}
const createDrums = () => [19, 38].map(far => new CylinderGeometry(far, far, far * 1.5, 40, 1, true));
function setSeconds({ uSeconds }: ShaderMaterial["uniforms"], dt: number) {
  uSeconds.value = (uSeconds.value + dt) % 2000;
  return uSeconds.value as number;
}

/** From the driver's seat no drop is drawn that would fall inside the car. */
function setView({ uOpen, uPixel, uNear }: ShaderMaterial["uniforms"], open: number, share: number, pixel: number) {
  uNear.value = seat.taken ? 1.9 : 0.7;
  uOpen.value += (open - uOpen.value) * share;
  uPixel.value = pixel;
}

function setCount(geometry: InstancedBufferGeometry, count: number) {
  geometry.instanceCount = count;
}

/** Falling rain round the camera, in one draw call. The graphics card moves the drops. */
export function Rain({ uniforms, effects }: { uniforms: SkyUniforms; effects: Quality["effects"] }) {
  const still = useReducedMotion(), most = Math.round(EFFECTS[effects].rainDrops * (still ? 0.25 : 1));
  const geometry = useMemo(() => rainGeometry(most), [most]);
  const [material] = useState(() => createRainMaterial(uniforms));
  const eye = useRef<{ at: Vector3; speed: Vector3; known: boolean }>({ at: new Vector3(), speed: new Vector3(), known: false });
  const [far] = useState(() => ({ material: createSheets(uniforms, material), drums: createDrums() }));
  const mesh = useRef<Group>(null);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => { material.dispose(); far.material.dispose(); for (const drum of far.drums) drum.dispose(); }, [material, far]);

  const three = useThree(state => state.get);
  // Its shader is ready before the first drop.
  useEffect(() => { const { gl, scene, camera } = three(); forPicture(gl, () => { for (const each of [new Mesh(geometry, material), new Mesh(far.drums[0], far.material)]) gl.compile(each, camera, scene); }); }, [geometry, material, far, three]);

  // After the follow camera (-2) and the air (-0.5).
  useFrame(({ camera, gl }, seconds) => {
    const rain = wetUniforms.uRain.value, { at, speed, known } = eye.current, u = material.uniforms, dt = Math.min(seconds, 0.1);
    if (mesh.current) mesh.current.visible = rain >= LEAST;
    if (rain < LEAST) { eye.current.known = false; return; }
    if (known && dt > 0) {
      moved.copy(camera.position).sub(at).divideScalar(seconds);
      if (moved.length() < JUMP) speed.lerp(moved, 1 - Math.exp(-10 * dt));
    }
    at.copy(camera.position);
    setFall(u, dt, speed);
    setWind(u, setSeconds(far.material.uniforms, dt), rain, dt);
    setBeam(u);
    // In a tunnel no drop is seen; at its mouth some are.
    const car = carBody.current?.translation() ?? at;
    const open = 1 - 0.5 * (Number(underRoof(at.x, at.y, at.z)) + Number(underRoof(car.x, car.y, car.z)));
    setView(u, open, known ? 1 - Math.exp(-7 * dt) : 1, 2 / (camera.projectionMatrix.elements[5] * gl.domElement.height));
    setCount(geometry, Math.ceil(most * Math.min(1, 0.12 + rain)));
    eye.current.known = true;
  }, -0.35);

  return (
    <group ref={mesh}>
      <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />
      {effects !== "low" && far.drums.map((drum, i) => <mesh key={i} geometry={drum} material={far.material} frustumCulled={false} renderOrder={1} />)}
    </group>
  );
}
