// Pavement, lines, kerbs, rails and retaining walls of the climb and the loop as plain meshes. Both roads share one outline, so the join has no loose ends.
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { CLIMB_LENGTH, climbClearance, climbFrame, climbSurfaceAt, TURNAROUND } from '../../components/game/environment/climb.ts';
import { bandAt, downAt, ISLANDS, laybyAt, LAYBYS, lowerWallAt, MEDIAN, MEDIAN_HALF, medianAt, PLAZA_REACH, plazaExtra, plazaOpen, SPLIT, splitAt, TOLL, TWO_WALLS, WALL } from '../../components/game/environment/toll.ts';
import { DRIVE_HALF, DRIVE_LENGTH, driveFrame, outsideLane, outsideYard, YARD_EDGE } from '../../components/game/environment/hotelDrive.ts';
import { RING } from '../../components/game/environment/resortLines.ts';
import { halfAt, inTunnel, RESORT_HALF, resortFrame, resortPlaces, ROAD_NAMES, roadLength, TUNNEL, TUNNELS } from '../../components/game/environment/resortRoads.ts';
import { EDGE_LINE, edgeShift, isBesideLoop, LANE_MARK, loopFrames, NARROW_LANE, nearestLoopPoint, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadSurfaceHeightAt, thirdLaneAt } from '../../components/game/environment/track.ts';
import { ISLAND } from './entrance.mjs';
import { buildTunnels } from './tunnels.mjs';
import { UNDERPASS, underpassAt } from './underpass.mjs';

const HALF = ROAD_WIDTH / 2, STEP = 1.5;
export const RAIL = RAIL_OFFSET;
/** Outer edge of the concrete behind the rail, from the centreline. Beyond it lies the verge or a retaining wall. */
export const LEDGE = HALF + 1.2;
/** Outer end of the verge strip, which dips below the ground there. */
export const VERGE = HALF + 3.2;
/** Radius of the pavement's edge where two edges meet: inside tight bends and between two roads. */
const NOSE = 1.4;
/** Height of the collision rail, and of the invisible barrier that closes the turning circle. */
const BARRIER = 1.4, END_BARRIER = 3;
/** Metres the lines lie above the pavement, and their width. */
const PAINT = 0.02, LINE = 0.15;
/** How much nearer to its middle than on the other roads everything lies along the drive to the hotel and the small roads of the resort: the edge, and the lines. */
const DRIVE_IN = HALF - DRIVE_HALF, DRIVE_LINES_IN = 0.1;
/** The small roads of the resort. Where two overlap, the pavement of the first one stays. */
const RESORT = ['ring', ...ROAD_NAMES.filter(name => name !== 'tunnel' && name !== 'arcade'), 'tunnel', 'arcade'], isResort = road => RESORT.includes(road);
/** Metres by which one is wider than usual, towards a junction. */
const widerAt = (road, d) => isResort(road) ? halfAt(road, d) - RESORT_HALF : 0;

class Mesh {
  positions = []; indices = [];
  point(x, y, z) { return this.positions.push(x, y, z) / 3 - 1; }
  /** Two triangles between neighbouring profiles; `up` keeps them facing the sky in tight bends. */
  quad(a, b, c, d, up = false) { this.triangle(a, b, c, up); this.triangle(c, b, d, up); }
  triangle(a, b, c, up) {
    if (up) {
      const p = this.positions, y = (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]) - (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]);
      if (Math.abs(y) < 1e-7) return;
      if (y < 0) [b, c] = [c, b];
    }
    this.indices.push(a, b, c);
  }
  build() {
    const { positions: p, indices } = this, normals = new Float32Array(p.length), v = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < indices.length; i += 3) {
      v.forEach((q, k) => q.fromArray(p, indices[i + k] * 3));
      const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
      for (let k = 0; k < 3; k++) for (let axis = 0; axis < 3; axis++) normals[indices[i + k] * 3 + axis] += n.getComponent(axis);
    }
    for (let i = 0; i < normals.length; i += 3) {
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
      for (let axis = 0; axis < 3; axis++) normals[i + axis] = Math.round(normals[i + axis] / length * 1024) / 1024;
    }
    return { positions: Float32Array.from(p), normals, indices: Uint32Array.from(indices) };
  }
}

const sideHeight = (d, x, z) => roadSurfaceHeightAt(x, z);
/** A road as the others are given, from a function that knows its frames. */
const sideRoad = (length, frameAt, closed = false) => {
  const count = Math.ceil(length / STEP);
  return { closed, length, height: sideHeight, frames: Array.from({ length: count + 1 }, (_, i) => { const { x, z, rx, rz } = frameAt(i * length / count); return { point: new Vector3(x, 0, z), right: new Vector3(rx, 0, rz) }; }) };
};
const start = climbFrame(0), segments = Math.ceil(CLIMB_LENGTH / STEP);
const ROADS = {
  climb: { closed: false, length: CLIMB_LENGTH, frames: Array.from({ length: segments + 1 }, (_, i) => climbFrame(i * CLIMB_LENGTH / segments)), height: climbSurfaceAt },
  loop: { closed: true, length: ROAD_LENGTH, frames: loopFrames, height: sideHeight },
  drive: sideRoad(DRIVE_LENGTH, driveFrame),
  ...Object.fromEntries(RESORT.map(name => [name, sideRoad(roadLength(name), s => resortFrame(name, s), name === 'ring')])),
};
const surface = { ...Object.fromEntries(Object.entries(ROADS).map(([name, { height }]) => [name, height])), circle: () => start.point.y, yard: sideHeight };

