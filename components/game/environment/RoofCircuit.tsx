"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { CuboidCollider, CylinderCollider } from "@react-three/rapier";
import { Color, type Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, TextureLoader, Vector3 } from "three";
import { weatherLit } from "../graphics/weathering";
import { useQuality } from "../graphics/useGraphicsStore";
import { frameStats } from "../graphics/frameStats";
import { remotes, serverClock } from "../multiplayer/connection";
import { localCar } from "../multiplayer/localCar";
import { configureGroundTexture, GROUND_TEXTURE } from "../world/worldMaterials";
import { BARRIER, BARRIERS_ON_ROOF, CONES, deckNormal, type Standing, TYRE_STACKS, TYRES } from "./circuitLayout";
import { barrierGeometry, barrierTexture, coneGeometry, coneTexture, paintGeometry, tyreGeometry, tyreTexture } from "./roofCircuitModels";
import { type ConeCar, makeCones, stepCones } from "./roofCones";
import { roofLevel } from "./roofDeck";
import { CarParkLevels } from "./CarParkLevels";
import { RaisedStrip } from "./RaisedStrip";

const MIDDLE = new Vector3(908, 474, -1606), SEEN = 420, NEAR = 90;
const RED = new Color("#c4161c"), WHITE = new Color("#f2f0ea"), RUBBER = new Color("#3a3a3c");

/** Upright on the sloping deck, its length along the track. */
function stand({ x, z, tx, tz }: Standing) {
  const up = new Vector3(...deckNormal(x, z)), along = new Vector3(tx, 0, tz);
  along.addScaledVector(up, -along.dot(up)).normalize();
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(along, up, new Vector3().crossVectors(along, up)));
  return { position: new Vector3(x, roofLevel(x, z), z), rotation, up };
}
const barriers = BARRIERS_ON_ROOF.map(item => ({ ...stand(item), color: item.red ? RED : WHITE }));
const stacks = TYRE_STACKS.map(item => ({ ...stand(item), color: item.red ? RED : RUBBER }));

const ONE = new Vector3(1, 1, 1), matrix = new Matrix4();
function placeAll(mesh: InstancedMesh, items: readonly { position: Vector3; rotation: Quaternion; color?: Color }[]) {
  items.forEach(({ position, rotation, color }, i) => {
    mesh.setMatrixAt(i, matrix.compose(position, rotation, ONE));
    if (color) mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** Barriers and tyres that stop a car. */
function Solids() {
  return <>
    {barriers.map(({ position, rotation, up }, i) => <CuboidCollider key={i} args={[BARRIER.long / 2 + 0.03, BARRIER.high / 2 + 0.05, BARRIER.wide / 2]} friction={0.25}
      position={position.clone().addScaledVector(up, BARRIER.high / 2)} quaternion={rotation} />)}
    {stacks.map(({ position, rotation, up }, i) => <CylinderCollider key={i} args={[TYRES.high / 2, TYRES.radius]} friction={0.4} position={position.clone().addScaledVector(up, TYRES.high / 2)} quaternion={rotation} />)}
  </>;
}

/** The temporary drift circuit on the roof car park. Cars knock its cones over; its barriers and tyres hold. */
export function RoofCircuit() {
  const { shadows } = useQuality(), cast = shadows === "high" || shadows === "ultra";
  const picture = useLoader(TextureLoader, GROUND_TEXTURE);
  // As loaded it does not repeat, and places here are hundreds of metres from the middle of the map.
  const ground = useMemo(() => configureGroundTexture(picture.clone()), [picture]);
  useEffect(() => () => ground.dispose(), [ground]);
  const parts = useMemo(() => {
    const pictures = [barrierTexture(), tyreTexture(), coneTexture()], [barrier, tyre, cone] = pictures;
    return {
      pictures, barrier: barrierGeometry(), tyre: tyreGeometry(), cone: coneGeometry(), paint: paintGeometry(),
      plastic: weatherLit(new MeshStandardMaterial({ map: barrier, roughness: 0.58 }), ground, "sheet"),
      rubber: weatherLit(new MeshStandardMaterial({ map: tyre, roughness: 0.9 }), ground, "sheet"),
      orange: weatherLit(new MeshStandardMaterial({ map: cone, roughness: 0.62 }), ground, "sheet"),
      tape: weatherLit(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ground, "paint"),
    };
  }, [ground]);
  const cones = useMemo(() => makeCones(), []);
  const group = useRef<Group>(null), barrierMesh = useRef<InstancedMesh>(null), tyreMesh = useRef<InstancedMesh>(null), coneMesh = useRef<InstancedMesh>(null), drawn = useRef(0);
  useEffect(() => {
    placeAll(barrierMesh.current!, barriers);
    placeAll(tyreMesh.current!, stacks);
    placeAll(coneMesh.current!, cones);
    return () => { [parts.barrier, parts.tyre, parts.cone, parts.paint, parts.plastic, parts.rubber, parts.orange, parts.tape, ...parts.pictures].forEach(part => part.dispose()); };
  }, [parts, cones]);
  useFrame(({ camera }, dt) => {
    // Drawn at first from anywhere, so that its shaders are ready before a car comes up.
    group.current!.visible = drawn.current++ < 3 || camera.position.distanceTo(MIDDLE) < SEEN;
    const near = ({ position: [x, y, z] }: ConeCar) => y > roofLevel(x, z) - 1 && Math.hypot(x - MIDDLE.x, z - MIDDLE.z) < NEAR, cars: ConeCar[] = near(localCar.state) ? [localCar.state] : [];
    const now = serverClock.now(frameStats.now);
    for (const { track } of remotes.values()) if (track.latest && track.onRoad(now) && near(track.latest)) cars.push(track.latest);
    if (stepCones(cones, cars, Math.min(dt, 0.05))) placeAll(coneMesh.current!, cones);
  });
  return <>
    <Solids />
    <RaisedStrip ground={ground} />
    <CarParkLevels ground={ground} />
    <group ref={group} name="Roof drift circuit">
      <mesh geometry={parts.paint} material={parts.tape} frustumCulled={false} receiveShadow />
      <instancedMesh ref={barrierMesh} args={[parts.barrier, parts.plastic, barriers.length]} frustumCulled={false} castShadow={cast} receiveShadow />
      <instancedMesh ref={tyreMesh} args={[parts.tyre, parts.rubber, stacks.length]} frustumCulled={false} castShadow={cast} receiveShadow />
      <instancedMesh ref={coneMesh} args={[parts.cone, parts.orange, CONES.length]} frustumCulled={false} castShadow={cast} receiveShadow />
    </group>
  </>;
}
