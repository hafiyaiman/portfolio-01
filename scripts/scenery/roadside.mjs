// Everything that stands beside the loop: signs, lamps, chevrons, rail posts, kilometre posts and cut slopes.
// climbRoadside.mjs uses the same shapes beside the climb. Distances are metres along a road. Offset + is the driver's left, because "right" of roadFrame points there.
import { Vector3 } from 'three';
import { readAccessor, readGlb } from '../lib/glb.mjs';
import { CLIMB_LENGTH, climbFrame, outsideClimb, TURNAROUND } from '../../components/game/environment/climb.ts';
import { SLOPES, slopeAt } from '../../components/game/environment/roadsideTable.ts';
import { ROUTE_LENGTH } from '../../components/game/environment/route.ts';
import { RING } from '../../components/game/environment/resortLines.ts';
import { halfAt, inTunnel, resortFrame, ROAD_NAMES, roadLength } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { SPLIT } from '../../components/game/environment/toll.ts';
import { isRoadsidePosition, LANE_WIDTH, nearestLoopPoint, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadFrame, roadSurfaceHeightAt, SPAWN_DISTANCE } from '../../components/game/environment/track.ts';
import { readGround, WALL_FOOT } from '../climb/ground.mjs';
import { buildRoads, LEDGE, railPosts } from '../climb/road.mjs';
import { CORES, createFlat } from './edges.mjs';
import { createAtlas, guideSize, hash } from './signs.mjs';

const COURSE = 'public/maps/genting/blender/course.glb';
export const LEFT = 1, RIGHT = -1;
const CLEARANCE = ROAD_WIDTH / 2 + 0.6;
export const UP = new Vector3(0, 1, 0), WHITE = [1, 1, 1];
/** A road to furnish. `at(d)` gives its frame, `start` is its first metre of the route; a closed road starts again at its end. `extra(d, side)` is the pavement added by a wall or a toll, `split(d)` the metres from the frame to the middle of the way its drivers use, `ground(d, side)` the part of it that is open ground between two ways, and `fall(d, side)` the metres the edge on that side lies below the frame. */
export const LOOP = { length: ROAD_LENGTH, start: CLIMB_LENGTH, closed: true, at: d => roadFrame((((d % ROAD_LENGTH) + ROAD_LENGTH) % ROAD_LENGTH) / ROAD_LENGTH) };
const at = LOOP.at;
const extraOf = (road, d, side) => road.extra?.(d, side) ?? 0;
/** Height of the pavement's edge on one side of a road. */
const levelOf = (road, d, side) => road.at(d).point.y - (road.fall?.(d, side) ?? 0);
/** A place `offset` metres from the centreline. Beyond the lanes it moves out with the edge of the pavement. */
export const beside = (road, d, offset) => {
  const { point, right } = road.at(d), side = Math.sign(offset);
  if (Math.abs(offset) >= ROAD_WIDTH / 2) point.y = levelOf(road, d, side);
  return point.addScaledVector(right, Math.abs(offset) < ROAD_WIDTH / 2 ? offset : offset + side * extraOf(road, d, side));
};
export const plan = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Whether a place keeps `clearance` metres from the centreline of the loop and of the climb. */
export const isClear = (p, clearance) => isRoadsidePosition(p, clearance) && outsideClimb(p.x, p.z) >= clearance - ROAD_WIDTH / 2;

/** Heights as built around loop and climb, and the footprints of the course. */
export async function readCourse(ground) {
  ground ??= await readGround();
  const { gltf, views } = await readGlb(COURSE);
  const { Verge } = buildRoads(ground), SIZE = 8, verges = new Map(), roofs = new Map(), landmarks = {};
  const corner = new Float64Array(9);
  function insert(bins, position, indices, offset = [0, 0, 0]) {
    for (let i = 0; i < indices.length; i += 3) {
      for (let v = 0; v < 3; v++) for (let axis = 0; axis < 3; axis++) corner[v * 3 + axis] = position[indices[i + v] * 3 + axis] + offset[axis];
      const triangle = Array.from(corner), low = k => Math.floor(Math.min(corner[k], corner[k + 3], corner[k + 6]) / SIZE), high = k => Math.floor(Math.max(corner[k], corner[k + 3], corner[k + 6]) / SIZE);
      for (let x = low(0); x <= high(0); x++) for (let z = low(2); z <= high(2); z++) {
        const key = `${x}:${z}`;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(triangle);
      }
    }
  }
  for (const node of gltf.nodes) {
    if (/^(building|Landmark)_/.test(node.name)) {
      for (const p of gltf.meshes[node.mesh].primitives) insert(roofs, readAccessor(gltf, views, p.attributes.POSITION), readAccessor(gltf, views, p.indices), node.translation);
      const { min, max } = gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION], [x, , z] = node.translation ?? [0, 0, 0];
      if (node.name.startsWith('Landmark')) landmarks[node.name] = new Vector3((min[0] + max[0]) / 2 + x, 0, (min[2] + max[2]) / 2 + z);
    }
  }
  insert(verges, Verge.positions, Verge.indices);
  function heights(bins, x, z) {
    const result = [];
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of bins.get(`${Math.floor(x / SIZE)}:${Math.floor(z / SIZE)}`) ?? []) {
      const area = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / area, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / area;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) result.push(ay * u + by * v + cy * (1 - u - v));
    }
    return result;
  }
  return {
    landmarks,
    ground,
    top: (x, z) => Math.max(ground.heightAt(x, z), ...heights(verges, x, z)),
    bottom: (x, z) => Math.min(ground.heightAt(x, z), ...heights(verges, x, z)),
    built: (x, z) => [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([dx, dz]) => heights(roofs, x + dx, z + dz).length > 0),
  };
}

// Slopes as roadsideTable.ts names them. `low`: a concrete wall with a drain. `anchored`: the same wall below a smooth face that leans back until it meets the hill, held by anchors. `tall`: two walls of rubble. `rock`: the steep part of the hill itself.
export const GRID = { width: 2.4, rise: 1.62, run: 1.13, toeWall: 0.9, offset: WALL_FOOT };
const MAX_ROWS = 6, MAX_FILL = 6;
/** Walls of rubble: height and thickness of each, turf between them, and the most the ground may lie below the road where there are two. */
const TALL = { rise: 1.5, thick: 0.35, step: 1, below: 1 };
/** Rock: degrees of ground that is bare stone, of ground beside the loop that may not stay bare and how far back, where a face may begin, and its greatest height. It lies `proud` of the ground, uneven by up to `rough`, and bulges take some of the height: `spare`. */
const ROCK = { steep: 40, bare: 52, near: 8, reach: 30, high: 12, proud: 0.15, rough: 0.25, spare: 1, step: 1.2 };

/** Rows of anchors that fit between a toe and the hill behind it. */
function fitRows(hill, foot) {
  let best = 0;
  for (let rows = 1; rows <= MAX_ROWS; rows++) {
    const crest = rows * GRID.run + 0.2, height = foot + rows * GRID.rise;
    let fill = 0;
    while (fill <= MAX_FILL && !(hill(crest + fill) >= height - 0.25)) fill += 0.4;
    if (fill <= MAX_FILL) best = rows;
    if (hill(crest) > height + 0.3) break;
  }
  return best;
}
/** Top edge of a wall or face: metres behind the toe, and height. */
const crestOf = ({ face, base, steps }, rows) => face === 'tall'
  ? [steps * (TALL.thick + TALL.step) - TALL.step - 0.12, base + steps * TALL.rise] : [rows * GRID.run + 0.2, base + GRID.toeWall + rows * GRID.rise];
/** Profile [distance behind the toe, height] of the turf that joins the top edge to the hill. */
function fillFor(node, rows) {
  const { hill, reach } = node, [crest, height] = crestOf(node, rows), profile = [[crest, height]];
  // The back of a wall that stands free is closed; behind it lies the ground.
  if (node.face === 'tall' && node.steps === 1) return [0, TALL.step].map((x, k) => [crest + x, hill(crest + x) + (k ? -0.05 : 0.05)]);
  let x = crest + 0.5;
  if (!rows && reach) x = crest + reach;
  else while (x < crest + MAX_FILL + 0.5 && hill(x) < height) x += 0.4;
  const y = hill(x) + 0.05, steps = Math.max(1, Math.round((x - crest) / 1.5));
  for (let k = 1; k <= steps; k++) {
    const at = crest + (x - crest) * k / steps, line = height + (y - height) * k / steps;
    // The turf covers every bump of the hill on its way, and its last edge lies just below the ground.
    profile.push([at, k === steps ? Math.min(y, hill(at) - 0.05) : Math.max(line, hill(at) + 0.05)]);
  }
  return profile;
}
/** Bays over which a wall sinks into the ground at both ends. */
const TAPER = 6, SUNK = 0.12;
/** Height of a point of the slope, `x` behind the toe: as planned, or towards the ends of the wall closer to the hill. */
const settle = (node, x, y) => node.stand === 1 ? y : y * node.stand + (node.hill(x) - SUNK) * (1 - node.stand);

