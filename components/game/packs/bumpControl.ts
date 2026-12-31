import type { RapierRigidBody } from "@react-three/rapier";
import { CARS, type Car } from "../garage/cars.ts";
import { buildOf, localStatus, remotes, type Remote } from "../multiplayer/connection.ts";
import { localCar } from "../multiplayer/localCar.ts";
import { since } from "../multiplayer/serverClock.ts";
import { inPackRace, useRaceStore } from "../race/useRaceStore.ts";
import { Bumps, boxOf, keepOnRoad, push, type Other } from "./bump.ts";
import { loopFrame } from "./loopPlace.ts";
import { spinning } from "./packControl.ts";

/** Milliseconds after which nobody knows where a car is: one that moves is guessed on for so long, and one that stands is only heard of twice a second. */
const SILENT = 400, SILENT_STANDING = 1200;
/** Slower than this a car stands, in m/s. */
const STANDS = 0.5;

const bumps = new Bumps(), others = new Map<number, Other>();
let jump = -1;

const racing = () => inPackRace() && useRaceStore.getState().race!.phase === "racing";

/** Whether the place of a car is known, and it drives in the race and does not spin. */
function there(slot: number, { track: { latest } }: Remote, now: number): boolean {
  const racer = useRaceStore.getState().race!.racers.find(one => one.slot === slot);
  if (racer?.outcome !== "racing" || latest?.status !== "driving" || spinning(racer.grid, now)) return false;
  return since(now, latest.time) <= (Math.hypot(...latest.velocity) < STANDS ? SILENT_STANDING : SILENT);
}

/** Call each frame, once it is known where the friends' cars are drawn. */
export function meetCars(now: number) {
  others.clear();
  if (!racing() || localStatus() !== "driving") return bumps.clear();
  for (const [slot, remote] of remotes) {
    if (!there(slot, remote, now)) continue;
    const { pose, track, player } = remote, build = buildOf(player);
    others.set(slot, { box: boxOf(pose.position, pose.rotation, pose.velocity, CARS[build.car]), jumps: track.jumps });
  }
}

/** Call in each step of the physics, after the vehicle's own. Friends' cars push this player's; their games push theirs. */
export function bumpCar(body: Pick<RapierRigidBody, "translation" | "rotation" | "linvel" | "mass" | "applyImpulse">, shape: Car, spins: boolean, dt: number) {
  const { teleport } = localCar.state;
  // Nobody meets the cars any more once the room has ended.
  for (const slot of others.keys()) if (!remotes.has(slot)) others.delete(slot);
  if (teleport !== jump || spins || !racing()) bumps.clear();
  jump = teleport;
  if (spins || !racing()) return;
  const at = body.translation(), speed = body.linvel(), given = bumps.step(boxOf(at, body.rotation(), speed, shape), others, dt);
  if (given) push(body, keepOnRoad(given, speed, loopFrame(at.x, at.z)));
}

/** Whether the car of the player in a seat bumps into this player's now, instead of passing through. */
export const solidCar = (slot: number) => bumps.solid(slot);

/** How often this car was hit, and how hard the last time. */
export const lastBump = () => bumps.last;
