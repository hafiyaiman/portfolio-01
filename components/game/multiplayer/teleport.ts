import { Quaternion, Vector3 } from "three";
import { routeFrame, wayAt } from "../environment/route.ts";
import { spotAt } from "../environment/parkingSpot.ts";
import { carBody } from "../physics/carBody.ts";
import { placeCar } from "../physics/placeCar.ts";
import { isRacing } from "../race/useRaceStore.ts";
import type { RoutePlace } from "../physics/routeTracker.ts";
import { notifyCameraReset, useGameStore } from "../stores/useGameStore.ts";
import { net, remotes, serverClock } from "./connection.ts";
import { localCar } from "./localCar.ts";
import { SILENT_AFTER } from "./remoteTrack.ts";
import { since } from "./serverClock.ts";

/** Why a friend cannot be joined on the road. */
export type Unreachable = "unknown" | "workshop" | "away" | "silent" | "loading";
export type Whereabouts = { metres: number } | { reason: Unreachable };

const BEHIND = 12;
/** The same at the Papan Suhu, where friends stand close together. */
const BEHIND_PARKED = 7;

function placeOf(slot: number): RoutePlace | Unreachable {
  const latest = remotes.get(slot)?.track.latest;
  if (!latest) return "unknown";
  const { status, routeDistance: distance } = latest;
  if (status === "workshop" || status === "away") return status;
  if (distance === null) return "unknown";
  // A paused car is sent only once.
  if (status === "driving" && since(serverClock.now(net.now()), latest.time) > SILENT_AFTER) return "silent";
  if (!carBody.current) return "loading";
  const forward = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(latest.rotation));
  const [x, y, z] = latest.position;
  const others = [...remotes.values()].flatMap(({ track }) => track.latest ? [{ x: track.latest.position[0], z: track.latest.position[2] }] : []);
  return { distance, direction: wayAt(distance, { x, z }, forward.dot(routeFrame(distance).tangent) < 0 ? -1 : 1), spot: spotAt({ x, y, z }, forward, BEHIND_PARKED, others) };
}

/** How far a friend is, or why you cannot go there. */
export function whereabouts(slot: number): Whereabouts {
  const place = placeOf(slot);
  if (typeof place === "string") return { reason: place };
  const [x, y, z] = remotes.get(slot)!.track.latest!.position, own = localCar.state.position;
  return { metres: Math.round(Math.hypot(x - own[0], y - own[1], z - own[2]) / 10) * 10 };
}

/** Puts the car on the road behind a friend and drives on. False when they cannot be reached. */
export function teleportTo(slot: number): boolean {
  const place = placeOf(slot);
  if (typeof place === "string" || isRacing()) return false;
  const { distance, direction, spot } = place;
  // Driving on with another start chosen would begin a new run there.
  useGameStore.getState().keepRun();
  if (spot) placeCar(distance, 0, direction, true, 0, spot);
  else placeCar(distance - direction * BEHIND, 0, direction, true);
  notifyCameraReset();
  useGameStore.getState().setPaused(false);
  return true;
}
