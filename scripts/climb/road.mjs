// Pavement, lines, kerbs, rails and retaining walls of the climb and the loop as plain meshes. Both roads share one outline, so the join has no loose ends.
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { CLIMB_LENGTH, climbClearance, climbFrame, climbSurfaceAt, TURNAROUND } from '../../components/game/environment/climb.ts';
import { bandAt, downAt, ISLANDS, laybyAt, LAYBYS, lowerWallAt, MEDIAN, MEDIAN_HALF, medianAt, PLAZA_REACH, plazaExtra, plazaOpen, SPLIT, splitAt, TOLL, TWO_WALLS, WALL } from '../../components/game/environment/toll.ts';
import { outsideYard, YARD_EDGE } from '../../components/game/environment/hotelDrive.ts';
import { RING } from '../../components/game/environment/resortLines.ts';
import { halfAt, halfOf, HILL_ROADS, inTunnel, outsideOf, resortFrame, resortPlaces, ROAD_NAMES, roadLength, SQUARE_ENDS, tunnelClear, TUNNELS } from '../../components/game/environment/resortRoads.ts';
import { alongRoof, PARKING_RAMP, ROOF_ENTRANCES, ROOF_FOLDS, ROOF_OPENING, ROOF_OUTLINE, roofLevel } from '../../components/game/environment/roofDeck.ts';
import { STRIP } from '../../components/game/environment/roofStrip.ts';
import { DIVIDERS, drawnDivider, drawnEdge, drawnKerb, HELD, INNER, paintedAt } from '../../components/game/environment/roadsideTable.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { PARTING_LINE } from '../../components/game/environment/papanSuhu.ts';
import { EDGE_LINE, edgeShift, isBesideLoop, LANE_MARK, loopClearance, loopFrames, NARROW_LANE, nearestLoopPoint, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadSurfaceHeightAt, thirdLaneAt } from '../../components/game/environment/track.ts';
import { across, bedAt, isHill, ledgeOf } from './beds.mjs';
import { ISLAND } from './entrance.mjs';
import { buildTunnels, cut } from './tunnels.mjs';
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
/** On the hill a fast car that slides over a kerb is thrown up, and must not land on the lane below. */
const HILL_BARRIER = 2.5;
/** Metres from the hill over which the verge keeps its close rows. */
const FINE_REACH = 60;
/** Metres the lines lie above the pavement, and their width. */
const PAINT = 0.02, LINE = 0.15, YELLOW_LINE = 0.16;
/** Old yellow paint on the roads: pale and worn, not the strong yellow of the kerbs. */
export const YELLOW_PAINT = [0.74, 0.54, 0.23];
/** The small roads of the resort. Where two overlap, the pavement of the first one stays. */
const RESORT = ['ring', ...ROAD_NAMES.filter(name => name !== 'tunnel' && name !== 'arcade'), 'tunnel', 'arcade'], isResort = road => RESORT.includes(road);
/** Metres by which one is wider than usual, towards a junction. */
const widerAt = (road, d, side) => isResort(road) ? halfAt(road, d, side) - halfOf(road) : 0;
/** Whether two lanes share it, with a line between them. */
const isWide = road => halfOf(road) > 4;
/** Roads with a yellow line close beside each kerb, and ways to a barrier that have no line there. */
const isYellow = road => isHill(road) || road === 'passage', isBare = road => road === 'roofWest' || road === 'roofEast';
/** Metres from the edge of its asphalt to the line beside it. */
const lineIn = road => isYellow(road) ? 0.3 : isWide(road) ? 1.3 : 0.5;
/** Metres outside the asphalt of a small road or the yard for an `offset` that counts from the middle of the loop. */
const pastOf = (road, offset, lanes) => lanes ? offset - EDGE_LINE - lineIn(road) : offset - HALF;
/** Ends of roads that no other road covers. The hill's are round, for the lanes that begin there; the others have a kerb across. */
const CAPS = [['hill', 0], ['hill', 1], ...Object.entries(SQUARE_ENDS)], CAP_CORNER = 0.2;
/** Double yellow bars across the way down, as in the picture from the air: the middle of each. The sixth lies only over the half beside the car park. `gap` parts the two stripes of one. */
const BARS = { road: 'down', at: [16, 21.5, 27, 32.5, 38, 43.5, 126, 131.2, 136.5, 141.8, 147, 152.3], half: 5, wide: 0.2, gap: 0.12 };
/** Two more across the way in from the main road, just before the mouth of the hill. */
const MOUTH_BARS = { road: 'rampIn', at: [49, 53] };
/** Solid lines in the middle of the two roads of the hill with two ways, in metres along them, and whether they are double. */
/** Metres from the middle of the way out to where it parts from the way in, by the metres along it. */
const partingAt = s => -2.8 * Math.min(1, s / 11.5);
const SOLID = [{ road: 'rampOut', from: 0.5, to: 12, double: true, aside: partingAt }, { road: 'hill', from: 0, to: 28, double: true }, { road: 'hill', from: 46, to: 105 }, { road: 'service', from: 26, to: 38.6 }];
/** On the service lane: where cars stop before the sheet of asphalt, and the arrows on either lane. `way` is the one of the traffic; `turns` adds a head to the right. */
const STOP = { road: 'service', at: 39 }, ARROWS = [{ road: 'service', s: 34, side: 1, way: 1, turns: true }, { road: 'service', s: 32, side: -1, way: -1 }, { road: 'rampIn', s: 87, side: 0, way: 1 }, { road: 'rampOut', s: 43, side: 0, way: 1, bends: true }], ARROW = 4;
/** Roads of the hill that end on one with two ways. */
const GIVES_WAY = new Set(['down']);
/** Where the ramp of the landing pad meets the car park, and half its width: no kerb there. */
const RAMP = { x: 846.8, z: -1567.3, half: 3.4 };
/** The white line that goes on into the car park between the way up and the way down. */
const PARTS = 8;
/** Metres by which the two halves of a bed pass each other, so that no gap is left where the lanes part. */
const LAP = 0.5;
/** Along the hairpin the way up lies only 1.5 m away. Corners have half the radius there, or the strip between them would be paved. */
/** The tip of the palm garden between the main road and the way up from it. */
const GARDEN = { ...(({ x, z, rx, rz }) => { const out = halfAt('rampIn', 71, 1) + 1; return { x: x + rx * out, z: z + rz * out }; })(resortFrame('rampIn', 71)), high: 0.24 };
const NARROW = { ...(({ x, z }) => ({ x, z }))(resortFrame('down', 70)), reach: 30, ease: 12 };
/** Whether a place lies beside the narrow strip between the ways in and out at the main road. */
const isParting = (x, z, reach = 2.2) => PARTING_LINE.some(p => Math.hypot(p.x - x, p.z - z) < reach);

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

/** What of the deck is there: in place of the strip behind it, half a storey higher, the car park is open. RaisedStrip.tsx draws that. */
const deckParts = piece => [cut(piece, ([, , z]) => z - STRIP.front), cut(cut(piece, ([, , z]) => STRIP.front - z), ([x]) => x - STRIP.east)].filter(part => part.length >= 3);
function buildRoofDeck({ Pavement, CollisionRail, Rail }) {
  const loops = [ROOF_OUTLINE, ROOF_OPENING], points = loops.flat();
  const triangles = ShapeUtils.triangulateShape(ROOF_OUTLINE.map(p => new Vector2(...p)), [ROOF_OPENING.map(p => new Vector2(...p))]);
  for (const face of triangles) {
    const strips = ROOF_FOLDS.reduce((pieces, fold) => {
      const side = ([x, , z]) => alongRoof(x, z) - fold;
      return pieces.flatMap(piece => [cut(piece, side), cut(piece, p => -side(p))].filter(part => part.length >= 3));
    }, deckParts(face.map(i => [points[i][0], 0, points[i][1]])));
    for (const strip of strips) {
      const row = strip.map(([x, , z]) => Pavement.point(x, roofLevel(x, z), z));
      for (let i = 2; i < row.length; i++) Pavement.triangle(row[0], row[i - 1], row[i], true);
    }
  }
  const ends = ROOF_ENTRANCES.map(name => {
    const s = roadLength(name);
    return { half: side => halfAt(name, s, side), ...resortFrame(name, s) };
  });
  for (const { half, x, z, tx, tz, rx, rz } of ends) {
    const row = along => [-1, 1].map(side => {
      const across = side * half(side), px = x + tx * along + rx * across, pz = z + tz * along + rz * across;
      return Pavement.point(px, roofLevel(px, pz), pz);
    });
    Pavement.quad(...row(-0.08), ...row(0.7), true);
  }
  // The ramp from the floors below comes out here; CarParkLevels.tsx draws it.
  ends.push({ half: () => PARKING_RAMP.half, x: PARKING_RAMP.top, z: PARKING_RAMP.z, tx: 1, tz: 0, rx: 0, rz: 1 });
  for (const [ring, loop] of loops.entries()) for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
    const at = t => a.map((value, axis) => value + (b[axis] - value) * t);
    for (let k = 0; k < count; k++) {
      const [x, z] = at((k + 0.5) / count);
      // The end wall of the strip stands there.
      if (ring && x < STRIP.east + 0.01) continue;
      if (ends.some(({ half, x: ex, z: ez, tx, tz, rx, rz }) => {
        const along = (x - ex) * tx + (z - ez) * tz, across = (x - ex) * rx + (z - ez) * rz;
        return Math.abs(along) < 1.2 && Math.abs(across) < half(Math.sign(across)) + 0.45;
      })) continue;
      for (const [mesh, low, high] of ring ? [[CollisionRail, -0.1, 1.6], [Rail, 0.05, 0.95]] : [[CollisionRail, -0.1, 1.6]]) {
        const row = t => { const [px, pz] = at(t), y = roofLevel(px, pz); return [mesh.point(px, y + low, pz), mesh.point(px, y + high, pz)]; };
        mesh.quad(...row(k / count), ...row((k + 1) / count));
      }
    }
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
  ...Object.fromEntries(RESORT.map(name => [name, sideRoad(roadLength(name), s => resortFrame(name, s), name === 'ring')])),
};
const surface = { ...Object.fromEntries(Object.entries(ROADS).map(([name, { height }]) => [name, height])), circle: () => start.point.y, yard: sideHeight };