/** Distance to the foot of the hill, from the centreline of a road without extra pavement, for each 5 m of the road; undefined where there is no cutting. */
function planToes(course, road, side, typeAt) {
  const raw = Array.from({ length: Math.ceil(road.length / 5) }, (_, i) => {
    if (typeAt(side, i * 5) !== 'anchored') return;
    const { point, right } = road.at(i * 5);
    point.y = levelOf(road, i * 5, side);
    for (let offset = GRID.offset; offset <= 20; offset += 0.8) {
      const hill = x => { const p = point.clone().addScaledVector(right, side * (offset + x + extraOf(road, i * 5, side))); return course.top(p.x, p.z); };
      if (Math.abs(hill(0) - point.y) < 5 && fitRows(hill, hill(0) + GRID.toeWall) >= 3) return offset;
    }
  });
  // A wall must not swing away from the road faster than 0.15 m per metre.
  return ease(raw.map((_, i) => between(raw, i)), 0.75);
}
/** Mean of a toe and its neighbours, where at least three of seven are found. */
function between(toes, i) {
  const found = toes.slice(Math.max(0, i - 3), i + 4).filter(v => v !== undefined);
  return found.length >= 3 ? found.reduce((a, b) => a + b, 0) / found.length : undefined;
}
/** Brings each toe as near to the road as its neighbours ask for: at most `swing` metres from one to the next. */
function ease(toes, swing) {
  const pull = (i, from) => { if (toes[i] !== undefined && toes[from] !== undefined) toes[i] = Math.min(toes[i], toes[from] + swing); };
  for (let i = 1; i < toes.length; i++) pull(i, i - 1);
  for (let i = toes.length - 2; i >= 0; i--) pull(i, i + 1);
  return toes;
}

/** The same for rock: where the ground first rises steeply. Beside the loop that is asked of every bank, and of the ends of an anchored row, whose face still lies low there. */
function planRock(course, road, side, typeAt) {
  const count = Math.ceil(road.length / 5), types = Array.from({ length: count }, (_, i) => typeAt(side, i * 5));
  const around = (list, i, reach) => list.slice(Math.max(0, i - reach), i + reach + 1);
  const isBank = i => road.closed && (types[i] === 'bank' || types[i] === 'anchored' && around(types, i, 2).includes('bank'));
  const scan = (d, row) => {
    const { point, right } = road.at(d), place = x => point.clone().addScaledVector(right, side * (GRID.offset + x + extraOf(road, d, side)));
    const hill = x => { const p = place(x); return course.top(p.x, p.z); };
    const rises = (x, limit) => { const p = place(x); return course.ground.steepness(p.x, p.z) > limit && hill(x + 0.5) > hill(x - 0.5) + 0.2; };
    let first;
    for (let x = 0; x <= (row ? ROCK.reach : ROCK.near); x += 0.5) {
      // A step in the ground is no rock face.
      if (!rises(x, ROCK.steep) || row && hill(x + 2) - hill(x) < 1.2) continue;
      first ??= x;
      if (!row && !rises(x, ROCK.bare)) continue;
      while (x >= 0.5 && rises(x - 0.5, ROCK.steep)) x -= 0.5;
      return { toe: GRID.offset + x, bare: true };
    }
    return first === undefined ? undefined : { toe: GRID.offset + first };
  };
  // The ground is built of 2 m squares, so steep ground comes and goes within a station. The nearest of it counts, or the foot would run up and down its teeth.
  const raw = types.map((type, i) => {
    if (type !== 'rock' && !isBank(i)) return;
    const found = [-2, -1, 0, 1, 2].map(k => scan(Math.max(0, Math.min(road.length - 0.1, i * 5 + k)), type === 'rock')).filter(Boolean), bare = found.filter(place => place.bare), near = bare.length ? bare : found;
    return near.length ? { toe: Math.max(GRID.offset, Math.min(...near.map(place => place.toe)) - 0.5), bare: bare.length > 0 } : undefined;
  });
  const toes = raw.map(found => found?.toe), nearest = raw.map((_, i) => Math.min(...around(toes, i, 1).filter(toe => toe !== undefined)));
  return ease(raw.map((found, i) => {
    // In a row of rock the face runs on past a gap in the steep ground, and a few steep metres alone make none.
    if (types[i] === 'rock') { const mean = between(toes, i); return mean && Math.min(mean, toes[i] ?? mean); }
    // On a bank it begins and ends one station before and after ground that may not stay bare, or two where that is rock too.
    if (!isBank(i) || !around(raw, i, found ? 2 : 1).some(other => other?.bare)) return;
    const near = around(nearest, i, 1).filter(Number.isFinite);
    return near.reduce((a, b) => a + b, 0) / near.length;
  }), 5);
}

/** Metres from the toe of a rock face to where the hill is flatter, or the face as high as it may be. */
function rockReach({ toe, out, hill, ground }, steepness) {
  let end = 0;
  for (let x = 0.4; x < ROCK.reach && hill(x) - ground < ROCK.high - ROCK.spare; x += 0.4) {
    if (steepness(toe.x + out.x * x, toe.z + out.z * x) > ROCK.steep && hill(x) > hill(x - 0.4)) end = x;
    // Before the steep ground there may lie some metres that are flatter, and within it a ledge.
    else if (x - end > (end ? 2 : 12)) break;
  }
  return end;
}
/**
 * The facets of a run of rock: { corners, parts }, where `parts` are places on the tile. Corners are shared, so no crack opens, and those with `edge` lie in the ground: foot, top and both ends.
 * `run` goes from left to right as seen from the road.
 */
function rockFacets(run, course) {
  const last = run.length - 2, columns = [], facets = [];
  run.forEach((a, i) => {
    const b = run[i + 1];
    // Half a bay to a column, and one close to either end, so that the face rises out of the ground at once.
    for (const s of !b ? [0] : i === 0 ? [0, 0.15, 0.5] : i === last ? [0, 0.5, 0.85] : [0, 0.5]) {
      const at = x => { const p = a.toe.clone().addScaledVector(a.out, x); return s ? p.lerp(b.toe.clone().addScaledVector(b.out, x), s) : p; };
      const hill = x => { const p = at(x); return course.top(p.x, p.z); }, sunk = !b || !i && !s, cover = s ? a.cover + (b.cover - a.cover) * s : a.cover;
      const put = (x, up, edge = true) => { const p = at(x); p.y = hill(x) + up; return { p, edge }; }, inner = [];
      const add = x => {
        const point = put(x, sunk ? -SUNK : 0, sunk);
        if (!sunk) {
          const slope = Math.atan2(hill(x + 0.3) - hill(x - 0.3), 0.6), away = ROCK.proud + ROCK.rough * hash(Math.round(point.p.x * 10), Math.round(point.p.z * 10), 977);
          point.p.addScaledVector(a.out, -Math.sin(slope) * away).y += Math.cos(slope) * away;
        }
        inner.push(point);
      };
      for (let x = 0, from = 0; x < cover - 0.6; from = x) { add(x); while (x < cover && Math.hypot(x - from, hill(x) - hill(from)) < ROCK.step) x += 0.1; }
      add(cover - 0.3);
      columns.push({ inner, foot: put(-0.5, -0.5), top: put(cover + 0.2, -0.15), at: i + s, out: a.out });
    }
  });
  for (let c = 0; c + 1 < columns.length; c++) {
    const a = columns[c], b = columns[c + 1], rows = Math.max(a.inner.length, b.inner.length), bay = Math.floor(a.at), turned = hash(bay >> 1, Math.round(run[0].toe.x), 987) > 0.5;
    const corner = (column, k) => k === 0 ? column.foot : k > rows ? column.top : column.inner[Math.min(k, column.inner.length) - 1];
    for (let row = 0; row <= rows; row++) {
      // Two bays and four steps show the tile once.
      const part = (column, k) => { const u = (bay % 2 + column.at - bay) / 2; return [turned ? 1 - u : u, 1 - (row % 4 + k) / 4]; };
      const corners = [corner(a, row), corner(b, row), corner(b, row + 1), corner(a, row + 1)], parts = [part(a, 0), part(b, 0), part(b, 1), part(a, 1)];
      for (const three of hash(c, row, 989) > 0.5 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]) {
        const [p, q, r] = three.map(k => corners[k].p), normal = q.clone().sub(p).cross(r.clone().sub(p));
        // One column may have fewer steps; and inside a tight bend the lines cross, where what turns over lies under its neighbours.
        if (normal.length() > 1e-3 && normal.y - normal.dot(a.out) > 0) facets.push({ corners: three.map(k => corners[k]), parts: three.map(k => parts[k]) });
      }
    }
  }
  // Each place where ground would show lifts the corners around it by their share. Nothing is ever lowered here, so one round is enough.
  for (const { corners } of facets) if (!corners.some(({ edge }) => edge)) {
    const [a, b, c] = corners.map(({ p }) => p), steps = Math.ceil(Math.max(plan(a, b), plan(b, c), plan(c, a)) / 0.08);
    for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) {
      const share = [i / steps, j / steps, 1 - (i + j) / steps], at = axis => a[axis] * share[0] + b[axis] * share[1] + c[axis] * share[2], under = course.top(at('x'), at('z')) + 0.04 - at('y');
      if (under > 0) { const sum = share.reduce((t, v) => t + v * v, 0); corners.forEach(({ p }, k) => { p.y += under * share[k] / sum; }); }
    }
  }
  // The edges go down until the ground hides them all the way from one point to the next.
  const bury = line => { for (let k = 0; k + 1 < line.length; k++) {
    const [a, b] = [line[k].p, line[k + 1].p], steps = Math.ceil(plan(a, b) / 0.1);
    let over = 0;
    for (let i = 0; i <= steps; i++) { const q = a.clone().lerp(b, i / (steps || 1)); over = Math.max(over, q.y + 0.1 - course.top(q.x, q.z)); }
    a.y -= over; b.y -= over;
  } };
  bury(columns.map(column => column.foot));
  bury(columns.map(column => column.top));
  for (const { foot, inner, top } of [columns[0], columns.at(-1)]) bury([foot, ...inner, top]);
  return facets;
}