/** Place on the built centreline, between two frames if need be. */
function between({ frames, length }, d) {
  const at = d / length * (frames.length - 1), i = Math.min(frames.length - 2, Math.max(0, Math.floor(at))), t = at - i, a = frames[i], b = frames[i + 1];
  const x = a.right.x + (b.right.x - a.right.x) * t, z = a.right.z + (b.right.z - a.right.z) * t, l = Math.hypot(x, z);
  return { x: a.point.x + (b.point.x - a.point.x) * t, z: a.point.z + (b.point.z - a.point.z) * t, rx: x / l, rz: z / l };
}

/** Distances at which a road gets a row of vertices: every frame, and more where it turns sharply. */
for (const [name, road] of Object.entries(ROADS)) {
  const { frames, length } = road, last = frames.length - 1;
  road.stops = [0];
  for (let i = 0; i < last; i++) {
    const a = frames[i].right, b = frames[i + 1].right, parts = Math.max(1, Math.ceil(Math.acos(Math.min(1, a.dot(b))) / 0.2));
    for (let k = 1; k <= parts; k++) road.stops.push((i + k / parts) * length / last);
  }
  // Both edges change at the portal of a tunnel, so it needs a row of its own.
  for (const at of TUNNELS[name] ?? []) if (at > 0 && at < length) {
    const near = road.stops.findIndex((d, i) => i && Math.abs(d - at) <= (road.stops[i + 1] - road.stops[i - 1]) / 2);
    road.stops[near] = at;
  }
}

/** Lines beside both roads and round the turning circle, `offset` from the centrelines, all with the outside on the same hand. With `lanes` they pass the lay-bys instead of going round them, and move out where the loop has a third lane. */
function curves(offset, lanes) {
  const beside = (road, side) => {
    const { stops, closed } = ROADS[road], count = stops.length - 1;
    return { closed, count, at: step => {
      const k = closed ? (step + count) % count : step;
      const place = side > 0 ? k : count - k, i = Math.min(count - 1, Math.floor(place)), d = stops[i] + (stops[i + 1] - stops[i]) * (place - i), { x, z, rx, rz } = between(ROADS[road], d);
      const reach = offset + (road === 'climb' ? plazaExtra(d, side) - (lanes ? laybyAt(d, side) : 0) : road !== 'loop' ? (lanes ? -DRIVE_LINES_IN : -DRIVE_IN) + widerAt(road, d) : lanes ? edgeShift(d) : 0);
      return { x: x + rx * side * reach, z: z + rz * side * reach, ox: rx * side, oz: rz * side, road, d };
    } };
  };
  const circle = { closed: true, count: 72, at: k => {
    const a = k / 72 * Math.PI * 2, ox = Math.cos(a), oz = Math.sin(a), r = TURNAROUND - HALF + offset;
    return { x: start.point.x + ox * r, z: start.point.z + oz * r, ox, oz, road: 'circle', d: 0 };
  } };
  // The yard at the hotel, whose edge is a line of its own.
  const yard = { closed: true, count: YARD_EDGE.length, at: k => {
    const count = YARD_EDGE.length, i = Math.floor(k), t = k - i, a = YARD_EDGE[(i + count) % count], b = YARD_EDGE[(i + 1 + count) % count], mix = key => a[key] + (b[key] - a[key]) * t, long = Math.hypot(mix('ox'), mix('oz')), ox = mix('ox') / long, oz = mix('oz') / long, past = offset - HALF;
    return { x: mix('x') + ox * past, z: mix('z') + oz * past, ox, oz, road: 'yard', d: DRIVE_LENGTH + ((k % count) + count) % count };
  } };
  return [...Object.keys(ROADS).flatMap(road => [beside(road, 1), beside(road, -1)]), circle, yard];
}

/** Whether a place at `offset` from its own centreline is that far from every road. */
function isOutside({ x, z, road, d }, offset, lanes) {
  const own = offset - 0.08, beside = own - HALF + (lanes ? DRIVE_IN - DRIVE_LINES_IN : 0);
  const least = own + (lanes && road !== 'climb' && road !== 'circle' ? edgeShift(road === 'loop' ? d : nearestLoopPoint(x, z).distance) : 0);
  if (road !== 'circle' && Math.hypot(x - start.point.x, z - start.point.z) < TURNAROUND - HALF + least) return false;
  if (road !== 'yard' && outsideYard(x, z) < own - HALF) return false;
  // No road bends so sharply that it folds over itself, so none is asked about its own edge.
  if (road !== 'drive' && outsideLane(x, z) < beside) return false;
  if (resortPlaces(x, z).some(({ name, s, away }) => name !== road && away - halfAt(name, s) < beside)) return false;
  if (road !== 'climb' && climbClearance(x, z) < least) return false;
  return road === 'climb' && d < CLIMB_LENGTH - 200 || isBesideLoop({ x, z }, least);
}

