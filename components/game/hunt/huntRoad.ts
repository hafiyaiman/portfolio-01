import { Quaternion, Matrix4, Vector3 } from "three";
import { climbSurfaceAt } from "../environment/climb.ts";
import { drivingFrame, routeFrame } from "../environment/route.ts";
import { drivingOffset, lowerWallAt, medianAt, plazaExtra, WALL } from "../environment/toll.ts";
import { HUNT } from "./hunter.ts";

const STEP = 10, FROM = HUNT.from - 300, UP = new Vector3(0, 1, 0);
/** m/s² across and while braking, and the most m/s, of a good driver at night. */
/** Half a car and a little air, and half the paved road without what the plaza, the walls and the lay-bys add. */
const CAR = 1.2, ROAD = 6;
const GRIP = 5, BRAKES = 5, FASTEST = 27;

/** The bends between the start and the end of the hunt, measured once. */
export function huntRoad(grip = GRIP, fastest = FASTEST) {
  const ways = Array.from({ length: Math.ceil((HUNT.to - FROM) / STEP) + 2 }, (_, i) => drivingFrame(FROM + i * STEP, 1).tangent);
  const turn = (i: number) => { const a = ways[i], b = ways[Math.min(ways.length - 1, i + 1)]; return Math.acos(Math.min(1, (a.x * b.x + a.z * b.z) / (Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z)))); };
  const paces = ways.map((_, i) => Math.min(fastest, Math.sqrt(grip * STEP / Math.max(turn(i), 1e-4))));
  for (let i = paces.length - 2; i >= 0; i--) paces[i] = Math.min(paces[i], Math.sqrt(paces[i + 1] ** 2 + 2 * BRAKES * STEP));
  const index = (at: number) => Math.min(ways.length - 1, Math.max(0, Math.round((at - FROM) / STEP)));
  return {
    edges(at: number, beside: number) {
      const middle = drivingOffset(at, 1), wall = at < WALL.to, down = wall && beside + middle < medianAt(at);
      const left = down ? lowerWallAt(at) - CAR : ROAD + plazaExtra(at, 1) - CAR, right = wall && !down ? medianAt(at) + CAR : CAR - ROAD - plazaExtra(at, -1);
      return { left: left - middle, right: right - middle, down };
    },
    pace: (at: number) => paces[index(at)],
    hides: (from: number, to: number) => { const a = ways[index(from)], b = ways[index(to)]; return a.x * b.x + a.z * b.z < 0.7 * Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z); },
  };
}

export type Stood = { point: Vector3; rotation: Quaternion };

/** Where a car stands on the road. `lift` is the height of the middle of its mass. */
export function standAt(at: number, aside: number, way: 1 | -1, lift: number): Stood {
  const place = (distance: number) => {
    const { point } = drivingFrame(distance, 1);
    point.addScaledVector(routeFrame(distance).right, aside);
    point.y = climbSurfaceAt(distance, point.x, point.z);
    return point;
  };
  const point = place(at), forward = place(at + way * 1.5).sub(place(at - way * 1.5)).normalize();
  const left = new Vector3().crossVectors(UP, forward).normalize(), up = new Vector3().crossVectors(forward, left);
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(left, up, forward));
  return { point: point.addScaledVector(up, lift), rotation };
}

/** Metres that a place lies aside from where a car belongs going up. */
export function asideAt(at: number, { x, z }: { x: number; z: number }) {
  const { point } = drivingFrame(at, 1), { right } = routeFrame(at);
  return (x - point.x) * right.x + (z - point.z) * right.z;
}
