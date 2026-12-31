"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, TextureLoader, Vector3, type BufferGeometry, type Camera, type Material, type Scene, type Texture } from "three";
import { routeFrame } from "../environment/route";
import { roadSurfaceHeightAt } from "../environment/track";
import { borrowSky, returnSky, useDaylightStep } from "../graphics/Lighting";
import { isPlain, setPlain } from "../graphics/plainShading";
import { useQuality } from "../graphics/useGraphicsStore";
import { useReducedMotion } from "../graphics/useReducedMotion";
import { weatherLit } from "../graphics/weathering";
import { MAX_PLAYERS } from "../multiplayer/protocol";
import { LAP_START, placeOf } from "../multiplayer/raceRoutes";
import { useRaceStore, type RaceState } from "../race/useRaceStore";
import { GROUND_TEXTURE } from "../world/worldMaterials";
import { boxPhase } from "./boxPhase";
import { carOf, createThings, drawDummy, drawDurian, drawMist, drawMonkeys, drawSpills, toRoof, type Things } from "./drawThings";
import { batikPicture, lightPicture, tiffinPictures } from "./models/pictures";
import { tiffinGeometry } from "./models/tiffin";
import { umbrellaGeometry } from "./models/umbrella";
import { openedAt, packNow, shielded } from "./packControl";
import { bob, popSize, spring } from "./packPop";
import { PACK_ROWS } from "./packRows";
import { ownPacks } from "./usePackStore";

const ABOVE_ROAD = 0.45, TURN_SECONDS = 4, SEEN = 420;
/** Seconds in which a pack comes back, and in which an umbrella opens or folds. */
const GROWS = 0.35, OPENS = 0.35;
/** Room for the tins that monkeys carry. */
const CARRIED = 16;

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
  const { map, surface } = tiffinPictures(), batik = batikPicture(), light = lightPicture();
  const metal = () => weatherLit(new MeshStandardMaterial({ map, roughnessMap: surface, metalnessMap: surface, roughness: 1, metalness: 1, vertexColors: true, side: DoubleSide }), ground, "sheet");
  const tin = metal(), frame = metal(), cloth = weatherLit(new MeshStandardMaterial({ map: batik, roughness: 0.82, vertexColors: true, side: DoubleSide }), ground, "sheet");
  const tins = instanced(tiffinGeometry(), tin, PACK_ROWS.length * 4 + CARRIED), umbrellas = instanced(umbrellaGeometry(), [cloth, frame], MAX_PLAYERS);
  // It shines a little by itself, so that shade and night do not hide it.
  tin.emissiveMap = map;
  tin.emissive = new Color("#ffffff");
  tin.emissiveIntensity = 0.2;
  const glow = (on: boolean) => new MeshBasicMaterial({ map: light, transparent: true, opacity: on ? 0.6 : 0.85, depthWrite: false, toneMapped: false, ...(on && { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) });
  const [halo, pool] = [false, true].map(on => {
    const mesh = new InstancedMesh(new PlaneGeometry(1, 1), glow(on), PACK_ROWS.length * 4);
    mesh.count = 0;
    mesh.frustumCulled = false;
    return mesh;
  });
  tins.name = "Packs"; umbrellas.name = "Umbrellas";
  return {
    tins, umbrellas, halo, pool, shiny: [tin, frame],
    // Not the metal, which is black without the sky in it.
    simple: { cloth },
    dispose() {
      for (const mesh of [tins, umbrellas, halo, pool]) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const one of [tin, frame, cloth, map, surface, batik, light, halo.material as Material, pool.material as Material]) one.dispose();
    },
  };
}

const placesOfPacks = () => PACK_ROWS.flatMap(({ metres, across }, row) => across.map((side, box) => {
  const { point, right } = routeFrame(placeOf("loop", LAP_START + metres)), place = point.clone().addScaledVector(right, side);
  const height = (x: number, z: number) => roadSurfaceHeightAt(x, z), road = height(place.x, place.z);
  // Lies on the road, which leans and climbs.
  const up = new Vector3(height(place.x - 0.8, place.z) - height(place.x + 0.8, place.z), 1.6, height(place.x, place.z - 0.8) - height(place.x, place.z + 0.8)).normalize();
  return { row, box, place: place.setY(road), flat: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), up), grown: 1 };
}));

const matrix = new Matrix4(), turn = new Quaternion(), place = new Vector3(), size = new Vector3(), UP = new Vector3(0, 1, 0), look = new Vector3(), spin = new Quaternion(), OUT = new Vector3(0, 0, 1);

/** Where the roof of a driver's car is, in `place` and `turn`. False when the car is not seen. */
function findRoof(grid: number): boolean {
  const car = carOf(grid, place, turn);
  if (car) toRoof(car, place, turn);
  return car !== null;
}