/** Place on the built centreline, between two frames if need be. */
function between({ frames, length }, d) {
  const at = d / length * (frames.length - 1), i = Math.min(frames.length - 2, Math.max(0, Math.floor(at))), t = at - i, a = frames[i], b = frames[i + 1];
  const x = a.right.x + (b.right.x - a.right.x) * t, z = a.right.z + (b.right.z - a.right.z) * t, l = Math.hypot(x, z);
  return { x: a.point.x + (b.point.x - a.point.x) * t, z: a.point.z + (b.point.z - a.point.z) * t, rx: x / l, rz: z / l };
}

/** Distances at which a road gets a row of vertices: every frame, and more where it turns sharply and on the hill, whose roads meet at different heights. */
for (const [name, road] of Object.entries(ROADS)) {
  const { frames, length } = road, last = frames.length - 1;
  road.stops = [0];
  for (let i = 0; i < last; i++) {
    const a = frames[i].right, b = frames[i + 1].right, parts = Math.max(HILL_ROADS.includes(name) ? 2 : 1, Math.ceil(Math.acos(Math.min(1, a.dot(b))) / 0.2));
    for (let k = 1; k <= parts; k++) road.stops.push((i + k / parts) * length / last);
  }
  // Both edges change at the portal of a tunnel, so it needs a row of its own.
  for (const at of TUNNELS[name] ?? []) if (at > 0 && at < length) {
    const near = road.stops.findIndex((d, i) => i && Math.abs(d - at) <= (road.stops[i + 1] - road.stops[i - 1]) / 2);
    road.stops[near] = at;
  }
}

/** How much of the radius of a corner counts at a place. */
const noseAt = (x, z) => { const t = Math.min(1, Math.max(0, (Math.hypot(x - NARROW.x, z - NARROW.z) - NARROW.reach) / NARROW.ease)); const u = Math.min(1, Math.max(0, (Math.min(...PARTING_LINE.slice(0, 23).map(p => Math.hypot(p.x - x, p.z - z))) - 3) / 6)); return Math.min(0.5 + 0.5 * t * t * (3 - 2 * t), 0.5 + 0.5 * u * u * (3 - 2 * u)); };

/** Lines beside both roads and round the turning circle, `offset` and the radius `nose` of corners from the centrelines, all with the outside on the same hand. With `lanes` they pass the lay-bys instead of going round them, and move out where the loop has a third lane. */
function curves(offset, nose, lanes) {
  /** Moves a place on the line at `offset` out by the radius there. */
  const out = place => { const radius = nose * noseAt(place.x, place.z); return { ...place, x: place.x + place.ox * radius, z: place.z + place.oz * radius, nose: radius }; };
  const beside = (road, side) => {
    const { stops, closed } = ROADS[road], count = stops.length - 1;
    return { closed, count, at: step => {
      const k = closed ? (step + count) % count : step;
      const place = side > 0 ? k : count - k, i = Math.min(count - 1, Math.floor(place)), d = stops[i] + (stops[i + 1] - stops[i]) * (place - i), { x, z, rx, rz } = between(ROADS[road], d);
      const reach = offset + (road === 'climb' ? plazaExtra(d, side) - (lanes ? laybyAt(d, side) : 0) : road !== 'loop' ? halfAt(road, d, side) + pastOf(road, offset, lanes) - offset : lanes ? edgeShift(d) : 0);
      return out({ x: x + rx * side * reach, z: z + rz * side * reach, ox: rx * side, oz: rz * side, road, d });
    } };
  };
  const circle = { closed: true, count: 72, at: k => {
    const a = k / 72 * Math.PI * 2, ox = Math.cos(a), oz = Math.sin(a), r = TURNAROUND - HALF + offset;
    return out({ x: start.point.x + ox * r, z: start.point.z + oz * r, ox, oz, road: 'circle', d: 0 });
  } };
  // The yard at the hotel, whose edge is a line of its own.
  const yard = { closed: true, count: YARD_EDGE.length, at: k => {
    const count = YARD_EDGE.length, i = Math.floor(k), t = k - i, a = YARD_EDGE[(i + count) % count], b = YARD_EDGE[(i + 1 + count) % count], mix = key => a[key] + (b[key] - a[key]) * t, long = Math.hypot(mix('ox'), mix('oz')), ox = mix('ox') / long, oz = mix('oz') / long, past = pastOf('yard', offset, lanes);
    return out({ x: mix('x') + ox * past, z: mix('z') + oz * past, ox, oz, road: 'yard', d: ((k % count) + count) % count });
  } };
  const caps = CAPS.map(([road, end]) => {
    const d = end ? roadLength(road) : 0, f = resortFrame(road, d), { tx, tz } = f, ax = end ? tx : -tx, az = end ? tz : -tz, half = halfAt(road, d), aside = halfAt(road, d, 1) - half, x = f.x + f.rx * aside, z = f.z + f.rz * aside, round = road === 'hill' ? half : lanes ? 3 * CAP_CORNER : CAP_CORNER, back = road === 'hill' ? 0 : round, side = half - round, TURN = 12, count = TURN * 2 + (side ? 1 : 0);
    // Half a circle, pulled apart in the middle: from the hand on which `beside` ends to the other.
    return { closed: false, count, at: k => {
      const flat = count - TURN * 2, t = k <= TURN ? k / TURN / 2 : k < TURN + flat ? 0.5 : (k - flat) / TURN / 2, over = k <= TURN ? -side : k < TURN + flat ? side * (2 * (k - TURN) - 1) : side;
      const angle = (t - 0.5) * Math.PI, c = Math.cos(angle), s = Math.sin(angle), ox = ax * c - az * s, oz = az * c + ax * s, past = round + pastOf(road, offset, lanes);
      return out({ x: x - ax * back - az * over + ox * past, z: z - az * back + ax * over + oz * past, ox, oz, road, d, end: true });
    } };
  });
  return [...Object.keys(ROADS).flatMap(road => [beside(road, 1), beside(road, -1)]), circle, yard, ...caps];
}

/** Metres by which the edge of a road may come nearer to its own middle than it should before it counts as folded over itself. */
const FOLD = 0.1;
/** Whether a place at `offset` from its own centreline is that far from every road. */
function isOutside({ x, z, road, d, nose, end }, offset, lanes) {
  const own = offset + nose - 0.08;
  const least = own + (lanes && road !== 'climb' && road !== 'circle' ? edgeShift(road === 'loop' ? d : nearestLoopPoint(x, z).distance) : 0);
  if (road !== 'circle' && Math.hypot(x - start.point.x, z - start.point.z) < TURNAROUND - HALF + least) return false;
  if (road !== 'yard' && outsideYard(x, z) < pastOf('yard', own, lanes)) return false;
  // Inside a hairpin tighter than this the edge folds over itself, and what lies in the fold is left out. A little nearer is only the bend between two frames, and the ends of roads have corners of their own.
  if (resortPlaces(x, z).some(place => !(end && place.name === road) && outsideOf(place) < pastOf(place.name, own, lanes) - (place.name === road ? FOLD : 0))) return false;
  if (road !== 'climb' && climbClearance(x, z) < least) return false;
  return road === 'climb' && d < CLIMB_LENGTH - 200 || isBesideLoop({ x, z }, least);
}

/**
 * The closed lines `offset` metres outside the centrelines of everything paved. Where two lines meet, a curve of radius `nose` joins them.
 * outline() -> { places: { x, z, ox, oz, y, road, d }[], noses: { x, z, bx, bz, reach, places }[] }[]; ox, oz points away from the road.
 */