/**
 * planSlopes(course, road, { typeAt, free }) -> { side, nodes, facets }[], with `facets` only for rock. `typeAt(side, d)` names the slope, `free` keeps places open.
 * A node has `toe`, `out` away from the road, `base`, `hill(x)`, `fill`, `rows` of anchors, `face`: 'low' | 'tall' | 'rock' | 'anchored', `cover`: metres behind the toe that the built face reaches, `half`: metres to either side that the node speaks for, `d` and `route`.
 */
export function planSlopes(course, road = LOOP, { typeAt = (side, d) => slopeAt(road.start + d, side), free = () => true } = {}) {
  const slopes = [], open = p => isClear(p, GRID.offset - 0.1) && outsideSideRoads(p.x, p.z) > 1.5 && !course.built(p.x, p.z);
  for (const side of [LEFT, RIGHT]) {
    const nodes = [], toes = planToes(course, road, side, typeAt), rock = planRock(course, road, side, typeAt);
    /** Face and distance of the toe at each 5 m: walls, and rock, which may begin before a wall has sunk into the ground. */
    const walls = toes.map((toe, i) => {
      const type = typeAt(side, i * 5);
      if (type === 'anchored') return toe === undefined ? undefined : { face: type, toe, least: 12 };
      return type === 'bank' || type === 'rock' && rock[i] !== undefined ? undefined : { face: type === 'tall' ? type : 'low', toe: GRID.offset, least: 12 };
    });
    const faces = rock.map((toe, i) => toe === undefined ? undefined : { face: 'rock', toe, least: typeAt(side, i * 5) === 'rock' ? 12 : 3 });
    for (const line of [walls, faces]) {
      let previous, face;
      for (let d = 0; d < road.length; d += 0.3) {
        const k = Math.floor(d / 5), from = line[k], to = road.closed ? line[(k + 1) % line.length] : line[k + 1];
        if (!from || from.face !== to?.face) { previous = undefined; continue; }
        if (face !== from.face) { face = from.face; previous = undefined; }
        const { point, right, tangent } = road.at(d), out = right.multiplyScalar(side), level = levelOf(road, d, side), start = from.toe + (to.toe - from.toe) * (d / 5 - k) + extraOf(road, d, side);
        let offset = start;
        const toe = new Vector3();
        do toe.copy(point).addScaledVector(out, offset); while (!isClear(toe, GRID.offset - 0.08) && (offset += 0.3) < start + 4);
        if (offset >= start + 4) { previous = undefined; continue; }
        if (previous) {
          const move = toe.clone().sub(previous).setY(0);
          // Inside a tight bend the offset line folds back on itself.
          if (move.dot(tangent) <= 0 || move.length() < GRID.width * 0.98) continue;
        }
        nodes.push({ d, route: road.start + d, face, least: from.least, toe, out, road: level, rows: 0, linked: !!previous && plan(toe, previous) < GRID.width * 1.5 });
        previous = toe;
      }
    }
    for (const node of nodes) {
      node.ground = course.top(node.toe.x, node.toe.z);
      node.hill = x => course.top(node.toe.x + node.out.x * x, node.toe.z + node.out.z * x);
    }
    const window = (i, reach) => nodes.slice(Math.max(0, i - reach), i + reach + 1).filter(other => other.face === nodes[i].face && Math.abs(other.d - nodes[i].d) < 25);
    nodes.forEach((node, i) => {
      if (node.face === 'rock') { node.base = node.ground; node.reached = rockReach(node, course.ground.steepness); return; }
      const near = window(i, 3);
      node.base = Math.max(near.reduce((sum, other) => sum + other.ground - other.road, 0) / near.length + node.road, node.ground - 0.35);
      node.base = Math.min(node.base, node.ground + 0.8);
      if (node.face === 'anchored') node.fitted = fitRows(node.hill, node.base + GRID.toeWall);
      if (node.face === 'tall') node.steps = node.base < node.road - TALL.below ? 1 : 2;
    });
    nodes.forEach((node, i) => {
      const at = x => node.toe.clone().addScaledVector(node.out, x), fits = x => open(at(x)) && Number.isFinite(node.hill(x));
      if (node.face === 'rock') {
        // The top edge runs even, and ends before a building or another road.
        const near = window(i, 2).map(other => Math.max(...window(nodes.indexOf(other), 2).map(({ reached }) => reached)));
        node.cover = near.reduce((a, b) => a + b, 0) / near.length;
        while (node.cover > node.reached && node.hill(node.cover) - node.ground > ROCK.high - ROCK.spare) node.cover -= 0.2;
        while (node.cover > 1 && !fits(node.cover + 0.2)) node.cover -= 0.1;
        node.open = node.cover > 1 && free(node.toe.x, node.toe.z) && fits(0);
        return;
      }
      if (node.face === 'anchored') {
        const near = window(i, 2).map(other => other.fitted).sort((a, b) => a - b);
        node.rows = near[near.length >> 1];
      }
      node.fill = fillFor(node, node.rows);
      node.open = (node.face !== 'anchored' || node.rows > 0) && free(node.toe.x, node.toe.z) && Math.abs(node.ground - node.road) < 5 && [0, node.fill[0][0], node.fill.at(-1)[0]].every(fits);
    });
    let run = [];
    const finish = () => {
      const last = run.length - 1;
      if (run.length && run.length >= run[0].least && (run[0].face !== 'anchored' || Math.max(...run.map(n => n.fitted)) >= 3)) {
        if (run[0].face === 'rock') {
          run.forEach(node => { node.fill = [[node.cover, node.hill(node.cover)], [node.cover + 0.2, node.hill(node.cover + 0.2) - 0.05]]; });
        } else {
          // Step down one row at a time, so no face ends as a cliff.
          run.forEach((node, i) => { node.rows = Math.min(node.rows, (run[i - 1]?.rows ?? 0) + 1); });
          for (let i = last; i >= 0; i--) run[i].rows = Math.min(run[i].rows, (run[i + 1]?.rows ?? 0) + 1);
          // Behind a wall the turf ends in an even line instead of following every bump of the hill.
          const reaches = run.map(node => { const fill = fillFor(node, 0); return fill.at(-1)[0] - fill[0][0]; });
          run.forEach((node, i) => { const near = reaches.slice(Math.max(0, i - 4), i + 5); node.reach = near.reduce((a, b) => a + b, 0) / near.length; });
          run.forEach((node, i) => {
            const t = Math.min(1, Math.min(i, last - i) / Math.min(TAPER, last / 2));
            node.stand = t * t * (3 - 2 * t);
            node.cover = node.face === 'tall' ? 2.5 : node.rows * GRID.run + 0.2;
            node.fill = fillFor(node, node.rows).map(([x, y]) => [x, settle(node, x, y)]);
          });
        }
        // Round the outside of a bend the lines spread out behind the toe.
        const top = node => node.toe.clone().addScaledVector(node.out, node.cover);
        run.forEach((node, i) => { node.half = Math.max(GRID.width * 0.75, ...[run[i - 1], run[i + 1]].filter(Boolean).map(other => plan(top(node), top(other)) / 2 + 0.05)); });
        slopes.push({ side, nodes: run, ...(run[0].face === 'rock' && { facets: rockFacets(side === LEFT ? run : run.toReversed(), course) }) });
      }
      run = [];
    };
    for (const node of nodes) {
      if (!node.open || run.length && (!node.linked || node.face !== run[0].face || node.steps !== run[0].steps)) finish();
      if (node.open) run.push(node);
    }
    finish();
  }
  return slopes;
}
/** Where stones may fall on a road: its rows of rock and of anchored faces, in its own metres. The warnings count them as three rows high. */
export const fallZones = road => SLOPES.filter(({ type, from }) => (type === 'rock' || type === 'anchored') && from >= road.start && from < road.start + road.length)
  .map(({ side, from, to }) => ({ side, from: from - road.start, to: to - road.start, rows: 3 }));

export function planBends(road = LOOP) {
  const STEP = 5, count = Math.floor(road.length / STEP), bends = [];
  const headings = Array.from({ length: count }, (_, i) => road.at(i * STEP).tangent), near = i => headings[road.closed ? (i + count) % count : Math.max(0, Math.min(count - 1, i))];
  let bend;
  for (let i = 0; i < count; i++) {
    const a = near(i - 2), b = near(i + 2);
    const turn = Math.atan2(a.z * b.x - a.x * b.z, a.x * b.x + a.z * b.z) / 4;
    if (Math.abs(turn) * 60 < STEP) { bend = undefined; continue; }
    if (!bend || Math.sign(turn) !== bend.side) bends.push(bend = { start: i * STEP, side: Math.sign(turn), angle: 0, radius: Infinity });
    bend.end = i * STEP;
    bend.angle += Math.abs(turn) * 180 / Math.PI;
    bend.radius = Math.min(bend.radius, STEP / Math.abs(turn));
  }
  return bends.filter(b => b.angle > 22);
}

