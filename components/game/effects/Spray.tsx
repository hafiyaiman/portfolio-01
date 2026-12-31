"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Quaternion, ShaderMaterial, Vector3 } from "three";
import { underRoof } from "../environment/roofs";
import { AS_SEEN, pictureUniforms } from "../graphics/film";
import { forPicture } from "../graphics/picture";
import type { SkyUniforms } from "../graphics/Sky";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { wetUniforms } from "../graphics/wetRoad";
import { remotes } from "../multiplayer/connection";
import { localCar } from "../multiplayer/localCar";
import { carBody } from "../physics/carBody";
import { useGameStore } from "../stores/useGameStore";

const MOST = 340, SLOWEST = 30 / 3.6, WETTEST = 0.4, FRIENDS = 60;

const VERTEX = /* glsl */ `
attribute vec4 puff;
attribute vec2 look;
varying vec2 vUv;
varying vec2 vGrain;
varying float vAlpha;
void main() {
  if (look.x <= 0.0) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vUv = position.xy * 2.0;
  vGrain = position.xy * 0.22 + fract(look.y * vec2(0.37, 0.71));
  vec4 place = viewMatrix * vec4(puff.xyz, 1.0);
  vAlpha = look.x * smoothstep(1.0, 4.0, -place.z);
  float c = cos(look.y), s = sin(look.y);
  place.xy += mat2(c, s, -s, c) * position.xy * puff.w;
  gl_Position = projectionMatrix * place;
}
`;
const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uHaze, uCloud;
varying vec2 vUv;
varying vec2 vGrain;
varying float vAlpha;
${AS_SEEN}
void main() {
  float edge = max(0.0, 1.0 - dot(vUv, vUv)), grain = texture2D(uNoise, vGrain).g * 0.6 + texture2D(uNoise, vGrain * 3.1).r * 0.4;
  gl_FragColor = vec4(mix(uHaze, vec3(0.88, 0.92, 0.94) * uCloud, 0.4), vAlpha * edge * smoothstep(0.3, 0.8, grain + edge * 0.2));
  gl_FragColor.rgb = asSeen(gl_FragColor.rgb);
}
`;

type Puff = { life: number; long: number; strength: number; from: number; to: number; at: Vector3; speed: Vector3; turn: number };

function createGeometry() {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  geometry.setAttribute("puff", new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage));
  geometry.setAttribute("look", new InstancedBufferAttribute(new Float32Array(MOST * 2), 2).setUsage(DynamicDrawUsage));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = MOST;
  return geometry;
}

class Cloud {
  private puffs: Puff[] = Array.from({ length: MOST }, () => ({ life: 0, long: 1, strength: 0, from: 0, to: 0, at: new Vector3(), speed: new Vector3(), turn: 0 }));
  private next = 0;
  private due = 0;
  private side = 1;

  /** Water thrown up behind the rear wheels of a car on the road. */
  throwUp(position: Vector3, rotation: Quaternion, velocity: Vector3, share: number, seconds: number) {
    const speed = Math.hypot(velocity.x, velocity.z), wet = wetUniforms.uWet.value;
    if (speed < SLOWEST || underRoof(position.x, position.y, position.z)) return;
    const strong = Math.min(1, (speed - SLOWEST) / 22) * Math.min(1, (wet - WETTEST) / 0.5 + 0.2);
    this.due += seconds * (34 + 116 * strong) * share;
    for (; this.due >= 1; this.due--) {
      const puff = this.puffs[this.next];
      this.next = (this.next + 1) % MOST;
      this.side = -this.side;
      puff.at.set(this.side * 0.72 + (Math.random() - 0.5) * 0.2, -0.28, -1.75 - Math.random() * 0.5).applyQuaternion(rotation).add(position);
      puff.speed.copy(velocity).multiplyScalar(0.62).add({ x: (Math.random() - 0.5) * 1.6, y: 0.4 + Math.random() * 1.7 * (0.4 + strong), z: (Math.random() - 0.5) * 1.6 } as Vector3);
      Object.assign(puff, { long: 0.55 + Math.random() * 0.4, strength: 0.05 + 0.15 * strong, from: 0.22, to: 1.1 + 2.1 * strong, turn: Math.random() * 6.28 });
      puff.life = puff.long;
    }
  }

  /** Moves everything on. Returns whether anything is left to see. */
  write(geometry: InstancedBufferGeometry, seconds: number) {
    const places = geometry.getAttribute("puff") as InstancedBufferAttribute, looks = geometry.getAttribute("look") as InstancedBufferAttribute;
    let seen = false;
    this.puffs.forEach((puff, i) => {
      puff.life -= seconds;
      if (puff.life <= 0) { looks.setX(i, 0); return; }
      seen = true;
      // Drops lose their speed quickly and then sink.
      puff.speed.multiplyScalar(Math.exp(-3.2 * seconds));
      puff.speed.y -= 1.4 * seconds;
      puff.at.addScaledVector(puff.speed, seconds);
      const age = 1 - puff.life / puff.long;
      places.setXYZW(i, puff.at.x, puff.at.y, puff.at.z, puff.from + (puff.to - puff.from) * Math.sqrt(age));
      looks.setXY(i, puff.strength * Math.min(1, age * 6) * (1 - age), puff.turn + age * 0.6);
    });
    places.needsUpdate = looks.needsUpdate = true;
    return seen;
  }
}

const at = new Vector3(), turn = new Quaternion(), velocity = new Vector3();

/** Spray behind the player's car and those of friends nearby, on a wet road. */
export function Spray({ uniforms }: { uniforms: SkyUniforms }) {
  const still = useReducedMotion();
  const geometry = useMemo(() => createGeometry(), []);
  const [material] = useState(() => new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { ...pictureUniforms, uNoise: uniforms.uNoise, uHaze: uniforms.uHaze, uCloud: uniforms.uCloud },
  }));
  const cloud = useRef<Cloud>(null), mesh = useRef<{ visible: boolean }>(null);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const three = useThree(state => state.get);
  // Its shader is ready before the first splash.
  useEffect(() => { const { gl, scene, camera } = three(); forPicture(gl, () => gl.compile(new Mesh(geometry, material), camera, scene)); }, [geometry, material, three]);

  // After physics and the friends' cars, before the picture.
  useFrame((_, delta) => {
    const seconds = Math.min(delta, 0.05), flying = (cloud.current ??= new Cloud());
    if (!still && wetUniforms.uWet.value > WETTEST) {
      const body = carBody.current;
      if (body && !useGameStore.getState().paused && !localCar.held && localCar.state.contacts !== 0)
        flying.throwUp(at.copy(body.translation()), turn.copy(body.rotation()), velocity.copy(body.linvel()), 1, seconds);
      const own = body?.translation();
      if (own) for (const { drawn, pose, track } of remotes.values()) {
        if (!drawn || track.latest?.status !== "driving" || track.latest.contacts === 0 || pose.position.distanceTo(own as Vector3) > FRIENDS) continue;
        flying.throwUp(pose.position, pose.rotation, pose.velocity, 0.5, seconds);
      }
    }
    const seen = flying.write(geometry, seconds);
    if (mesh.current) mesh.current.visible = seen;
  }, -0.3);

  return <mesh ref={mesh as never} geometry={geometry} material={material} frustumCulled={false} renderOrder={1} visible={false} />;
}