export function outline(offset = HALF, nose = NOSE, lanes = false) {
  const runs = [], lines = [];
  for (const { closed, count, at } of curves(offset, nose, lanes)) {
    const open = Array.from({ length: count * 2 + 1 }, (_, i) => isOutside(at(i / 2), offset, lanes));
    const cut = (inside, outside) => {
      for (let i = 0; i < 16; i++) { const middle = (inside + outside) / 2; if (isOutside(at(middle), offset, lanes)) outside = middle; else inside = middle; }
      return at(outside);
    };
    if (closed && open.every(Boolean)) { lines.push({ places: Array.from({ length: count }, (_, i) => at(i)), noses: [] }); continue; }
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
      let end = run.at(-1), next = null, away = 1.2;
      for (const other of [from, ...left]) { const gap = Math.hypot(other[0].x - end.x, other[0].z - end.z); if (gap < away) { away = gap; next = other; } }
      if (!next) throw new Error(`Edge ends at ${end.road} ${end.d.toFixed(1)} m`);
      // Edges that meet at a very flat angle pass each other a little: this one ends beside the start of the next.
      const { x, z, ox, oz } = next[0], ahead = p => (p.z - z) * ox - (p.x - x) * oz;
      if (away > 0.3 && ahead(end) > 0 && run.length > 1) {
        while (run.length > 2 && ahead(run.at(-2)) > 0) run.pop();
        const a = run.at(-2), b = run.pop(), t = Math.min(1, ahead(a) / (ahead(a) - ahead(b))), mix = key => a[key] + (b[key] - a[key]) * t;
        run.push(end = { ...b, x: mix('x'), z: mix('z'), nose: mix('nose'), d: a.road === b.road ? mix('d') : b.d });
      }
      line.places.push(...run);
      line.noses.push(bend(end, next[0]));
      line.places.push(...line.noses.at(-1).places);
      if (next === from) break;
      run = next;
    }
    lines.push(line);
  }
  for (const { places } of lines) for (const p of places) {
    p.x -= p.ox * p.nose; p.z -= p.oz * p.nose;
    // Lines lie on the asphalt itself, which between two roads is neither the one nor the other.
    p.y = p.mix && lanes && ![p.road, p.mix.road].some(road => road === 'climb' || road === 'circle') ? roadSurfaceHeightAt(p.x, p.z) : p.mix ? surface[p.road](p.d, p.x, p.z) * (1 - p.mix.t) + surface[p.mix.road](p.mix.d, p.x, p.z) * p.mix.t : surface[p.road](p.d, p.x, p.z);
  }
  // Where one line begins exactly where the last ended, one place is enough.
  for (const line of lines) line.places = line.places.filter((p, i, all) => { const q = all.at(i - 1); return Math.hypot(p.x - q.x, p.z - q.z) > 1e-4; });
  return lines;

  /** The places of the curve around the point where line a meets line b. */
  function bend(a, b) {
    const far = offset + a.nose;
    const turn = Math.atan2(a.ox * b.oz - a.oz * b.ox, a.ox * b.ox + a.oz * b.oz), steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.2)), half = Math.atan2(a.oz, a.ox) + turn / 2;
    const places = Array.from({ length: steps - 1 }, (_, i) => {
      const t = (i + 1) / steps, angle = Math.atan2(a.oz, a.ox) + turn * t;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ox: Math.cos(angle), oz: Math.sin(angle), road: a.road, d: a.d, nose: a.nose + (b.nose - a.nose) * t, mix: { t, road: b.road, d: b.d } };
    });
    // Roads that part at a very flat angle leave a long wedge between them.
    const wedge = Math.abs(Math.cos(turn / 2)) * far < a.nose ? wedgeOf(a, b) : [];
    // From here the pavement between the curve and the two straight edges can be seen whole.
    const reach = Math.min(far, a.nose / Math.max(0.1, Math.cos(turn / 2)) + 0.5);
    return { x: a.x - Math.cos(half) * reach, z: a.z - Math.sin(half) * reach, road: a.road, d: a.d, places: [a, ...places, b].slice(1, -1), ends: [a, b], wedge };
  }
}

/** Pairs of places on the edges of two roads, from the curve that joins them on to where the edges cross. */
function wedgeOf(a, b) {
  const walk = ({ road, d, ox, oz }, way) => {
    const { rx, rz } = between(ROADS[road], d), side = ox * rx + oz * rz < 0 ? -1 : 1, on = way * side;
    return s => { const at = d + on * s, f = between(ROADS[road], at), half = side * (isResort(road) ? halfAt(road, at, side) : HALF); return { x: f.x + f.rx * half, z: f.z + f.rz * half, road, d: at }; };
  };
  if (![a, b].every(({ road }) => isResort(road) || road === 'loop')) return [];
  // Both were cut at the curve: the first edge goes on from there, and the second comes from there.
  const p = walk(a, 1), q = walk(b, -1), first = [p(0), q(0)], pairs = [first], ux = first[1].x - first[0].x, uz = first[1].z - first[0].z;
  for (let s = 0.75; s < 60; s += 0.75) {
    const pair = [p(s), q(s)];
    pairs.push(pair);
    if ((pair[1].x - pair[0].x) * ux + (pair[1].z - pair[0].z) * uz <= 0) break;
  }
  return pairs;
}

let edges;
/** The edge of the pavement of both roads. */
const pavedEdge = () => edges ??= outline();

/** Round the yard at the hotel and the island of the roundabout a hedge hides the barrier, so nothing of it is drawn. */
const isHedge = place => isYardHedge(place) || isLawn(place);
/** The roads to the car park have kerbs, walls and beds beside them instead of a steel rail, which stands only above the lower leg of the way down; the one at the top stands in the bed of scenery/papanSuhu.mjs. Cars are stopped there as everywhere. */
const hasRail = place => {
  if (!place.edge) throw new Error('buildRoads(ground) says what stands at each place: call it first');
  return isSteel(place) && !isHedge(place) && (!isYellow(place.road) && !isBare(place.road) || place.road === 'up' && place.d > 38 && place.d < 58 && handOf(place) < 0);
};
/** Where the table of the real roadside has no other word, the rail of always is drawn. */
const isSteel = ({ edge }) => edge === 'rail' || edge === 'today';
/** On which hand of a small road a place on its edge lies. */
const handOf = ({ road, d, ox, oz }) => { const { rx, rz } = resortFrame(road, d); return ox * rx + oz * rz < 0 ? -1 : 1; };
/** The end of the car park above the way down. */
const isAtTop = ({ road, x, z }) => road === 'yard' && x < 810 && resortPlaces(x, z).some(place => place.name === 'down' && place.s > 15.5 && place.s < 45 && outsideOf(place) < 9);
/** Before the lawn at Genting Sempah stands the hedge of scenery/entrance.mjs. */
const isLawn = ({ road, d, ox, oz }) => road === 'climb' && d > 59 && d < 101 && ox * climbFrame(d).right.x + oz * climbFrame(d).right.z > 0;
/** Whether one of the roads up to the car park runs close by. */
const isByHill = (x, z) => resortPlaces(x, z).some(({ name, away }) => HILL_ROADS.includes(name) && away < 20);
const isYardHedge = ({ road, x, z, ox, oz }) => road === 'yard' && !isAtTop({ road, x, z }) || road === 'ring' && ox * (RING.x - x) + oz * (RING.z - z) > 0;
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

