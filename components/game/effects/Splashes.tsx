"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Mesh, Quaternion, ShaderMaterial, Vector3 } from "three";
import { underRoof } from "../environment/roofs";
import { AS_SEEN, pictureUniforms } from "../graphics/film";
import { pavementHeightAt } from "../graphics/lightingSettings";
import { LAMPS_AT, nightUniforms } from "../graphics/nightLights";
import { forPicture } from "../graphics/picture";
import type { Quality } from "../graphics/quality";
import type { SkyUniforms } from "../graphics/Sky";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { wetUniforms } from "../graphics/wetRoad";
import { localCar } from "../multiplayer/localCar";
import { carBody } from "../physics/carBody";
import { useGameStore } from "../stores/useGameStore";
import { CROWN, LIVES, SplashPool, THROWN } from "./splashDrops";

/** Splashes kept, and how many places of the road are asked for their height in one picture. */
const POOL: Record<Quality["effects"], { most: number; places: number }> = { low: { most: 0, places: 0 }, medium: { most: 260, places: 4 }, high: { most: 700, places: 9 } };

const VERTEX = /* glsl */ `
attribute vec4 begin, way;
attribute vec2 look;
uniform float uNow, uPixel;
varying vec2 vPlace;
varying float vStrength, vLit, vCrown;
${LAMPS_AT}
void main() {
  float thrown = way.w, lasts = mix(${LIVES[CROWN].toFixed(3)}, ${LIVES[THROWN].toFixed(3)}, thrown), age = (uNow - begin.w) / lasts, t = age * lasts;
  if (age < 0.0 || age >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vec3 place = begin.xyz, eye = place - cameraPosition, up = vec3(0.0, 1.0, 0.0);
  float far = length(eye), wide, tall;
  if (thrown > 0.5) {
    // Drops lose their speed to the air and fall.
    float slow = (1.0 - exp(-1.8 * t)) / 1.8;
    vec3 fly = way.xyz * exp(-1.8 * t) - vec3(0.0, 7.0 * t, 0.0);
    place += way.xyz * slow - vec3(0.0, 3.6 * t * t, 0.0);
    up = normalize(fly + vec3(0.0, 0.001, 0.0));
    wide = look.x;
    tall = look.x * 2.0 + min(length(fly) * 0.022, 0.35);
  } else {
    wide = look.x * (0.5 + 1.1 * sqrt(age));
    tall = look.x * 2.2 * (4.0 * age * (1.0 - age) + 0.12);
  }
  vec3 aside = normalize(cross(up, eye));
  float real = wide;
  wide = max(wide, 0.7 * uPixel * far);
  vPlace = position.xy;
  vCrown = 1.0 - thrown;
  vStrength = look.y * (1.0 - age * age) * min(1.0, real / wide) * smoothstep(0.8, 2.0, far) * smoothstep(42.0, 26.0, far);
  vLit = lampsAt(place);
  gl_Position = projectionMatrix * viewMatrix * vec4(place + aside * position.x * wide + up * position.y * tall, 1.0);
}
`;
const FRAGMENT = /* glsl */ `
uniform vec3 uHaze, uCloud, uLampColor;
varying vec2 vPlace;
varying float vStrength, vLit, vCrown;
${AS_SEEN}
void main() {
  float across = abs(vPlace.x), up = vPlace.y;
  // A thin ring of water that opens upwards, with a few beads on its edge; or a drop, drawn out by its flight.
  float wall = smoothstep(0.35, 0.05, abs(across - (0.35 + 0.5 * up))) * smoothstep(1.0, 0.25, up), floor_ = smoothstep(0.22, 0.0, up) * smoothstep(1.0, 0.3, across);
  float drop = (1.0 - vPlace.x * vPlace.x) * smoothstep(0.0, 0.3, up) * smoothstep(1.0, 0.5, up);
  float shape = mix(drop, wall + 0.7 * floor_, vCrown);
  gl_FragColor = vec4(asSeen(mix(uHaze, vec3(0.93, 0.96, 0.98) * uCloud, 0.6) + vLit * uLampColor * 0.8), min(shape * vStrength, 1.0));
}
`;

const turn = new Quaternion(), from = new Vector3(), speed = new Vector3(), ahead = new Vector3();
const between = (low: number, high: number) => low + (high - low) * Math.random();

