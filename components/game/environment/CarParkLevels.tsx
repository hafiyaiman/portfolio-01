"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { CuboidCollider, TrimeshCollider } from "@react-three/rapier";
import { type BufferGeometry, Color, type Group, InstancedMesh, Matrix4, type Mesh, MeshBasicMaterial, Quaternion, type Texture, Vector3 } from "three";
import { tunnelMaterial } from "../world/worldMaterials";
import { FLOOR_NUMBERS, floorLevel, FLOORS, isStrip, outsideShaft, outsideWest, PARKED, PARKED_COLORS, PARKED_HALF, PARKED_MODELS, parkingAt } from "./parkingFloors";
import { parkingFloor, parkingSigns, signTexture } from "./parkingModels";
import { outsideBuilding, ROOF_OUTLINE, roofLevel } from "./roofDeck";
import { STRIP } from "./roofStrip";

const FILE = "/models/parked.glb?v=2";
/** From this near to the building its floors can be seen, through the entrance, the open sides and the last ramp. */
const NEAR = 60;
/** Over the walls between the halves the cars of the next floor are seen from this near. */
const OVER = 16;
const BOX = { west: Math.min(...ROOF_OUTLINE.map(p => p[0])), east: Math.max(...ROOF_OUTLINE.map(p => p[0])), north: Math.min(...ROOF_OUTLINE.map(p => p[1])), south: Math.max(...ROOF_OUTLINE.map(p => p[1])) };

/** Corners and faces for physics. */
const shapeOf = ({ attributes: { position } }: BufferGeometry): [Float32Array, Uint32Array] => [position.array as Float32Array, Uint32Array.from({ length: position.count }, (_, i) => i)];

/** Metres from the building, or from a box round it when far off. */
const awayFrom = (x: number, z: number) => {
  const away = outsideBuilding(x, z);
  return away < Infinity ? away : Math.max(0, BOX.west - x, x - BOX.east, BOX.north - z, z - BOX.south);
};

const UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1);
const parked = PARKED.map(car => {
  // The floors slope with the roof.
  const slope = (roofLevel(car.x + 0.5, car.z) - roofLevel(car.x - 0.5, car.z)), slopeZ = roofLevel(car.x, car.z + 0.5) - roofLevel(car.x, car.z - 0.5), up = new Vector3(-slope, 1, -slopeZ).normalize();
  const turn = new Quaternion().setFromUnitVectors(UP, up).multiply(new Quaternion().setFromAxisAngle(UP, Math.atan2(-car.ox * car.nose, -car.oz * car.nose)));
  return { ...car, turn, position: new Vector3(car.x, floorLevel(car.floor, car.x, car.z), car.z) };
});