/** Where a place on the edge of the climb or the loop lies: { road, d, side, at }, `at` in metres of the route. Null at the small roads and the corners where one leaves. */
function besideRoute(place) {
  const { mix, ox, oz } = place, { road, d } = mix?.t > 0.5 ? mix : place;
  if (![place.road, mix?.road ?? road].every(name => name === 'climb' || name === 'loop')) return null;
  const { rx, rz } = between(ROADS[road], d);
  return { road, d, side: ox * rx + oz * rz < 0 ? -1 : 1, at: road === 'climb' ? Math.min(d, CLIMB_LENGTH - 0.01) : CLIMB_LENGTH + d };
}
/** Metres behind the barrier at which findBreak.ts looks for the drop that lets a car through, and how deep that is. */
const BEHIND = [2, 4, 8, 13], DROP = 3;
const isSheer = ({ x, y, z, ox, oz }, heightAt) => BEHIND.some(far => y - heightAt(x + ox * (RAIL - HALF + far), z + oz * (RAIL - HALF + far)) >= DROP);
/** What stands at a place on the edge of the pavement. Nobody meets a drop without a rail. */
export function edgeTypeOf(place, heightAt) {
  const stand = besideRoute(place), type = stand && !isLawn(place) ? drawnEdge(stand.at, stand.side) : 'today';
  return type === 'verge' && isSheer(place, heightAt) ? 'rail' : type;
}
/** Shortest rail, and shortest verge between two, in metres. */
const LEAST_RAIL = 12, LEAST_VERGE = 20;
/** Names the edge at every place of a closed line: that of the piece which ends there. */
function markEdges(places, heightAt) {
  const own = places.map(place => edgeTypeOf(place, heightAt)), count = places.length, at = i => (i + count) % count;
  places.forEach((place, i) => { place.edge = own[i] === 'verge' && isSheer(places.at(i - 1), heightAt) ? 'rail' : own[i]; });
  const long = i => Math.hypot(places[i].x - places.at(i - 1).x, places[i].z - places.at(i - 1).z);
  // Where three pavements all but meet, a hole of a hand's width has an edge too.
  if (places.reduce((sum, _, i) => sum + long(i), 0) < LEAST_RAIL) for (const place of places) place.edge = 'today';
  /** Stretches of neighbours of one kind: { from, count, long }. */
  const stretches = test => {
    const first = places.findIndex(place => !test(place)), found = [];
    for (let k = 0, run = null; first >= 0 && k < count; k++) {
      const i = at(first + k);
      if (!test(places[i])) run = null; else { if (!run) found.push(run = { from: i, count: 0, long: 0 }); run.count++; run.long += long(i); }
    }
    return found;
  };
  for (const run of stretches(isSteel)) for (let grown = true; run.long < LEAST_RAIL && grown;) {
    grown = false;
    for (const i of [at(run.from - 1), at(run.from + run.count)]) if (places[i].edge === 'verge') {
      places[i].edge = 'rail'; run.long += long(i); run.count++; grown = true;
      if (i === at(run.from - 1)) run.from = i;
    }
  }
  for (const gap of stretches(({ edge }) => edge === 'verge')) if (gap.long < LEAST_VERGE && [gap.from - 1, gap.from + gap.count].every(i => isSteel(places[at(i)])))
    for (let k = 0; k < gap.count; k++) places[at(gap.from + k)].edge = 'rail';
}
/** The edges that the table names, as runs of neighbouring places. A run begins at the last place of the one before it. */
function runsOf(places) {
  const named = places.map(place => place.edge === 'today' ? null : { type: place.edge, ...besideRoute(place) }), runs = [];
  const goesOn = i => { const a = named.at(i - 1), b = named[i]; return a?.type === b?.type && a?.road === b?.road && a?.side === b?.side; };
  const first = places.findIndex((_, i) => !goesOn(i)), bare = ({ x, y, z, ox, oz, rail, ledge, step }, d) => ({ x, y, z, ox, oz, d, rail, ledge, step });
  for (let k = 0; k < places.length; k++) {
    const i = (Math.max(0, first) + k) % places.length;
    if (!named[i]) continue;
    const { type, road, side, d } = named[i];
    // The place it shares with a run on the other road has another metre there.
    if (!k || !goesOn(i)) { const before = named.at(i - 1); runs.push({ type, road, side, closed: first < 0, places: [bare(places.at(i - 1), before?.road === road ? before.d : d)] }); }
    runs.at(-1).places.push(bare(places[i], d));
  }
  return runs;
}

/** Highest that land may lie just beside the roads of the hill: level with the concrete along their edge. */
const lidAt = (x, z) => resortPlaces(x, z).reduce((lid, place) => {
  const past = outsideOf(place);
  if (!HILL_ROADS.includes(place.name) || past < 0 || past > 1.3) return lid;
  const f = resortFrame(place.name, place.s), share = halfAt(place.name, place.s, place.side) / place.away;
  return Math.min(lid, roadSurfaceHeightAt(f.x + (x - f.x) * share, f.z + (z - f.z) * share) - 0.04);
}, Infinity);

/** The deck carries on across the end of each access lane, and the lowest floor of the car park across that of the way in below. */
const isInside = ({ road, end, d, ox, oz }) => {
  if (!end || road !== 'roofLower' && !ROOF_ENTRANCES.includes(road)) return false;
  const { tx, tz } = resortFrame(road, d);
  return tx * ox + tz * oz > 0.15;
};
/** Places for the posts of the guard rail, `gap` metres apart along it: { p, out, tangent, side, road, d, open }. `open` ones would stand in a way into a building: they count, so that every second one after them keeps its reflector, but are not built. `side` is 1 on the side of the frame's `right`. */
export function railPosts(gap = 9) {
  const posts = [];
  for (const { places } of pavedEdge()) {
    let walked = gap / 2;
    places.forEach((place, i) => {
      const before = places.at(i - 1), rail = p => [p.x + p.ox * (RAIL - HALF), p.z + p.oz * (RAIL - HALF)], [x, z] = rail(place), [bx, bz] = rail(before), length = Math.hypot(x - bx, z - bz);
      if (length < 1e-6) return;
      for (walked += length; walked >= gap; walked -= gap) {
        if (!hasRail(place) || isWalled(place) || isWalled(before)) continue;
        const t = 1 - (walked - gap) / length, out = new Vector3(before.ox + (place.ox - before.ox) * t, 0, before.oz + (place.oz - before.oz) * t).normalize();
        // Where the pavement widens for the toll or a junction, the rail runs at an angle to the road.
        if (place.road === 'climb' && (plazaExtra(place.d, 1) || plazaExtra(before.d, 1)) || [place, before].some(p => widerAt(p.road, p.d, 1) || widerAt(p.road, p.d, -1))) out.set(z - bz, 0, bx - x).multiplyScalar((z - bz) * place.ox + (bx - x) * place.oz < 0 ? -1 : 1).normalize();
        const road = ROADS[place.road], side = road && out.x * between(road, place.d).rx + out.z * between(road, place.d).rz < 0 ? -1 : 1;
        posts.push({ p: new Vector3(bx + (x - bx) * t, before.y + (place.y - before.y) * t, bz + (z - bz) * t), out, tangent: new Vector3(-out.z * side, 0, out.x * side), side, road: place.road, d: place.d, open: isInside(place) });
      }
    });
  }
  return posts;
}

/** Whether ground lies between the two ways here, with a wall on either side of it, instead of one wall. Across a gap for cars that turn round it is paved. */
const hasGround = d => bandAt(d) > TWO_WALLS && WALL.gaps.every(at => Math.abs(d - at) >= WALL.gap / 2);

/** Metres between two cuts of the wall between the ways, and its shortest stretch with a look of its own. */
const WALL_PIECE = 3, LEAST_DIVIDER = 3;
/** Pieces of the wall between the two ways, and of a second one beside the way down where ground lies between them: { from, to, way, wallAt, hidden }. The toll has its own piece of the first. */
function wallPieces() {
  const own = [TOLL.distance + MEDIAN.from, TOLL.distance + MEDIAN.to], stops = [WALL.from, ...[...WALL.gaps.flatMap(at => [at - WALL.gap / 2, at + WALL.gap / 2]), ...own].sort((a, b) => a - b), WALL.to], pieces = [];
  for (let i = 0; i < stops.length; i += 2) pieces.push({ from: stops[i], to: stops[i + 1], way: 'up', wallAt: medianAt });
  for (let d = WALL.from, from = null; d <= WALL.to; d += 0.5) {
    if (hasGround(d)) from ??= d;
    else if (from !== null) { pieces.push({ from, to: d - 0.5, way: 'down', wallAt: lowerWallAt }); from = null; }
  }
  // Round the guardhouse at Genting Sempah a kerb takes their place, which scenery/entrance.mjs draws. Cars run into the same shape.
  return pieces.flatMap(piece => piece.from < ISLAND.to ? [{ ...piece, to: ISLAND.to, hidden: true }, { ...piece, from: ISLAND.to }] : [piece]);
}
/** Where a piece is cut. Between two cuts it is straight. */
const cutsOf = ({ from, to }) => { const count = Math.max(1, Math.round((to - from) / WALL_PIECE)); return Array.from({ length: count + 1 }, (_, k) => from + (to - from) * k / count); };
/** Points [metres aside, height] of a shape on the wall at a distance. */
const wallRow = (d, shape, wallAt) => { const { x, z, rx, rz } = between(ROADS.climb, d), middle = wallAt(d); return shape.map(([aside, y]) => { const o = middle + aside, px = x + rx * o, pz = z + rz * o; return [px, climbSurfaceAt(d, px, pz) + y, pz]; }); };

/** Metres of the climb at which the table changes what divides the ways. */
const BORDERS = [...new Set([...DIVIDERS, ...INNER].flatMap(({ from, to }) => [from, to]).concat(HELD.flat()))].sort((a, b) => a - b);
let dividers;
/**
 * wallRuns() -> { way: 'up' | 'down', type, from, to, places, rows }[]: what the table puts on the wall between the ways and on the one beside the way down, without the guardhouse and the toll.
 * `places` are { x, y, z, ox, oz, d, k } along the middle of the wall that cars run into, which is straight between them: the level of the road, the hand of the way up, and the number of the cut before. `rows(shape)` gives the points of a shape at each.
 */
