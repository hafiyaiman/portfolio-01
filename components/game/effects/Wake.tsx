"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { DoubleSide, Mesh, Quaternion, ShaderMaterial, Vector3 } from "three";
import { underRoof } from "../environment/roofs";
import { carOf } from "../garage/cars";
import { useGarageStore } from "../garage/useGarageStore";
import { AS_SEEN, pictureUniforms } from "../graphics/film";
import { daylight } from "../graphics/nightLights";
import { forPicture } from "../graphics/picture";
import type { SkyUniforms } from "../graphics/Sky";
import { wetUniforms } from "../graphics/wetRoad";
import { localCar } from "../multiplayer/localCar";
import { carBody } from "../physics/carBody";
import { useGameStore } from "../stores/useGameStore";
import { APART, CLOSES, WakeTrack } from "./wakeTrack";

const VERTEX = /* glsl */ `
attribute vec4 look;
varying vec4 vLook;
varying vec3 vAt;
void main() {
  vLook = look;
  vAt = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uHaze, uCloud;
uniform float uNow, uDark;
varying vec4 vLook;
varying vec3 vAt;
${AS_SEEN}
void main() {
  float age = (uNow - vLook.y) / ${CLOSES.toFixed(1)};
  if (age < 0.0 || age >= 1.0 || vLook.z <= 0.0) discard;
  float across = abs(vLook.x), grain = texture2D(uNoise, vAt.xz * 0.55).g * 0.55 + texture2D(uNoise, vAt.xz * vec2(1.9, 2.3)).r * 0.45;
  float edge = smoothstep(1.0, 0.3, across + (grain - 0.5) * 0.5);
  // The tread pushes the water aside, so the mirror is gone there. White water lies along both edges and settles first.
  float bare = edge * (1.0 - smoothstep(0.05, 0.9, age)) * 0.2;
  float foam = smoothstep(0.5, 0.95, grain + 0.3 * smoothstep(0.35, 0.8, across) - age * 1.5) * smoothstep(1.0, 0.75, across) * smoothstep(0.26, 0.0, age) * 0.3;
  vec3 dull = vec3(0.035, 0.036, 0.038) * uDark, white = mix(uHaze, vec3(0.9, 0.94, 0.96) * uCloud, 0.5);
  float alpha = max(bare, foam);
  gl_FragColor = vec4(asSeen(mix(dull, white, foam / max(alpha, 0.001))), alpha * vLook.z);
}
`;

const turn = new Quaternion(), middle = new Vector3(), last = new Vector3(), edges = Array.from({ length: 4 }, () => new Vector3());
/** Half the width of the water that a tyre moves. */
const HALF = 0.17;

function setNow({ uNow, uDark }: ShaderMaterial["uniforms"], now: number, dark: number) {
  uNow.value = now;
  uDark.value = dark;
}

/** The tracks of the rear wheels in the water on the road: dull where the tyres pushed it away, with white edges, until it closes again. */
export function Wake({ uniforms }: { uniforms: SkyUniforms }) {
  const [track] = useState(() => new WakeTrack());
  const [material] = useState(() => new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
    uniforms: { ...pictureUniforms, uNoise: uniforms.uNoise, uHaze: uniforms.uHaze, uCloud: uniforms.uCloud, uNow: { value: 0 }, uDark: { value: 1 } },
  }));
  const mesh = useRef<{ visible: boolean }>(null), state = useRef({ now: 0, since: 0, on: false });
  useEffect(() => () => { track.dispose(); material.dispose(); }, [track, material]);
  const three = useThree(get => get.get);
  useEffect(() => { const { gl, scene, camera } = three(); forPicture(gl, () => gl.compile(new Mesh(track.geometry, material), camera, scene)); }, [track, material, three]);

  useFrame((_, delta) => {
    const drive = state.current, body = carBody.current, wet = wetUniforms.uWet.value;
    if (useGameStore.getState().paused) return;
    drive.now += Math.min(delta, 0.05);
    if (drive.now > 3000) drive.now = 10;
    if (body && wet > 0.3) {
      const { spec } = carOf(useGarageStore.getState().build), velocity = body.linvel(), fast = Math.hypot(velocity.x, velocity.z);
      turn.copy(body.rotation());
      const at = body.translation(), on = localCar.state.contacts !== 0 && !localCar.held && fast > 1.5 && !underRoof(at.x, at.y, at.z);
      [-1, 1].forEach((side, wheel) => [-1, 1].forEach((edge, k) => {
        edges[wheel * 2 + k].set(side * 0.74 + edge * HALF, -spec.cgHeight + 0.025, -1.3).applyQuaternion(turn).add(at as Vector3);
      }));
      middle.copy(edges[0]).lerp(edges[3], 0.5);
      const moved = middle.distanceTo(last), jumped = moved > 8;
      last.copy(middle);
      drive.since += moved;
      const strength = on && !jumped ? Math.min(1, (wet - 0.3) / 0.4) * Math.min(1, fast / 8) : 0, next = drive.since > APART || on !== drive.on || jumped;
      if (on || drive.on) track.put(edges, drive.now, strength, jumped ? 0 : moved, next);
      if (next) drive.since = 0;
      drive.on = on && !jumped;
    }
    setNow(material.uniforms, drive.now, 1 - 0.9 * daylight.night);
    if (mesh.current) mesh.current.visible = drive.now < track.until;
  }, -0.3);

  return <mesh ref={mesh as never} geometry={track.geometry} material={material} frustumCulled={false} renderOrder={0} visible={false} />;
}
