// Everything that stands beside the loop: signs, lamps, chevrons, rail posts, kilometre posts and cut slopes.
// climbRoadside.mjs uses the same shapes beside the climb. Distances are metres along a road. Offset + is the driver's left, because "right" of roadFrame points there.
import { Vector3 } from 'three';
import { readAccessor, readGlb } from '../lib/glb.mjs';
import { CLIMB_LENGTH, climbFrame, outsideClimb, TURNAROUND } from '../../components/game/environment/climb.ts';
import { ROUTE_LENGTH } from '../../components/game/environment/route.ts';
import { RING } from '../../components/game/environment/resortLines.ts';
import { halfAt, inTunnel, resortFrame, ROAD_NAMES, roadLength } from '../../components/game/environment/resortRoads.ts';
import { SPLIT } from '../../components/game/environment/toll.ts';
import { isRoadsidePosition, LANE_WIDTH, nearestLoopPoint, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadFrame, roadSurfaceHeightAt, SPAWN_DISTANCE } from '../../components/game/environment/track.ts';
import { readGround, WALL_FOOT } from '../climb/ground.mjs';
import { buildRoads, LEDGE, railPosts } from '../climb/road.mjs';
import { createAtlas, guideSize } from './signs.mjs';

const COURSE = 'public/maps/genting/blender/course.glb';
export const LEFT = 1, RIGHT = -1;
const CLEARANCE = ROAD_WIDTH / 2 + 0.6;
export const UP = new Vector3(0, 1, 0), WHITE = [1, 1, 1];
/** A road to furnish. `at(d)` gives its frame; a closed road starts again at its end. `extra(d, side)` is the pavement added by a wall or a toll, `split(d)` the metres from the frame to the middle of the way its drivers use, `ground(d, side)` the part of it that is open ground between two ways, and `fall(d, side)` the metres the edge on that side lies below the frame. */
export const LOOP = { length: ROAD_LENGTH, closed: true, at: d => roadFrame((((d % ROAD_LENGTH) + ROAD_LENGTH) % ROAD_LENGTH) / ROAD_LENGTH) };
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

// Cut slopes: a low concrete wall with a drain, then grid beams that lean back until they meet the hill.
export const GRID = { width: 2.4, rise: 1.62, run: 1.13, toeWall: 0.9, offset: WALL_FOOT };
const RETAINING = [100, 540];
const MAX_ROWS = 6, MAX_FILL = 6;

/** Rows of beams that fit between a toe and the hill behind it. */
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
/** Profile [distance behind the toe, height] of the turf that joins the last beam to the hill. */
function fillFor({ hill, base, bank, reach }, rows) {
  const crest = rows * GRID.run + 0.2, height = base + GRID.toeWall + rows * GRID.rise, profile = [[crest, height]];
  let x = crest + 0.5, y = height;
  if (bank) {
    profile.push([x = crest + 1.3, y = height + 0.1]);
    while (x < crest + 22 && hill(x) < y + 0.15) { x += 0.5; y -= 0.42; }
    y = Math.min(y, hill(x));
  } else {
    if (!rows && reach) x = crest + reach;
    else while (x < crest + MAX_FILL + 0.5 && hill(x) < height) x += 0.4;
    y = hill(x) + 0.05;
  }
  const [startX, startY] = profile.at(-1), steps = Math.max(1, Math.round((x - startX) / 1.5));
  for (let k = 1; k <= steps; k++) {
    const at = startX + (x - startX) * k / steps, line = startY + (y - startY) * k / steps;
    // The turf covers every bump of the hill on its way, and its last edge lies just below the ground.
    profile.push([at, k === steps ? Math.min(y, hill(at) - 0.05) : Math.max(line, bank ? line : hill(at) + 0.05)]);
  }
  return profile;
}
/** Bays over which a wall and its beams sink into the ground at both ends. */
const TAPER = 6, SUNK = 0.12;
/** Height of a point of the slope, `x` behind the toe: as planned, or towards the ends of the wall closer to the hill. */
const settle = (node, x, y) => node.stand === 1 ? y : y * node.stand + (node.hill(x) - SUNK) * (1 - node.stand);
const isMapped = (side, d) => side === RIGHT && d >= RETAINING[0] && d <= RETAINING[1];

