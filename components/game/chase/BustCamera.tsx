"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { CARS } from "../garage/cars";
import { addBeacon } from "../graphics/beaconCast";
import { cutPicture } from "../graphics/picture";
import { calmBeacons } from "../models/beacons";
import { LoadBoundary } from "../models/LoadBoundary";
import { buildRemoteBody, createRemoteParts, wheelMatrix } from "../multiplayer/remoteModel";
import { carBody } from "../physics/carBody";
import { policeBuild } from "./chaseCars";
import { BUST_SHOT_MS, type BustPatrol } from "./chaseMessages";
import type { BustScene } from "./useChaseStore";

const CIVIC = CARS.civic, UP = new Vector3(0, 1, 0);

function CaughtPatrol({ patrol }: { patrol: BustPatrol[] }) {
  const [{ scene }] = useGLTF(CIVIC.files.low);
  const cast = useMemo(() => {
    const parts = createRemoteParts(scene, CIVIC);
    const wheels = Array.from({ length: 4 }, (_, i) => wheelMatrix(CIVIC, i, 0, 0, new Matrix4()));
    const actors = patrol.map(pose => {
      const body = buildRemoteBody(parts, policeBuild);
      body.group.position.fromArray(pose.position);
      body.group.quaternion.fromArray(pose.rotation).normalize();
      return body;
    });
    return { parts, wheels, actors };
  }, [scene, patrol]);
  useEffect(() => () => {
    cast.actors.forEach(actor => actor.dispose());
    cast.parts.dispose();
  }, [cast]);
  useFrame(() => {
    const now = performance.now() / 1000, still = calmBeacons();
    for (const actor of cast.actors) {
      actor.setBeacons(2, now, still);
      addBeacon(actor.group.position, actor.group.quaternion, CIVIC, 2, now, still);
    }
  }, -2.55);
  return <>{cast.actors.map(actor => <primitive key={actor.group.uuid} object={actor.group} dispose={null}>
    {cast.wheels.flatMap((matrix, wheel) => cast.parts.wheels.map(({ geometry, material }, part) =>
      <mesh key={wheel + ":" + part} geometry={geometry} material={material} matrix={matrix} matrixAutoUpdate={false} />))}
  </primitive>)}</>;
}

/** A camera cut in the caught client only. The other cars keep sending their live room poses. */
export function BustCamera({ scene }: { scene: BustScene }) {
  const { rapier, world } = useRapier();
  const shot = useRef({
    first: true, side: 1, centre: new Vector3(), forward: new Vector3(), right: new Vector3(),
    eye: new Vector3(), direction: new Vector3(), turn: new Quaternion(),
  });
  useEffect(() => () => cutPicture(), []);
  useFrame(({ camera }) => {
    const body = carBody.current, s = shot.current;
    if (!body || !(camera instanceof PerspectiveCamera)) return;
    const { centre, forward, right, eye, direction, turn } = s;
    const ray = () => {
      const length = direction.copy(eye).sub(centre).length();
      direction.divideScalar(length);
      const wall = world.castRay(new rapier.Ray(centre, direction), length, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body);
      return wall ? Math.max(0.8, wall.timeOfImpact - 0.34) : length;
    };
    if (s.first) {
      centre.copy(body.translation()).y += 0.55;
      turn.copy(body.rotation());
      forward.set(0, 0, 1).applyQuaternion(turn).setY(0);
      if (forward.lengthSq() < 0.01) forward.set(0, 0, 1);
      forward.normalize();
      right.crossVectors(UP, forward);
      const clearance = (side: number) => {
        eye.copy(centre).addScaledVector(right, 6.5 * side).addScaledVector(forward, -8);
        eye.y += 2.4;
        return ray();
      };
      s.side = clearance(1) >= clearance(-1) ? 1 : -1;
      s.first = false;
      cutPicture();
    }
    const elapsed = calmBeacons() ? 0 : MathUtils.smoothstep(performance.now() - scene.started, 0, BUST_SHOT_MS);
    eye.copy(centre).addScaledVector(right, (6.5 + elapsed * 1.4) * s.side).addScaledVector(forward, -8 - elapsed * 1.7);
    eye.y += 2.5 + elapsed * 0.5;
    const distance = ray();
    camera.position.copy(centre).addScaledVector(direction, distance);
    camera.up.copy(UP);
    camera.lookAt(centre);
    camera.fov = camera.aspect < 1 ? 63 : 54;
    camera.near = 0.1;
    camera.updateProjectionMatrix();
  }, -0.7);
  return <LoadBoundary files={CIVIC.files.low}><Suspense fallback={null}>
    <CaughtPatrol patrol={scene.capture.patrol} />
  </Suspense></LoadBoundary>;
}
