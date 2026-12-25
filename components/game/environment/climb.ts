import { Vector3 } from "three";
import { CLIMB_POINTS, CLIMB_SPACING } from "./climbRoute.mjs";
import { nearestLoopPoint, ROAD_WIDTH, roadSurfaceHeightAt, SOURCE_ROAD_WIDTH } from "./track.ts";

export type RoadFrame = { point: Vector3; tangent: Vector3; right: Vector3 };
type Place = { distance: number; away: number };
const LAST = CLIMB_POINTS.length - 1;
export const CLIMB_LENGTH = LAST * CLIMB_SPACING;

const BIN = 64;
const bins = new Map<string, number[]>();
CLIMB_POINTS.forEach(([x, , z], i) => {
  const key = `${Math.floor(x / BIN)}:${Math.floor(z / BIN)}`;
  if (!bins.has(key)) bins.set(key, []);
  bins.get(key)!.push(i);
});

const control = (i: number, axis: number) => i < 0 ? 2 * CLIMB_POINTS[0][axis] - CLIMB_POINTS[-i][axis]
  : i > LAST ? 2 * CLIMB_POINTS[LAST][axis] - CLIMB_POINTS[2 * LAST - i][axis] : CLIMB_POINTS[i][axis];

export function climbFrame(distance: number): RoadFrame {
  const at = Math.max(0, Math.min(LAST, distance / CLIMB_SPACING)), i = Math.min(LAST - 1, Math.floor(at)), t = at - i;
  const value: number[] = [], slope: number[] = [];
  for (let axis = 0; axis < 3; axis++) {
    const a = control(i - 1, axis), b = control(i, axis), c = control(i + 1, axis), d = control(i + 2, axis);
    const k1 = (c - a) / 2, k2 = a - 2.5 * b + 2 * c - d / 2, k3 = (d - a) / 2 + 1.5 * (b - c);
    value.push(b + t * (k1 + t * (k2 + t * k3)));
    slope.push(k1 + t * (2 * k2 + t * 3 * k3));
  }
  const tangent = new Vector3(...slope).normalize();
  return { point: new Vector3(...value), tangent, right: new Vector3(tangent.z, 0, -tangent.x).normalize() };
}

/** Closest place on the centreline between points i and i + 1; `lift` weighs height against horizontal distance. */
function project(i: number, x: number, y: number, z: number, lift: number) {
  const a = CLIMB_POINTS[i], b = CLIMB_POINTS[i + 1], dx = b[0] - a[0], dz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)));
  const flat = Math.hypot(x - a[0] - t * dx, z - a[2] - t * dz);
  return { distance: (i + t) * CLIMB_SPACING, away: lift ? Math.hypot(flat, lift * (y - a[1] - t * (b[1] - a[1]))) : flat };
}

/** The centreline bends between its points; a few steps along it settle within centimetres. */
function refine(place: Place, x: number, z: number): Place {
  let { distance } = place;
  for (let i = 0; i < 8; i++) {
    const { point, right } = climbFrame(distance);
    distance = Math.max(0, Math.min(CLIMB_LENGTH, distance + (z - point.z) * right.x - (x - point.x) * right.z));
  }
  const { point } = climbFrame(distance);
  return { distance, away: Math.hypot(x - point.x, z - point.z) };
}

/** Nearest place on the climb. Height counts three times, so legs above each other stay apart. */
export function nearestClimb(x: number, y: number, z: number) {
  let best = { distance: 0, away: Infinity };
  for (let i = 0; i < LAST; i++) {
    const found = project(i, x, y, z, 3);
    if (found.away < best.away) best = found;
  }
  return { distance: refine(best, x, z).distance, away: best.away };
}

function forNearby(x: number, z: number, visit: (i: number) => void) {
  const bx = Math.floor(x / BIN), bz = Math.floor(z / BIN);
  for (let i = bx - 1; i <= bx + 1; i++) for (let j = bz - 1; j <= bz + 1; j++) for (const p of bins.get(`${i}:${j}`) ?? []) visit(p);
}

/** Every pass of the climb within `reach` (at most 64 m) of a position: one entry per leg, nearest first. */
export function climbLegs(x: number, z: number, reach: number) {
  const found: Place[] = [];
  forNearby(x, z, i => {
    if (i === LAST) return;
    const place = project(i, x, 0, z, 0);
    if (place.away > reach) return;
    const same = found.findIndex(leg => Math.abs(leg.distance - place.distance) < 40);
    if (same < 0) found.push(place);
    else if (place.away < found[same].away) found[same] = place;
  });
  return found.map(place => refine(place, x, z)).sort((a, b) => a.away - b.away)
    .filter((leg, i, legs) => legs.findIndex(other => Math.abs(other.distance - leg.distance) < 20) === i);
}

/** Horizontal distance to the centreline, or Infinity when no part is within 64 m. */
export function climbClearance(x: number, z: number) {
  return climbLegs(x, z, BIN)[0]?.away ?? Infinity;
}

/** Height of the road surface at a position beside `distance`. Within 9 m of the loop its surface wins, so both roads agree well past their edges. */
export function climbSurfaceAt(distance: number, x: number, z: number) {
  const own = climbFrame(distance).point.y;
  if (distance < CLIMB_LENGTH - 120) return own;
  const away = nearestLoopPoint(x, z).away, t = Math.max(0, Math.min(1, (away - SOURCE_ROAD_WIDTH / 2) / 12));
  if (t === 1) return own;
  const keep = t * t * (3 - 2 * t);
  return own * keep + roadSurfaceHeightAt(x, z) * (1 - keep);
}

export const CLIMB_WIDTH_HALF = ROAD_WIDTH / 2;
/** Radius of the paved turning area around the closed lower end. */
export const TURNAROUND = 17;
const lowerEnd = climbFrame(0).point;

/** Horizontal metres outside the climb's pavement, turning area included; negative on it, Infinity when far away. */
export function outsideClimb(x: number, z: number) {
  return Math.min(climbClearance(x, z) - ROAD_WIDTH / 2, Math.hypot(x - lowerEnd.x, z - lowerEnd.z) - TURNAROUND);
}
