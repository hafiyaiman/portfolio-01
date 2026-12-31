import { Vector3 } from "three";
import { outsideClimb } from "./climb.ts";
import { outsideYard } from "./hotelDrive.ts";
import { outsideSolids, sameSide } from "./papanSuhu.ts";
import { BARRIERS, outsideOf, outsideResort, resortFrame, resortPlaces, type RoadPlace } from "./resortRoads.ts";
import { outsideRoof, roofLevel } from "./roofDeck.ts";
import { nearestLoopPoint, ROAD_WIDTH, roadSurfaceHeightAt } from "./track.ts";

type Flat = { x: number; z: number };
/** A place on a small road or in the car park at the Papan Suhu, which distances along the route cannot name. */
export type Spot = Flat & { yaw: number; roof?: true };

/** Room that a car needs round its middle, whichever way it stands: to a kerb, and to another car. */
const CLEAR = 2.4, APART = 4.8;
/** On a lane too narrow for that it stands this near to the middle, along the lane. */
const MIDDLE = 1;
/** Room to a barrier across a road. */
const BEFORE = 3;
/** This far outside the asphalt, or this much higher or lower, a car is somewhere else. */
const BESIDE = 10, LEVEL = 6;
/** Beside a small road of the resort a car can roll farther down the slope and still belong to it, where no other road is nearer. */
const ROLLED = 25, ROLLED_DOWN = 12;

/** Metres from the loop's middle where the small roads of the resort have asphalt of their own. */
const OFF_LOOP = 14;
/** The ramps leave the main road at a flat angle: there a place counts as theirs as soon as a car stands clear of that, `BESIDE_LOOP` metres from its asphalt when it stands along the lane. */
const RAMPS: ReadonlySet<RoadPlace["name"]> = new Set(["rampIn", "rampOut"]), BESIDE_LOOP = 1;

/** The car park, or a road by its name. */
type Paved = "yard" | RoadPlace["name"];
/** What a place lies on, or next to. */
function pavedAt(x: number, z: number): Paved {
  let best = outsideYard(x, z), found: Paved = "yard";
  if (best > 0) for (const place of resortPlaces(x, z)) { const outside = outsideOf(place); if (outside < best) { best = outside; found = place.name; } }
  return found;
}

/** The road on which a car has room at a place, null in the car park, and undefined where it has none. */
function roomAt({ x, z }: Flat, on?: Paved): RoadPlace | null | undefined {
  if (outsideYard(x, z) <= -CLEAR) return !on || on === "yard" ? null : undefined;
  const loop = nearestLoopPoint(x, z).away;
  return resortPlaces(x, z).filter(place => loop > (RAMPS.has(place.name) ? ROAD_WIDTH / 2 + (place.away <= MIDDLE ? BESIDE_LOOP : CLEAR) : OFF_LOOP) && (!on || on === place.name) && place.s <= (BARRIERS[place.name] ?? Infinity) - BEFORE && (place.away <= MIDDLE || outsideOf(place) <= -CLEAR)).sort((a, b) => a.away - b.away)[0];
}

const isFree = (p: Flat, taken: Flat[]) => outsideSolids(p.x, p.z) >= CLEAR && taken.every(other => Math.hypot(p.x - other.x, p.z - other.z) >= APART);
function isOnRoof({ x, y, z }: Flat & { y: number }) {
  if (outsideRoof(x, z) >= 0.5) return false;
  const distance = Math.abs(y - roofLevel(x, z)), ground = roadSurfaceHeightAt(x, z);
  return distance < 2.2 && (!Number.isFinite(ground) || distance < Math.abs(y - ground));
}

/** Whether a car at a place is on one of the small roads or in the car park, or has just slid off them. */
export function isOffRoute({ x, y, z }: { x: number; y: number; z: number }) {
  if (isOnRoof({ x, y, z })) return true;
  const loop = nearestLoopPoint(x, z).away;
  if (loop < ROAD_WIDTH / 2) return false;
  const resort = outsideResort(x, z), up = Math.abs(y - roadSurfaceHeightAt(x, z));
  if (up < LEVEL && (outsideYard(x, z) < BESIDE || resort < BESIDE && (loop > OFF_LOOP || resortPlaces(x, z).some(place => RAMPS.has(place.name) && outsideOf(place) < 1)))) return true;
  return resort < ROLLED && up < ROLLED_DOWN && resort < Math.min(loop - ROAD_WIDTH / 2, outsideClimb(x, z));
}

/** Where to put a car there: `back` metres behind the place, or the nearest free one. Null when the place is not there or all is full. */
export function spotAt(position: { x: number; y: number; z: number }, forward: Flat, back = 0, taken: Flat[] = []): Spot | null {
  if (!isOffRoute(position)) return null;
  const long = Math.hypot(forward.x, forward.z) || 1, x = position.x - forward.x / long * back, z = position.z - forward.z / long * back;
  if (isOnRoof(position)) {
    for (let away = 0; away <= 30; away++) for (let k = 0, steps = away ? Math.ceil(away * 4) : 1; k < steps; k++) {
      const angle = k / steps * 2 * Math.PI, px = x + Math.cos(angle) * away, pz = z + Math.sin(angle) * away;
      if (outsideRoof(px, pz) <= -CLEAR && taken.every(other => Math.hypot(px - other.x, pz - other.z) >= APART)) {
        return { x: px, z: pz, yaw: Math.atan2(forward.x, forward.z), roof: true };
      }
    }
    return null;
  }
  // On the same side of the hedges, unless the car stands in one.
  const inHedge = outsideSolids(position.x, position.z) < 0;
  // First on the road or in the car park where the car is: between two lanes side by side it goes back to its own.
  for (const on of [pavedAt(position.x, position.z), undefined]) for (let away = 0; away <= 30; away += 1) for (let k = 0, steps = away ? Math.ceil(away * 4) : 1; k < steps; k++) {
    const angle = k / steps * 2 * Math.PI, p = { x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away };
    const road = roomAt(p, on);
    if (road === undefined || !isFree(p, taken) || !inHedge && !sameSide(position, p)) continue;
    let yaw = Math.atan2(forward.x, forward.z);
    if (road) {
      // On a road it stands along the lane.
      const { tx, tz } = resortFrame(road.name, road.s), way = tx * forward.x + tz * forward.z < 0 ? -1 : 1;
      yaw = Math.atan2(tx * way, tz * way);
    }
    return { ...p, yaw };
  }
  return null;
}

/** The same as a frame of a road. */
export const spotFrame = ({ x, z, yaw, roof }: Spot) => ({ point: new Vector3(x, roof ? roofLevel(x, z) : roadSurfaceHeightAt(x, z), z), tangent: new Vector3(Math.sin(yaw), 0, Math.cos(yaw)) });
