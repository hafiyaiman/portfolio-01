import { DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type Color, type InstancedMesh as Instances, type Texture } from "three";
import { roadSurfaceHeightAt } from "../environment/track";
import { ROOF_BEHIND, ROOFS } from "./models/umbrella";
import { CARS } from "../garage/cars";
import type { CarId } from "../garage/catalog";
import { useGarageStore } from "../garage/useGarageStore";
import { weatherLit } from "../graphics/weathering";
import { mistShare } from "../graphics/thickMist";
import { buildOf, remotes } from "../multiplayer/connection";
import { localCar } from "../multiplayer/localCar";
import { FINISH_METRES, placeOf } from "../multiplayer/raceRoutes";
import { since } from "../multiplayer/serverClock";
import { useRaceStore } from "../race/useRaceStore";
import { bySide, onLoop, spotOf } from "./loopPlace";
import { MistBank } from "./mistBank";
import { monkeyGeometry } from "./models/monkey";
import { furPicture, glassPicture, puffPicture, teaPictures } from "./models/pictures";
import { glassGeometry, spillGeometry } from "./models/spill";
import { packNow } from "./packControl";
import { popSize, spring } from "./packPop";
import { backOf, bow, pathOf, type PathPlace, type RoadPlace } from "./pathOf";
import { ownPacks } from "./usePackStore";

const MOST_SPILLS = 32, MOST_MONKEYS = 16, SEEN = 420;
/** Seconds in which tea runs out over the road, and in which the last of it dries. */
const RUNS_OUT = 0.35, DRIES = 1.2;
/** A monkey is drawn this much of the size of a tin, so that it can be made out from a car. */
const MONKEY_SIZE = 0.8, STRIDES = 3.4;

const matrix = new Matrix4(), size = new Vector3(), up = new Vector3(), ahead = new Vector3(), side = new Vector3(), turn = new Quaternion(), place = new Vector3(), UP = new Vector3(0, 1, 0), yaw = new Quaternion(), basis = new Matrix4();

const height = (x: number, z: number) => roadSurfaceHeightAt(x, z);
/** The way up from the road, which leans and climbs. */
function upFrom(x: number, z: number, reach = 0.8) {
  return up.set(height(x - reach, z) - height(x + reach, z), 2 * reach, height(x, z - reach) - height(x, z + reach)).normalize();
}

/** Where the car of a driver is, the player's own or a friend's. Null while it is not seen. */
export function carOf(grid: number, position: Vector3, rotation: Quaternion): CarId | null {
  const { race, own } = useRaceStore.getState();
  if (grid === own) {
    position.fromArray(localCar.state.position);
    rotation.fromArray(localCar.state.rotation);
    return useGarageStore.getState().build.car;
  }
  const slot = race?.racers.find(racer => racer.grid === grid)?.slot, friend = slot === null || slot === undefined ? undefined : remotes.get(slot);
  if (!friend?.drawn) return null;
  position.copy(friend.pose.position);
  rotation.copy(friend.pose.rotation);
  return buildOf(friend.player)?.car ?? null;
}

/** Moves from the middle of a car to its roof. */
export const toRoof = (car: CarId, position: Vector3, rotation: Quaternion) => position.add(size.set(0, ROOFS[car] - CARS[car].spec.cgHeight, -ROOF_BEHIND).applyQuaternion(rotation));

const carAt = new Vector3(), carTurn = new Quaternion();
/** Where a driver is on the loop. One too far away to be drawn is where the referee last saw the car. */
function driverAt(grid: number): RoadPlace | null {
  if (carOf(grid, carAt, carTurn)) return onLoop(carAt.x, carAt.z);
  const racer = useRaceStore.getState().race?.racers.find(one => one.grid === grid);
  return racer ? { metres: placeOf("loop", racer.progress) - FINISH_METRES, across: 0 } : null;
}

function instanced(geometry: ConstructorParameters<typeof InstancedMesh>[0], material: MeshStandardMaterial, count: number, name: string) {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.name = name;
  mesh.count = 0;
  return mesh;
}

export function createThings(ground: Texture) {
  const tea = teaPictures(), ribbed = glassPicture(), hair = furPicture(), puff = puffPicture();
  const wet = weatherLit(new MeshStandardMaterial({ map: tea.map, roughnessMap: tea.surface, bumpMap: tea.surface, bumpScale: 0.25, roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ground, "sheet");
  // It shines a little by itself, as the tins do, so that it is seen in time at night.
  Object.assign(wet, { emissiveMap: tea.map, emissiveIntensity: 0.1, envMapIntensity: 0.6 });
  wet.emissive.set("#ffffff");
  const clear = weatherLit(new MeshStandardMaterial({ map: ribbed, roughness: 0.08, metalness: 0, vertexColors: true, transparent: true, side: DoubleSide }), ground, "sheet");
  const fur = weatherLit(new MeshStandardMaterial({ map: hair, bumpMap: hair, bumpScale: 1.5, roughness: 0.93, vertexColors: true }), ground, "sheet");
  Object.assign(fur, { emissiveMap: hair, emissiveIntensity: 0.12 });
  fur.emissive.set("#ffffff");
  const spills = instanced(spillGeometry(), wet, MOST_SPILLS, "Spills"), glasses = instanced(glassGeometry(), clear, MOST_SPILLS, "Glasses"), monkeys = instanced(monkeyGeometry(), fur, MOST_MONKEYS, "Monkeys"), bank = new MistBank(puff);
  spills.renderOrder = 1;
  glasses.renderOrder = 1;
  glasses.castShadow = monkeys.castShadow = true;
  return {
    spills, glasses, monkeys, bank, shiny: [wet, clear],
    dispose() {
      for (const mesh of [spills, glasses, monkeys]) { mesh.geometry.dispose(); mesh.dispose(); }
      bank.dispose();
      for (const one of [wet, clear, fur, tea.map, tea.surface, ribbed, hair, puff]) one.dispose();
    },
  };
}
export type Things = ReturnType<typeof createThings>;

function shown(...meshes: Instances[]) {
  for (const mesh of meshes) {
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) continue;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.morphTexture) mesh.morphTexture.needsUpdate = true;
  }
}

