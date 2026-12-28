"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, TextureLoader, Vector3, type BufferGeometry, type Material, type Texture } from "three";
import { routeFrame } from "../environment/route";
import { roadSurfaceHeightAt } from "../environment/track";
import { CARS } from "../garage/cars";
import type { CarId } from "../garage/catalog";
import { useGarageStore } from "../garage/useGarageStore";
import { borrowSky, returnSky, useDaylightStep } from "../graphics/Lighting";
import { weatherLit } from "../graphics/weathering";
import { buildOf, remotes } from "../multiplayer/connection";
import { localCar } from "../multiplayer/localCar";
import { MAX_PLAYERS } from "../multiplayer/protocol";
import { LAP_START, placeOf } from "../multiplayer/raceRoutes";
import { since } from "../multiplayer/serverClock";
import { useRaceStore, type RaceState } from "../race/useRaceStore";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { boxPhase } from "./boxPhase";
import { batikPicture, tiffinPictures } from "./models/pictures";
import { tiffinGeometry } from "./models/tiffin";
import { ROOF_BEHIND, ROOFS, umbrellaGeometry } from "./models/umbrella";
import { openedAt, packNow } from "./packControl";
import { PACK_ROWS } from "./packRows";
import { ownPacks } from "./usePackStore";

const ABOVE_ROAD = 0.3, TURN_SECONDS = 4, SEEN = 420;
/** Seconds in which a pack comes back, and in which an umbrella opens or folds. */
const GROWS = 0.3, OPENS = 0.35;

/** While the packs lie on the road for this player. */
const packsOut = ({ race, own }: RaceState) => race?.kind === "pack" && own !== null && (race.phase === "countdown" || race.phase === "racing");

function instanced(geometry: BufferGeometry, material: Material | Material[], count: number) {
  const mesh = new InstancedMesh(geometry, material, count);
  // Its places change every frame.
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function createParts(ground: Texture) {
  const { map, surface } = tiffinPictures(), batik = batikPicture();
  const metal = () => weatherLit(new MeshStandardMaterial({ map, roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1, vertexColors: true, side: DoubleSide }), ground, "sheet");
  const tin = metal(), frame = metal(), cloth = weatherLit(new MeshStandardMaterial({ map: batik, roughness: 0.82, vertexColors: true, side: DoubleSide }), ground, "sheet");
  const tins = instanced(tiffinGeometry(), tin, PACK_ROWS.length * 4), umbrellas = instanced(umbrellaGeometry(), [cloth, frame], MAX_PLAYERS);
  tins.name = "Packs"; umbrellas.name = "Umbrellas";
  return {
    tins, umbrellas, shiny: [tin, frame],
    dispose() {
      for (const mesh of [tins, umbrellas]) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const one of [tin, frame, cloth, map, surface, batik]) one.dispose();
    },
  };
}

const placesOfPacks = () => PACK_ROWS.flatMap(({ metres, across }, row) => across.map((side, box) => {
  const { point, right } = routeFrame(placeOf("loop", LAP_START + metres)), place = point.clone().addScaledVector(right, side);
  return { row, box, place: place.setY(roadSurfaceHeightAt(place.x, place.z) + ABOVE_ROAD), grown: 1 };
}));

const matrix = new Matrix4(), turn = new Quaternion(), place = new Vector3(), size = new Vector3(), UP = new Vector3(0, 1, 0);

/** Where the roof of a driver's car is, in `place` and `turn`. False when the car is not seen. */
function findRoof(grid: number): boolean {
  const { race, own } = useRaceStore.getState();
  let car: CarId | undefined;
  if (grid === own) {
    car = useGarageStore.getState().build.car;
    place.fromArray(localCar.state.position);
    turn.fromArray(localCar.state.rotation);
  } else {
    const slot = race!.racers.find(racer => racer.grid === grid)?.slot, friend = slot === null || slot === undefined ? undefined : remotes.get(slot);
    if (!friend?.drawn) return false;
    car = buildOf(friend.player)?.car;
    place.copy(friend.pose.position);
    turn.copy(friend.pose.rotation);
  }
  if (!car) return false;
  place.add(size.set(0, ROOFS[car] - CARS[car].spec.cgHeight, -ROOF_BEHIND).applyQuaternion(turn));
  return true;
}