/**
 * The closed lines `offset` metres outside the centrelines of everything paved. Where two lines meet, a curve of radius `nose` joins them.
 * outline() -> { places: { x, z, ox, oz, y, road, d }[], noses: { x, z, bx, bz, reach, places }[] }[]; ox, oz points away from the road.
 */
export function outline(offset = HALF, nose = NOSE, lanes = false) {
  const far = offset + nose, runs = [], lines = [];
  for (const { closed, count, at } of curves(far, lanes)) {
    const open = Array.from({ length: count * 2 + 1 }, (_, i) => isOutside(at(i / 2), far, lanes));
    const cut = (inside, outside) => {
      for (let i = 0; i < 16; i++) { const middle = (inside + outside) / 2; if (isOutside(at(middle), far, lanes)) outside = middle; else inside = middle; }
      return at(outside);
    };
    if (open.every(Boolean)) { lines.push({ places: Array.from({ length: count }, (_, i) => at(i)), noses: [] }); continue; }
    const first = closed ? open.indexOf(false) : 0;
    let run = null;
    for (let i = 0; i <= count * 2; i++) {
      const k = closed ? (first + i) % (count * 2) : i, before = closed ? (k + count * 2 - 1) % (count * 2) : k - 1;
      if (open[k] && !run) runs.push(run = i ? [cut(k ? k / 2 - 0.5 : -0.5, k / 2)] : []);
      if (!open[k] && run) { run.push(cut(before / 2 + 0.5, before / 2)); run = null; }
      if (open[k] && k % 2 === 0) run.push(at(k / 2));
    }
  }
  // Every line that runs into another road goes on along the line that comes out there.
  const left = new Set(runs);
  while (left.size) {
    const line = { places: [], noses: [] }, from = left.values().next().value;
    for (let run = from; ;) {
      left.delete(run);
      line.places.push(...run);
      const end = run.at(-1);
      let next = null, away = 0.6;
      for (const other of [from, ...left]) { const gap = Math.hypot(other[0].x - end.x, other[0].z - end.z); if (gap < away) { away = gap; next = other; } }
      if (!next) throw new Error(`Edge ends at ${end.road} ${end.d.toFixed(1)} m`);
      line.noses.push(bend(end, next[0]));
      line.places.push(...line.noses.at(-1).places);
      if (next === from) break;
      run = next;
    }
    lines.push(line);
  }
  for (const { places } of lines) for (const p of places) {
    p.x -= p.ox * nose; p.z -= p.oz * nose;
    p.y = p.mix ? surface[p.road](p.d, p.x, p.z) * (1 - p.mix.t) + surface[p.mix.road](p.mix.d, p.x, p.z) * p.mix.t : surface[p.road](p.d, p.x, p.z);
  }
  return lines;

  /** The places of the curve around the point where line a meets line b. */
  function bend(a, b) {
    const turn = Math.atan2(a.ox * b.oz - a.oz * b.ox, a.ox * b.ox + a.oz * b.oz), steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.2)), half = Math.atan2(a.oz, a.ox) + turn / 2;
    const places = Array.from({ length: steps - 1 }, (_, i) => {
      const t = (i + 1) / steps, angle = Math.atan2(a.oz, a.ox) + turn * t;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ox: Math.cos(angle), oz: Math.sin(angle), road: a.road, d: a.d, mix: { t, road: b.road, d: b.d } };
    });
    // From here the pavement between the curve and the two straight edges can be seen whole.
    const reach = Math.min(far, nose / Math.max(0.1, Math.cos(turn / 2)) + 0.5);
    return { x: a.x - Math.cos(half) * reach, z: a.z - Math.sin(half) * reach, road: a.road, d: a.d, places: [a, ...places, b].slice(1, -1), ends: [a, b] };
  }
}

let edges;
/** The edge of the pavement of both roads. */
const pavedEdge = () => edges ??= outline();

/** Round the yard at the hotel and the island of the roundabout a hedge hides the barrier, so nothing of it is drawn. */
const isHedge = place => isYardHedge(place) || isLawn(place);
/** Before the lawn at Genting Sempah stands the hedge of scenery/entrance.mjs. */
const isLawn = ({ road, d, x, z, ox, oz }) => road === 'climb' && d > 59 && d < 101 && ox * climbFrame(d).right.x + oz * climbFrame(d).right.z > 0;
const isYardHedge = ({ road, x, z, ox, oz }) => road === 'yard' || road === 'ring' && ox * (RING.x - x) + oz * (RING.z - z) > 0;
/** Whether a place on the edge of the pavement has a wall of a tunnel beside it. */
const isWalled = ({ road, d, mix }) => inTunnel(road, d) && (!mix || inTunnel(mix.road, mix.d));
/** The edge of the asphalt where a hedge stands, as runs of neighbouring places. */
export const hedgeRuns = () => pavedEdge().flatMap(({ places }) => {
  const first = places.findIndex(place => !isYardHedge(place)), runs = [];
  if (first < 0) return [[...places, places[0]]];
  for (let i = 0, run = null; i < places.length; i++) {
    const place = places[(first + i) % places.length];
    if (!isYardHedge(place)) run = null; else if (run) run.push(place); else runs.push(run = [place]);
  }
  return runs.filter(run => run.length > 1);
});