/** Distance to the foot of the hill, from the centreline of a road without extra pavement, for each 5 m of the road; undefined where there is no cutting. */
function planToes(course, road, side, mapped) {
  const raw = Array.from({ length: Math.ceil(road.length / 5) }, (_, i) => {
    if (mapped(side, i * 5)) return GRID.offset;
    const { point, right } = road.at(i * 5);
    point.y = levelOf(road, i * 5, side);
    for (let offset = GRID.offset; offset <= 20; offset += 0.8) {
      const hill = x => { const p = point.clone().addScaledVector(right, side * (offset + x + extraOf(road, i * 5, side))); return course.top(p.x, p.z); };
      if (Math.abs(hill(0) - point.y) < 5 && fitRows(hill, hill(0) + GRID.toeWall) >= 3) return offset;
    }
  });
  const toes = raw.map((_, i) => {
    const near = raw.slice(Math.max(0, i - 3), i + 4), found = near.filter(v => v !== undefined);
    return found.length >= 3 ? found.reduce((a, b) => a + b, 0) / found.length : undefined;
  });
  // A wall must not swing away from the road faster than 0.15 m per metre.
  const ease = (i, from) => { if (toes[i] !== undefined && toes[from] !== undefined) toes[i] = Math.min(toes[i], toes[from] + 0.75); };
  for (let i = 1; i < toes.length; i++) ease(i, i - 1);
  for (let i = toes.length - 2; i >= 0; i--) ease(i, i + 1);
  return toes;
}

/** Fields of beams shorter than this look like a leftover; a low wall with a drain takes their place. */
const MIN_BAYS = 8;

/** `mapped` forces a wall, `limit` caps its beam rows (0 leaves a low wall with a drain), `free` keeps places open. */
export function planSlopes(course, road = LOOP, { mapped = () => false, limit = () => MAX_ROWS, free = () => true } = {}) {
  const slopes = [];
  for (const side of [LEFT, RIGHT]) {
    const nodes = [], toes = planToes(course, road, side, mapped);
    let previous;
    for (let d = 0; d < road.length; d += 0.3) {
      const k = Math.floor(d / 5), from = toes[k], to = road.closed ? toes[(k + 1) % toes.length] : toes[k + 1];
      if (from === undefined || to === undefined) { previous = undefined; continue; }
      const { point, right, tangent } = road.at(d), out = right.multiplyScalar(side), level = levelOf(road, d, side), start = from + (to - from) * (d / 5 - k) + extraOf(road, d, side);
      let offset = start;
      const toe = new Vector3();
      do toe.copy(point).addScaledVector(out, offset); while (!isClear(toe, GRID.offset - 0.08) && (offset += 0.3) < start + 4);
      if (offset >= start + 4) { previous = undefined; continue; }
      if (previous) {
        const move = toe.clone().sub(previous).setY(0);
        // Inside a tight bend the offset line folds back on itself.
        if (move.dot(tangent) <= 0 || move.length() < GRID.width * 0.98) continue;
      }
      nodes.push({ d, toe, out, road: level, linked: !!previous && plan(toe, previous) < GRID.width * 1.5 });
      previous = toe;
    }
    for (const node of nodes) {
      node.ground = course.top(node.toe.x, node.toe.z);
      node.hill = x => course.top(node.toe.x + node.out.x * x, node.toe.z + node.out.z * x);
    }
    const window = (i, reach) => nodes.slice(Math.max(0, i - reach), i + reach + 1).filter(other => Math.abs(other.d - nodes[i].d) < 25);
    nodes.forEach((node, i) => {
      const near = window(i, 3);
      node.base = Math.max(near.reduce((sum, other) => sum + other.ground - other.road, 0) / near.length + node.road, node.ground - 0.35);
      node.base = Math.min(node.base, node.ground + 0.8);
      node.fitted = fitRows(node.hill, node.base + GRID.toeWall);
      node.bank = mapped(side, node.d);
      // Where the hill starts further back, the wall carries an earth bank of its own.
      if (node.bank) node.fitted = Math.max(node.hill(11), node.hill(16)) > node.road - 0.4 ? 2 : 1;
    });
    nodes.forEach((node, i) => {
      const near = window(i, node.bank ? 7 : 2).map(other => other.fitted).sort((a, b) => a - b);
      const fitted = near[near.length >> 1];
      node.rows = Math.min(fitted, limit(side, node.d));
      node.fill = fillFor(node, node.rows);
      node.open = fitted > 0 && free(node.toe.x, node.toe.z) && Math.abs(node.ground - node.road) < 5 && [0, node.fill[0][0], node.fill.at(-1)[0]].every(x => {
        const p = node.toe.clone().addScaledVector(node.out, x);
        return isClear(p, GRID.offset - 0.1) && !course.built(p.x, p.z) && Number.isFinite(node.hill(x));
      });
    });
    let run = [];
    const finish = () => {
      if (run.length >= 12 && (run[0].bank || Math.max(...run.map(n => n.fitted)) >= 3)) {
        // Step down one row at a time, so no wall ends as a cliff.
        run.forEach((node, i) => { node.rows = Math.min(node.rows, (run[i - 1]?.rows ?? 0) + 1); });
        for (let i = run.length - 1; i >= 0; i--) run[i].rows = Math.min(run[i].rows, (run[i + 1]?.rows ?? 0) + 1);
        for (let i = 0, from = 0; i <= run.length; i++) if (!run[i]?.rows) {
          if (i - from <= MIN_BAYS) for (const node of run.slice(from, i)) node.rows = 0;
          from = i + 1;
        }
        // Behind a low wall the turf ends in an even line instead of following every bump of the hill.
        const reaches = run.map(node => fillFor(node, 0).at(-1)[0] - 0.2);
        run.forEach((node, i) => { const near = reaches.slice(Math.max(0, i - 4), i + 5); node.reach = near.reduce((a, b) => a + b, 0) / near.length; });
        run.forEach((node, i) => {
          const t = Math.min(1, Math.min(i, run.length - 1 - i) / Math.min(TAPER, (run.length - 1) / 2));
          node.stand = t * t * (3 - 2 * t);
          node.fill = fillFor(node, node.rows).map(([x, y]) => [x, settle(node, x, y)]);
        });
        slopes.push({ side, nodes: run });
      }
      run = [];
    };
    for (const node of nodes) {
      if (!node.open || (run.length && !node.linked)) finish();
      if (node.open) run.push(node);
    }
    finish();
  }
  return slopes;
}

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

