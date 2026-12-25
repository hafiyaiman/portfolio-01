import { CLIMB_POINTS } from "../environment/climbRoute.mjs";
import { ROUTE_POINTS } from "../environment/gentingRoute.mjs";

type Point = readonly [x: number, z: number];

// The climb, then one closed lap. Raw points keep the road geometry code out of the first page load.
const LINES: Point[][] = [CLIMB_POINTS, [...ROUTE_POINTS, ROUTE_POINTS[0]]].map((line) => line.map((p): Point => [p[0], p[2]]));
const ALL = LINES.flat();
const edge = (pick: (...values: number[]) => number, axis: 0 | 1) => ALL.reduce((best, p) => pick(best, p[axis]), ALL[0][axis]);
const [WEST, EAST, SOUTH, NORTH] = [edge(Math.min, 0), edge(Math.max, 0), edge(Math.min, 1), edge(Math.max, 1)];

export const OVERVIEW = { width: 60, height: 130 };
const MARGIN = 7;
const SCALE = Math.min((OVERVIEW.width - 2 * MARGIN) / (EAST - WEST), (OVERVIEW.height - 2 * MARGIN) / (NORTH - SOUTH));

/** Position on the overview, north up. */
export function overviewPoint(x: number, z: number): Point {
  return [OVERVIEW.width / 2 + (x - (WEST + EAST) / 2) * SCALE, OVERVIEW.height / 2 - (z - (SOUTH + NORTH) / 2) * SCALE];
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

/** The route's pieces within `reach` metres, in world metres. */
export function nearbyPath(x: number, z: number, reach: number) {
  let path = "";
  for (const line of LINES) {
    let drawing = false;
    line.forEach((p, i) => {
      const near = [line[i - 1], p, line[i + 1]].some((q) => q && Math.abs(q[0] - x) < reach && Math.abs(q[1] - z) < reach);
      if (near) path += `${drawing ? "L" : "M"}${p[0]},${p[1]}`;
      drawing = near;
    });
  }
  return path;
}
