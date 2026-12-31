import { CLIMB_POINTS, CLIMB_SPACING } from "../environment/climbRoute.mjs";
import { ROUTE_POINTS } from "../environment/gentingRoute.mjs";
import { RESORT_LINES, RING, YARD_LINES } from "../environment/resortLines.ts";
import { FINISH_METRES, LOOP_METRES } from "../multiplayer/raceRoutes.ts";
import { downAt } from "../environment/toll.ts";

type Point = readonly [x: number, z: number];

// The climb, then one closed lap. Raw points keep the road geometry code out of the first page load.
const LINES: Point[][] = [CLIMB_POINTS, [...ROUTE_POINTS, ROUTE_POINTS[0]]].map((line) => line.map((p): Point => [p[0], p[2]]));
// The way down shows beside the climb where it lies this many metres from it. Nearer than that the two lines would run together.
const APART = 9;
const DOWN: Point[][] = [];
{
  const [climb] = LINES;
  let run: Point[] | null = null;
  climb.forEach(([x, z], i) => {
    const across = downAt(i * CLIMB_SPACING), a = climb[Math.max(0, i - 1)], b = climb[Math.min(climb.length - 1, i + 1)];
    if (across > -APART) { run = null; return; }
    if (!run) DOWN.push(run = []);
    // Positive is the left of a driver going up.
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    run.push([x + dz / length * across, z - dx / length * across]);
  });
}
// The small roads round the resort, those of the car park too. The overview is too small for them.
const SMALL: (readonly Point[])[] = [...Object.values(RESORT_LINES), ...Object.values(YARD_LINES), Array.from({ length: 25 }, (_, i): Point => [RING.x + RING.radius * Math.cos(i * Math.PI / 12), RING.z + RING.radius * Math.sin(i * Math.PI / 12)])];
const ALL = LINES.flat();
const edge = (pick: (...values: number[]) => number, axis: 0 | 1) => ALL.reduce((best, p) => pick(best, p[axis]), ALL[0][axis]);
const [WEST, EAST, NORTH, SOUTH] = [edge(Math.min, 0), edge(Math.max, 0), edge(Math.min, 1), edge(Math.max, 1)];

export const OVERVIEW = { width: 60, height: 130 };
const MARGIN = 7;
const SCALE = Math.min((OVERVIEW.width - 2 * MARGIN) / (EAST - WEST), (OVERVIEW.height - 2 * MARGIN) / (SOUTH - NORTH));

/** Position on the overview, north up. */
export function overviewPoint(x: number, z: number): Point {
  return [OVERVIEW.width / 2 + (x - (WEST + EAST) / 2) * SCALE, OVERVIEW.height / 2 + (z - (SOUTH + NORTH) / 2) * SCALE];
}

/** The whole route, without points too close together to see. */
export const overviewPath = LINES.map((line) => {
  const kept: Point[] = [];
  line.forEach(([x, z], i) => {
    const p = overviewPoint(x, z), last = kept.at(-1);
    if (!last || i === line.length - 1 || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 0.5) kept.push(p);
  });
  return `M${kept.map((p) => p.map((v) => v.toFixed(1)).join(",")).join("L")}`;
}).join("");

/** Where the road is on the overview, in metres from Sempah: the climb, then the loop round and round. The points of the loop lie evenly along it. */
export function overviewAt(metres: number): Point {
  const [climb, loop] = LINES, onLoop = metres > FINISH_METRES, line = onLoop ? loop : climb, last = line.length - 1;
  const at = onLoop ? ((metres - FINISH_METRES) / LOOP_METRES % 1) * last : Math.max(0, Math.min(last, metres / CLIMB_SPACING)), i = Math.min(last - 1, Math.floor(at)), part = at - i;
  const [a, b] = [line[i], line[i + 1]];
  return overviewPoint(a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part);
}

/** The road between two places on the overview, in the direction it is driven. */
export function routePart(from: number, to: number): string {
  const steps = Math.ceil(Math.abs(to - from) / 40);
  return `M${Array.from({ length: steps + 1 }, (_, i) => overviewAt(from + (to - from) * i / steps).map((v) => v.toFixed(2)).join(",")).join("L")}`;
}

/** Units per metre on the round map, which is 200 units wide and shows 318 m each way. */
export const ROUND_SCALE = 0.28;
export const FRIEND_DOT = 12;
const RIM = 89 - FRIEND_DOT;

/** Position on the round map of something `dx` metres east and `dz` south of the car. Farther out it stays on the rim. */
export function roundMapPoint(dx: number, dz: number): Point {
  const scale = Math.min(ROUND_SCALE, RIM / Math.hypot(dx, dz));
  return [100 + dx * scale, 100 + dz * scale];
}

/** The pieces of the route and the small roads within `reach` metres, in world metres. */
export function nearbyPath(x: number, z: number, reach: number) {
  let path = "";
  for (const line of [...LINES, ...DOWN, ...SMALL]) {
    let drawing = false;
    line.forEach((p, i) => {
      const near = [line[i - 1], p, line[i + 1]].some((q) => q && Math.abs(q[0] - x) < reach && Math.abs(q[1] - z) < reach);
      if (near) path += `${drawing ? "L" : "M"}${p[0]},${p[1]}`;
      drawing = near;
    });
  }
  return path;
}