function planSigns(course, slopes, taken, lamps) {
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
  const cuts = slopes.filter(s => Math.max(...s.nodes.map(n => n.bank ? 0 : n.rows)) >= 3).map(s => s.nodes[0].d);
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

/** One of them on a foot at the top of the wall. `arms` are the sides it lights. */
export function putTwinLamp(mesh, foot, right, tangent, arms = [-1, 1]) {
  const STEEL = [0.62, 0.65, 0.66], up = y => foot.clone().addScaledVector(UP, y);
  mesh.tube([up(0), up(8.2)], [0.1, 0.06], 6, 'metal', STEEL, right);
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

/** Posts of the drawn rail beside one road; the turning circle belongs to the climb, every small road to the loop. */
export const planRailPosts = name => railPosts().filter(({ road }) => ['climb', 'circle'].includes(road) === (name !== 'loop'));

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

/** planRoadside() -> { course, slopes, signs, guides, lamps, chevrons, railPosts, kilometrePosts }: where everything stands. */
export async function planRoadside(ground) {
  const course = await readCourse(ground), slopes = planSlopes(course, LOOP, { mapped: isMapped });
  const lamps = planLamps(LOOP, 20, 20 + Math.floor(ROAD_LENGTH / 55) * 55), chevrons = planChevrons(course);
  const kilometrePosts = planKilometrePosts(course, LOOP, CLIMB_LENGTH, Math.ceil(CLIMB_LENGTH / 1000), KILOMETRES);
  const taken = [...lamps.map(({ p }) => ({ p, r: 2 })), ...chevrons.map(({ p }) => ({ p, r: 3 })), ...kilometrePosts.map(({ p }) => ({ p, r: 3 }))];
  const sideLamps = planSideLamps(course);
  taken.push(...sideLamps.map(({ p }) => ({ p, r: 2 })));
  const planned = planSigns(course, slopes, taken, lamps);
  return { course, slopes, chevrons, kilometrePosts, railPosts: planRailPosts('loop'), ...planned, lamps: [...planned.lamps, ...sideLamps] };
}

/** Collects flat-shaded quads. Corners run anticlockwise from bottom left as seen from the front. */
export class Mesh {
  /** Heads of the double-armed lamps, for build-lamps.mjs: { p, arms }. */
  lamps = [];
  positions = []; normals = []; uvs = []; colors = []; indices = [];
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
    if (twin) { putTwinLamp(mesh, p.clone().setY(p.y + 0.6), twin.right, twin.tangent, twin.arms); continue; }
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

/** `rock` is a face of grey sprayed concrete with anchors, as beside the toll, instead of grass between the beams. */
function buildSlope(mesh, { side, nodes, rock = false }, seed) {
  // Read from the road, the wall runs left to right: forwards on the left side, backwards on the right.
  const line = side === LEFT ? nodes : nodes.toReversed();
  const at3 = (node, x, y) => new Vector3(node.toe.x + node.out.x * x, y, node.toe.z + node.out.z * x);
  const foot = node => settle(node, 0, node.base + GRID.toeWall);
  const grid = (node, row) => at3(node, row * GRID.run, settle(node, row * GRID.run, node.base + GRID.toeWall + row * GRID.rise));
  /** Behind the beams of a bay: up the slope of a neighbour with one more row, then along the turf. */
  const behind = (node, rows) => {
    const up = [], [x, y] = [rows * GRID.run + 0.2, node.base + GRID.toeWall + rows * GRID.rise];
    if (node.rows === rows) return node.fill.map(([x, y]) => at3(node, x, y));
    up.push(at3(node, x, settle(node, x, y + 0.2 * GRID.rise / GRID.run)));
    for (let row = rows + 1; row <= node.rows; row++) up.push(grid(node, row));
    return [...up, ...node.fill.map(([x, y]) => at3(node, x, y))];
  };
  /** Turf between two profiles of any number of points. */
  function turf(a, b) {
    const reach = line => line.map(p => plan(p, line[0]) / plan(line.at(-1), line[0])), [s, t] = [reach(a), reach(b)];
    for (let i = 0, k = 0; i + 1 < a.length || k + 1 < b.length;) {
      const left = k + 1 === b.length || i + 1 < a.length && s[i + 1] <= t[k + 1], points = left ? [a[i], b[k], a[i + 1]] : [a[i], b[k], b[k + 1]];
      const [c, d, e] = points, from = Math.min(plan(c, a[0]), plan(d, b[0])), v = (p, line) => 1 - Math.max(0, Math.min(1, (plan(p, line[0]) - from) / 3.2));
      const { u0, v0, u1, v1 } = mesh.uv.turf, uv = (u, h) => [u0 + (u1 - u0) * u, v0 + (v1 - v0) * h];
      // Inside a tight bend the profiles cross; what turns over there lies under its neighbours.
      if (d.clone().sub(c).cross(e.clone().sub(c)).normalize().y > 0.2) mesh.face(points, [uv(0, v(c, a)), uv(1, v(d, b)), left ? uv(0, v(e, a)) : uv(1, v(e, b))], [0.8, 0.48, 0.66]);
      if (left) i++; else k++;
    }
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], rows = Math.min(a.rows, b.rows);
    const low = Math.min(a.ground, b.ground, course3(a), course3(b)) - 0.6;
    const wall = [at3(a, -0.12, low), at3(b, -0.12, low), at3(b, -0.12, foot(b)), at3(a, -0.12, foot(a))];
    const tile = `wall${(seed + (i >> 1)) % 2}`, half = i % 2 / 2;
    mesh.quad(wall, tile, WHITE, [half, 0, half + 0.5, 1]);
    mesh.quad([wall[3], wall[2], at3(b, 0.05, foot(b)), at3(a, 0.05, foot(a))], 'beam', [0.95, 0.96, 0.92]);

    const drain = x => [at3(a, x, settle(a, x, a.hill(x) + 0.03)), at3(b, x, settle(b, x, b.hill(x) + 0.03))], lift = (points, y) => points.map((p, k) => p.clone().setY(p.y + y * (y > 0 ? (k ? b : a).stand : 1)));
    const [outer, inner, bed] = [drain(-0.78), drain(-0.64), drain(-0.12)], rim = [lift(outer, 0.17), lift(inner, 0.17)];
    mesh.quad([...lift(outer, -0.45), rim[0][1], rim[0][0]], 'beam', [0.92, 0.93, 0.88]);
    mesh.quad([rim[0][0], rim[0][1], rim[1][1], rim[1][0]], 'beam', WHITE);
    mesh.quad([inner[1], inner[0], rim[1][0], rim[1][1]], 'beam', [0.45, 0.47, 0.42]);
    mesh.quad([inner[0], inner[1], bed[1], bed[0]], 'drain');

    for (let row = 0; row < rows; row++) {
      const p = [grid(a, row), grid(b, row), grid(b, row + 1), grid(a, row + 1)];
      const normal = p[1].clone().sub(p[0]).cross(p[3].clone().sub(p[0])).normalize();
      const on = (s, t, depth = 0) => p[0].clone().multiplyScalar((1 - s) * (1 - t)).addScaledVector(p[1], s * (1 - t)).addScaledVector(p[2], s * t).addScaledVector(p[3], (1 - s) * t).addScaledVector(normal, depth);
      const s0 = 0.075, s1 = 0.925, t0 = 0.09, t1 = 0.91, sunk = -0.2;
      const pick = (i * 7 + row * 3 + seed * 5 + (i * row) % 3) % 4, mirrored = (i + row) % 3 === 0, tone = 0.86 + ((i * 5 + row * 11 + seed) % 7) * 0.023;
      const panel = [on(s0, t0, sunk), on(s1, t0, sunk), on(s1, t1, sunk), on(s0, t1, sunk)], part = mirrored ? [1, 0, 0, 1] : [0, 0, 1, 1];
      if (rock) {
        mesh.quad(panel, 'concrete', [tone * 0.66, tone * 0.63, tone * 0.57], part);
        mesh.quad([[0.45, 0.45], [0.55, 0.45], [0.55, 0.55], [0.45, 0.55]].map(([s, t]) => on(s, t, sunk + 0.05)), 'white', [0.16, 0.16, 0.15]);
      } else mesh.quad(panel, `cell${pick}`, [tone, tone, tone], part);
      mesh.quad([on(s0, t1, sunk), on(s1, t1, sunk), on(s1, t1), on(s0, t1)], 'beam', [0.42, 0.43, 0.4]);
      mesh.quad([on(s0, t0), on(s1, t0), on(s1, t0, sunk), on(s0, t0, sunk)], 'beam', [0.85, 0.9, 0.78]);
      mesh.quad([on(s0, t0), on(s0, t0, sunk), on(s0, t1, sunk), on(s0, t1)], 'beamDown', [0.6, 0.61, 0.57]);
      mesh.quad([on(s1, t0, sunk), on(s1, t0), on(s1, t1), on(s1, t1, sunk)], 'beamDown', [0.6, 0.61, 0.57]);
      mesh.quad([on(0, 0), on(1, 0), on(1, t0), on(0, t0)], 'beam', WHITE, [0, 0, 1, 0.5]);
      mesh.quad([on(0, t1), on(1, t1), on(1, 1), on(0, 1)], 'beam', WHITE, [0, 0.5, 1, 1]);
      mesh.quad([on(0, t0), on(s0, t0), on(s0, t1), on(0, t1)], 'beamDown', WHITE, [0, 0, 0.5, 1]);
      mesh.quad([on(s1, t0), on(1, t0), on(1, t1), on(s1, t1)], 'beamDown', WHITE, [0.5, 0, 1, 1]);
    }
    const back = [behind(a, rows), behind(b, rows)];
    mesh.quad([grid(a, rows), grid(b, rows), back[1][0], back[0][0]], 'beam');
    turf(...back);
  }
}
const course3 = node => node.hill(-0.12);

/** Meshes of a planned road; `uv` comes from an atlas that holds its guide signs and kilometre posts. */
export function buildMeshes({ course, slopes, signs, lamps, chevrons, railPosts, kilometrePosts }, uv) {
  const meshes = [];
  const add = (name, build) => { const mesh = new Mesh(uv); build(mesh); meshes.push({ name, ...mesh.data() }); };
  add('Signs', mesh => buildSigns(mesh, signs, course));
  add('Chevrons', mesh => buildChevrons(mesh, chevrons, course));
  add('Lamps', mesh => buildLamps(mesh, lamps, course));
  add('RailPosts', mesh => buildRailPosts(mesh, railPosts));
  add('KilometrePosts', mesh => buildKilometrePosts(mesh, kilometrePosts));
  add('Slopes', mesh => slopes.forEach((slope, i) => buildSlope(mesh, slope, i)));
  return meshes;
}
export const roadsideMaterial = ({ texture, mimeType }, name = 'Roadside') => ({ name, texture, mimeType, roughness: 0.85, doubleSided: false });

/** buildRoadside() -> { material: { name, texture, mimeType, roughness, doubleSided }, meshes } of the loop alone. */
export async function buildRoadside(layout) {
  layout ??= await planRoadside();
  const atlas = await createAtlas(layout.guides, layout.kilometrePosts);
  return { material: roadsideMaterial(atlas), meshes: buildMeshes(layout, atlas.uv) };
}