function setTime({ uNow, uPixel }: ShaderMaterial["uniforms"], now: number, pixel: number) {
  uNow.value = now;
  uPixel.value = pixel;
}

/** Water that jumps where drops hit the road before the camera, and that the wheels of the player's car throw up. One draw call. */
export function Splashes({ uniforms, effects }: { uniforms: SkyUniforms; effects: Quality["effects"] }) {
  const still = useReducedMotion(), { most, places } = POOL[effects];
  const pool = useMemo(() => new SplashPool(Math.max(1, most)), [most]);
  const [material] = useState(() => new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, side: 2,
    uniforms: { ...pictureUniforms, ...nightUniforms, uHaze: uniforms.uHaze, uCloud: uniforms.uCloud, uNow: { value: 0 }, uPixel: { value: 0.001 } },
  }));
  const mesh = useRef<{ visible: boolean }>(null), now = useRef(0), due = useRef(0);
  useEffect(() => () => pool.dispose(), [pool]);
  useEffect(() => () => material.dispose(), [material]);
  const three = useThree(state => state.get);
  useEffect(() => { const { gl, scene, camera } = three(); forPicture(gl, () => gl.compile(new Mesh(pool.geometry, material), camera, scene)); }, [pool, material, three]);

  useFrame(({ camera, gl }, delta) => {
    const seconds = Math.min(delta, 0.05), rain = wetUniforms.uRain.value, wet = wetUniforms.uWet.value, body = carBody.current, paused = useGameStore.getState().paused;
    if (!paused) now.current += seconds;
    // Small enough for the graphics card to count in milliseconds.
    if (now.current > 3000) now.current = 10;
    pool.sent();
    if (!still && !paused && most > 0) {
      if (rain > 0.03) {
        camera.getWorldDirection(ahead).setY(0).normalize();
        const tries = Math.ceil(places * Math.min(1, 0.3 + rain));
        for (let i = 0; i < tries; i++) {
          // Around a place on the road, so that one height serves a few drops. More near the eye, where they are seen.
          const far = 3 + 24 * Math.random() ** 1.5, aside = between(-0.75, 0.75) * far, x = camera.position.x + ahead.x * far - ahead.z * aside, z = camera.position.z + ahead.z * far + ahead.x * aside, y = pavementHeightAt(x, z);
          if (!(Math.abs(y - camera.position.y) < 9) || underRoof(x, y + 0.5, z)) continue;
          for (let k = 0; k < 4; k++) pool.add(CROWN, x + between(-0.7, 0.7), y + 0.012, z + between(-0.7, 0.7), now.current + Math.random() * 0.05, between(0.014, 0.034) * (0.7 + 0.5 * rain), between(0.25, 0.6));
        }
      }
      const velocity = body?.linvel(), fast = velocity ? Math.hypot(velocity.x, velocity.z) : 0;
      if (body && wet > 0.35 && fast > 4 && localCar.state.contacts !== 0 && !localCar.held && !underRoof(body.translation().x, body.translation().y, body.translation().z)) {
        turn.copy(body.rotation());
        speed.copy(velocity as Vector3);
        due.current += seconds * Math.min(1, (fast - 4) / 26) * wet * (effects === "high" ? 420 : 160);
        for (; due.current >= 1; due.current--) {
          const side = Math.random() < 0.5 ? -1 : 1, rear = Math.random() < 0.7, high = Math.random();
          from.set(side * between(0.66, 0.86), -0.34 + 0.22 * high, (rear ? -1.35 : 1.2) - 0.32).applyQuaternion(turn).add(body.translation() as Vector3);
          // Off the tread it flies backwards from the car and a little outwards.
          ahead.set(side * between(-0.3, 1.5), between(0.5, 2.6) * (0.5 + fast / 50), -fast * between(0.1, 0.35)).applyQuaternion(turn).addScaledVector(speed, 0.92);
          pool.add(THROWN, from.x, from.y, from.z, now.current, between(0.004, 0.011), between(0.25, 0.65), ahead.x, ahead.y, ahead.z);
        }
      } else due.current = 0;
    }
    setTime(material.uniforms, now.current, 2 / (camera.projectionMatrix.elements[5] * gl.domElement.height));
    if (mesh.current) mesh.current.visible = now.current < pool.until;
  }, -0.3);

  return <mesh ref={mesh as never} geometry={pool.geometry} material={material} frustumCulled={false} renderOrder={1} visible={false} />;
}