/** Signs wider than this stand on two posts, each this share of the width from the middle. */
const WIDE = 2.5, SPREAD = 0.34;
// Panels are [face, width, height, shape]. Boards hang from the top of the sign downwards.
export const DIAMOND = face => [face, 1.75, 1.75, 'diamond'], PLATE = face => [face, 1.5, 0.6], ROUND = face => [face, 1.15, 1.15, 'round'];
const SERVICE = face => [face, 1.8, 2.25];

/** Drivers read a sign from the first distance to the second. */
const READ = [70, 15];
/** Whether a lamp post stands in front of a sign for drivers coming closer in either lane. */
const hides = (eyes, { p, normal, across, half }, post) => eyes.some(eye => {
  const depth = eye.clone().sub(p).dot(normal), near = depth - post.clone().sub(p).dot(normal), grown = depth / near;
  return near > 0.1 && grown > 1 && Math.abs(eye.clone().lerp(post, grown).sub(p).dot(across)) < half + 0.15 * grown * Math.max(1, plan(eye, p) / depth);
});
const readersOf = (road, d, heading) => {
  const eyes = [];
  for (let away = READ[1]; away <= READ[0]; away += 2.5) {
    const at = d - heading * away;
    if (road.closed || at >= 0 && at <= road.length) {
      // Not `beside`: where the ways lie apart the lane is farther out than half a road, but it is no roadside.
      const { point, right } = road.at(at);
      for (const lane of [-LANE_WIDTH / 2, 0, LANE_WIDTH / 2]) eyes.push(point.clone().addScaledVector(right, lane + heading * (road.split?.(at) ?? 0)));
    }
  }
  return eyes;
};

/**
 * Finds room for signs beside a road. `put` keeps them on open ground, clear of walls and of everything in `taken`, where no lamp hides them.
 * Lamps that have to go because a sign fits nowhere else are in `dropped`.
 */
export function signPlacer(course, road, slopes, taken, lamps, gap = 20) {
  const signs = [], guides = {}, dropped = new Set(), slopeToes = slopes.flatMap(s => s.nodes.map(n => n.toe));
  function put({ d, side = LEFT, heading = 1, panels, range = 40, exact = false, late = Infinity, bottom = 1.95, name }) {
    const width = Math.max(...panels.map(p => p[1])), half = width / 2, height = panels.reduce((sum, p) => sum + p[2] + 0.06, 0);
    // Beside the wide pavement of a toll nobody would see it: it moves to the nearest place before or after. `ground` is width that hides nothing, such as a lay-by's.
    const atToll = d => extraOf(road, d, side) - (road.ground?.(d, side) ?? 0) > SPLIT + 1, reach = atToll(d) ? Math.max(range, late < range ? 160 : 100) : range;
    for (const yields of [false, true]) for (let shift = 0; shift <= reach; shift = shift > 0 ? -shift : 4 - shift) {
      const distance = d + shift * -1;
      // A warning moves back rather than up to what it warns of.
      if (-shift * heading > late) continue;
      if (!road.closed && (distance < 0 || distance > road.length) || atToll(distance)) continue;
      const { point, right, tangent } = road.at(distance);
      point.y = levelOf(road, distance, side);
      // The nearest post stands 1 m behind the rail, and the board does not reach over it.
      const offset = side * (RAIL_OFFSET + Math.max(half + 0.35, (width > WIDE ? width * SPREAD : 0) + 1));
      const p = point.clone().addScaledVector(right, offset + side * extraOf(road, distance, side));
      const normal = tangent.clone().setY(0).multiplyScalar(-heading).addScaledVector(right, -side * 0.08).normalize();
      const across = UP.clone().cross(normal);
      const fits = [-half, 0, half].every(x => {
        const q = p.clone().addScaledVector(across, x), ground = course.top(q.x, q.z);
        return isClear(q, CLEARANCE + 0.1) && !course.built(q.x, q.z) && ground < point.y + 1 && ground > point.y - 4
          && slopeToes.every(toe => plan(toe, q) > 0.9);
      });
      if (!exact && !(fits && taken.every(t => plan(t.p, p) > t.r + half))) continue;
      const near = lamps.filter(lamp => !dropped.has(lamp) && plan(lamp.p, p) < READ[0] + 10), eyes = near.length ? readersOf(road, distance, heading) : [];
      const before = near.filter(lamp => hides(eyes, { p, normal, across, half }, lamp.p));
      if (before.length && !yields) continue;
      for (const lamp of before) dropped.add(lamp);
      signs.push({ name, d: distance, side, heading, p, normal, across, panels, bottom, height, width });
      taken.push({ p, r: exact ? 3 : gap });
      return true;
    }
    return false;
  }
  const guide = (name, d, rows, options) => {
    guides[name] = rows;
    const [width, height] = guideSize(rows).map(v => v / 116);
    if (!put({ name, d, panels: [[name, width, height]], range: 160, bottom: 2.1, ...options })) throw new Error(`No room for the sign ${name}`);
  };
  return { put, guide, signs, guides, dropped };
}
export const remaining = metres => metres < 950 ? `${Math.round(metres / 100) * 100} m` : `${Math.round(metres / 500) / 2} km`;

/** Metres from Sempah to the middle of Gohtong Jaya. */
export const GOHTONG = 8400;
/** Where climb and loop meet: degrees to the right from one road into another. The loop's start and the climb driven down lead away. */
export function forkTurn(from, into) {
  const heading = (road, d, way) => { const { x, z } = road(d).tangent; return Math.atan2(x * way, z * way) * 180 / Math.PI; };
  const NEAR = 5, arriving = { lap: heading(at, 0, 1), climb: heading(climbFrame, CLIMB_LENGTH, 1) };
  const leaving = { loopStart: heading(at, NEAR, 1), climb: heading(climbFrame, CLIMB_LENGTH - NEAR, -1) };
  const turn = Math.round((((arriving[from] - leaving[into]) % 360) + 540) % 360 - 180);
  return Math.abs(turn) < 20 ? 'ahead' : turn;
}

/** Warnings before bends: a double bend, a hairpin or a sharp bend. */
export function putBendSigns(put, bends, from) {
  const hairpins = bends.filter(b => b.angle > 95 && b.radius < 40);
  let covered = 0;
  bends.forEach((bend, i) => {
    if (bend.start < covered || bend.start < from) return;
    const hand = bend.side === LEFT ? 'Left' : 'Right', hairpin = hairpins.includes(bend), following = [bend];
    for (const next of bends.slice(i + 1)) if (next.start - following.at(-1).end < 90 && next.side !== following.at(-1).side) following.push(next); else break;
    if (!hairpin && following.length >= 3) {
      put({ late: 16, name: `winding${hand}`, d: bend.start - 60, panels: [DIAMOND(`winding${hand}`)] });
      covered = hairpins.find(h => following.includes(h))?.start ?? following.at(-1).end;
    } else if (hairpin || bend.angle > 42) {
      put({ late: 16, name: hairpin ? `hairpin${hand}` : `bend${hand}`, d: bend.start - 60, panels: [DIAMOND(hairpin ? `hairpin${hand}` : `bend${hand}`), PLATE('sharpBend')] });
      covered = bend.end;
    }
  });
  return hairpins;
}