/** Places for the posts of the guard rail, `gap` metres apart along it: { p, out, tangent, side, road, d }. `side` is 1 on the side of the frame's `right`. */
export function railPosts(gap = 9) {
  const posts = [];
  for (const { places } of pavedEdge()) {
    let walked = gap / 2;
    places.forEach((place, i) => {
      const before = places.at(i - 1), rail = p => [p.x + p.ox * (RAIL - HALF), p.z + p.oz * (RAIL - HALF)], [x, z] = rail(place), [bx, bz] = rail(before), length = Math.hypot(x - bx, z - bz);
      if (length < 1e-6) return;
      for (walked += length; walked >= gap; walked -= gap) {
        if (isHedge(place) || isWalled(place) || isWalled(before)) continue;
        const t = 1 - (walked - gap) / length, out = new Vector3(before.ox + (place.ox - before.ox) * t, 0, before.oz + (place.oz - before.oz) * t).normalize();
        // Where the pavement widens for the toll or a junction, the rail runs at an angle to the road.
        if (place.road === 'climb' && (plazaExtra(place.d, 1) || plazaExtra(before.d, 1)) || [place, before].some(p => widerAt(p.road, p.d))) out.set(z - bz, 0, bx - x).multiplyScalar((z - bz) * place.ox + (bx - x) * place.oz < 0 ? -1 : 1).normalize();
        const road = ROADS[place.road], side = road && out.x * between(road, place.d).rx + out.z * between(road, place.d).rz < 0 ? -1 : 1;
        posts.push({ p: new Vector3(bx + (x - bx) * t, before.y + (place.y - before.y) * t, bz + (z - bz) * t), out, tangent: new Vector3(-out.z * side, 0, out.x * side), side, road: place.road, d: place.d });
      }
    });
  }
  return posts;
}

/** Whether ground lies between the two ways here, with a wall on either side of it, instead of one wall. Across a gap for cars that turn round it is paved. */
const hasGround = d => bandAt(d) > TWO_WALLS && WALL.gaps.every(at => Math.abs(d - at) >= WALL.gap / 2);

/** The concrete wall between the two ways, black and yellow in tight bends, and a second one beside the way down where ground lies between them. The toll has its own piece of the first. */
function buildWall(meshes) {
  const H = MEDIAN_HALF, PIECE = 3, own = [TOLL.distance + MEDIAN.from, TOLL.distance + MEDIAN.to];
  const SHAPE = [[H, -0.1], [H, 0.14], [0.14, 0.42], [0.1, 0.85], [-0.1, 0.85], [-0.14, 0.42], [-H, 0.14], [-H, -0.1]], SOLID = [[H, -0.3], [H, 1.4], [-H, 1.4], [-H, -0.3]];
  const row = (d, shape, wallAt) => { const { x, z, rx, rz } = between(ROADS.climb, d), middle = wallAt(d); return shape.map(([aside, y]) => { const o = middle + aside, px = x + rx * o, pz = z + rz * o; return [px, climbSurfaceAt(d, px, pz) + y, pz]; }); };
  const flat = (mesh, ...corners) => { const ids = corners.map(c => mesh.point(...c)); mesh.triangle(ids[0], ids[1], ids[2]); if (ids[3] !== undefined) mesh.triangle(ids[0], ids[2], ids[3]); };
  const stops = [WALL.from, ...[...WALL.gaps.flatMap(at => [at - WALL.gap / 2, at + WALL.gap / 2]), ...own].sort((a, b) => a - b), WALL.to];
  const runs = [];
  for (let i = 0; i < stops.length; i += 2) runs.push([stops[i], stops[i + 1], medianAt]);
  for (let d = WALL.from, from = null; d <= WALL.to; d += 0.5) {
    if (hasGround(d)) from ??= d;
    else if (from !== null) { runs.push([from, d - 0.5, lowerWallAt]); from = null; }
  }
  // Round the guardhouse at Genting Sempah a kerb takes their place, which scenery/entrance.mjs draws. Cars run into the same shape.
  const pieces = runs.flatMap(([from, to, wallAt]) => from < ISLAND.to ? [[from, ISLAND.to, wallAt, true], [ISLAND.to, to, wallAt]] : [[from, to, wallAt]]);
  for (const [from, to, wallAt, hidden] of pieces) {
    const count = Math.max(1, Math.round((to - from) / PIECE));
    for (let k = 0; k < count; k++) {
      const a = from + (to - from) * k / count, b = from + (to - from) * (k + 1) / count, bend = climbFrame(a - 8).tangent.dot(climbFrame(b + 8).tangent) < 0.93;
      for (const [mesh, shape] of [[bend ? k % 2 ? meshes.MedianLight : meshes.MedianDark : meshes.Median, SHAPE], [meshes.CollisionMedian, SOLID]]) {
        if (hidden && shape === SHAPE) continue;
        const near = row(a, shape, wallAt), far = row(b, shape, wallAt), n = shape.length;
        for (let c = 0; c < (shape === SOLID ? n : n - 1); c++) { const e = (c + 1) % n; flat(mesh, far[c], near[c], near[e], far[e]); }
        for (let c = 1; c + 1 < n; c++) {
          if (!k) flat(mesh, near[0], near[c + 1], near[c]);
          if (k === count - 1) flat(mesh, far[0], far[c], far[c + 1]);
        }
      }
    }
  }
}

