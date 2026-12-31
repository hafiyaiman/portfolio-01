import { CLIMB_LENGTH } from "../environment/climb.ts";
import { ROUTE_LENGTH, routeFrame } from "../environment/route.ts";

export type Point = { x: number; y: number; z: number };

/** The foot of the divider where it opens, a point a metre, bending with the road. `aside` and `above` are the hit's
 *  metres right of the centreline and above it, `way` is 1 for a car that goes away from Sempah. */
export function gapLine(distance: number, aside: number, above: number, way: 1 | -1, { ahead, behind }: { ahead: number; behind: number }): Point[] {
  const [low, high] = distance < CLIMB_LENGTH ? [0, CLIMB_LENGTH - 0.01] : [CLIMB_LENGTH, ROUTE_LENGTH - 0.01];
  return Array.from({ length: Math.round(ahead + behind) + 1 }, (_, i) => {
    const { point, right } = routeFrame(Math.min(high, Math.max(low, distance + way * (i - behind))));
    return { x: point.x + right.x * aside, y: point.y + above, z: point.z + right.z * aside };
  });
}

/** The nearest point of the line, and the metres to it on the map. */
export function nearestOf(line: Point[], x: number, z: number) {
  let index = 0, away = Infinity;
  line.forEach((point, i) => { const d = Math.hypot(point.x - x, point.z - z); if (d < away) { away = d; index = i; } });
  return { index, away };
}

/** What goes: within `wide` metres of the line, between `low` and `high` above its foot. Collision goes as soon as it
 *  touches the gap, or the car would hang on it. What is drawn goes when its middle lies there and it ends below `high`,
 *  so that a lamp post keeps its foot. */
export type Cut = { wide: number; low: number; high: number; touching: boolean };
export const SOLID: Cut = { wide: 1.1, low: -3, high: 4, touching: true };
export const DRAWN: Cut = { wide: 0.8, low: 0.12, high: 1.9, touching: false };

/** Splits triangles into those that stay and those that go. Each one that goes has the point of the line it belongs to. */
export function cutOut(positions: ArrayLike<number>, indices: ArrayLike<number>, line: Point[], { wide, low, high, touching }: Cut) {
  const kept: number[] = [], removed: { corners: [number, number, number]; at: number }[] = [];
  const middle = line[line.length >> 1], reach = line.length / 2 + 14;
  for (let i = 0; i < indices.length; i += 3) {
    const corners: [number, number, number] = [indices[i], indices[i + 1], indices[i + 2]];
    const at = (corner: number, axis: number) => positions[corners[corner] * 3 + axis];
    let found: number | null = null;
    if (corners.some((_, k) => Math.abs(at(k, 0) - middle.x) < reach && Math.abs(at(k, 2) - middle.z) < reach)) {
      const test = (x: number, y: number, z: number) => {
        const { index, away } = nearestOf(line, x, z), above = y - line[index].y;
        if (away <= wide && above >= low && above <= high) found ??= index;
      };
      if (touching) for (let k = 0; k < 3; k++) {
        const to = (k + 1) % 3, steps = Math.max(1, Math.ceil(Math.hypot(at(to, 0) - at(k, 0), at(to, 2) - at(k, 2))));
        for (let s = 0; s < steps; s++) { const t = s / steps, of = (axis: number) => at(k, axis) + (at(to, axis) - at(k, axis)) * t; test(of(0), of(1), of(2)); }
      } else {
        const of = (axis: number) => (at(0, axis) + at(1, axis) + at(2, axis)) / 3;
        test(of(0), of(1), of(2));
        if (found !== null && corners.some((_, k) => at(k, 1) - line[found!].y > high)) found = null;
      }
    }
    if (found === null) kept.push(...corners);
    else removed.push({ corners, at: found });
  }
  return { kept, removed };
}
