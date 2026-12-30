// The land between the lanes of the hill below the Papan Suhu: a planted bed that rises from the lower lane and ends at a wall below the upper one.
// Nowhere does it reach above the straight line from asphalt to asphalt, so from one lane the other can be seen.
import { outsideYard, YARD_EDGE } from '../../components/game/environment/hotelDrive.ts';
import { halfAt, HILL_ROADS, resortFrame, resortPlaces, roadLength } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { roadSurfaceHeightAt } from '../../components/game/environment/track.ts';

/** Widest land that counts as lying between two lanes, and the width from which its shape begins to give way to the hill's own. */
const WIDEST = 17, FULL = 11;
/** Concrete beside the upper and the lower lane, metres the bed rises per metre, and how far it stays below the line and the upper lane. */
const UPPER = 0.7, LOWER = 1.2, RISE = 0.55, BELOW = 0.05;
/** An edge is built of short straight pieces, so a place on it may lie this far inside the asphalt. */
const START = 0.4;
/** Whether the land beside this road is one of these beds where another road lies close behind it. */
export const isHill = road => road === 'yard' || HILL_ROADS.includes(road);

/** Metres from the edge of one asphalt over land to the next, and the height there, going from a place at the edge; null when that is far. */
export function across(x, z, ox, oz) {
  let t = 0.05, left = false;
  for (let i = 0; i < 80 && t < WIDEST; i++) {
    const out = outsideSideRoads(x + ox * t, z + oz * t);
    if (out < 0.02 && t > START) return left ? { gap: t, y: roadSurfaceHeightAt(x + ox * (t + 0.1), z + oz * (t + 0.1)) } : null;
    left ||= out >= 0.02;
    t += Math.max(0.03, out * 0.95);
  }
  return null;
}

/** Width of the concrete on the hand of the asphalt at height `y`, with other asphalt `gap` metres away at height `other`. */
export function ledgeOf(y, gap, other) {
  const upper = Math.min(UPPER, gap * 0.45);
  return y > other ? upper : Math.min(LOWER, gap - upper);
}

/** Height of a bed `from` metres from one asphalt at height `a`, with the other at height `b` and `gap` metres of land between them. */
function heightOf(from, gap, a, b) {
  const low = Math.min(a, b), high = Math.max(a, b), x = a <= b ? from : gap - from, foot = ledgeOf(low, gap, Infinity);
  if (gap - x < ledgeOf(high, gap, low)) return high - BELOW;
  return Math.min(low + RISE * Math.max(0, x - foot), low + (high - low) * x / gap, high - 0.1) - BELOW;
}

/** The nearest asphalt of each road of the hill and of the car park: where its edge is, and the way from there to the place. */
function edgesNear(x, z) {
  const edges = [];
  for (const { name, s, away, side } of resortPlaces(x, z)) {
    const half = halfAt(name, s, side);
    if (!HILL_ROADS.includes(name) || away - half < 0.02 || away - half > WIDEST) continue;
    const f = resortFrame(name, s), ox = (x - f.x) / away, oz = (z - f.z) / away;
    edges.push({ x: f.x + ox * half, z: f.z + oz * half, ox, oz, from: away - half });
  }
  const past = outsideYard(x, z);
  if (past > 0.02 && past < WIDEST) {
    let near = YARD_EDGE[0], best = Infinity;
    for (const p of YARD_EDGE) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; near = p; } }
    const from = Math.sqrt(best);
    edges.push({ x: near.x, z: near.z, ox: (x - near.x) / from, oz: (z - near.z) / from, from });
  }
  return edges;
}

let lines;
/** Every straight line over the land from the edge of one asphalt to the next, half a metre apart, in squares of 4 m. */
function linesNear(x, z) {
  if (!lines) {
    lines = new Map();
    const add = (ax, az, ox, oz) => {
      if (outsideSideRoads(ax + ox * 0.1, az + oz * 0.1) < 0.05) return;
      const other = across(ax, az, ox, oz);
      if (!other) return;
      const line = { x: ax, z: az, ox, oz, gap: other.gap, from: roadSurfaceHeightAt(ax - ox * 0.05, az - oz * 0.05), to: other.y }, squares = new Set();
      for (let t = 0; t <= other.gap + 1; t++) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) squares.add(square(ax + ox * t + i, az + oz * t + j));
      for (const key of squares) { if (!lines.has(key)) lines.set(key, []); lines.get(key).push(line); }
    };
    for (const name of HILL_ROADS) for (let s = 0; s <= roadLength(name); s += 0.5) { const f = resortFrame(name, s); for (const side of [-1, 1]) { const half = halfAt(name, s, side) * side; add(f.x + f.rx * half, f.z + f.rz * half, f.rx * side, f.rz * side); } }
    for (const p of YARD_EDGE) add(p.x, p.z, p.ox, p.oz);
  }
  return lines.get(square(x, z)) ?? [];
}
const square = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
/** The lowest of those lines over a place. */
export function lineAt(x, z) {
  let lowest = Infinity;
  for (const line of linesNear(x, z)) {
    const t = (x - line.x) * line.ox + (z - line.z) * line.oz;
    if (t > 0 && t < line.gap && Math.abs((x - line.x) * line.oz - (z - line.z) * line.ox) < 0.4) lowest = Math.min(lowest, line.from + (line.to - line.from) * t / line.gap);
  }
  return lowest;
}

/** bedAt(x, z) -> { level, share }: the height of the land between two lanes, and how much of the hill's own shape it replaces; null where no two lanes are near. */
export function bedAt(x, z) {
  if (outsideSideRoads(x, z) > WIDEST) return null;
  let level = Infinity, widest = Infinity, ledge = false;
  for (const { from, ...edge } of edgesNear(x, z)) {
    const other = across(edge.x, edge.z, edge.ox, edge.oz);
    // Behind the other asphalt this edge has no say.
    if (!other || other.gap < from) continue;
    const own = roadSurfaceHeightAt(edge.x - edge.ox * 0.05, edge.z - edge.oz * 0.05);
    level = Math.min(level, heightOf(from, other.gap, own, other.y));
    widest = Math.min(widest, other.gap);
    ledge ||= from < ledgeOf(own, other.gap, other.y);
  }
  if (level === Infinity) return null;
  if (!ledge) level = Math.min(level, lineAt(x, z) - BELOW);
  const t = Math.max(0, Math.min(1, (WIDEST - 1 - widest) / (WIDEST - 1 - FULL)));
  return { level, share: t * t * (3 - 2 * t) };
}
