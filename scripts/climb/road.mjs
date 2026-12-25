// Pavement, lines, kerbs, rails and retaining walls of the climb and the loop as plain meshes. Both roads share one outline, so the join has no loose ends.
import { Vector3 } from 'three';
import { CLIMB_LENGTH, climbClearance, climbFrame, climbSurfaceAt, TURNAROUND } from '../../components/game/environment/climb.ts';
import { EDGE_LINE, isRoadsidePosition, LANE_MARK, loopFrames, nearestLoopPoint, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';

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

const start = climbFrame(0), segments = Math.ceil(CLIMB_LENGTH / STEP);
const ROADS = {
  climb: { closed: false, length: CLIMB_LENGTH, frames: Array.from({ length: segments + 1 }, (_, i) => climbFrame(i * CLIMB_LENGTH / segments)), height: climbSurfaceAt },
  loop: { closed: true, length: ROAD_LENGTH, frames: loopFrames, height: (d, x, z) => roadSurfaceHeightAt(x, z) },
};
const surface = { climb: ROADS.climb.height, loop: ROADS.loop.height, circle: () => start.point.y };

/** Place on the built centreline, between two frames if need be. */
function between({ frames, length }, d) {
  const at = d / length * (frames.length - 1), i = Math.min(frames.length - 2, Math.max(0, Math.floor(at))), t = at - i, a = frames[i], b = frames[i + 1];
  const x = a.right.x + (b.right.x - a.right.x) * t, z = a.right.z + (b.right.z - a.right.z) * t, l = Math.hypot(x, z);
  return { x: a.point.x + (b.point.x - a.point.x) * t, z: a.point.z + (b.point.z - a.point.z) * t, rx: x / l, rz: z / l };
}

/** Distances at which a road gets a row of vertices: every frame, and more where it turns sharply. */
for (const road of Object.values(ROADS)) {
  const { frames, length } = road, last = frames.length - 1;
  road.stops = [0];
  for (let i = 0; i < last; i++) {
    const a = frames[i].right, b = frames[i + 1].right, parts = Math.max(1, Math.ceil(Math.acos(Math.min(1, a.dot(b))) / 0.2));
    for (let k = 1; k <= parts; k++) road.stops.push((i + k / parts) * length / last);
  }
}

/** Lines beside both roads and round the turning circle, `offset` from the centrelines, all with the outside on the same hand. */
function curves(offset) {
  const beside = (road, side) => {
    const { stops, closed } = ROADS[road], count = stops.length - 1;
    return { closed, count, at: step => {
      const k = closed ? (step + count) % count : step;
      const place = side > 0 ? k : count - k, i = Math.min(count - 1, Math.floor(place)), d = stops[i] + (stops[i + 1] - stops[i]) * (place - i), { x, z, rx, rz } = between(ROADS[road], d);
      return { x: x + rx * side * offset, z: z + rz * side * offset, ox: rx * side, oz: rz * side, road, d };
    } };
  };
  const radius = TURNAROUND - HALF + offset, around = 72;
  return [beside('climb', 1), beside('climb', -1), beside('loop', 1), beside('loop', -1), { closed: true, count: around, at: k => {
    const a = k / around * Math.PI * 2, ox = Math.cos(a), oz = Math.sin(a);
    return { x: start.point.x + ox * radius, z: start.point.z + oz * radius, ox, oz, road: 'circle', d: 0 };
  } }];
}

/** Whether a place at `offset` from its own centreline is that far from every road. */
function isOutside({ x, z, road, d }, offset) {
  const least = offset - 0.08;
  if (road !== 'circle' && Math.hypot(x - start.point.x, z - start.point.z) < TURNAROUND - HALF + least) return false;
  // The climb bends too gently to fold over itself.
  if (road !== 'climb' && climbClearance(x, z) < least) return false;
  return road === 'climb' && d < CLIMB_LENGTH - 200 || isRoadsidePosition({ x, z }, least);
}

/**
 * The closed lines `offset` metres outside the centrelines of everything paved. Where two lines meet, a curve of radius `nose` joins them.
 * outline() -> { places: { x, z, ox, oz, y, road, d }[], noses: { x, z, bx, bz, reach, places }[] }[]; ox, oz points away from the road.
 */
export function outline(offset = HALF, nose = NOSE) {
  const far = offset + nose, runs = [], lines = [];
  for (const { closed, count, at } of curves(far)) {
    const open = Array.from({ length: count * 2 + 1 }, (_, i) => isOutside(at(i / 2), far));
    const cut = (inside, outside) => {
      for (let i = 0; i < 16; i++) { const middle = (inside + outside) / 2; if (isOutside(at(middle), far)) outside = middle; else inside = middle; }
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

/** Places for the posts of the guard rail, `gap` metres apart along it: { p, out, tangent, side, road, d }. `side` is 1 on the side of the frame's `right`. */
export function railPosts(gap = 9) {
  const posts = [];
  for (const { places } of pavedEdge()) {
    let walked = gap / 2;
    places.forEach((place, i) => {
      const before = places.at(i - 1), rail = p => [p.x + p.ox * (RAIL - HALF), p.z + p.oz * (RAIL - HALF)], [x, z] = rail(place), [bx, bz] = rail(before), length = Math.hypot(x - bx, z - bz);
      if (length < 1e-6) return;
      for (walked += length; walked >= gap; walked -= gap) {
        const t = 1 - (walked - gap) / length, out = new Vector3(before.ox + (place.ox - before.ox) * t, 0, before.oz + (place.oz - before.oz) * t).normalize();
        const road = ROADS[place.road], side = road && out.x * between(road, place.d).rx + out.z * between(road, place.d).rz < 0 ? -1 : 1;
        posts.push({ p: new Vector3(bx + (x - bx) * t, before.y + (place.y - before.y) * t, bz + (z - bz) * t), out, tangent: new Vector3(-out.z * side, 0, out.x * side), side, road: place.road, d: place.d });
      }
    });
  }
  return posts;
}

const built = new WeakMap();
/** buildRoads(ground) -> { Pavement, Shoulder, Verge, Wall, Rail, CollisionRail, KerbLight, KerbDark, Edge, Center }, each { positions, normals, indices }, of both roads together. Shoulder and Wall are also collision. */
export function buildRoads(ground) {
  if (!built.has(ground)) built.set(ground, build(ground));
  return built.get(ground);
}

function build({ heightAt }) {
  const meshes = Object.fromEntries(['Pavement', 'Shoulder', 'Verge', 'Wall', 'Rail', 'CollisionRail', 'KerbLight', 'KerbDark', 'Edge', 'Center'].map(name => [name, new Mesh()])), { Pavement } = meshes;
  // Close columns under the edge lines keep them on the surface in twisted bends.
  const ACROSS = [-HALF, -EDGE_LINE - 0.1, -EDGE_LINE + 0.1, -2, 0, 2, EDGE_LINE - 0.1, EDGE_LINE + 0.1, HALF], COLUMNS = ACROSS.length - 1;
  for (const [name, { stops, length, height }] of Object.entries(ROADS)) {
    const first = Pavement.positions.length / 3, covered = [];
    stops.forEach((d, i) => {
      const middle = between(ROADS[name], d), joins = name === 'climb' && d > CLIMB_LENGTH - 60;
      for (let k = 0; k <= COLUMNS; k++) {
        const x = middle.x + middle.rx * ACROSS[k], z = middle.z + middle.rz * ACROSS[k];
        Pavement.point(x, height(d, x, z), z);
        covered.push(joins && nearestLoopPoint(x, z).away < HALF - 0.6);
      }
      if (i) for (let k = 0; k < COLUMNS; k++) {
        const a = (i - 1) * (COLUMNS + 1) + k, b = a + COLUMNS + 1;
        // The loop's own pavement carries on where all four corners lie on it.
        if (![a, a + 1, b, b + 1].every(v => covered[v])) Pavement.quad(first + a, first + b, first + a + 1, first + b + 1, true);
      }
    });
    // Whole periods on both roads, so the rhythm runs on through the join and from lap to lap.
    const marks = Math.round(length / LANE_MARK.period), parts = 3;
    for (let mark = 0; mark < marks; mark++) {
      const from = mark * length / marks, row = Array.from({ length: parts + 1 }, (_, i) => ({ d: from + LANE_MARK.length * i / parts, ...between(ROADS[name], from + LANE_MARK.length * i / parts) }));
      if (name === 'climb' && (from < TURNAROUND - 2 || row.some(({ d, x, z }) => d > CLIMB_LENGTH - 60 && nearestLoopPoint(x, z).away < 3))) continue;
      const ids = row.map(({ d, x, z, rx, rz }) => [-LINE / 2, LINE / 2].map(o => meshes.Center.point(x + rx * o, height(d, x + rx * o, z + rz * o) + PAINT, z + rz * o)));
      for (let i = 0; i < parts; i++) meshes.Center.quad(ids[i][0], ids[i + 1][0], ids[i][1], ids[i + 1][1], true);
    }
  }

  // The turning circle at the lower end.
  const middle = Pavement.point(start.point.x, start.point.y, start.point.z), sides = 48;
  const ring = Array.from({ length: sides }, (_, i) => Pavement.point(start.point.x + Math.cos(i / sides * Math.PI * 2) * TURNAROUND, start.point.y, start.point.z + Math.sin(i / sides * Math.PI * 2) * TURNAROUND));
  ring.forEach((p, i) => Pavement.triangle(middle, p, ring[(i + 1) % sides], true));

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
      for (let i = 1; i < around.length; i++) Pavement.triangle(corner, around[i - 1], around[i], true);
    }
    let block = 0, painted = 0;
    places.forEach((place, i) => {
      const { x, z, ox, oz, y, road, d, mix } = place, before = places.at(i - 1), o = LEDGE - HALF;
      place.ledge = y - 0.05;
      place.ground = Math.min(heightAt(x + ox * o, z + oz * o), heightAt(x + ox * (o + 1.5), z + oz * (o + 1.5)));
      place.drop = place.ledge - place.ground;
      place.barrier = road === 'circle' || mix?.road === 'circle' ? END_BARRIER : BARRIER;
      // Blocks as long as a piece of the centreline, or of the curve at a nose.
      const along = Math.abs(d - before.d);
      painted += road !== 'circle' && road === before.road && !mix && !before.mix && along < 2 * STEP ? along : Math.hypot(x - before.x, z - before.z);
      place.block = block;
      if (painted > STEP - 0.05) { block = 1 - block; painted = 0; }
    });
    const high = i => Math.max(places[i].drop, places.at(i - 1).drop) > 1.3;
    const ledge = LEDGE - HALF, rail = RAIL - HALF;
    // It starts under the pavement, whose edge is a chord of the real curve.
    strip(meshes.Shoulder, places, p => [[-0.3, p.y - 0.15], [0, p.y - 0.01], [ledge, p.ledge]], undefined, true);
    strip(meshes.Wall, places, p => [[ledge, p.ledge], [ledge + 0.05, p.ground - 0.6]], high);
    const verge = p => [[ledge, p.ledge], [ledge + 1, p.ledge - 0.15], [VERGE - HALF, Math.min(p.ledge - 0.45, heightAt(p.x + p.ox * (VERGE - HALF), p.z + p.oz * (VERGE - HALF)) - 0.1)]];
    strip(meshes.Verge, places, verge, i => !high(i), true);
    // Where a wall takes over, a face closes the space under the end of the verge.
    places.forEach((p, i) => {
      const next = (i + 1) % places.length;
      if (high(i) === high(next)) return;
      const [foot, ...top] = [[ledge + 0.05, p.ground - 0.6], ...verge(p)].map(([o, y]) => meshes.Wall.point(p.x + p.ox * o, y, p.z + p.oz * o));
      const other = high(next) ? places[next] : places.at(i - 1), left = p.oz * (other.x - p.x) - p.ox * (other.z - p.z) > 0;
      for (let k = 1; k < top.length; k++) meshes.Wall.triangle(foot, ...left ? [top[k - 1], top[k]] : [top[k], top[k - 1]]);
    });
    ['KerbLight', 'KerbDark'].forEach((name, k) => strip(meshes[name], places, p => [[0, p.y], [0, p.y + 0.1], [0.35, p.y + 0.1], [0.35, p.y - 0.02]], i => places[i].block === k));
    strip(meshes.CollisionRail, places, p => [[rail, p.y - 0.1], [rail, p.y + p.barrier]]);
    strip(meshes.Rail, places, p => [0, 0.05, 0, 0.05, 0].map((o, k) => [rail + o, p.y + 0.4 + k * 0.1]));
  }
  for (const { places } of outline(EDGE_LINE, 0.6)) strip(meshes.Edge, places, p => [-LINE / 2, LINE / 2].map(o => [o, p.y + PAINT]), undefined, true);
  return Object.fromEntries(Object.entries(meshes).map(([name, mesh]) => [name, mesh.build()]));
}
// roadside.mjs still asks for the verges by this name.