/** Spilled tea on the road, each with its glass. */
export function drawSpills({ spills, glasses }: Things, eye: Vector3) {
  const now = packNow();
  spills.count = glasses.count = 0;
  for (const { id, at, from, until } of ownPacks()?.spills ?? []) {
    const age = since(now, from) / 1000, left = since(until, now) / 1000, [x, , z] = at;
    if (left <= 0 || spills.count === MOST_SPILLS || Math.hypot(x - eye.x, z - eye.z) > SEEN) continue;
    const share = spring(Math.min(1, Math.max(0, age) / RUNS_OUT)) * Math.min(1, left / DRIES);
    if (share < 0.01) continue;
    turn.setFromUnitVectors(UP, upFrom(x, z, 1.4)).multiply(yaw.setFromAxisAngle(UP, id * 2.4));
    place.set(x, height(x, z), z).addScaledVector(up, 0.012);
    spills.setMatrixAt(spills.count++, matrix.compose(place, turn, size.set(share, 1, share)));
    place.add(ahead.set(0.45, 0, 0.35).applyQuaternion(turn));
    glasses.setMatrixAt(glasses.count++, matrix.compose(place, turn, size.setScalar(Math.max(0.01, share) * 1.3)));
  }
  shown(spills, glasses);
}

const roof = new Vector3(), roofTurn = new Quaternion(), tin = new Matrix4();
/** One monkey on its way. `way` is where it runs: 1 with the race. Returns how large it is. */
function putMonkey(monkeys: Instances, path: PathPlace, way: number, onto: number, eye: Vector3, seconds: number, setShape: (mesh: Instances, moved: number) => void): number {
  const { point, tangent } = spotOf(path), x = point.x, z = point.z, away = Math.hypot(x - eye.x, z - eye.z);
  if (away > SEEN || monkeys.count === MOST_MONKEYS) return 0;
  const running = path.jumped === 0, stride = seconds * STRIDES * Math.PI * 2 + monkeys.count;
  place.set(x, height(x, z), z);
  upFrom(x, z);
  ahead.set(tangent.x * way, 0, tangent.z * way);
  if (path.jumped > 0) {
    const road = place.y, car = carOf(onto, roof, roofTurn);
    if (car) place.lerp(toRoof(car, roof, roofTurn), path.jumped).y += bow(path.jumped);
    else place.y = road + path.height;
  } else place.addScaledVector(up, 0.09 * Math.max(0, Math.sin(stride)));
  side.crossVectors(up, ahead).normalize();
  ahead.crossVectors(side, up);
  turn.setFromRotationMatrix(basis.makeBasis(side, up, ahead));
  const large = popSize(away) * MONKEY_SIZE;
  matrix.compose(place, turn, size.setScalar(large));
  monkeys.setMatrixAt(monkeys.count, matrix);
  setShape(monkeys, running ? 0.5 - 0.5 * Math.cos(stride) : 0.75);
  return large;
}

/** Monkeys that run to a pack, and those that come back with one. `addTin` draws the tin on the back of one. */
export function drawMonkeys({ monkeys }: Things, eye: Vector3, seconds: number, setShape: (mesh: Instances, moved: number) => void, addTin: (at: Matrix4) => void) {
  const view = ownPacks(), now = packNow();
  monkeys.count = 0;
  for (const flight of view?.flights ?? []) {
    if (flight.pack !== "monyet") continue;
    const from = driverAt(flight.by), target = flight.to === null ? null : driverAt(flight.to);
    if (!from) continue;
    const to = target && bySide(from.metres, target), path = pathOf(flight, from, to, now);
    if (path) putMonkey(monkeys, path, to && to.metres < from.metres ? -1 : 1, flight.to ?? flight.by, eye, seconds, setShape);
  }
  for (const { what, pack, at, by, to } of view?.news ?? []) {
    // It says "gone" too of a monkey whose driver has left, which brings nothing.
    if (what !== "stole" && !(what === "gone" && pack === "turbo")) continue;
    const age = since(now, at), from = age < 2000 ? driverAt(by) : null, target = to === null || !from ? null : driverAt(to);
    if (!from) continue;
    const side_ = target && bySide(from.metres, target).metres < from.metres ? -1 : 1, path = backOf(from, side_, age);
    const large = path ? putMonkey(monkeys, path, -side_, by, eye, seconds, setShape) : 0;
    if (large) addTin(tin.copy(matrix).multiply(basis.makeTranslation(0, 0.42, -0.1).scale(size.setScalar(0.36))));
  }
  shown(monkeys);
}

/** Mist round the cars of others. The player's own is all the air. */
export function drawMist({ bank }: Things, air: Color | null, seconds: number, still: boolean) {
  const { own } = useRaceStore.getState(), now = packNow();
  bank.begin();
  for (const { grid, what, from, until } of ownPacks()?.effects ?? []) {
    if (what !== "mist" || grid === own || !carOf(grid, carAt, carTurn)) continue;
    const share = mistShare(since(now, from), since(until, now));
    if (share > 0) bank.wrap(carAt, height(carAt.x, carAt.z), share, seconds, still);
  }
  bank.end(air);
}