export const wallRuns = () => dividers ??= wallPieces().filter(({ hidden }) => !hidden).flatMap(piece => {
  const { way, wallAt } = piece, marks = [piece.from, ...BORDERS.filter(d => d > piece.from && d < piece.to), piece.to], cuts = cutsOf(piece);
  let runs = [];
  marks.slice(1).forEach((to, i) => {
    const type = drawnDivider((marks[i] + to) / 2, way), last = runs.at(-1);
    if (last?.type === type) last.to = to; else runs.push({ way, type, from: marks[i], to });
  });
  for (let i; runs.length > 1 && (i = runs.findIndex(({ from, to }) => to - from < LEAST_DIVIDER)) >= 0;) {
    const near = runs[i ? i - 1 : 1];
    near.from = Math.min(near.from, runs[i].from); near.to = Math.max(near.to, runs[i].to);
    runs = runs.filter((_, k) => k !== i);
  }
  /** What `of` gives at a distance, as lists of numbers: between two cuts on the straight line from one to the other. */
  const on = (d, of) => {
    const k = Math.min(cuts.length - 2, cuts.findLastIndex(cut => cut <= d)), t = (d - cuts[k]) / (cuts[k + 1] - cuts[k]), a = of(cuts[k]);
    return t ? of(cuts[k + 1]).map((b, i) => b.map((v, j) => a[i][j] + (v - a[i][j]) * t)) : a;
  };
  return runs.map(run => {
    const stops = [run.from, ...cuts.filter(d => d > run.from && d < run.to), run.to];
    const places = stops.map(d => { const [[x, y, z], [ox, oz]] = on(d, at => { const { rx, rz } = between(ROADS.climb, at); return [...wallRow(at, [[0, 0]], wallAt), [rx, rz]]; }); return { x, y, z, ox, oz, d, k: cuts.findLastIndex(cut => cut <= d) }; });
    return { ...run, places, rows: shape => stops.map(d => on(d, at => wallRow(at, shape, wallAt))) };
  });
});
/** What divides the ways at a distance, as drawn: the wall beside the way up, or the one beside the way down. Undefined where that has none of its own. */
export const wallTypeAt = (d, way) => wallRuns().find(run => run.way === way && d >= run.from && d <= run.to)?.type;

/** The solid wall between the two ways, and what of it is drawn here: concrete, black and yellow in tight bends and where the survey saw it, and the beams of a steel rail. scenery/dividers.mjs draws the rest. */
function buildWall(meshes) {
  const H = MEDIAN_HALF, SHAPE = [[H, -0.1], [H, 0.14], [0.14, 0.42], [0.1, 0.85], [-0.1, 0.85], [-0.14, 0.42], [-H, 0.14], [-H, -0.1]], SOLID = [[H, -0.3], [H, 1.4], [-H, 1.4], [-H, -0.3]];
  const flat = (mesh, ...corners) => { const ids = corners.map(c => mesh.point(...c)); mesh.triangle(ids[0], ids[1], ids[2]); if (ids[3] !== undefined) mesh.triangle(ids[0], ids[2], ids[3]); };
  /** One piece of a shape between two rows; `foot` closes it below, `first` and `last` at its ends. */
  const put = (mesh, near, far, { foot, first, last }) => {
    const n = near.length;
    for (let c = 0; c < (foot ? n : n - 1); c++) { const e = (c + 1) % n; flat(mesh, far[c], near[c], near[e], far[e]); }
    for (let c = 1; c + 1 < n; c++) {
      if (first) flat(mesh, near[0], near[c + 1], near[c]);
      if (last) flat(mesh, far[0], far[c], far[c + 1]);
    }
  };
  for (const piece of wallPieces()) {
    const rows = cutsOf(piece).map(d => wallRow(d, SOLID, piece.wallAt));
    for (let i = 1; i < rows.length; i++) put(meshes.CollisionMedian, rows[i - 1], rows[i], { foot: true, first: i === 1, last: i === rows.length - 1 });
  }
  for (const { type, places, rows } of wallRuns()) {
    if (type === 'rail') putMedianRail(meshes.MedianRail, rows(MEDIAN_RAIL));
    if (type !== 'concrete' && type !== 'today') continue;
    const drawn = rows(SHAPE);
    for (let i = 1; i < drawn.length; i++) {
      const { k, d } = places[i - 1], painted = climbFrame(d - 8).tangent.dot(climbFrame(places[i].d + 8).tangent) < 0.93 || paintedAt((d + places[i].d) / 2);
      put(painted ? k % 2 ? meshes.MedianLight : meshes.MedianDark : meshes.Median, drawn[i - 1], drawn[i], { first: i === 1, last: i === drawn.length - 1 });
    }
  }
}
/** Both beams of a steel rail on one row of posts, [metres aside, height]: up the side of the way up and down the other. */
const MEDIAN_RAIL = (side => [...side, ...side.toReversed().map(([aside, high]) => [-aside, high])])([0.2, 0.25, 0.2, 0.25, 0.2].map((aside, i) => [aside, 0.35 + i * 0.1]));
function putMedianRail(mesh, rows) {
  const half = MEDIAN_RAIL.length / 2, ids = rows.map(row => row.map(p => mesh.point(...p)));
  for (let i = 1; i < ids.length; i++) for (let c = 0; c + 1 < 2 * half; c++) if (c !== half - 1) mesh.quad(ids[i - 1][c + 1], ids[i][c + 1], ids[i - 1][c], ids[i][c]);
  // At either end a plate joins the beams.
  for (const [row, ahead] of [[rows[0], false], [rows.at(-1), true]]) for (let c = 0; c + 1 < half; c++) {
    const [a, b, far, on] = [row[c], row[c + 1], row[2 * half - 1 - c], row[2 * half - 2 - c]].map(p => mesh.point(...p));
    mesh.quad(...ahead ? [a, far, b, on] : [a, b, far, on]);
  }
}

/** Raises paint that a twisted piece of asphalt would cover. */
function liftPaint({ positions: p, indices }, meshes) {
  const SIZE = 4, cells = new Map(), key = (i, j) => `${i},${j}`;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => indices[i + k] * 3), box = axis => [Math.min(p[a + axis], p[b + axis], p[c + axis]), Math.max(p[a + axis], p[b + axis], p[c + axis])].map(v => Math.floor(v / SIZE)), [x0, x1] = box(0), [z0, z1] = box(2);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const cell = cells.get(key(x, z)); if (cell) cell.push(a, b, c); else cells.set(key(x, z), [a, b, c]); }
  }
  for (const { positions: q } of meshes) for (let i = 0; i < q.length; i += 3) {
    const [x, y, z] = [q[i], q[i + 1], q[i + 2]], near = cells.get(key(Math.floor(x / SIZE), Math.floor(z / SIZE))) ?? [];
    for (let t = 0; t < near.length; t += 3) {
      const [a, b, c] = [near[t], near[t + 1], near[t + 2]], area = (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2]);
      if (Math.abs(area) < 1e-6) continue;
      const u = ((x - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (z - p[a + 2])) / area, v = ((p[b] - p[a]) * (z - p[a + 2]) - (x - p[a]) * (p[b + 2] - p[a + 2])) / area, top = p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]);
      // Another road may pass above.
      if (Math.min(u, v, 1 - u - v) >= -1e-6 && top - y < 0.3) q[i + 1] = Math.max(q[i + 1], top + PAINT / 2);
    }
  }
}

const built = new WeakMap(), edgesOf = new WeakMap();
/** buildRoads(ground) -> { Pavement, Shoulder, Verge, Wall, Rail, CollisionRail, KerbLight, KerbYellow, KerbDark, KerbPlain, Edge, Center, Yellow, Median, MedianLight, MedianDark, MedianRail, CollisionMedian, CollisionGround, TunnelRoad, Tunnel, TunnelShell, TunnelRoof }, each { positions, normals, indices }, of both roads together. Shoulder and Wall are also collision; CollisionGround is the part of Verge between the two ways. */
export function buildRoads(ground) {
  if (!built.has(ground)) built.set(ground, build(ground));
  return built.get(ground);
}
/** edgeRuns(ground) -> { type, road, side, closed, places: { x, y, z, ox, oz, d, rail, ledge, step }[] }[]: what the table puts beside the climb and the loop. `rail` is the metres from the pavement to the barrier, `ledge` the height of the concrete behind it; with `step` the concrete lies lower at the asphalt too. */
export function edgeRuns(ground) {
  buildRoads(ground);
  return edgesOf.get(ground);
}