function planSigns(course, slopes, zones, taken, lamps) {
  const lap = Array.from({ length: Math.ceil(ROAD_LENGTH / 10) }, (_, i) => at(i * 10).point);
  const nearest = p => lap.reduce((best, q, i) => plan(p, q) < plan(p, lap[best]) ? i : best, 0) * 10;
  const heightAt = d => lap[Math.floor(((d + ROAD_LENGTH) % ROAD_LENGTH) / 10) % lap.length].y;
  const { landmarks } = course, { put, guide, signs, guides, dropped } = signPlacer(course, LOOP, slopes, taken, lamps);
  const pagoda = nearest(landmarks.Landmark_ChinSwee_Pagoda), tower = nearest(landmarks.Landmark_FirstWorld_Tower_1), grand = nearest(landmarks.Landmark_GentingGrand_Crown);
  const toward = (d, target) => { const { point, right } = at(d); return target.clone().sub(point).dot(right) > 0 ? 'left' : 'right'; };
  const distances = (d, ...places) => places.map(([place, target]) => ({ place, distance: remaining(target - d) }));
  const ahead = (...places) => places.map(place => ({ place, direction: 'ahead' }));
  const chinSwee = ['Chin Swee', pagoda], resort = ['Genting Highlands', grand], firstWorld = ['First World', tower];

  put({ name: 'welcome', d: SPAWN_DISTANCE + 35, side: RIGHT, exact: true, bottom: 2.2, panels: [['welcome', 6.2, 2.39]] });
  guide('guideStart', 650, distances(650, chinSwee, resort, firstWorld));
  guide('guideChinSwee', pagoda - 130, [{ place: 'Chin Swee', direction: toward(pagoda, landmarks.Landmark_ChinSwee_Pagoda) }]);
  guide('guideClimb', 2620, distances(2620, resort, firstWorld));
  guide('guideResort', grand - 130, [{ place: 'Genting Highlands', direction: 'ahead' }, { place: 'First World', direction: 'ahead' }]);
  guide('guideFirstWorld', tower - 90, [{ place: 'First World', direction: toward(tower, landmarks.Landmark_FirstWorld_Tower_1) }]);
  // Where the small roads leave. Both ways to SkyAvenue share one picture, or the atlas would need another thousand rows.
  for (const [name, road, end, place] of [['guidePark', 'park', 0, 'Theme Park'], ['guideSky', 'sky', 0, 'SkyAvenue'], ['guideSky', 'link', 1, 'SkyAvenue']]) {
    const mouth = s => { const { x, z } = resortFrame(road, end ? roadLength(road) - s : s); return new Vector3(x, 0, z); }, d = nearestLoopPoint(mouth(0).x, mouth(0).z).distance, direction = toward(d, mouth(25));
    if (guides[name] && guides[name][0].direction !== direction) throw new Error(`${name} points two ways`);
    guide(name, d - 90, [{ place, direction }], { late: 20 });
  }
  guide('guideDown', 5750, ahead('Awana', 'Gohtong Jaya', 'Genting Sempah', 'Kuala Lumpur'));
  guide('guideValley', 7700, ahead('Gohtong Jaya', 'Genting Sempah', 'Kuala Lumpur'));
  // Ahead ends at the fork, so this sign counts the metres down the climb and the next one points.
  guide('guideExit', 9350, distances(9350, ['Gohtong Jaya', ROAD_LENGTH + CLIMB_LENGTH - GOHTONG], ['Genting Sempah', ROAD_LENGTH + CLIMB_LENGTH]));
  const down = from => ['Gohtong Jaya', 'Kuala Lumpur'].map(place => ({ place, direction: forkTurn(from, 'climb') }));
  guide('forkLap', ROAD_LENGTH - 90, [{ place: 'Chin Swee', direction: forkTurn('lap', 'loopStart') }, ...down('lap')], { range: 40 });
  // The real loop is one-way: up one road and down the other. Whoever turns round meets these.
  const back = { side: RIGHT, heading: -1 };
  for (const d of [330, 1700, 3000, 4300, 5600, 6900, 8200, 9400, ROAD_LENGTH - 45]) {
    if (!put({ name: 'noEntry', d, panels: [ROUND('noEntry'), PLATE('noEntryText')], range: 200, ...back })) throw new Error(`No room for the no-entry sign at ${d}`);
  }
  if (!put({ name: 'oneWay', d: 150, panels: [['oneWay', 3.4, 1.38]], range: 120, bottom: 2.1 })) throw new Error('No room for the one-way sign');
  put({ name: 'parking', d: tower - 180, panels: [SERVICE('parking')], range: 80 });
  put({ name: 'cableCar', d: tower + 130, panels: [SERVICE('cableCar')], range: 80 });
  put({ name: 'fuel', d: 9120, panels: [SERVICE('fuel')], range: 120 });

  const bends = planBends(), hairpins = putBendSigns(put, bends, SPAWN_DISTANCE + 60);
  const spaced = (gap, test, place) => {
    for (let d = SPAWN_DISTANCE + 60, last = -Infinity; d < ROAD_LENGTH; d += 10) if (d - last >= gap && test(d)) { place(d); last = d; }
  };
  const grade = d => (heightAt(d + 160) - heightAt(d)) / 160;
  spaced(1500, d => d > 560 && grade(d) > 0.11, d => put({ name: 'climb', d: d - 30, panels: [DIAMOND('climb')] }));
  spaced(900, d => grade(d) < -0.115, d => put({ name: 'descent', d: d - 30, panels: [DIAMOND('descent'), PLATE('lowGear')] }));
  const turning = d => bends.reduce((sum, b) => sum + (b.start > d && b.start < d + 260 ? b.angle : 0), 0);
  spaced(1500, d => grade(d) < -0.05 && turning(d) > 150, d => put({ name: 'slippery', d: d - 40, panels: [DIAMOND('slippery'), PLATE('slipperyRoad')], range: 60 }));
  const cuts = zones.map(zone => zone.from);
  spaced(600, d => cuts.some(cut => cut - d > 40 && cut - d <= 50), d => put({ name: 'rocks', d, panels: [DIAMOND('rocks')], range: 60 }));
  const heights = lap.map(p => p.y), low = Math.min(...heights), mist = low + 0.74 * (Math.max(...heights) - low);
  let first = true;
  spaced(1300, d => heightAt(d) > mist, d => {
    if (first) put({ name: 'fogBoard', d, panels: [['fogBoard', 3.4, 1.38]], range: 120 });
    else put({ name: 'fog', d, panels: [DIAMOND('fog'), PLATE('fogArea')], range: 80 });
    first = false;
  });
  for (const d of [560, 1850, 3300, 6500, 8250, 9800]) put({ name: 'slowDown', d, panels: [['slowDown', 3.4, 1.38]], range: 120 });
  put({ name: 'limit60', d: 304, panels: [ROUND('limit60')] });
  put({ name: 'limit30', d: tower - 260, panels: [ROUND('limit30')], range: 80 });
  put({ name: 'limit60', d: tower + 320, panels: [ROUND('limit60')], range: 80 });
  spaced(700, d => hairpins.some(h => h.start - d > 100 && h.start - d <= 110), d => put({ name: 'limit40', d, panels: [ROUND('limit40')], range: 40 }));
  return { signs, guides, lamps: lamps.filter(lamp => !dropped.has(lamp)), places: { pagoda, tower, grand } };
}

/** Street lamps on the driver's left, 55 m apart. */
export function planLamps(road = LOOP, from = 20, to = road.length) {
  return Array.from({ length: Math.ceil((to - from) / 55) }, (_, i) => from + i * 55)
    .map(d => ({ d, p: beside(road, d, RAIL_OFFSET + 1.05), inward: road.at(d).right.negate() }))
    .filter(({ p }) => isClear(p, CLEARANCE));
}

/** Street lamps along the small roads round the resort, 45 m apart, where no building or tunnel takes their place. */
export function planSideLamps(course) {
  const lamps = [], GAP = 45;
  // The way out at the main road has none in reality.
  for (const name of [...ROAD_NAMES, 'ring'].filter(name => name !== 'rampOut')) for (let s = GAP / 2; s < roadLength(name); s += name === 'ring' ? 10 : GAP) {
    if (inTunnel(name, s - 4) || inTunnel(name, s + 4)) continue;
    const { x, z, rx, rz } = resortFrame(name, s);
    for (const side of [1, -1]) {
      const away = halfAt(name, s, side) - ROAD_WIDTH / 2 + RAIL_OFFSET + 1.05;
      const p = new Vector3(x + rx * away * side, 0, z + rz * away * side);
      // The island in the middle stays free.
      if (Math.hypot(p.x - RING.x, p.z - RING.z) < RING.radius || !isClear(p, CLEARANCE) || course.built(p.x, p.z) || lamps.some(other => plan(other.p, p) < 25)) continue;
      p.y = roadSurfaceHeightAt(x, z);
      lamps.push({ road: name, d: s, p, inward: new Vector3(-rx * side, 0, -rz * side) });
      break;
    }
  }
  return lamps;
}

/** Lamps with an arm over each way, on the wall between them. `free(d)` tells where one may stand. */
export function planTwinLamps(road, from, to, free) {
  return Array.from({ length: Math.ceil((to - from) / 55) }, (_, i) => from + i * 55).filter(free).map(d => {
    const { point, right, tangent } = road.at(d);
    return { d, p: point, twin: { right, tangent: tangent.setY(0).normalize() } };
  });
}

/** One of them on a foot at the top of the wall. `arms` are the sides it lights. On a lower wall its pole goes on `low` metres below the foot, and nothing else changes. */
export function putTwinLamp(mesh, foot, right, tangent, arms = [-1, 1], low = 0) {
  const STEEL = [0.62, 0.65, 0.66], up = y => foot.clone().addScaledVector(UP, y);
  mesh.tube([up(-low), up(8.2)], [0.1 + low * 0.04 / 8.2, 0.06], 6, 'metal', STEEL, right);
  mesh.lamps.push({ p: up(8.85), arms: arms.map(s => up(8.8).addScaledVector(right, s * 2.1)) });
  for (const s of arms) {
    const arm = (x, y) => up(y).addScaledVector(right, s * x);
    mesh.tube([arm(0, 8.1), arm(0.5, 8.6), arm(1.8, 8.9)], [0.05, 0.045, 0.04], 5, 'metal', STEEL, tangent);
    mesh.box({ origin: arm(2.1, 8.9), x: right, z: tangent }, [-0.4, 0.4], [-0.07, 0.05], [-0.13, 0.13], 'white', [0.5, 0.52, 0.52]);
  }
}

/** Boards along the outside of each bend, where drivers look. A deep drop beside the road puts them on its concrete edge. */
export function planChevrons(course, road = LOOP, { from = 25, taken = [], gap = 5 } = {}) {
  const chevrons = [], turnAt = d => {
    const a = road.at(d - 10).tangent, b = road.at(d + 10).tangent;
    return a.dot(b) >= 0.97 ? 0 : a.x * b.z - a.z * b.x > 0 ? RIGHT : LEFT;
  };
  for (let d = from; d < road.length - 25; d += 8) {
    const turn = turnAt(d);
    if (!turn) continue;
    const point = { y: levelOf(road, d, -turn) };
    let p = beside(road, d, -turn * (RAIL_OFFSET + 1.65)), foot;
    if (!road.closed && course.top(p.x, p.z) < point.y - 3) { p = beside(road, d, -turn * EDGE); foot = point.y - 0.4; }
    const normal = road.at(d - 24).point.sub(p).setY(0).normalize();
    if (!isClear(p, foot === undefined ? CLEARANCE + 0.5 : EDGE - 0.15) || course.built(p.x, p.z) || chevrons.some(other => plan(other.p, p) < 5) || taken.some(other => plan(other.p, p) < gap)) continue;
    chevrons.push({ d, p, road: point.y, turn, size: 1.25, normal, across: UP.clone().cross(normal), foot });
  }
  return chevrons;
}
/** Middle of the concrete ledge behind the rail, from the centreline. */
export const EDGE = LEDGE - 0.2;

