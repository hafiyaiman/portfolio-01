"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { AdditiveBlending, BufferGeometry, Color, type Group, type InstancedMesh, Matrix4, Mesh, type MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { sparkTexture } from "../effects/ContactSparks";
import { makeSmokeTexture } from "../effects/TireSmoke";
import { keepSeen } from "../graphics/film";
import { daylight } from "../graphics/nightLights";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { useQuality } from "../graphics/useGraphicsStore";
import { useGameStore } from "../stores/useGameStore";
import { breakaway } from "./breakControl";
import type { Gap } from "./findBreak";

const GRAVITY = 9.81, PIECES = 12, SPARKS = 60, PUFFS = 26;
/** Seconds: pieces shrink away at the end of theirs. */
const PIECE_LIFE = 7, SHRINK = 0.7, DUST_LIFE = 2.8;
const NOTHING = new BufferGeometry(), DUST = new Color("#b9a68c");
const any = (from: number, to: number) => from + Math.random() * (to - from);

type Flying = { at: Vector3; speed: Vector3; axis: Vector3; turn: number; lies: boolean };
type Spark = { at: Vector3; speed: Vector3; life: number; long: number };
type Puff = { at: Vector3; speed: Vector3; size: number; roll: number };
const flying = (): Flying => ({ at: new Vector3(), speed: new Vector3(), axis: new Vector3(1, 0, 0), turn: 0, lies: false });

const matrix = new Matrix4(), along = new Vector3(), across = new Vector3(), view = new Vector3(), spin = new Quaternion(), wide = new Vector3(), Z = new Vector3(0, 0, 1);

/** Out into the gaung and on the way the car went. */
function throwOff(speed: Vector3, { out, along: on, speed: hit }: Gap, share: number, up: number) {
  const outward = any(3, 10) * share, onward = hit * any(0.1, 0.45) * share;
  return speed.set(out.x * outward + on.x * onward + any(-1, 1), any(0.3, 1) * up, out.z * outward + on.z * onward + any(-1, 1));
}

const allOfIt = () => ({
  age: Infinity, tint: new Color(),
  meshes: Array.from({ length: PIECES }, () => { const mesh = new Mesh(NOTHING); mesh.visible = false; mesh.receiveShadow = true; return mesh; }),
  flying: Array.from({ length: PIECES }, flying),
  sparks: Array.from({ length: SPARKS }, (): Spark => ({ at: new Vector3(), speed: new Vector3(), life: 0, long: 1 })),
  puffs: Array.from({ length: PUFFS }, (): Puff => ({ at: new Vector3(), speed: new Vector3(), size: 1, roll: 0 })),
});