/** Says how far one instance has moved into its second shape. */
const shape = new Mesh();
function addShape(mesh: InstancedMesh, moved: number) {
  shape.morphTargetInfluences = [moved];
  mesh.setMorphAt(mesh.count++, shape);
}
function add(mesh: InstancedMesh, moved: number) {
  mesh.setMatrixAt(mesh.count, matrix);
  addShape(mesh, moved);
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

function drawPacks({ tins, halo, pool }: Parts, boxes: Box[], { position: eye, quaternion: facing }: Camera, seconds: number, dt: number, far: number) {
  const view = ownPacks(), now = packNow();
  tins.count = halo.count = pool.count = 0;
  turn.setFromAxisAngle(UP, seconds / TURN_SECONDS * Math.PI * 2);
  for (const box of boxes) {
    const away = box.place.distanceTo(eye);
    if (away > far) continue;
    const phase = boxPhase(view?.taken.find(taken => taken.row === box.row && taken.box === box.box) ?? null, openedAt(box.row, box.box), now);
    box.grown = phase === 1 ? 0 : phase > 0 ? 1 : Math.min(1, box.grown + dt / GROWS);
    if (box.grown === 0) continue;
    // First it opens, then it goes up and away.
    const gone = Math.max(0, phase * 2 - 1);
    const large = popSize(away), scale = Math.max(0.01, large * spring(box.grown) * (1 - gone)), lift = ABOVE_ROAD + bob(seconds, box.box) + 0.9 * gone;
    matrix.compose(place.copy(box.place).setY(box.place.y + lift), turn, size.setScalar(scale));
    add(tins, Math.min(1, phase * 2));
    // The light flares while the tin opens.
    const shine = large * box.grown * (1 + phase) * (1 - gone);
    matrix.compose(place.copy(box.place), box.flat, size.setScalar(Math.max(0.01, shine * 1.5)));
    pool.setMatrixAt(pool.count++, matrix);
    place.setY(box.place.y + lift + 0.4 * scale).add(look.copy(place).sub(eye).normalize().multiplyScalar(0.35 * large));
    matrix.compose(place, spin.setFromAxisAngle(OUT, seconds * 0.35 + box.box).premultiply(facing), size.setScalar(Math.max(0.01, shine * 1.7)));
    halo.setMatrixAt(halo.count++, matrix);
  }
  for (const mesh of [halo, pool]) {
    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/** `open` holds how far each driver's umbrella has opened. */
function drawUmbrellas(umbrellas: InstancedMesh, open: Map<number, number>, dt: number) {
  const now = packNow();
  umbrellas.count = 0;
  for (const { grid } of useRaceStore.getState().race?.racers ?? []) {
    const before = open.get(grid) ?? 0;
    const share = Math.min(1, Math.max(0, before + (shielded(grid, now) ? dt : -dt) / OPENS));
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

/** Spills, monkeys, the durian and mist. The tins that monkeys carry stand behind those on the road in the same list. */
function drawThings(things: Things, { tins }: Parts, { position: eye }: Camera, scene: Scene, seconds: number, still: boolean) {
  drawSpills(things, eye);
  drawDummy(things, eye, seconds, still);
  drawMonkeys(things, eye, seconds, addShape, at => { matrix.copy(at); add(tins, 0); });
  drawDurian(things, eye, seconds);
  drawMist(things, scene.fog?.color ?? null, seconds, still);
  finish(tins);
}

function reflect({ shiny }: { shiny: MeshStandardMaterial[] }, sky: Texture) {
  for (const material of shiny) material.envMap = sky;
}

/** The packs on the road and what comes out of them. Nothing collides with them. */
function Field() {
  const ground = useLoader(TextureLoader, GROUND_TEXTURE), three = useThree(state => state.get), step = useDaylightStep();
  const still = useReducedMotion(), quality = useQuality(), plain = isPlain(quality), far = Math.min(SEEN, quality.viewDistance), things = useMemo(() => createThings(ground), [ground]);
  const parts = useMemo(() => createParts(ground), [ground]), boxes = useMemo(() => placesOfPacks(), []), open = useRef(new Map<number, number>());
  // Before they are made ready below.
  useLayoutEffect(() => setPlain({ ...parts.simple, ...things.simple }, plain), [parts, things, plain]);
  useEffect(() => {
    const sky = borrowSky(three().gl, step);
    reflect(parts, sky.target.texture);
    reflect(things, sky.target.texture);
    return () => returnSky(sky);
  }, [parts, things, step, three]);
  useEffect(() => {
    const { gl, camera, scene } = three();
    // Made ready before the first of them is seen.
    for (const mesh of [parts.tins, parts.umbrellas, things.monkeys]) { makeRoom(mesh); gl.compile(mesh, camera, scene); }
    for (const mesh of [parts.halo, parts.pool, things.spills, things.glasses, things.durians, things.dummy, things.wheels, things.mark, things.bank.mesh]) gl.compile(mesh, camera, scene);
    return () => { parts.dispose(); things.dispose(); };
  }, [parts, things, three]);
  useFrame(({ camera, clock, scene }, dt) => {
    drawPacks(parts, boxes, camera, clock.elapsedTime, dt, far);
    drawUmbrellas(parts.umbrellas, open.current, dt);
    drawThings(things, parts, camera, scene, clock.elapsedTime, still);
    // After the cars have their places (-2.6 and -2.5), before the camera (-2).
  }, -2.4);
  return <>
    <primitive object={parts.pool} dispose={null} /><primitive object={parts.halo} dispose={null} /><primitive object={parts.tins} dispose={null} /><primitive object={parts.umbrellas} dispose={null} />
    {[things.spills, things.glasses, things.monkeys, things.durians, things.dummy, things.wheels, things.mark, things.bank.mesh].map(mesh => <primitive key={mesh.name} object={mesh} dispose={null} />)}
  </>;
}

export function PackField() {
  return useRaceStore(packsOut) ? <Field /> : null;
}