/** Posts of the drawn rail beside one road; the turning circle belongs to the climb, every small road to the loop. Where it runs is known once the roads are built. */
export const planRailPosts = (name, ground) => buildRoads(ground) && railPosts().filter(({ road }) => ['climb', 'circle'].includes(road) === (name !== 'loop'));

/** Kilometres from Genting Sempah, up the climb and round the loop. */
export const KILOMETRES = Math.floor(ROUTE_LENGTH / 1000);
let summit;
function summitDistance() {
  if (summit === undefined) for (let d = 0, highest = -Infinity; d < ROAD_LENGTH; d += 25) { const { y } = at(d).point; if (y > highest) { highest = y; summit = CLIMB_LENGTH + d; } }
  return summit;
}
/** Posts of kilometres `from` to `to`; `start` is the road's own distance from Sempah. */
export function planKilometrePosts(course, road, start, from, to, side = RIGHT) {
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const km = from + i, d = km * 1000 - start, { point, right, tangent } = road.at(d);
    if (km) point.y = levelOf(road, d, side);
    // Kilometre 0 stands outside the turning circle.
    const p = beside(road, d, km ? side * (RAIL_OFFSET + 0.75) : -TURNAROUND - 1.5);
    const normal = tangent.clone().negate().addScaledVector(right, -side * 0.35).setY(0).normalize(), across = UP.clone().cross(normal), ground = [];
    for (const x of [-0.48, 0.48]) for (const z of [-0.34, 0.34]) {
      const q = p.clone().addScaledVector(across, x).addScaledVector(normal, z);
      ground.push(course.top(q.x, q.z), course.bottom(q.x, q.z));
    }
    p.y = Math.min(...ground) - 0.08;
    const ahead = summitDistance() - km * 1000;
    // The plinth is tall enough to show the painted face above the guardrail.
    return { km, d, p, normal, across, major: km % 5 === 0, footing: Math.max(Math.max(...ground) - p.y + 0.14, point.y + 0.6 - p.y),
      summitKm: Math.round((ahead < 0 ? ahead + ROAD_LENGTH : ahead) / 1000) };
  });
}

/** planRoadside() -> { course, slopes, zones, signs, guides, lamps, chevrons, railPosts, kilometrePosts }: where everything stands. */
export async function planRoadside(ground) {
  const course = await readCourse(ground), slopes = planSlopes(course), zones = fallZones(LOOP);
  const lamps = planLamps(LOOP, 20, 20 + Math.floor(ROAD_LENGTH / 55) * 55), chevrons = planChevrons(course);
  const kilometrePosts = planKilometrePosts(course, LOOP, CLIMB_LENGTH, Math.ceil(CLIMB_LENGTH / 1000), KILOMETRES);
  const taken = [...lamps.map(({ p }) => ({ p, r: 2 })), ...chevrons.map(({ p }) => ({ p, r: 3 })), ...kilometrePosts.map(({ p }) => ({ p, r: 3 }))];
  const sideLamps = planSideLamps(course);
  taken.push(...sideLamps.map(({ p }) => ({ p, r: 2 })));
  const planned = planSigns(course, slopes, zones, taken, lamps);
  return { course, slopes, zones, chevrons, kilometrePosts, railPosts: planRailPosts('loop', course.ground), ...planned, lamps: [...planned.lamps, ...sideLamps] };
}