/** Says how far one instance has moved into its second shape. */
const shape = new Mesh();
function add(mesh: InstancedMesh, moved: number) {
  mesh.setMatrixAt(mesh.count, matrix);
  shape.morphTargetInfluences = [moved];
  mesh.setMorphAt(mesh.count++, shape);
}

/** Room for the shapes of all instances, which `dispose` takes away. three makes as much room as there are instances just then. */
function makeRoom(mesh: InstancedMesh) {
  mesh.count = mesh.instanceMatrix.count;
  shape.morphTargetInfluences = [0];
  mesh.setMorphAt(0, shape);
  mesh.count = 0;
}

type Parts = ReturnType<typeof createParts>;
type Box = ReturnType<typeof placesOfPacks>[number];

function drawPacks(tins: InstancedMesh, boxes: Box[], eye: Vector3, seconds: number, dt: number) {
  const view = ownPacks(), now = packNow();
  tins.count = 0;
  turn.setFromAxisAngle(UP, seconds / TURN_SECONDS * Math.PI * 2);
  for (const box of boxes) {
    if (box.place.distanceToSquared(eye) > SEEN * SEEN) continue;
    const phase = boxPhase(view?.taken.find(taken => taken.row === box.row && taken.box === box.box) ?? null, openedAt(box.row, box.box), now);
    box.grown = phase === 1 ? 0 : phase > 0 ? 1 : Math.min(1, box.grown + dt / GROWS);
    if (box.grown === 0) continue;
    // First it opens, then it goes up and away.
    const gone = Math.max(0, phase * 2 - 1);
    matrix.compose(place.copy(box.place).setY(box.place.y + 0.5 * gone), turn, size.setScalar(Math.max(0.01, box.grown * (1 - gone))));
    add(tins, Math.min(1, phase * 2));
  }
  finish(tins);
}

/** `open` holds how far each driver's umbrella has opened. */
function drawUmbrellas(umbrellas: InstancedMesh, open: Map<number, number>, dt: number) {
  const view = ownPacks(), now = packNow();
  umbrellas.count = 0;
  for (const { grid } of useRaceStore.getState().race?.racers ?? []) {
    const shielded = !!view?.shields.some(shield => shield.grid === grid && since(now, shield.until) < 0), before = open.get(grid) ?? 0;
    const share = Math.min(1, Math.max(0, before + (shielded ? dt : -dt) / OPENS));
    open.set(grid, share);
    if (share === 0 || !findRoof(grid)) continue;
    matrix.compose(place, turn, size.setScalar(0.4 + 0.6 * Math.min(1, share * 2)));
    add(umbrellas, 1 - share * share * (3 - 2 * share));
  }
  finish(umbrellas);
}

function finish(mesh: InstancedMesh) {
  mesh.visible = mesh.count > 0;
  if (!mesh.visible) return;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.morphTexture!.needsUpdate = true;
}

function reflect({ shiny }: Parts, sky: Texture) {
  for (const material of shiny) material.envMap = sky;
}

/** The packs on the road and the umbrellas over the cars. Nothing collides with them. */
function Field() {
  const ground = useLoader(TextureLoader, GROUND_TEXTURE), three = useThree(state => state.get), step = useDaylightStep();
  const parts = useMemo(() => createParts(ground), [ground]), boxes = useMemo(() => placesOfPacks(), []), open = useRef(new Map<number, number>());
  useEffect(() => {
    const sky = borrowSky(three().gl, step);
    reflect(parts, sky.target.texture);
    return () => returnSky(sky);
  }, [parts, step, three]);
  useEffect(() => {
    const { gl, camera, scene } = three();
    // Made ready before the first of them is seen.
    for (const mesh of [parts.tins, parts.umbrellas]) { makeRoom(mesh); gl.compile(mesh, camera, scene); }
    return () => parts.dispose();
  }, [parts, three]);
  useFrame(({ camera, clock }, dt) => {
    drawPacks(parts.tins, boxes, camera.position, clock.elapsedTime, dt);
    drawUmbrellas(parts.umbrellas, open.current, dt);
    // After the cars have their places (-2.6 and -2.5), before the camera (-2).
  }, -2.4);
  return <><primitive object={parts.tins} dispose={null} /><primitive object={parts.umbrellas} dispose={null} /></>;
}

export function PackField() {
  return useRaceStore(packsOut) ? <Field /> : null;
}