const built = new WeakMap();
/** buildRoads(ground) -> { Pavement, Shoulder, Verge, Wall, Rail, CollisionRail, KerbLight, KerbYellow, KerbDark, Edge, Center, Median, MedianLight, MedianDark, CollisionMedian, CollisionGround, TunnelRoad, Tunnel, TunnelShell, TunnelRoof }, each { positions, normals, indices }, of both roads together. Shoulder and Wall are also collision; CollisionGround is the part of Verge between the two ways. */
export function buildRoads(ground) {
  if (!built.has(ground)) built.set(ground, build(ground));
  return built.get(ground);
}

function build({ heightAt, underpass }) {
  const meshes = Object.fromEntries(['Pavement', 'Shoulder', 'Verge', 'Wall', 'Rail', 'CollisionRail', 'KerbLight', 'KerbYellow', 'KerbDark', 'Edge', 'Center', 'TunnelRoad', 'Median', 'MedianLight', 'MedianDark', 'CollisionMedian', 'CollisionGround'].map(name => [name, new Mesh()])), { Pavement } = meshes;
  // Close columns under the edge lines keep them on the surface in twisted bends.
  const ACROSS = [-HALF, -EDGE_LINE - 0.1, -EDGE_LINE + 0.1, -2, 0, 2, EDGE_LINE - 0.1, EDGE_LINE + 0.1, HALF];
  // The columns at 2 m move under the dashes beside the wall. Two more, at the feet of the walls, hold the ground between the ways.
  const climbColumns = d => {
    const beside = (SPLIT - 2) * splitAt(d) * (1 - plazaOpen(d)), top = medianAt(d) - MEDIAN_HALF, foot = Math.min(top, lowerWallAt(d) + MEDIAN_HALF);
    const wide = ACROSS.map(o => o + Math.sign(o) * (Math.abs(o) > 2 ? plazaExtra(d, o) - (Math.abs(o) < HALF ? laybyAt(d, o) : 0) : o ? beside : 0));
    return [...wide.slice(0, 3), Math.min(wide[3], downAt(d)), foot, top, ...wide.slice(4)];
  };
  // The line between two lanes moves a lane to the left where a third begins.
  const loopColumns = d => {
    const third = thirdLaneAt(d), edge = edgeShift(d), dash = 2 + (NARROW_LANE / 2 - 2) * third;
    return [-HALF, -EDGE_LINE - edge - 0.1, -EDGE_LINE - edge + 0.1, -dash, 0, dash, EDGE_LINE + edge - 0.1, EDGE_LINE + edge + 0.1, HALF];
  };
  const sideColumns = name => d => { const wider = widerAt(name, d); return [-DRIVE_HALF - wider, -EDGE_LINE - wider, -EDGE_LINE + 0.2 - wider, -2, 0, 2, EDGE_LINE - 0.2 + wider, EDGE_LINE + wider, DRIVE_HALF + wider]; };
  /** Whether the pavement of a road built earlier, or the yard, covers a place on a small road, with `more` metres round it. */
  const isTaken = (name, x, z, more) => nearestLoopPoint(x, z).away < HALF + more || outsideYard(x, z) < more
    || resortPlaces(x, z).some(place => (more > 0 ? place.name !== name : RESORT.indexOf(place.name) < RESORT.indexOf(name)) && place.away - halfAt(place.name, place.s) < more);
  const GROUND = 4;
  /** Road in a tunnel is a mesh of its own, because no daylight falls on it. */
  const underRoof = corners => { const ids = corners.map(v => meshes.TunnelRoad.point(...Pavement.positions.slice(v * 3, v * 3 + 3))); if (ids.length > 3) meshes.TunnelRoad.quad(...ids, true); else meshes.TunnelRoad.triangle(...ids, true); };
  for (const [name, { stops, length, height }] of Object.entries(ROADS)) {
    const first = Pavement.positions.length / 3, covered = [], columnsAt = { climb: climbColumns, loop: loopColumns }[name] ?? sideColumns(name), COLUMNS = columnsAt(0).length - 1;
    stops.forEach((d, i) => {
      const middle = between(ROADS[name], d), joins = name === 'climb' && d > CLIMB_LENGTH - 60 || name === 'drive' && d < 70;
      for (const o of columnsAt(d)) {
        const x = middle.x + middle.rx * o, z = middle.z + middle.rz * o;
        Pavement.point(x, height(d, x, z), z);
        covered.push(isResort(name) ? isTaken(name, x, z, -0.6) : joins && nearestLoopPoint(x, z).away < HALF - 0.6);
      }
      if (i) for (let k = 0; k < COLUMNS; k++) {
        const a = (i - 1) * (COLUMNS + 1) + k, b = a + COLUMNS + 1;
        // Before the island at Genting Sempah the ground under the chains is paved.
        if (name === 'climb' && k === GROUND && hasGround(stops[i - 1]) && hasGround(d) && stops[i - 1] >= ISLAND.from) {
          for (const mesh of [meshes.Verge, meshes.CollisionGround]) {
            const corners = [a, b, a + 1, b + 1].map(v => mesh.point(...Pavement.positions.slice((first + v) * 3, (first + v) * 3 + 3)));
            mesh.quad(...corners, true);
          }
          continue;
        }
        // The loop's own pavement carries on where all four corners lie on it.
        if ([a, a + 1, b, b + 1].every(v => covered[v])) continue;
        if (inTunnel(name, d) && inTunnel(name, stops[i - 1])) underRoof([a, b, a + 1, b + 1].map(v => first + v));
        else Pavement.quad(first + a, first + b, first + a + 1, first + b + 1, true);
      }
    });
    if (name === 'ring') continue;
    // Whole periods on both roads, so the rhythm runs on through the join and from lap to lap.
    const marks = Math.round(length / LANE_MARK.period), parts = 3;
    for (let mark = 0; mark < marks; mark++) {
      const from = mark * length / marks, row = Array.from({ length: parts + 1 }, (_, i) => ({ d: from + LANE_MARK.length * i / parts, ...between(ROADS[name], from + LANE_MARK.length * i / parts) }));
      if (name === 'drive' && row.some(({ x, z }) => nearestLoopPoint(x, z).away < HALF + 1 || outsideYard(x, z) < 1)) continue;
      if (isResort(name) && row.some(({ x, z }) => isTaken(name, x, z, 1))) continue;
      if (name === 'climb' && (from < TURNAROUND - 2 || splitAt(from) || splitAt(from + LANE_MARK.length) || row.some(({ d, x, z }) => d > CLIMB_LENGTH - 60 && nearestLoopPoint(x, z).away < 3))) continue;
      const third = row.map(({ d }) => name === 'loop' ? thirdLaneAt(d) : 0), sides = Math.min(...third) > 0.9 ? [1, -1] : [1];
      for (const side of sides) {
        const ids = row.map(({ d, x, z, rx, rz }, i) => [-LINE / 2, LINE / 2].map(half => { const o = side * NARROW_LANE / 2 * third[i] + half; return meshes.Center.point(x + rx * o, height(d, x + rx * o, z + rz * o) + PAINT, z + rz * o); }));
        for (let i = 0; i < parts; i++) meshes.Center.quad(ids[i][0], ids[i + 1][0], ids[i][1], ids[i + 1][1], true);
      }
    }
  }

  // Along the wall each way has its own lines: one on either side of it, and dashes between the two lanes. `from` and `to` count from the toll.
  const line = (mesh, from, to, offset) => {
    const steps = Math.ceil(to - from);
    let before;
    for (let i = 0; i <= steps; i++) {
      const d = TOLL.distance + from + (to - from) * i / steps, { x, z, rx, rz } = between(ROADS.climb, d);
      const now = [-LINE / 2, LINE / 2].map(o => { const px = x + rx * (offset(d) + o), pz = z + rz * (offset(d) + o); return mesh.point(px, climbSurfaceAt(d, px, pz) + PAINT, pz); });
      if (before) mesh.quad(before[0], now[0], before[1], now[1], true);
      before = now;
    }
  };
  const BESIDE = MEDIAN_HALF + 0.35, first = WALL.from - TOLL.distance, last = WALL.to - TOLL.distance;
  // Across a gap in the wall the lines stop, for cars that turn round there.
  const stops = [first - 30, ...WALL.gaps.flatMap(at => [-1, 1].map(s => at + s * WALL.gap / 2 - TOLL.distance)), last + 30];
  for (let i = 0; i < stops.length; i += 2) for (const side of [1, -1]) {
    const pieces = side > 0 && stops[i] < 0 && stops[i + 1] > 0 ? [[stops[i], ISLANDS.from - 2], [ISLANDS.to + 1, stops[i + 1]]] : [[stops[i], stops[i + 1]]];
    for (const [from, to] of pieces) line(meshes.Edge, from, to, d => (side > 0 ? medianAt(d) : lowerWallAt(d)) + side * (BESIDE + (side < 0 ? 0.7 * plazaOpen(d) : 0)) * Math.min(1, splitAt(d) * 1.4));
  }
  for (let mark = 0; mark * LANE_MARK.period < CLIMB_LENGTH; mark++) {
    const d = mark * LANE_MARK.period, at = d - TOLL.distance, end = d + LANE_MARK.length;
    if (Math.min(splitAt(d), splitAt(end)) < 0.9) continue;
    if (end < PLAZA_REACH.from || d > PLAZA_REACH.to) line(meshes.Center, at, at + LANE_MARK.length, () => SPLIT);
  }
  // The way down is longer or shorter than the climb's centreline in bends, so its marks count along its own middle.
  const downMiddle = d => { const { x, z, rx, rz } = between(ROADS.climb, d), o = downAt(d); return [x + rx * o, z + rz * o]; };
  let walked = 0, before = downMiddle(0), begun = null;
  for (let d = 0.25; d < CLIMB_LENGTH; d += 0.25) {
    const here = downMiddle(d), was = walked % LANE_MARK.period;
    walked += Math.hypot(here[0] - before[0], here[1] - before[1]);
    before = here;
    if (walked % LANE_MARK.period < was) begun = d;
    if (begun === null || walked % LANE_MARK.period < LANE_MARK.length) continue;
    if (Math.min(splitAt(begun), splitAt(d)) >= 0.9) line(meshes.Center, begun - TOLL.distance, d - TOLL.distance, downAt);
    begun = null;
  }
  buildWall(meshes);

  // The turning circle at the lower end.
  const middle = Pavement.point(start.point.x, start.point.y, start.point.z), sides = 48;
  const ring = Array.from({ length: sides }, (_, i) => Pavement.point(start.point.x + Math.cos(i / sides * Math.PI * 2) * TURNAROUND, start.point.y, start.point.z + Math.sin(i / sides * Math.PI * 2) * TURNAROUND));
  ring.forEach((p, i) => Pavement.triangle(middle, p, ring[(i + 1) % sides], true));

  // The yard is one plane, so its outline is enough.
  const yard = YARD_EDGE.map(({ x, z }) => Pavement.point(x, surface.yard(0, x, z), z));
  for (const [a, b, c] of ShapeUtils.triangulateShape(YARD_EDGE.map(({ x, z }) => new Vector2(x, z)), [])) Pavement.triangle(yard[a], yard[b], yard[c], true);

  /** Lays a profile of [offset, height] points along a closed line of places. */
  const strip = (mesh, places, profile, use = () => true, up = false) => {
    const rows = places.map(place => profile(place).map(([offset, height]) => mesh.point(place.x + place.ox * offset, height, place.z + place.oz * offset)));
    rows.forEach((now, i) => {
      const before = rows.at(i - 1);
      if (use(i)) for (let k = 0; k + 1 < now.length; k++) mesh.quad(before[k], now[k], before[k + 1], now[k + 1], up);
    });
  };
  for (const { places, noses } of pavedEdge()) {
    for (const nose of noses) {
      const corner = Pavement.point(nose.x, surface[nose.road](nose.d, nose.x, nose.z), nose.z), around = [nose.ends[0], ...nose.places, nose.ends[1]].map(p => Pavement.point(p.x, p.y, p.z));
      for (let i = 1; i < around.length; i++) if (isWalled(nose)) underRoof([corner, around[i - 1], around[i]]); else Pavement.triangle(corner, around[i - 1], around[i], true);
    }
    let block = 0, painted = 0;
    places.forEach((place, i) => {
      const { x, z, ox, oz, y, road, d, mix } = place, before = places.at(i - 1), o = LEDGE - HALF;
      place.ledge = y - 0.05;
      place.ground = Math.min(heightAt(x + ox * o, z + oz * o), heightAt(x + ox * (o + 1.5), z + oz * (o + 1.5)));
      place.drop = place.ledge - place.ground;
      // Above the side road's tunnel the wall ends at the roof; the portal takes over beside the opening.
      const under = underpass && road === 'climb' ? underpassAt(x, z) : null;
      if (under?.away < UNDERPASS.wall + 3) { place.ground = underpass.floorAt(under.s) + UNDERPASS.clear + 0.9; place.drop = 2; }
      place.walled = isWalled(place);
      place.barrier = place.walled ? TUNNEL.clear : road === 'circle' || mix?.road === 'circle' ? END_BARRIER : BARRIER;
      // Blocks as long as a piece of the centreline, or of the curve at a nose.
      const along = Math.abs(d - before.d);
      painted += road !== 'circle' && road === before.road && !mix && !before.mix && along < 2 * STEP ? along : Math.hypot(x - before.x, z - before.z);
      place.block = block;
      if (painted > STEP - 0.05) { block = 1 - block; painted = 0; }
    });
    const high = i => Math.max(places[i].drop, places.at(i - 1).drop) > 1.3, walled = i => places[i].walled && places.at(i - 1).walled;
    const ledge = LEDGE - HALF, rail = RAIL - HALF;
    // It starts under the pavement, whose edge is a chord of the real curve.
    strip(meshes.Shoulder, places, p => [[-0.3, p.y - 0.15], [0, p.y - 0.01], [ledge, p.ledge]], i => !walled(i), true);
    strip(meshes.Wall, places, p => [[ledge, p.ledge], [ledge + 0.05, p.ground - 0.6]], i => high(i) && !walled(i));
    const verge = p => [[ledge, p.ledge], [ledge + 1, p.ledge - 0.15], [VERGE - HALF, Math.min(p.ledge - 0.45, heightAt(p.x + p.ox * (VERGE - HALF), p.z + p.oz * (VERGE - HALF)) - 0.1)]];
    strip(meshes.Verge, places, verge, i => !high(i) && !walled(i), true);
    // Where a wall takes over, a face closes the space under the end of the verge.
    places.forEach((p, i) => {
      const next = (i + 1) % places.length;
      if (high(i) === high(next) || p.walled) return;
      const [foot, ...top] = [[ledge + 0.05, p.ground - 0.6], ...verge(p)].map(([o, y]) => meshes.Wall.point(p.x + p.ox * o, y, p.z + p.oz * o));
      const other = high(next) ? places[next] : places.at(i - 1), left = p.oz * (other.x - p.x) - p.ox * (other.z - p.z) > 0;
      for (let k = 1; k < top.length; k++) meshes.Wall.triangle(foot, ...left ? [top[k - 1], top[k]] : [top[k], top[k - 1]]);
    });
    // Yellow and black from the toll up to the resort, white and black elsewhere.
    const kerbAt = place => place.block ? 'KerbDark' : place.road === 'climb' && place.d > TOLL.distance || place.road === 'drive' || place.road === 'yard' || isResort(place.road) ? 'KerbYellow' : 'KerbLight';
    for (const name of ['KerbLight', 'KerbYellow', 'KerbDark']) strip(meshes[name], places, p => [[0, p.y], [0, p.y + 0.1], [0.35, p.y + 0.1], [0.35, p.y - 0.02]], i => kerbAt(places[i]) === name && !walled(i));
    strip(meshes.CollisionRail, places, p => [[rail, p.y - 0.1], [rail, p.y + p.barrier]]);
    strip(meshes.Rail, places, p => [0, 0.05, 0, 0.05, 0].map((o, k) => [rail + o, p.y + 0.4 + k * 0.1]), i => !isHedge(places[i]) && !walled(i));
  }
  // Broken lines where a small road gives way, across the lane that comes to the junction.
  for (const name of ROAD_NAMES) for (const end of [0, 1]) {
    const { length } = ROADS[name], from = s => end ? length - s : s, side = end ? 1 : -1;
    let s = 1;
    while (s < 40 && isTaken(name, ...(({ x, z }) => [x, z])(between(ROADS[name], from(s))), 0.7)) s += 0.25;
    if (name === 'tunnel' && !end) continue;
    for (let o = 0.4; o < halfAt(name, from(s)) - 1; o += 1) {
      const ids = [[0, 0], [0.35, 0], [0, 0.6], [0.35, 0.6]].map(([ahead, aside]) => { const { x, z, rx, rz } = between(ROADS[name], from(s + ahead)), at = side * (o + aside), px = x + rx * at, pz = z + rz * at; return meshes.Edge.point(px, roadSurfaceHeightAt(px, pz) + PAINT, pz); });
      meshes.Edge.quad(...ids, true);
    }
  }
  // Past a lay-by the edge line is broken: cars may cross it.
  const beside = ({ road, d, ox, oz }) => { if (road !== 'climb') return 0; const { rx, rz } = between(ROADS.climb, d); return laybyAt(d, ox * rx + oz * rz); };
  for (const { places } of outline(EDGE_LINE, 0.6, true)) strip(meshes.Edge, places, p => [-LINE / 2, LINE / 2].map(o => [o, p.y + PAINT]), i => beside(places[i]) < 1 || Math.floor(places[i].d / 6) % 2 === 0, true);
  // Lines between the bays of the car park, from its outer edge inwards.
  const BAY = 2.6, LONG = 5;
  for (const { side, from, to, depth, ends } of LAYBYS.filter(({ bays }) => bays)) for (let d = from + ends + 1; d < to - ends; d += BAY) {
    const corner = (along, o) => { const { x, z, rx, rz } = between(ROADS.climb, along), across = side * (HALF + plazaExtra(d, side) - o), px = x + rx * across, pz = z + rz * across; return meshes.Edge.point(px, climbSurfaceAt(along, px, pz) + PAINT, pz); };
    if (laybyAt(d, side) > depth - 0.1) meshes.Edge.quad(...[[-1, LONG], [1, LONG], [-1, 0.5], [1, 0.5]].map(([s, o]) => corner(d + s * LINE / 2, o)), true);
  }
  const plain = Object.fromEntries(Object.entries(meshes).map(([name, mesh]) => [name, mesh.build()]));
  const { Tunnel, TunnelShell, TunnelRoof, open: [Edge, Center] } = buildTunnels(pavedEdge(), plain.TunnelRoad, [plain.Edge, plain.Center]);
  return { ...plain, Edge, Center, Tunnel, TunnelShell, TunnelRoof };
}
// roadside.mjs still asks for the verges by this name.