/** Parked cars stand under the lamps of the ceiling by day and night, so like the walls they carry that light themselves: from above, with its reflection on paint and glass, and dust. */
function parkedMaterial(ground: Texture) {
  const material = new MeshBasicMaterial({ name: "Parked car", vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.groundMap = { value: ground };
    const varyings = "varying vec3 vCarFace, vCarPlace, vCarSeen;\n";
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${varyings}`).replace("#include <project_vertex>", `#include <project_vertex>
  vCarFace = mat3(instanceMatrix) * normal;
  vCarPlace = position;
  vCarSeen = (instanceMatrix * vec4(position, 1.0)).xyz - cameraPosition;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D groundMap;\n${varyings}`).replace("#include <color_fragment>", `#include <color_fragment>
  vec3 face = normalize(vCarFace), mirrored = reflect(normalize(vCarSeen), face);
  float dust = texture2D(groundMap, vCarPlace.xz * 0.9 + vCarPlace.y * 0.7).a;
  float light = (0.3 + 0.5 * max(face.y, 0.0) + 0.12 * abs(face.x)) * mix(0.45, 1.0, smoothstep(0.05, 0.6, vCarPlace.y));
  diffuseColor.rgb = diffuseColor.rgb * light * (0.86 + 0.28 * dust) + vec3(0.16, 0.16, 0.15) * smoothstep(0.7, 0.97, mirrored.y) * smoothstep(0.35, 0.7, vCarPlace.y);`);
  };
  material.customProgramCacheKey = () => "parked-car";
  return material;
}

/** The levels of the car park below its roof, with the ramps between them and the cars that stand there. */
export function CarParkLevels({ ground }: { ground: Texture }) {
  const { nodes } = useGLTF(FILE);
  const parts = useMemo(() => {
    const signs = signTexture(), concrete = tunnelMaterial(ground), paint = tunnelMaterial(ground);
    Object.assign(paint, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const body = parkedMaterial(ground), board = new MeshBasicMaterial({ map: signs, vertexColors: true });
    const floors = FLOOR_NUMBERS.map(floor => {
      const made = parkingFloor(floor), cars = PARKED_MODELS.map((id, model) => {
        const list = parked.filter(car => car.floor === floor && car.model === model), mesh = new InstancedMesh((nodes[id] as Mesh).geometry, body, list.length), matrix = new Matrix4(), color = new Color();
        list.forEach((car, i) => { mesh.setMatrixAt(i, matrix.compose(car.position, car.turn, ONE)); mesh.setColorAt(i, color.set(PARKED_COLORS[car.color])); });
        mesh.computeBoundingSphere();
        return mesh;
      });
      return { floor, ...made, signs: parkingSigns(floor), cars, driveShape: shapeOf(made.drive), solidShape: shapeOf(made.solid) };
    });
    return { signs, concrete, paint, body, board, floors };
  }, [ground, nodes]);
  useEffect(() => () => {
    for (const part of [parts.signs, parts.concrete, parts.paint, parts.body, parts.board]) part.dispose();
    for (const { drive, solid, seen, paint, signs, cars } of parts.floors) { for (const made of [drive, solid, seen, paint, signs]) made.dispose(); cars.forEach(mesh => { mesh.dispose(); }); }
  }, [parts]);
  const groups = useRef<(Group | null)[]>([]), carGroups = useRef<(Group | null)[]>([]), drawn = useRef(0);
  useFrame(({ camera: { position: { x, y, z } } }) => {
    // Drawn at first from anywhere, so that its shaders are ready before a car comes in.
    const first = drawn.current++ < 3, away = awayFrom(x, z), at = parkingAt(x, y, z, 0);
    FLOOR_NUMBERS.forEach((floor, i) => {
      const group = groups.current[i], cars = carGroups.current[i];
      if (!group || !cars) return;
      if (at) {
        // From a deck the strip below shows over the wall, and from a strip the deck above. Ramps show both.
        const step = floor - at.floor, ramp = outsideShaft(x, z) < 12 || outsideWest(x, z) < 8, next = ramp ? Math.abs(step) <= 1 : step === (isStrip(x, z) ? -1 : 1);
        group.visible = first || step === 0 || next;
        cars.visible = first || step === 0 || next && (ramp || Math.abs(z - STRIP.front) < OVER);
      } else {
        // From the roof, what shows down the last ramp. From the road, the entrance, and close by the floors with open sides.
        const above = y > roofLevel(x, z) - 0.5;
        group.visible = first || away < NEAR && (above ? floor === 1 : floor === FLOORS || away < 12);
        cars.visible = true;
      }
    });
  });
  return <>
    {parts.floors.map(({ floor, driveShape, solidShape }) => <group key={floor}>
      <TrimeshCollider args={driveShape} friction={0.85} />
      <TrimeshCollider args={solidShape} friction={0.25} />
    </group>)}
    {parked.map(({ position, turn }, i) => <CuboidCollider key={i} args={[PARKED_HALF.x, PARKED_HALF.y, PARKED_HALF.z]} friction={0.3} position={[position.x, position.y + PARKED_HALF.y + 0.08, position.z]} quaternion={turn} />)}
    {parts.floors.map(({ floor, drive, solid, seen, paint, signs, cars }, i) => <group key={floor} ref={group => { groups.current[i] = group; }} name={`Car park floor ${floor}`}>
      {[drive, solid, seen].map((geometry, k) => <mesh key={k} geometry={geometry} material={parts.concrete} />)}
      <mesh geometry={paint} material={parts.paint} />
      <mesh geometry={signs} material={parts.board} />
      <group ref={group => { carGroups.current[i] = group; }}>{cars.map((mesh, k) => <primitive key={k} object={mesh} dispose={null} />)}</group>
    </group>)}
  </>;
}
useGLTF.preload(FILE);
