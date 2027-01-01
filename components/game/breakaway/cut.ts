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
  return { index, away, y: line[index].y };
}

/** The place on the line nearest to a point, also between two of its points, the metres to it on the map, which point of the line lies next to it, and whether it lies past an end. */
function placeOn(line: Point[], x: number, z: number) {
  let found = { ...line[0], index: 0, away: Math.hypot(line[0].x - x, line[0].z - z), past: true };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    const place = { x: a.x + dx * t, y: a.y + (b.y - a.y) * t, z: a.z + dz * t }, away = Math.hypot(place.x - x, place.z - z);
    if (away < found.away) found = { ...place, index: t < 0.5 ? i - 1 : i, away, past: i === 1 && t === 0 || i === line.length - 1 && t === 1 };
  }
  return found;
}

/** Metres that the barrier reaches below the road: see CollisionRail in scripts/climb/road.mjs. */
const SUNK = 0.1;
/** Metres on the map and in height from the line of a hit to the barrier it belongs to. */
const STRAY = 2, LEVEL = 1;
/** Where the faces of a barrier stand on the road: their lower edges. */
export function feetOf(positions: ArrayLike<number>, faces: { corners: number[] }[]): Point[][] {
  return faces.flatMap(({ corners }) => {
    const [a, b, c] = corners.map(corner => ({ x: positions[corner * 3], y: positions[corner * 3 + 1] + SUNK, z: positions[corner * 3 + 2] }));
    // One corner stands over another. The third is at the foot too, or this is the upper triangle of the face.
    return [[a, b, c], [b, c, a], [c, a, b]].filter(([p, q, third]) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-3 && third.y < (p.y + q.y) / 2).map(([p, q, third]) => [p.y < q.y ? p : q, third]);
  });
}
/** The line moved onto the barrier that opens. gapLine bends with the middle of the road, and the edge leaves it where the road widens or tilts. Where the barrier stays, so does all that is drawn there. */
export function alongBarrier(line: Point[], feet: Point[][]): Point[] {
  const moved = line.flatMap(point => {
    const near = feet.map(foot => placeOn(foot, point.x, point.z)).filter(({ away, y }) => away < STRAY && Math.abs(y - point.y) < LEVEL);
    return near.length ? [near.reduce((best, place) => place.away < best.away ? place : best)] : [];
  });
  return moved.length ? moved.map(({ x, y, z }) => ({ x, y, z })) : line;
}

/** What goes: within `wide` metres of the line, between `low` and `high` above its foot. Collision goes as soon as it
 *  touches the gap, or the car would hang on it. What is drawn goes when its middle lies there, it ends below `high`, begins
 *  above `deep` and has no corner farther to the side than `wide`, so that lamp posts and kilometre posts stay whole. */
export type Cut = { wide: number; low: number; high: number; deep: number; touching: boolean };
export const SOLID: Cut = { wide: 1.1, low: -3, high: 4, deep: -Infinity, touching: true };
export const DRAWN: Cut = { wide: 0.8, low: 0.12, high: 1.9, deep: -0.7, touching: false };

/** Splits triangles into those that stay and those that go. Each one that goes has the point of the line it belongs to. */
export function cutOut(positions: ArrayLike<number>, indices: ArrayLike<number>, line: Point[], { wide, low, high, deep, touching }: Cut) {
  const kept: number[] = [], removed: { corners: [number, number, number]; at: number }[] = [];
  const middle = line[line.length >> 1], reach = line.length / 2 + 14;
  for (let i = 0; i < indices.length; i += 3) {
    const corners: [number, number, number] = [indices[i], indices[i + 1], indices[i + 2]];
    const at = (corner: number, axis: number) => positions[corners[corner] * 3 + axis];
    let found: number | null = null, foot = 0;
    if (corners.some((_, k) => Math.abs(at(k, 0) - middle.x) < reach && Math.abs(at(k, 2) - middle.z) < reach)) {
      const test = (x: number, y: number, z: number) => {
        const place = touching ? nearestOf(line, x, z) : placeOn(line, x, z), above = y - place.y;
        if (place.away <= wide && above >= low && above <= high) { found ??= place.index; foot = place.y; }
      };
      if (touching) for (let k = 0; k < 3; k++) {
        const to = (k + 1) % 3, steps = Math.max(1, Math.ceil(Math.hypot(at(to, 0) - at(k, 0), at(to, 2) - at(k, 2))));
        for (let s = 0; s < steps; s++) { const t = s / steps, of = (axis: number) => at(k, axis) + (at(to, axis) - at(k, axis)) * t; test(of(0), of(1), of(2)); }
      } else {
        const of = (axis: number) => (at(0, axis) + at(1, axis) + at(2, axis)) / 3;
        test(of(0), of(1), of(2));
        const stays = (k: number) => {
          const above = at(k, 1) - foot, { away, past } = placeOn(line, at(k, 0), at(k, 2));
          return above > high || above < deep || away > wide && !past;
        };
        if (found !== null && corners.some((_, k) => stays(k))) found = null;
      }
    }
    if (found === null) kept.push(...corners);
    else removed.push({ corners, at: found });
  }
  return { kept, removed };
}