function build(ground) {
  const { heightAt, underpass } = ground, runs = [];
  const meshes = Object.fromEntries(['Pavement', 'Shoulder', 'Verge', 'Wall', 'Rail', 'CollisionRail', 'KerbLight', 'KerbYellow', 'KerbDark', 'KerbPlain', 'Edge', 'Center', 'Yellow', 'TunnelRoad', 'Median', 'MedianLight', 'MedianDark', 'MedianRail', 'CollisionMedian', 'CollisionGround'].map(name => [name, new Mesh()])), { Pavement, Yellow } = meshes;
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
  const sideColumns = name => d => { const [left, right] = [-1, 1].map(side => halfAt(name, d, side)), line = lineIn(name), inner = Math.min(2, (Math.min(left, right) - line) / 2); return [-left, -left + line - 0.1, -left + line + 0.1, ...HILL_ROADS.includes(name) ? [(line - left - inner) / 2] : [], -inner, 0, inner, ...HILL_ROADS.includes(name) ? [(right - line + inner) / 2] : [], right - line - 0.1, right - line + 0.1, right]; };
  /** What else covers a place on a small road, with `more` metres round it: the loop, the yard and the roads built earlier, or any other when `more` is positive. */
  const takers = (name, x, z, more) => [...nearestLoopPoint(x, z).away < HALF + more ? ['loop'] : [], ...outsideYard(x, z) < more ? ['yard'] : [],
    ...resortPlaces(x, z).filter(place => (more > 0 ? place.name !== name : RESORT.indexOf(place.name) < RESORT.indexOf(name) && !isPastEnd(place)) && outsideOf(place) < more).map(place => place.name)];
  const isTaken = (...place) => takers(...place).length > 0;
  /** Whether a place lies beyond the end of a road, where that has no pavement of its own. */
  const isPastEnd = ({ name, s }) => name !== 'ring' && (s < 0.01 || s > roadLength(name) - 0.01);
  const GROUND = 4;
  /** Road in a tunnel is a mesh of its own, because no daylight falls on it. */
  const underRoof = corners => { const ids = corners.map(v => meshes.TunnelRoad.point(...Pavement.positions.slice(v * 3, v * 3 + 3))); if (ids.length > 3) meshes.TunnelRoad.quad(...ids, true); else meshes.TunnelRoad.triangle(...ids, true); };
  for (const [name, { stops, length, height }] of Object.entries(ROADS)) {
    const first = Pavement.positions.length / 3, covered = [], columnsAt = { climb: climbColumns, loop: loopColumns }[name] ?? sideColumns(name), COLUMNS = columnsAt(0).length - 1;
    stops.forEach((d, i) => {
      const middle = between(ROADS[name], d), joins = name === 'climb' && d > CLIMB_LENGTH - 60;
      for (const o of columnsAt(d)) {
        const x = middle.x + middle.rx * o, z = middle.z + middle.rz * o;
        Pavement.point(x, height(d, x, z), z);
        covered.push(isResort(name) ? takers(name, x, z, -0.6) : joins && nearestLoopPoint(x, z).away < HALF - 0.6 ? ['loop'] : []);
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
        // Another pavement carries on where all four corners lie on it.
        if (covered[a].some(other => [a + 1, b, b + 1].every(v => covered[v].includes(other)))) continue;
        if (inTunnel(name, d) && inTunnel(name, stops[i - 1])) underRoof([a, b, a + 1, b + 1].map(v => first + v));
        else Pavement.quad(first + a, first + b, first + a + 1, first + b + 1, true);
      }
    });
    if (name === 'ring' || isResort(name) && !isWide(name)) continue;
    // Whole periods on both roads, so the rhythm runs on through the join and from lap to lap.
    const marks = Math.round(length / LANE_MARK.period), parts = 3;
    for (let mark = 0; mark < marks; mark++) {
      const from = mark * length / marks, row = Array.from({ length: parts + 1 }, (_, i) => ({ d: from + LANE_MARK.length * i / parts, ...between(ROADS[name], from + LANE_MARK.length * i / parts) }));
      if (isResort(name) && row.some(({ d, x, z }) => isTaken(name, x, z, 1) || SOLID.some(({ road, from, to }) => road === name && d > from - 1 && d < to + 1))) continue;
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

  // Round ends of the hill, in rings as close as the rows of the lanes that begin there.
  for (const [road, end] of CAPS) if (road === 'hill') {
    const d = end ? roadLength(road) : 0, { x, z, tx, tz } = resortFrame(road, d), half = halfAt(road, d), RINGS = 3, PARTS = 12, way = Math.atan2(tz, tx) + (end ? 0 : Math.PI);
    const at = (r, k) => { const a = way + (k / PARTS - 0.5) * Math.PI, px = x + Math.cos(a) * half * r / RINGS, pz = z + Math.sin(a) * half * r / RINGS; return Pavement.point(px, sideHeight(d, px, pz), pz); };
    const rows = Array.from({ length: RINGS + 1 }, (_, r) => Array.from({ length: PARTS + 1 }, (_, k) => at(r, k)));
    for (let r = 0; r < RINGS; r++) for (let k = 0; k < PARTS; k++) Pavement.quad(rows[r][k], rows[r + 1][k], rows[r][k + 1], rows[r + 1][k + 1], true);
  }

  // The yard is one plane, so its outline is enough.
  const yard = YARD_EDGE.map(({ x, z }) => Pavement.point(x, surface.yard(0, x, z), z));
  for (const [a, b, c] of ShapeUtils.triangulateShape(YARD_EDGE.map(({ x, z }) => new Vector2(x, z)), [])) Pavement.triangle(yard[a], yard[b], yard[c], true);
  buildRoofDeck(meshes);

  /** As the table says beside the two big roads. Where it does not: yellow and black from the toll up to the resort, white and black elsewhere. Between the way up and the way down, and beside the pale ways up to the roof, it is plain. */
  const kerbAt = place => {
    const { road, d, x, z, ox, oz, block, end } = place;
    if (isInside(place) || road === 'yard' && Math.hypot(x - RAMP.x, z - RAMP.z) < RAMP.half) return '';
    // Nothing lies across the way into a building.
    if (end && isBare(road)) { const { tx, tz } = resortFrame(road, d); if (Math.abs(ox * tx + oz * tz) > 0.8) return ''; }
    // At the mouth towards the main road concrete lies level with the asphalt, and only the garden has a kerb.
    if (isPlain(place) || road === 'rampOut' && handOf(place) > 0 || road === 'rampIn' && handOf(place) < 0) return '';
    if (road === 'roofWest') return 'KerbLight';
    const stand = isGarden(place) ? null : besideRoute(place), real = stand ? drawnKerb(stand.at, stand.side) : 'today';
    if (real === 'none') return '';
    if (real === 'plain') return 'KerbPlain';
    if (block) return 'KerbDark';
    if (real !== 'today') return real === 'yellow' ? 'KerbYellow' : 'KerbLight';
    if (isGarden(place)) return 'KerbYellow';
    return road !== 'roofEast' && (road === 'climb' && d > TOLL.distance || road === 'yard' || isResort(road)) ? 'KerbYellow' : 'KerbLight';
  };
  /** Round the palms at the main road, where the kerb is higher. */
  const isGarden = place => place.road === 'rampIn' && place.d > 66 && place.d < 100 && handOf(place) > 0 || Math.hypot(place.x - GARDEN.x, place.z - GARDEN.z) < 7 && !isParting(place.x, place.z) && !(place.road === 'rampOut');
  /** Beside the beds and walls of the hill the asphalt goes on up to them, without a kerb. */
  const isPlain = place => isParting(place.x, place.z) || place.road === 'hill' && place.d < 85 && handOf(place) < 0 || place.road === 'rampOut' && place.d < 38 && handOf(place) > 0 || place.road === 'down' && place.d > 8 && place.d < 163 || place.road === 'up' && place.d > 6 && place.d < 145 && handOf(place) < 0;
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
      const across = nose.wedge.map(pair => pair.map(({ road, d, x, z }) => Pavement.point(x, surface[road](d, x, z), z)));
      for (let i = 1; i < across.length; i++) Pavement.quad(across[i - 1][0], across[i][0], across[i - 1][1], across[i][1], true);
      const corner = Pavement.point(nose.x, surface[nose.road](nose.d, nose.x, nose.z), nose.z), around = [nose.ends[0], ...nose.places, nose.ends[1]].map(p => Pavement.point(p.x, p.y, p.z));
      for (let i = 1; i < around.length; i++) if (isWalled(nose)) underRoof([corner, around[i - 1], around[i]]); else Pavement.triangle(corner, around[i - 1], around[i], true);
    }
    let block = 0, painted = 0;
    places.forEach((place, i) => {
      const { x, z, ox, oz, y, road, d, mix } = place, before = places.at(i - 1), o = LEDGE - HALF;
      place.ledge = y - 0.05;
      const land = isHill(road) ? across(x, z, ox, oz) : null;
      place.wide = Math.min(land ? ledgeOf(y, land.gap, land.y) : o, place.nose < NOSE - 0.1 ? Math.max(0.7, place.nose) : o);
      place.ground = Math.min(heightAt(x + ox * o, z + oz * o), heightAt(x + ox * (o + 1.5), z + oz * (o + 1.5)));
      place.drop = place.ledge - place.ground;
      // Above the side road's tunnel the wall ends at the roof; the portal takes over beside the opening.
      const under = underpass && road === 'climb' ? underpassAt(x, z) : null;
      if (under?.away < UNDERPASS.wall + 3) { place.ground = underpass.floorAt(under.s) + UNDERPASS.clear + 0.9; place.drop = 2; }
      place.room = VERGE - HALF;
      if (isByHill(x, z)) {
        // Up to the ledge of a road close beside it. A lower one gets a wall, or the verge would lie over its kerb.
        let gap = 1.5;
        while (gap < 6.4 && loopClearance(x + ox * gap, z + oz * gap) > HALF) gap += 0.1;
        if (gap < 6.4 && !land) {
          place.room = Math.min(place.room, Math.max(o + 0.2, gap - o));
          if (y - roadSurfaceHeightAt(x + ox * gap, z + oz * gap) > 0.3) place.drop = Math.max(place.drop, 2);
        }
      }
      // The bed between two lanes: up to where that of the other side comes to meet it, or as far as other verges, and there into the ground.
      if (land) {
        place.drop = 0;
        const half = place.wide + Math.max(0, land.gap - place.wide - ledgeOf(land.y, land.gap, y)) / 2 + LAP;
        place.room = Math.min(place.room, half);
        place.bed = Array.from({ length: 5 }, (_, i) => {
          const at = place.wide + (place.room - place.wide) * i / 4, px = x + ox * at, pz = z + oz * at;
          // Its first place is the foot of the wall, not the concrete on top of that.
          const height = Math.min(place.ledge, bedAt(i ? px : px + ox * 0.12, i ? pz : pz + oz * 0.12)?.level ?? Infinity);
          return [at, i < 4 ? height : half > place.room ? Math.min(height, heightAt(px, pz)) - 0.1 : height - 0.03];
        });
      } else {
        const outer = Math.min(place.ledge - 0.45, heightAt(x + ox * place.room, z + oz * place.room) - 0.1), below = isByHill(x, z);
        place.bed = [[place.wide, place.ledge], [place.wide + (place.room - place.wide) / 2, place.ledge - 0.15], [place.room, outer]].flatMap(([at, height], i, all) => i ? [[(all[i - 1][0] + at) / 2, (all[i - 1][1] + height) / 2], [at, height]] : [[at, height]])
          .map(([at, height], i) => [at, i && below ? Math.min(height, bedAt(x + ox * at, z + oz * at)?.level ?? Infinity) : height]);
      }
      if (isByHill(x, z)) for (const spot of place.bed) spot[1] = Math.min(spot[1], lidAt(x + ox * spot[0], z + oz * spot[0]));
      place.step = Boolean(land) || place.bed[0][1] < place.ledge - 0.01;
      // The asphalt of a lane rises a little towards a higher one close beside it.
      place.under = isHill(road) ? Math.min(y, roadSurfaceHeightAt(x - ox * 0.3, z - oz * 0.3)) : y;
      place.rail = RAIL - HALF;
      if (land) while (place.rail < 0.9 && outsideSideRoads(x + ox * place.rail, z + oz * place.rail) < 0.58) place.rail += 0.05;
      place.walled = isWalled(place);
      place.barrier = place.walled ? tunnelClear(road) : road === 'circle' || mix?.road === 'circle' ? END_BARRIER : isHill(road) || mix && isHill(mix.road) ? HILL_BARRIER : BARRIER;
      // Blocks as long as a piece of the centreline, or of the curve at a nose.
      const along = Math.abs(d - before.d);
      painted += road !== 'circle' && road === before.road && !mix && !before.mix && along < 2 * STEP ? along : Math.hypot(x - before.x, z - before.z);
      place.block = block;
      if (painted > STEP - 0.05) { block = 1 - block; painted = 0; }
    });
    markEdges(places, heightAt);
    runs.push(...runsOf(places));
    const high = i => Math.max(places[i].drop, places.at(i - 1).drop) > 1.3, walled = i => places[i].walled && places.at(i - 1).walled;
    const inside = i => isInside(places[i]) && isInside(places.at(i - 1));
    // Between two rows a bed must not rise above the line either.
    places.forEach((p, i) => {
      const q = places.at(i - 1);
      if (high(i) || !isByHill(p.x, p.z) || !(p.step || q.step)) return;
      const at = ({ x, z, ox, oz, bed }, k) => [x + ox * bed[k][0], bed[k], z + oz * bed[k][0]];
      for (let k = 1; k < 5; k++) for (const [s, t] of [[0.5, 0.5], [0.5, 1], [0.25, 0.5], [0.75, 0.5]]) {
        const four = [[at(p, k), s * t], [at(p, k - 1), s * (1 - t)], [at(q, k), (1 - s) * t], [at(q, k - 1), (1 - s) * (1 - t)]], mean = pick => four.reduce((sum, [v, share]) => sum + pick(v) * share, 0);
        const over = mean(v => v[1][1]) - Math.min(bedAt(mean(v => v[0]), mean(v => v[2]))?.level ?? Infinity, lidAt(mean(v => v[0]), mean(v => v[2])));
        if (over > 0) for (const [v] of four) v[1][1] -= over;
      }
    });
    // It starts under the pavement, whose edge is a chord of the real curve.
    strip(meshes.Shoulder, places, p => [[-0.3, p.under - 0.15], [0, p.y - (p.step ? 0.05 : 0.01)], [p.wide, p.ledge]], i => !walled(i) && !inside(i), true);
    strip(meshes.Wall, places, p => [[p.wide, p.ledge], [p.wide + 0.05, p.ground - 0.6]], i => high(i) && !walled(i) && !inside(i));
    strip(meshes.Wall, places, p => [[p.wide, p.ledge], [p.wide, p.bed[0][1] - 0.1]], i => !high(i) && !walled(i) && !inside(i) && (places[i].step || places.at(i - 1).step));
    // Away from the hill every second place lies on a straight line between its neighbours. A verge that begins by the hill keeps them all for some way.
    const verge = i => !high(i) && !walled(i) && !inside(i), fine = places.map((p, i) => [p, places.at(i - 1)].some(({ x, z }) => isByHill(x, z)));
    for (const way of [1, -1]) {
      const near = [...fine], step = i => Math.hypot(places[i].x - places.at(i - 1).x, places[i].z - places.at(i - 1).z);
      for (let k = 0, i = 0, walked = Infinity; k < 2 * places.length; k++, i = (i + way + places.length) % places.length) {
        walked = near[i] ? 0 : walked + step(i);
        if (!verge(i)) walked = Infinity;
        if (walked < FINE_REACH) fine[i] = true;
      }
    }
    const coarse = p => p.bed.filter((_, k) => k % 2 === 0);
    // Where close rows end, the last ones run together in pairs, so that no gap opens between the two.
    const joins = i => { const next = (i + 1) % places.length, last = (i - 1 + places.length) % places.length; return verge(i) && fine[i] && (verge(next) && !fine[next] ? 1 : verge(last) && !fine[last] ? -1 : 0); };
    strip(meshes.Verge, places, p => p.bed, i => verge(i) && fine[i] && !joins(i), true);
    places.forEach((p, i) => {
      const way = joins(i);
      if (!way) return;
      const q = places.at(i - 1), row = (place, bed) => bed.map(([o, y]) => meshes.Verge.point(place.x + place.ox * o, y, place.z + place.oz * o)), wide = way > 0 ? coarse(p) : coarse(q), a = row(way > 0 ? p : q, wide), b = row(way > 0 ? q : p, (way > 0 ? q : p).bed);
      for (let k = 0; k < 2; k++) { meshes.Verge.triangle(a[k], b[k * 2], b[k * 2 + 1], true); meshes.Verge.triangle(a[k], b[k * 2 + 1], a[k + 1], true); meshes.Verge.triangle(a[k + 1], b[k * 2 + 1], b[k * 2 + 2], true); }
    });
    strip(meshes.Verge, places, coarse, i => verge(i) && !fine[i], true);
    // Where a wall takes over, a face closes the space under the end of the verge.
    places.forEach((p, i) => {
      const next = (i + 1) % places.length;
      if (high(i) === high(next) || p.walled || isInside(p)) return;
      const [foot, ...top] = [[p.wide + 0.05, p.ground - 0.6], ...fine[high(next) ? i : next] ? p.bed : coarse(p)].map(([o, y]) => meshes.Wall.point(p.x + p.ox * o, y, p.z + p.oz * o));
      const other = high(next) ? places[next] : places.at(i - 1), left = p.oz * (other.x - p.x) - p.ox * (other.z - p.z) > 0;
      for (let k = 1; k < top.length; k++) meshes.Wall.triangle(foot, ...left ? [top[k - 1], top[k]] : [top[k], top[k - 1]]);
    });
    for (const name of ['KerbLight', 'KerbYellow', 'KerbDark', 'KerbPlain']) strip(meshes[name], places, p => [[0, p.y], [0, p.y + (isGarden(p) ? GARDEN.high : 0.1)], [0.35, p.y + (isGarden(p) ? GARDEN.high : 0.1)], [0.35, p.y - (p.step ? 0.07 : 0.02)]], i => kerbAt(places[i]) === name && !walled(i));
    const rim = p => [-0.02, 0.5].map(o => Pavement.point(p.x + p.ox * o, p.y - 0.003, p.z + p.oz * o));
    places.forEach((p, i) => { const q = places.at(i - 1); if (isPlain(p) && isPlain(q)) { const [a, b] = rim(q), [c, d] = rim(p); Pavement.quad(a, c, b, d, true); } });
    strip(meshes.CollisionRail, places, p => [[p.rail, p.y - 0.1], [p.rail, p.y + p.barrier]], i => !isInside(places[i]) && !isInside(places.at(i - 1)));
    strip(meshes.Rail, places, p => [0, 0.05, 0, 0.05, 0].map((o, k) => [p.rail + o, p.y + 0.4 + k * 0.1]), i => hasRail(places[i]) && !walled(i) && !isInside(places[i]) && !isInside(places.at(i - 1)));
  }
  /** Paint on a small road: rows of [metres along it, from and to across it], pinned to its surface. */
  const paint = (mesh, name, rows) => {
    const ids = rows.map(([s, from, to]) => { const { x, z, rx, rz } = resortFrame(name, s); return Array.from({ length: 9 }, (_, i) => { const o = from + (to - from) * i / 8, px = x + rx * o, pz = z + rz * o; return mesh.point(px, roadSurfaceHeightAt(px, pz) + PAINT, pz); }); });
    for (let i = 1; i < ids.length; i++) for (let k = 0; k < 8; k++) mesh.quad(ids[i - 1][k], ids[i][k], ids[i - 1][k + 1], ids[i][k + 1], true);
  };
  const HEAD = [[0.42, 0.5], [0.8, 0.375], [1.2, 0.25], [1.6, 0.125], [2, 0]];
  for (const { road, s, side, way, turns, bends } of ARROWS) {
    const middle = side * halfAt(road, s, side || 1) / 2, put = (rows, aside = 0) => paint(meshes.Edge, road, rows.map(([ahead, from, to]) => [s + way * ahead * ARROW / 4, middle + way * (aside + from), middle + way * (aside + to)]));
    // This one leaves to the right in a bend.
    if (bends) {
      const R = 0.75, W = 0.09, arc = h => [h, Math.sqrt(Math.max(0, (R - W) ** 2 - h * h)) - R, Math.sqrt(Math.max(0, (R + W) ** 2 - h * h)) - R];
      put([[-1.8, -W, W], [-1, -W, W], ...[0, 0.2, 0.4, 0.55, 0.66, 0.75, 0.82, 0.84].map(arc)]); put([[0.3, -R, -R], [0.75, -R - 0.95, -R], [1.2, -R, -R]]);
      continue;
    }
    put([...[-2, -1.4, -0.8, -0.2, 0.4].map(ahead => [ahead, -0.08, 0.08]), ...HEAD.map(([ahead, half]) => [ahead, -half, half])]);
    // The way to the right leaves the shaft below the head.
    if (turns) { put([[-0.88, -0.6, -0.08], [-0.72, -0.6, -0.08]]); put([[-1.2, -0.6, -0.6], [-0.8, -1.15, -0.6], [-0.4, -0.6, -0.6]]); }
  }
  paint(meshes.Edge, STOP.road, [0, 0.35].map(more => [STOP.at + more, 0.1, halfAt(STOP.road, STOP.at, 1) - lineIn(STOP.road) - LINE]));
  BARS.at.forEach((s, i) => {
    const [left, right] = [-1, 1].map(side => side * (halfAt(BARS.road, s, side) - lineIn(BARS.road) - LINE)), to = i === BARS.half ? 0 : right;
    for (const side of [-1, 1]) paint(Yellow, BARS.road, [0, 1].map(k => [s + side * (BARS.gap / 2 + k * BARS.wide), left, to]));
  });
  for (const s of MOUTH_BARS.at) for (const side of [-1, 1]) paint(Yellow, MOUTH_BARS.road, [0, 1].map(k => [s + side * (0.2 + k * 0.4), 0.5 - halfAt(MOUTH_BARS.road, s, -1), halfAt(MOUTH_BARS.road, s, 1) - 0.5]));
  for (const { road, from, to, double, aside: middle = () => 0 } of SOLID) for (const aside of double ? [-LINE, LINE] : [0]) {
    const count = Math.ceil(to - from);
    paint(meshes.Center, road, Array.from({ length: count + 1 }, (_, i) => { const s = from + (to - from) * i / count; return [s, middle(s) + aside - LINE / 2, middle(s) + aside + LINE / 2]; }));
  }
  // Broken lines where a small road gives way, across the lane that comes to the junction.
  for (const name of ROAD_NAMES) for (const end of [0, 1]) {
    if (isYellow(name) || isBare(name)) if (!(end && GIVES_WAY.has(name))) continue;
    const { length } = ROADS[name], from = s => end ? length - s : s, side = end ? 1 : -1;
    let s = 1;
    while (s < 40 && isTaken(name, ...(({ x, z }) => [x, z])(between(ROADS[name], from(s))), 0.7)) s += 0.25;
    // A short link that lies in its junctions from end to end has no place for one.
    if (name === 'tunnel' && !end || s > length) continue;
    // Both hands of a single lane come to it.
    for (let o = isWide(name) ? 0.4 : 0.6 - halfAt(name, from(s), -side); o < halfAt(name, from(s), side) - 1; o += 1) {
      const ids = [[0, 0], [0.35, 0], [0, 0.6], [0.35, 0.6]].map(([ahead, aside]) => { const { x, z, rx, rz } = between(ROADS[name], from(s + ahead)), at = side * (o + aside), px = x + rx * at, pz = z + rz * at; return meshes.Edge.point(px, roadSurfaceHeightAt(px, pz) + PAINT, pz); });
      meshes.Edge.quad(...ids, true);
    }
  }
  // Past a lay-by the edge line is broken: cars may cross it.
  const beside = ({ road, d, ox, oz }) => { if (road !== 'climb') return 0; const { rx, rz } = between(ROADS.climb, d); return laybyAt(d, ox * rx + oz * rz); };
  for (const { places } of outline(EDGE_LINE, 0.6, true)) for (const [mesh, wide] of [[meshes.Edge, LINE], [Yellow, YELLOW_LINE]]) strip(mesh, places, p => [-wide / 2, wide / 2].map(o => [o, p.y + PAINT]), i => {
    const { road, d, end } = places[i];
    if (isBare(road) || isInside(places[i]) || road === 'passage' && end) return false;
    // The strip between the two ways at the main road has a white one all round.
    return (isYellow(road) && !isParting(places[i].x, places[i].z)) === (mesh === Yellow) && (beside(places[i]) < 1 || Math.floor(d / 6) % 2 === 0);
  }, true);
  // Between the way up and the way down a white line goes on into the car park.
  const parted = pavedEdge().flatMap(({ noses }) => noses).find(({ ends }) => ends[0].road === 'yard' && ends[1].road === 'up');
  if (parted) {
    const [a, b] = parted.ends, ox = a.ox + b.ox, oz = a.oz + b.oz, long = Math.hypot(ox, oz), [ux, uz] = [-ox / long, -oz / long];
    const ids = Array.from({ length: PARTS + 1 }, (_, i) => [-LINE / 2, LINE / 2].map(o => { const x = parted.x + ux * i - uz * o, z = parted.z + uz * i + ux * o; return meshes.Edge.point(x, roadSurfaceHeightAt(x, z) + PAINT, z); }));
    for (let i = 1; i <= PARTS; i++) meshes.Edge.quad(ids[i - 1][0], ids[i][0], ids[i - 1][1], ids[i][1], true);
  }
  // Lines between the bays of the car park, from its outer edge inwards.
  const BAY = 2.6, LONG = 5;
  for (const { side, from, to, depth, ends } of LAYBYS.filter(({ bays }) => bays)) for (let d = from + ends + 1; d < to - ends; d += BAY) {
    const corner = (along, o) => { const { x, z, rx, rz } = between(ROADS.climb, along), across = side * (HALF + plazaExtra(d, side) - o), px = x + rx * across, pz = z + rz * across; return meshes.Edge.point(px, climbSurfaceAt(along, px, pz) + PAINT, pz); };
    if (laybyAt(d, side) > depth - 0.1) meshes.Edge.quad(...[[-1, LONG], [1, LONG], [-1, 0.5], [1, 0.5]].map(([s, o]) => corner(d + s * LINE / 2, o)), true);
  }
  edgesOf.set(ground, runs);
  liftPaint(Pavement, [meshes.Edge, meshes.Center, Yellow]);
  const plain = Object.fromEntries(Object.entries(meshes).map(([name, mesh]) => [name, mesh.build()]));
  const { Tunnel, TunnelShell, TunnelRoof, open: [Edge, Center] } = buildTunnels(pavedEdge(), plain.TunnelRoad, [plain.Edge, plain.Center]);
  return { ...plain, Edge, Center, Tunnel, TunnelShell, TunnelRoof };
}
