"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Color, Euler, InstancedMesh, Object3D } from "three";
import { raceBarriers } from "./barrierLayout";
import { racing, useRaceStore } from "./useRaceStore";

export function RaceBarriers() {
  const route = useRaceStore(state => racing(state) ? state.race!.route : null);
  const panels = useMemo(() => route ? raceBarriers(route) : [], [route]);
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const boxes = mesh.current;
    if (!boxes) return;
    const box = new Object3D();
    panels.forEach(({ center, yaw, tilt, length }, i) => {
      box.position.copy(center);
      box.position.y += 0.45;
      box.rotation.set(0, yaw, tilt, "YXZ");
      box.scale.set(length, 1.1, 0.55);
      box.updateMatrix();
      boxes.setMatrixAt(i, box.matrix);
      boxes.setColorAt(i, new Color(i % 2 ? "#ff391c" : "#fff5da"));
    });
    boxes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
    boxes.computeBoundingSphere();
  }, [panels]);

  if (!route) return null;
  return <RigidBody type="fixed" colliders={false}>
    <instancedMesh ref={mesh} args={[undefined, undefined, panels.length]}>
      <boxGeometry />
      <meshStandardMaterial />
    </instancedMesh>
    {panels.map(({ center, yaw, tilt, length }, i) =>
      <CuboidCollider key={i} position={[center.x, center.y + 0.55, center.z]}
        rotation={new Euler(0, yaw, tilt, "YXZ")} args={[length / 2, 0.85, 0.275]} friction={0.2} />
    )}
  </RigidBody>;
}