/** Collects flat-shaded quads. Corners run anticlockwise from bottom left as seen from the front. */
export class Mesh {
  /** Heads of the double-armed lamps, for build-lamps.mjs: { p, arms }. */
  lamps = [];
  positions = []; normals = []; uvs = []; colors = []; indices = [];
  /** Turf has no picture here: it is painted like the ground it ends on. */
  turf = { positions: [], normals: [], indices: [] };
  constructor(uv) { this.uv = uv; }
  face(points, uvs, color = WHITE, normals) {
    const start = this.positions.length / 3, flat = points[1].clone().sub(points[0]).cross(points.at(-1).clone().sub(points[0])).normalize();
    points.forEach((p, i) => {
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(...(normals?.[i] ?? flat).toArray());
      this.uvs.push(...uvs[i]);
      this.colors.push(...(Array.isArray(color[0]) ? color[i] : color));
      if (i > 1) this.indices.push(start, start + i - 1, start + i);
    });
  }
  /** part is [left, top, right, bottom] of the tile, from 0 to 1. */
  quad(points, tile, color, part = [0, 0, 1, 1], normals) {
    const { u0, v0, u1, v1 } = this.uv[tile], u = t => u0 + (u1 - u0) * t, v = t => v0 + (v1 - v0) * t, [l, t, r, b] = part;
    this.face(points, [[u(l), v(b)], [u(r), v(b)], [u(r), v(t)], [u(l), v(t)]], color, normals);
  }
  /** Upright box around a frame: x across, y up, z towards the reader. */
  box({ origin, x, z }, [x0, x1], [y0, y1], [z0, z1], tile, color, { front = tile, skip = '', normals } = {}) {
    const p = (a, b, c) => origin.clone().addScaledVector(x, a).addScaledVector(UP, b).addScaledVector(z, c);
    this.quad([p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], front, front === tile ? color : WHITE, undefined, normals);
    this.quad([p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0)], tile, color);
    this.quad([p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)], tile, color);
    this.quad([p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1)], tile, color);
    if (!skip.includes('top')) this.quad([p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0)], tile, color);
    if (!skip.includes('bottom')) this.quad([p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)], tile, color);
  }
  /** Round tube through centres; reference is any direction that is never parallel to the tube. */
  tube(centres, radii, sides, tile, color, reference) {
    const rings = centres.map((c, i) => {
      const along = centres[Math.min(i + 1, centres.length - 1)].clone().sub(centres[Math.max(i - 1, 0)]).normalize();
      const a = reference.clone().cross(along).normalize(), b = along.clone().cross(a);
      return Array.from({ length: sides + 1 }, (_, k) => {
        const angle = k / sides * Math.PI * 2, normal = a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
        return { p: c.clone().addScaledVector(normal, radii[i]), normal };
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const ring = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
      this.quad(ring.map(r => r.p), tile, color, [k / sides, 0, (k + 1) / sides, 1], ring.map(r => r.normal));
    }
  }
  data() {
    return { positions: Float32Array.from(this.positions), normals: Float32Array.from(this.normals), uvs: Float32Array.from(this.uvs), colors: Float32Array.from(this.colors), indices: Uint32Array.from(this.indices) };
  }
}

const vertical = (p, y0, y1) => [new Vector3(p.x, y0, p.z), new Vector3(p.x, y1, p.z)];

// Real signs are retroreflective. Normals tilted to the sky keep the faces bright when the sun is behind them.
const bright = normal => normal.clone().addScaledVector(UP, 0.7).normalize();

export function buildSigns(mesh, signs, course) {
  for (const { p, normal, across, panels, bottom, height, width } of signs) {
    const road = p.y, frame = { origin: new Vector3(p.x, 0, p.z), x: across, z: normal };
    const wide = width > WIDE, warning = panels[0][3] === 'diamond' || panels[0][3] === 'round' || /slowDown|fogBoard/.test(panels[0][0]);
    const top = road + bottom + height;
    for (const x of wide ? [-width * SPREAD, width * SPREAD] : [0]) {
      const foot = p.clone().addScaledVector(across, x).addScaledVector(normal, -0.09), y0 = course.bottom(foot.x, foot.z) - 0.3;
      if (warning) {
        const post = { origin: new Vector3(foot.x, 0, foot.z), x: across, z: normal };
        for (let y = y0; y < top - 0.2; y += 2.4) mesh.box(post, [-0.05, 0.05], [y, Math.min(top - 0.2, y + 2.4)], [-0.04, 0.05], 'stripes', WHITE, { skip: 'top bottom' });
      } else mesh.tube(vertical(foot, y0, top - 0.1), [0.075, 0.075], 6, 'metal', [0.8, 0.82, 0.82], across);
    }
    let y = top;
    for (const [face, w, h, shape] of panels) {
      const middle = y - h / 2, point = (a, b, c) => frame.origin.clone().addScaledVector(across, a * w / 2).addScaledVector(UP, middle + b * h / 2).addScaledVector(normal, c);
      if (shape) {
        const corners = shape === 'diamond' ? [[0, -1], [1, 0], [0, 1], [-1, 0]] : Array.from({ length: 16 }, (_, k) => [Math.sin(k / 8 * Math.PI), -Math.cos(k / 8 * Math.PI)]);
        const { u0, v0, u1, v1 } = mesh.uv[face];
        mesh.face(corners.map(([a, b]) => point(a, b, 0.02)), corners.map(([a, b]) => [u0 + (u1 - u0) * (a + 1) / 2, v1 - (v1 - v0) * (b + 1) / 2]), WHITE, corners.map(() => bright(normal)));
        const plain = mesh.uv.back;
        mesh.face(corners.toReversed().map(([a, b]) => point(a, b, -0.02)), corners.map(([a, b]) => [plain.u0 + (plain.u1 - plain.u0) * (a + 1) / 2, plain.v0 + (plain.v1 - plain.v0) * (b + 1) / 2]));
      } else mesh.box(frame, [-w / 2, w / 2], [y - h, y], [-0.03, 0.02], 'back', WHITE, { front: face, normals: Array(4).fill(bright(normal)) });
      y -= h + 0.06;
    }
  }
}

function buildChevrons(mesh, chevrons, course) {
  for (const { p, road, normal, across, turn, size, foot: grounded } of chevrons) {
    const frame = { origin: new Vector3(p.x, 0, p.z), x: across, z: normal }, foot = grounded ?? course.bottom(p.x, p.z) - 0.3, base = Math.max(road, course.top(p.x, p.z)) + 0.95;
    mesh.box(frame, [-0.05, 0.05], [Math.max(foot, base - 2.4), base + 1], [-0.13, -0.04], 'stripes', WHITE, { skip: 'bottom' });
    if (foot < base - 2.4) mesh.box(frame, [-0.05, 0.05], [foot, base - 2.4], [-0.13, -0.04], 'stripes', WHITE, { skip: 'top bottom' });
    const start = mesh.uvs.length;
    mesh.box(frame, [-0.42 * size, 0.42 * size], [base, base + 1.05 * size], [-0.03, 0.02], 'back', WHITE, { front: 'chevron', normals: Array(4).fill(bright(normal)) });
    // The tile points right. Swapping the sides of this plain arrow turns it left.
    if (turn === LEFT) { const { u0, u1 } = mesh.uv.chevron; for (let i = start; i < start + 8; i += 2) mesh.uvs[i] = u0 + u1 - mesh.uvs[i]; }
  }
}

function buildLamps(mesh, lamps, course) {
  const STEEL = [0.86, 0.88, 0.88];
  for (const { p, inward, twin } of lamps) {
    if (twin) { putTwinLamp(mesh, p.clone().setY(p.y + 0.6), twin.right, twin.tangent, twin.arms, twin.low); continue; }
    const along = UP.clone().cross(inward), base = course.bottom(p.x, p.z), foot = course.top(p.x, p.z), frame = { origin: new Vector3(p.x, 0, p.z), x: along, z: inward };
    const point = (x, y) => new Vector3(p.x, foot + y, p.z).addScaledVector(inward, x);
    // The arm stops above the kerb line, shorter where another leg of the road is near.
    const reach = [1.06, 0.8, 0.5].find(x => isClear(point(x, 0), CLEARANCE + 0.03) && [-0.13, 0.13].every(y => isClear(point(x, 0).addScaledVector(along, y), CLEARANCE + 0.03))) ?? 0.3;
    mesh.box(frame, [-0.24, 0.24], [base - 0.2, foot + 0.16], [-0.24, 0.24], 'concrete', WHITE, { skip: 'bottom' });
    const arm = [[0.03, 8.3], [0.1, 8.62], [0.24, 8.88], [0.42, 9.02], [0.6, 9.08]].map(([x, y]) => point(x * reach / 1.06, y));
    mesh.tube([point(0, 0.1), point(0, 1.3), point(0, 7.9), ...arm], [0.125, 0.115, 0.062, 0.05, 0.046, 0.042, 0.04, 0.04], 8, 'metal', STEEL, along);
    mesh.box({ ...frame, origin: new Vector3(p.x, foot, p.z) }, [-0.06, 0.06], [0.75, 1.25], [0.1, 0.13], 'metal', [0.6, 0.62, 0.62], { skip: 'bottom' });
    const head = { ...frame, origin: new Vector3(p.x, foot + 9.02, p.z) };
    mesh.box(head, [-0.13, 0.13], [0, 0.11], [reach * 0.42, reach], 'metal', [0.62, 0.64, 0.65], { skip: 'bottom' });
    const q = (x, z) => head.origin.clone().addScaledVector(along, x).addScaledVector(inward, z);
    mesh.quad([q(-0.13, reach * 0.42), q(0.13, reach * 0.42), q(0.13, reach), q(-0.13, reach)], 'white', [0.92, 0.9, 0.8]);
  }
}

function buildRailPosts(mesh, posts) {
  for (const [i, { p, out, tangent, side, open }] of posts.entries()) {
    if (open) continue;
    const z = out.clone().negate(), x = UP.clone().cross(z);
    if (![0.06, 0.2].every(r => [-0.06, 0.06].every(s => isClear(p.clone().addScaledVector(out, r).addScaledVector(x, s), CLEARANCE - 0.02)))) continue;
    mesh.box({ origin: p, x, z }, [-0.06, 0.06], [-0.6, 0.77], [-0.2, -0.06], 'metal', [0.72, 0.75, 0.75], { skip: 'bottom' });
    if (i % 2) continue;
    const facing = tangent.clone().setY(0).negate().normalize(), across = UP.clone().cross(facing), o = p.clone().addScaledVector(out, 0.1);
    const q = (a, b) => o.clone().addScaledVector(across, a).addScaledVector(UP, b);
    mesh.quad([q(-0.05, 0.77), q(0.05, 0.77), q(0.05, 0.92), q(-0.05, 0.92)], 'white', side > 0 ? [0.75, 0.03, 0.02] : [0.95, 0.9, 0.75]);
  }
}

function buildKilometrePosts(mesh, posts) {
  for (const { km, p, normal, across, major, footing } of posts) {
    const height = major ? 1.86 : 1.4, face = major ? 1.52 : 1.24, frame = { origin: p, x: across, z: normal };
    mesh.box(frame, [-0.48, 0.48], [-0.25, footing], [-0.34, 0.34], 'concrete', WHITE, { skip: 'bottom' });
    mesh.box(frame, [-0.34, 0.34], [footing, footing + height], [-0.12, 0.12], 'concrete', [1.45, 1.45, 1.4].map(v => Math.min(1, v)), { skip: 'bottom' });
    const y = footing + 0.06, q = (a, b) => p.clone().addScaledVector(across, a).addScaledVector(UP, b).addScaledVector(normal, 0.13);
    mesh.quad([q(-0.3, y), q(0.3, y), q(0.3, y + face), q(-0.3, y + face)], `km${km}`);
  }
}

/** Metres from a wall or face to its plain core. */
const INSET = 0.04;
/** Everything of a slope that is built: drain and wall with what the face asks for above them, or rock. Behind the front of every wall and face stands a plain core in `flat`, which carries the turf far away. */
function buildSlope(mesh, flat, { side, nodes, facets }, seed) {
  // Read from the road, the wall runs left to right: forwards on the left side, backwards on the right.
  const line = side === LEFT ? nodes : nodes.toReversed(), { face } = nodes[0];
  const at3 = (node, x, y) => new Vector3(node.toe.x + node.out.x * x, y, node.toe.z + node.out.z * x);
  /** Part of a tile, from 0 to 1 across and down it, on any number of corners. */
  const patch = (points, tile, parts, color) => { const { u0, v0, u1, v1 } = mesh.uv[tile]; mesh.face(points, parts.map(([s, t]) => [u0 + (u1 - u0) * s, v0 + (v1 - v0) * t]), color); };
  /** Turf between two profiles of any number of points. */
  function putTurf(a, b) {
    const reach = line => line.map(p => plan(p, line[0]) / plan(line.at(-1), line[0])), [s, t] = [reach(a), reach(b)];
    for (let i = 0, k = 0; i + 1 < a.length || k + 1 < b.length;) {
      const left = k + 1 === b.length || i + 1 < a.length && s[i + 1] <= t[k + 1], points = left ? [a[i], b[k], a[i + 1]] : [a[i], b[k], b[k + 1]];
      const [c, d, e] = points, normal = d.clone().sub(c).cross(e.clone().sub(c)).normalize(), { positions, normals, indices } = mesh.turf;
      // Inside a tight bend the profiles cross; what turns over there lies under its neighbours.
      if (normal.y > 0.2) for (const p of points) { indices.push(positions.length / 3); positions.push(...p.toArray()); normals.push(...normal.toArray()); }
      if (left) i++; else k++;
    }
  }
  if (facets) {
    const shade = ({ p, edge }) => {
      const v = 0.7 + 0.3 * hash(Math.round(p.x * 10), Math.round(p.z * 10), 985);
      // Moss where the ground begins.
      return edge ? [v * 0.72, v * 0.8, v * 0.55] : [v, v * 0.98, v * 0.94];
    };
    for (const { corners, parts } of facets) patch(corners.map(({ p }) => p), 'rock', parts, corners.map(shade));
    return;
  }
  /** A piece of a core: its corners as seen from the front. */
  const core = (points, color) => {
    const start = flat.positions.length / 3, normal = points[1].clone().sub(points[0]).cross(points.at(-1).clone().sub(points[0])).normalize();
    points.forEach((p, i) => { flat.positions.push(...p.toArray()); flat.normals.push(...normal.toArray()); flat.colors.push(...color); if (i > 1) flat.indices.push(start, start + i - 1, start + i); });
  };
  /** The same place, as far behind a face as its core stands. */
  const behind = (node, p) => p.addScaledVector(node.out, INSET).setY(p.y - INSET);
  const walled = face === 'tall', crest = node => at3(node, ...node.fill[0]), foot = node => settle(node, 0, node.base + GRID.toeWall);
  const level = (node, row) => at3(node, row * GRID.run, settle(node, row * GRID.run, node.base + GRID.toeWall + row * GRID.rise));
  /** A wall of rubble from `x` behind the toe: front, top and, where it stands free, back. The stones keep their size and follow the top. */
  function rubble(a, b, i, x, rise, free) {
    const HIGH = 1.2, top = (node, back, down = 0) => { const p = at3(node, back, settle(node, back, node.base + rise)); p.y -= down; return p; }, tone = 0.9 + 0.1 * hash(i >> 2, seed, 983), color = [tone, tone, tone * 0.97];
    for (const down of [0, HIGH]) {
      mesh.quad([top(a, x, down + HIGH), top(b, x, down + HIGH), top(b, x, down), top(a, x, down)], 'rubble', color);
      if (free) mesh.quad([top(b, x + TALL.thick, down + HIGH), top(a, x + TALL.thick, down + HIGH), top(a, x + TALL.thick, down), top(b, x + TALL.thick, down)], 'rubble', color);
    }
    mesh.quad([top(a, x), top(b, x), top(b, x + TALL.thick), top(a, x + TALL.thick)], 'rubble', color, [0, 0, 1, TALL.thick / HIGH]);
    const inner = (node, back, down) => behind(node, top(node, back, down));
    core([inner(a, x, 2 * HIGH), inner(b, x, 2 * HIGH), inner(b, x, 0), inner(a, x, 0)], CORES.stone);
    core([inner(a, x, 0), inner(b, x, 0), inner(b, x + TALL.thick - INSET, 0), inner(a, x + TALL.thick - INSET, 0)], CORES.stone);
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    const low = Math.min(a.ground, b.ground, a.hill(-0.12), b.hill(-0.12)) - 0.6, half = i % 2 / 2;
    if (!walled) {
      const wall = [at3(a, -0.12, low), at3(b, -0.12, low), at3(b, -0.12, foot(b)), at3(a, -0.12, foot(a))];
      mesh.quad(wall, `wall${(seed + (i >> 1)) % 2}`, WHITE, [half, 0, half + 0.5, 1]);
      mesh.quad([wall[3], wall[2], at3(b, 0.05, foot(b)), at3(a, 0.05, foot(a))], 'beam', [0.95, 0.96, 0.92]);
      const inner = (node, x, y) => behind(node, at3(node, x, y));
      core([inner(a, -0.12, low), inner(b, -0.12, low), inner(b, -0.12, foot(b)), inner(a, -0.12, foot(a))], CORES.concrete);
      // Up the face row by row, as it is built, and back to where the turf begins.
      const steps = node => [inner(node, -0.12, foot(node)), ...Array.from({ length: node.rows + 1 }, (_, row) => behind(node, level(node, row))), behind(node, crest(node))], [left, right] = [steps(a), steps(b)];
      for (let k = 0; k + 1 < Math.max(left.length, right.length); k++) {
        const [p, q, r, s] = [left[k], right[k], right[k + 1], left[k + 1]].map((p, i) => p ?? (i % 3 ? right : left).at(-1));
        if (p.distanceTo(s) > 1e-6) core([p, q, s], CORES.concrete);
        if (q.distanceTo(r) > 1e-6) core([q, r, s], CORES.concrete);
      }
    }

    const drain = x => [at3(a, x, settle(a, x, a.hill(x) + 0.03)), at3(b, x, settle(b, x, b.hill(x) + 0.03))], lift = (points, y) => points.map((p, k) => p.clone().setY(p.y + y * (y > 0 ? (k ? b : a).stand : 1)));
    const [outer, inner, bed] = [drain(-0.78), drain(-0.64), drain(-0.12)], rim = [lift(outer, 0.17), lift(inner, 0.17)];
    mesh.quad([...lift(outer, -0.45), rim[0][1], rim[0][0]], 'beam', [0.92, 0.93, 0.88]);
    mesh.quad([rim[0][0], rim[0][1], rim[1][1], rim[1][0]], 'beam', WHITE);
    mesh.quad([inner[1], inner[0], rim[1][0], rim[1][1]], 'beam', [0.45, 0.47, 0.42]);
    mesh.quad([inner[0], inner[1], bed[1], bed[0]], 'drain');

    if (walled) {
      const second = TALL.thick + TALL.step - 0.12, free = a.steps === 1;
      rubble(a, b, i, -0.12, TALL.rise, free);
      if (!free) {
        const step = node => [second - TALL.step, second + 0.02].map((x, k) => at3(node, x, settle(node, x, node.base + TALL.rise + 0.08 * k)));
        putTurf(step(a), step(b));
        rubble(a, b, i + 2, second, TALL.rise * 2);
      }
    } else if (a.rows || b.rows) {
      // Two bays and two rows show the tile once, the next two its mirror image: so its stains run on without a seam. The tone belongs to the place.
      const tone = node => row => { const v = 0.62 + 0.16 * hash(Math.round(node.toe.x * 10), Math.round(node.toe.z * 10) + row, 981); return [v, v * 0.97, v * 0.9]; };
      const fold = n => { const t = n % 4 / 2; return t > 1 ? 2 - t : t; }, [s0, s1] = [fold(i), fold(i + 1)], [left, right] = [tone(a), tone(b)], rows = Math.min(a.rows, b.rows);
      for (let row = 0; row < rows; row++) {
        const p = [level(a, row), level(b, row), level(b, row + 1), level(a, row + 1)], [t0, t1] = [1 - fold(row), 1 - fold(row + 1)];
        patch(p, 'concrete', [[s0, t0], [s1, t0], [s1, t1], [s0, t1]], [left(row), right(row), right(row + 1), left(row + 1)]);
        if (Math.min(a.stand, b.stand) < 0.6) continue;
        const z = p[1].clone().sub(p[0]).cross(p[3].clone().sub(p[0])).normalize(), x = p[1].clone().sub(p[0]).normalize(), y = z.clone().cross(x), middle = p[0].clone().lerp(p[2], 0.5);
        const on = (u, v, out) => middle.clone().addScaledVector(x, u * 0.15).addScaledVector(y, v * 0.15).addScaledVector(z, out), corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        mesh.quad(corners.map(([u, v]) => on(u, v, 0.06)), 'concrete', [0.9, 0.9, 0.86], [0.1, 0.5, 0.35, 0.75]);
        corners.forEach(([u, v], k) => { const [m, n] = corners[(k + 1) % 4]; mesh.quad([on(u, v, -0.03), on(m, n, -0.03), on(m, n, 0.06), on(u, v, 0.06)], 'concrete', k === 0 ? [0.3, 0.3, 0.28] : [0.62, 0.62, 0.58], [0.1, 0.5, 0.35, 0.6]); });
      }
      // Where one side is a row higher, the edge climbs to it.
      if (a.rows !== b.rows) {
        const [t0, t1] = [1 - fold(rows), 1 - fold(rows + 1)], up = a.rows > b.rows;
        patch([level(a, rows), level(b, rows), level(up ? a : b, rows + 1)], 'concrete', [[s0, t0], [s1, t0], [up ? s0 : s1, t1]], [left(rows), right(rows), (up ? left : right)(rows + 1)]);
      }
      mesh.quad([level(a, a.rows), level(b, b.rows), crest(b), crest(a)], 'beam');
    } else mesh.quad([at3(a, 0, foot(a)), at3(b, 0, foot(b)), crest(b), crest(a)], 'beam');
    putTurf(...[a, b].map(node => node.fill.map(([x, y]) => at3(node, x, y))));
  }
}
/** Meshes of a planned road; `uv` comes from an atlas that holds its guide signs and kilometre posts, and `flat` collects the plain cores of its slopes. */
export function buildMeshes({ course, slopes, signs, lamps, chevrons, railPosts, kilometrePosts }, uv, flat = createFlat()) {
  const meshes = [];
  const add = (name, build) => { const mesh = new Mesh(uv); build(mesh); meshes.push({ name, ...mesh.data(), turf: mesh.turf }); };
  add('Signs', mesh => buildSigns(mesh, signs, course));
  add('Chevrons', mesh => buildChevrons(mesh, chevrons, course));
  add('Lamps', mesh => buildLamps(mesh, lamps, course));
  add('RailPosts', mesh => buildRailPosts(mesh, railPosts));
  add('KilometrePosts', mesh => buildKilometrePosts(mesh, kilometrePosts));
  add('Slopes', mesh => slopes.forEach((slope, i) => buildSlope(mesh, flat, slope, i)));
  return meshes;
}
export const roadsideMaterial = ({ texture, mimeType }, name = 'Roadside') => ({ name, texture, mimeType, roughness: 0.85, doubleSided: false });

/** buildRoadside() -> { material: { name, texture, mimeType, roughness, doubleSided }, meshes } of the loop alone. */
export async function buildRoadside(layout) {
  layout ??= await planRoadside();
  const atlas = await createAtlas(layout.guides, layout.kilometrePosts);
  return { material: roadsideMaterial(atlas), meshes: buildMeshes(layout, atlas.uv) };
}