/** What flies off a divider that breaks: pieces of the real one, dust and sparks. */
export function Wreckage() {
  const { world, rapier } = useRapier(), few = useQuality().effects === "low", still = useReducedMotion();
  const pieces = useRef<Group>(null), sparks = useRef<InstancedMesh>(null), dust = useRef<InstancedMesh>(null), seen = useRef(breakaway.count);
  const pictures = useMemo(() => ({ spark: sparkTexture(), puff: makeSmokeTexture() }), []);
  const state = useRef<ReturnType<typeof allOfIt> | null>(null);
  useEffect(() => {
    const root = pieces.current!, own = state.current = allOfIt();
    for (const mesh of own.meshes) root.add(mesh);
    const drawn = dust.current!;
    // Colours that come later would need another shader.
    drawn.setColorAt(0, DUST);
    return () => {
      for (const mesh of own.meshes) { root.remove(mesh); if (mesh.geometry !== NOTHING) mesh.geometry.dispose(); mesh.geometry = NOTHING; mesh.visible = false; }
    };
  }, []);
  useEffect(() => () => { pictures.spark.dispose(); pictures.puff.dispose(); }, [pictures]);

  useFrame(({ camera }, delta) => {
    const own = state.current, dt = useGameStore.getState().paused ? 0 : Math.min(delta, 0.05), fall = breakaway.current;
    if (!own) return;
    if (fall && breakaway.count !== seen.current) {
      seen.current = breakaway.count;
      own.age = 0;
      clear(own.meshes);
      const { gap } = fall, { at } = gap;
      fall.pieces.slice(0, PIECES).forEach((piece, i) => {
        const mesh = own.meshes[i], one = own.flying[i];
        mesh.geometry = piece.geometry; mesh.material = piece.material; mesh.visible = true; mesh.quaternion.identity();
        one.at.set(piece.at.x, piece.at.y, piece.at.z);
        // Those at the hit fly farthest.
        const share = 1 / (1 + 0.12 * Math.hypot(piece.at.x - at.x, piece.at.z - at.z));
        throwOff(one.speed, gap, share, 7 * share);
        one.axis.set(any(-1, 1), any(-1, 1), any(-1, 1)).normalize();
        one.turn = any(2, 8) * share; one.lies = false;
      });
      const burning = still ? 0 : few ? SPARKS / 3 : SPARKS;
      own.sparks.forEach((spark, i) => {
        spark.life = spark.long = i < burning ? any(0.3, 1.1) : 0;
        spark.at.set(at.x + any(-0.6, 0.6), at.y + any(0.3, 0.9), at.z + any(-0.6, 0.6));
        throwOff(spark.speed, gap, 1.2, 6);
      });
      own.puffs.forEach(puff => {
        const foot = gap.line[Math.floor(Math.random() * gap.line.length)];
        puff.at.set(foot.x + any(-0.7, 0.7), foot.y + any(0, 0.7), foot.z + any(-0.7, 0.7));
        throwOff(puff.speed, gap, 0.3, 1.3);
        puff.size = any(0.7, 1.7); puff.roll = any(0, 6);
      });
    }
    // Back on the road the divider is whole, so nothing of it may lie about.
    if (!fall && own.meshes[0].visible) clear(own.meshes);
    if (own.age > PIECE_LIFE) return;
    own.age += dt;

    own.meshes.forEach((mesh, i) => {
      const one = own.flying[i];
      if (!mesh.visible) return;
      if (own.age > PIECE_LIFE) { mesh.visible = false; return; }
      if (!one.lies && dt) {
        one.speed.y -= GRAVITY * dt;
        const step = one.speed.length() * dt;
        view.copy(one.speed).normalize();
        const hit = world.castRay(new rapier.Ray(one.at, view), step + 0.15, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC);
        if (hit && own.age > 0.3) one.lies = true;
        else { one.at.addScaledVector(one.speed, dt); mesh.quaternion.premultiply(spin.setFromAxisAngle(one.axis, one.turn * dt)); }
      }
      mesh.position.copy(one.at);
      mesh.scale.setScalar(Math.min(1, Math.max(0.001, (PIECE_LIFE - own.age) / SHRINK)));
    });

    const shine = sparks.current!;
    let shown = 0;
    for (const spark of own.sparks) {
      if (!burns(spark, dt)) continue;
      const left = Math.max(0, spark.life / spark.long), speed = spark.speed.length();
      along.copy(spark.speed).divideScalar(speed || 1);
      across.crossVectors(view.copy(camera.position).sub(spark.at), along).normalize();
      view.crossVectors(along, across);
      shine.setMatrixAt(shown++, matrix.makeBasis(along.multiplyScalar((0.15 + speed * 0.05) * left), across.multiplyScalar(0.07 * Math.sqrt(left)), view).setPosition(spark.at));
    }
    shine.count = shown; shine.visible = shown > 0;
    if (shown) shine.instanceMatrix.needsUpdate = true;

    const cloud = dust.current!, gone = own.age / DUST_LIFE;
    cloud.visible = gone < 1;
    if (!cloud.visible) return;
    const count = few ? PUFFS / 2 : PUFFS;
    (cloud.material as MeshBasicMaterial).opacity = 0.5 * (1 - gone) ** 1.5;
    own.tint.copy(DUST).multiplyScalar(1 - 0.85 * daylight.night);
    for (let i = 0; i < count; i++) {
      const puff = own.puffs[i];
      puff.at.addScaledVector(puff.speed, dt);
      puff.speed.multiplyScalar(Math.exp(-1.4 * dt));
      spin.setFromAxisAngle(Z, puff.roll + own.age * 0.3).premultiply(camera.quaternion);
      cloud.setMatrixAt(i, matrix.compose(puff.at, spin, wide.setScalar(puff.size * (1 + 2.2 * Math.sqrt(gone)))));
      cloud.setColorAt(i, own.tint);
    }
    cloud.count = count;
    cloud.instanceMatrix.needsUpdate = true;
    if (cloud.instanceColor) cloud.instanceColor.needsUpdate = true;
  });

  return <>
    <group ref={pieces} />
    <instancedMesh ref={sparks} args={[undefined, undefined, SPARKS]} count={0} visible={false} frustumCulled={false} renderOrder={3}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={pictures.spark} transparent depthWrite={false} blending={AdditiveBlending} side={2} toneMapped={false} onBeforeCompile={keepSeen} />
    </instancedMesh>
    <instancedMesh ref={dust} args={[undefined, undefined, PUFFS]} count={0} visible={false} frustumCulled={false} renderOrder={2}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={pictures.puff} transparent depthWrite={false} toneMapped={false} onBeforeCompile={keepSeen} />
    </instancedMesh>
  </>;
}

/** False once it has burnt out. */
function burns(spark: Spark, dt: number): boolean {
  if (spark.life <= 0) return false;
  spark.life -= dt;
  spark.speed.y -= GRAVITY * dt;
  spark.at.addScaledVector(spark.speed, dt);
  return spark.life > 0;
}

function clear(meshes: Mesh[]) {
  for (const mesh of meshes) {
    if (mesh.geometry !== NOTHING) mesh.geometry.dispose();
    mesh.geometry = NOTHING;
    mesh.visible = false;
  }
}
