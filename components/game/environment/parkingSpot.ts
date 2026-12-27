import { Vector3 } from "three";
import { driveFrame, nearestOnDrive, outsideLane, outsideYard, yardAt } from "./hotelDrive.ts";
import { ISLANDS, TENTS } from "./papanSuhu.ts";
import { roadSurfaceHeightAt } from "./track.ts";

type Flat = { x: number; z: number };
/** A place on the ramp to the Papan Suhu or in its car park, which distances along the route cannot name. */
export type Spot = Flat & { yaw: number };

/** Room that a car needs round its middle, whichever way it stands: to a kerb, and to another car. */
const CLEAR = 2.4, APART = 4.8;
/** The first metres of the ramp share the loop's asphalt, where the route itself knows the place. */
const OWN_FROM = 60;
/** This far outside the asphalt, or this much higher or lower, a car is somewhere else. */
const BESIDE = 10, LEVEL = 6;

const sheds = TENTS.map(({ u, v, long, deep }) => {
  const middle = yardAt(u, v), along = yardAt(u + 1, v);
  return { ...middle, ux: along.x - middle.x, uz: along.z - middle.z, long: long / 2, deep: deep / 2 };
});

function toLine({ x, z }: Flat, line: Flat[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], dx = line[i].x - a.x, dz = line[i].z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
}

function isFree(p: Flat, taken: Flat[]) {
  if (outsideYard(p.x, p.z) > -CLEAR && (outsideLane(p.x, p.z) > -CLEAR || nearestOnDrive(p.x, p.z).s < OWN_FROM)) return false;
  if (ISLANDS.some(({ line, half }) => toLine(p, line) < half + CLEAR)) return false;
  for (const { x, z, ux, uz, long, deep } of sheds) {
    const a = (p.x - x) * ux + (p.z - z) * uz, b = (p.x - x) * uz - (p.z - z) * ux;
    if (Math.abs(a) < long + CLEAR && Math.abs(b) < deep + CLEAR) return false;
  }
  return taken.every(other => Math.hypot(p.x - other.x, p.z - other.z) >= APART);
}

/** Whether a car at a place is on the ramp or in the car park, or has just slid off them. */
export function isAtSuhu({ x, y, z }: { x: number; y: number; z: number }) {
  const yard = outsideYard(x, z), lane = outsideLane(x, z);
  if (!(Math.min(yard, lane) < BESIDE) || (yard > 0 && nearestOnDrive(x, z).s < OWN_FROM)) return false;
  return Math.abs(y - roadSurfaceHeightAt(x, z)) < LEVEL;
}

/** Where to put a car there: `back` metres behind the place, or the nearest free one. Null when the place is not there or all is full. */
export function spotAt(position: { x: number; y: number; z: number }, forward: Flat, back = 0, taken: Flat[] = []): Spot | null {
  if (!isAtSuhu(position)) return null;
  const long = Math.hypot(forward.x, forward.z) || 1, x = position.x - forward.x / long * back, z = position.z - forward.z / long * back;
  for (let away = 0; away <= 30; away += 1) for (let k = 0, steps = away ? Math.ceil(away * 4) : 1; k < steps; k++) {
    const angle = k / steps * 2 * Math.PI, p = { x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away };
    if (!isFree(p, taken)) continue;
    let yaw = Math.atan2(forward.x, forward.z);
    if (outsideYard(p.x, p.z) > 0) {
      // On the ramp it stands along the lane.
      const { tx, tz } = driveFrame(nearestOnDrive(p.x, p.z).s), way = tx * forward.x + tz * forward.z < 0 ? -1 : 1;
      yaw = Math.atan2(tx * way, tz * way);
    }
    return { ...p, yaw };
  }
  return null;
}

/** The same as a frame of a road. */
export const spotFrame = ({ x, z, yaw }: Spot) => ({ point: new Vector3(x, roadSurfaceHeightAt(x, z), z), tangent: new Vector3(Math.sin(yaw), 0, Math.cos(yaw)) });
