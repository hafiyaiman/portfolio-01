import type { RapierRigidBody } from "@react-three/rapier";
import { CARS } from "../garage/cars.ts";
import { frameStats } from "../graphics/frameStats.ts";
import { buildOf, remotes, serverClock } from "../multiplayer/connection.ts";
import { since } from "../multiplayer/serverClock.ts";
import { BEZZA_MASS, MOTORCYCLE_MASS, bezza, motorcycle } from "./chaseCars.ts";
import type { ChaseBodies, ChaseBodyTarget } from "./chaseBodies.ts";
import { Quaternion, type Vector3 } from "three";
import type { Build } from "../garage/catalog.ts";
import { FIRST_UNIT, type ChaseView } from "./chaseMessages.ts";

const shapes = new Map<string, ChaseBodyTarget["shape"]>();
const bike: ChaseBodyTarget["shape"] = { half: [0.34, 0.32, 0.91], y: -0.02, middle: 0, mass: MOTORCYCLE_MASS, inertia: { x: 65, y: 75, z: 22 } };
export const CHASE_CONTACT_RANGE = 26;
export const chaseContactScene: { bodies: ChaseBodies | null } = { bodies: null };
const bodyTurn = new Quaternion();

/** Match the visible shell to the collider when the two can meet. */
export function copyChaseBodyPose(slot: number, position: Vector3, rotation: Quaternion): boolean {
  const bodies = chaseContactScene.bodies;
  if (!bodies) return false;
  const body = bodies.bodyOf(slot);
  if (!body) return false;
  const at = body.translation();
  const tracked = slot >= FIRST_UNIT ? remotes.get(slot)?.pose : undefined;
  if (tracked) {
    const weight = bodies.trafficPoseWeight(at);
    position.copy(at).lerp(tracked.position, 1 - weight);
    rotation.copy(tracked.rotation);
    if (weight > 0) rotation.slerp(bodyTurn.copy(body.rotation()), weight);
  } else {
    position.copy(at);
    rotation.copy(body.rotation());
  }
  return true;
}

function bodyShape(build: Build, sedan: boolean) {
  const id = build.car, key = sedan ? "bezza" : id + ":" + build.setups[id];
  let shape = shapes.get(key);
  if (!shape) {
    const model = CARS[id], { mass, inertia } = model.create(build).spec;
    shape = { half: [model.floor.half[0], 0.32, model.floor.half[2]], y: model.floor.y + 0.03, middle: model.middle,
      mass: sedan ? BEZZA_MASS : mass, inertia };
    shapes.set(key, shape);
  }
  return shape;
}

export function chaseTargets(driver: RapierRigidBody, chase: ChaseView): ChaseBodyTarget[] {
  const own = driver.translation(), now = serverClock.now(frameStats.now);
  const drivers = new Set(chase.drivers.filter(person => person.outcome === "driving").map(person => person.slot));
  const targets: ChaseBodyTarget[] = [];
  for (const [slot, remote] of remotes) {
    const { track, pose, player } = remote, state = track.latest;
    if (slot < FIRST_UNIT && !drivers.has(slot)) continue;
    if (!remote.drawn || !state || (state.status !== "driving" && state.status !== "paused")) continue;
    const { position, rotation, velocity, spin } = pose;
    const age = since(now, state.time);
    if (state.status === "driving" && age > (slot >= FIRST_UNIT ? 600 : 1200)) continue;
    if (Math.abs(position.y - own.y) > 4 || Math.hypot(position.x - own.x, position.z - own.z) > CHASE_CONTACT_RANGE) continue;
    targets.push({ slot, position, rotation, velocity, spin, jumps: track.jumps,
      shape: motorcycle(slot) ? bike : bodyShape(buildOf(player), bezza(slot)) });
  }
  return targets;
}
