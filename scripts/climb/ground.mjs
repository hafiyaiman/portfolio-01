// The hill under both roads with their shelf cut into it: a 6 m grid, split into 2 m squares beside the road, where wider triangles would rise through drains and walls.
import { clearLegs, CLIMB_LENGTH, CLIMB_WIDTH_HALF, climbFrame, climbSurfaceAt, outsideClimb, TURNAROUND } from '../../components/game/environment/climb.ts';
import { plazaExtra } from '../../components/game/environment/toll.ts';
import { terraceAt } from '../../components/game/environment/papanSuhu.ts';
import { outsideYard, YARD_EDGE, yardAt, yardLevel } from '../../components/game/environment/hotelDrive.ts';
import { RING } from '../../components/game/environment/resortLines.ts';
import { halfAt, HILL_ROADS, outsideResort, RESORT_HALF, resortFrame, ROAD_NAMES, roadLength } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads, sideLevel } from '../../components/game/environment/sideRoads.ts';
import { loopLegs, nearestLoopPoint, ROAD_LENGTH, roadFrame, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { CELL_SIZE, cellKey } from '../../components/game/world/cells.ts';
import { bedAt } from './beds.mjs';
import { lawnAt } from './entrance.mjs';
import { LOOP_AREA, readLand, STEP } from './land.mjs';
import { cutUnderpass, UNDERPASS_LENGTH, underpassAt, underpassFrame } from './underpass.mjs';

/** Grid of the cells farther from the climb. */
export const COARSE = 24;
const FINE_REACH = 230, COARSE_REACH = 700;
const HALF = CLIMB_WIDTH_HALF, REACH = 64;
/** Side of the small squares, and how far from a centreline their 6 m square may have its middle. */
const FINE = 2, FINE_ROAD = 17;
/** Metres below the road surface: under the pavement, and on the shelf beside the concrete ledge. */
const UNDER = 0.65, SHELF = 0.2;
/** Metres the ground stays below the beds between the lanes of the hill, which road.mjs builds. */
const UNDER_BED = 0.12;
/** Distances from the centreline: where the ground leaves the road's underside, where it reaches the shelf, where hill or slope begins. */
const RISE = HALF + 0.2, FLAT = HALF + 2.4, LEVEL = HALF + 5.5;
/** Foot of a retaining wall that stands on the shelf behind a drain. In front of it the ground stays level. */
export const WALL_FOOT = HALF + 3.7;
const CUT = 1.15, FILL = 0.8;
// Beside the road the hill rises at most this much per metre along the grid, 1.7 across a triangle. From CALM metres on, the limit runs out up to WILD.
const STEEPEST = 1.2, CALM = 62, WILD = 120;
// Between two legs one above the other it only rises this much, up to the foot of the upper road's wall.
// Under the far half of that road it may rise as it likes; nearer, the triangles would show in front of the wall.
const BERM = 0.35, HIDDEN = 8;
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** Metres the shelf lies below the road at a distance from the centreline. */
const bed = away => UNDER + (SHELF - UNDER) * smooth((away - RISE) / (FLAT - RISE));
/** Highest ground beside a road, from its surface: below the pavement, the ledge and the drain, and below the top of a wall at WALL_FOOT. */
export const groundLimit = away => away < HALF ? -0.25 : away < HALF + 1.3 ? -0.12 : away <= WALL_FOOT ? -0.1 : 0.6;

/** The dig at Genting Grand: level ground beside the road, metres it rises per metre behind that, and how far it can reach. */
const DIG = { level: 6, rise: 1.09, reach: 40 };
const corner = yardAt(0, 0), alongRows = yardAt(1, 0);
/**
 * terraceOfYard(x, z) -> { level, share }: the highest the land may be round the end of the car park at Genting Grand, and how much of that counts. The real road past the hotel lies in the plane of the
 * car park, where the old land stood up to 12 m higher. Beside the road it is level, then it rises to the old land at less than 50 degrees.
 */
export function terraceOfYard(x, z) {
  const past = outsideYard(x, z), u = (x - corner.x) * (alongRows.x - corner.x) + (z - corner.z) * (alongRows.z - corner.z), share = past < DIG.reach ? smooth((u - 136) / 14) : 0;
  return share ? { level: yardLevel(x, z) - SHELF + DIG.rise * Math.max(0, past - DIG.level), share } : { level: 0, share: 0 };
}

/** Distance to a line of points on a 24 m raster, exact enough for wide fades. */
function distanceField(points, reach) {
  const size = 48, nodes = new Map();
  const at = (i, j) => {
    const key = `${i}:${j}`;
    if (!nodes.has(key)) {
      let best = reach ** 2;
      for (const [x, z] of points) best = Math.min(best, (x - i * size) ** 2 + (z - j * size) ** 2);
      nodes.set(key, Math.sqrt(best));
    }
    return nodes.get(key);
  };
  return (x, z) => {
    const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}

/** Takes the top off everything steeper than `limit(x, z)` between vertices `size` apart. `heights` and the result are keyed by x * 1e5 + z. */
function settle(places, heights, limit, size) {
  const low = new Map(heights), around = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i % 2 || j % 2) around.push([i * size, j * size, Math.hypot(i, j) * size]);
  let queue = places;
  while (queue.length) {
    const next = new Map();
    for (const place of queue) {
      const [x, z] = place, height = low.get(x * 1e5 + z);
      for (const [dx, dz, length] of around) {
        const key = (x + dx) * 1e5 + z + dz, most = height + limit(x + dx, z + dz) * length;
        if (low.get(key) > most + 1e-3) { low.set(key, most); next.set(key, [x + dx, z + dz]); }
      }
    }
    queue = [...next.values()];
  }
  return low;
}

/**
 * readGround() -> { heightAt(x, z), steepness(x, z), loopVertex(x, y, z), pressFar(mesh, key), cells: { key, x, z, step, mesh, far, corners }[] }
 * heightAt is the surface as built, steepness its slope in degrees. Every cell has its ground as `mesh`; `far` may be simplified for the distance and goes with `corners`.
 */
export async function readGround() {
  const { landAt, surveyAt, inside } = await readLand();
  const line = Array.from({ length: Math.ceil(CLIMB_LENGTH / 24) + 1 }, (_, i) => { const { x, z } = climbFrame(i * 24).point; return [x, z]; });
  const climbAway = distanceField(line, 2000), start = climbFrame(0).point;

  /** Height of the loop's surface; away from its pavement that of its centreline, because the surface is only shaped near it. */
  const loopRoad = (leg, x, z) => {
    const far = smooth((leg.away - LEVEL) / 8), own = far < 1 ? roadSurfaceHeightAt(x, z) : 0;
    return far ? own + (roadFrame(leg.distance / ROAD_LENGTH).point.y - own) * far : own;
  };
  const ease = away => { const past = Math.max(0, away - LEVEL); return past * past / (past + 3); };

  function reshape(x, z, land) {
    const beside = x > -900 && z < 500, loop = beside ? nearestLoopPoint(x, z).away : Infinity;
    // Around the climb the surveyed hill replaces the loop's invented one, but never beside the loop's own road.
    const survey = smooth((loop - 40) / 140) * (1 - smooth((climbAway(x, z) - 150) / 350));
    let height = land + (surveyAt(x, z) - land) * survey;
    const legs = clearLegs(x, z, REACH), laps = loop < 26 ? loopLegs(x, z, 26) : [];
    const shelves = legs.map(leg => {
      const away = leg.distance < TURNAROUND + 10 ? Math.min(leg.away, Math.hypot(x - start.x, z - start.z) - TURNAROUND + HALF) : leg.clear;
      return { away, road: climbSurfaceAt(leg.distance, x, z) };
    }).sort((a, b) => b.away - a.away);
    if (shelves.length) {
      let shaped = height;
      // The nearest leg decides last.
      for (const { road, away } of shelves) shaped = Math.min(road - SHELF + CUT * ease(away), Math.max(road - SHELF - FILL * ease(away), shaped));
      // The shelf's edges run out before the reach ends.
      shaped = height + (shaped - height) * (1 - smooth((shelves.at(-1).away - REACH + 14) / 14));
      height += (shaped - height) * smooth((loop - LEVEL) / 14);
    }
    const edges = laps.map(leg => ({ away: leg.away, road: loopRoad(leg, x, z) })).reverse();
    const past = beside ? outsideSideRoads(x, z) : Infinity;
    if (past < 16) {
      // Farther out the road says nothing about the height any more.
      const own = roadSurfaceHeightAt(x, z);
      edges.push({ away: HALF + past, road: Number.isFinite(own) ? own : sideLevel(x, z) });
    }
    // The island of the roundabout is a low mound.
    const island = beside ? Math.hypot(x - RING.x, z - RING.z) : Infinity;
    if (island < RING.radius - RESORT_HALF) height = roadSurfaceHeightAt(x, z) - SHELF + 0.7 * (1 - smooth((island - 2) / 7));
    // The plaza below the Papan Suhu is cut level into the slope.
    const terrace = beside ? terraceAt(x, z) : { share: 0 };
    if (terrace.share) height += (terrace.level - height) * terrace.share;
    const dig = beside ? terraceOfYard(x, z) : { share: 0 };
    if (dig.share && height > dig.level) height += (dig.level - height) * dig.share;
    // The lawn before the name at Genting Sempah is filled up to the road.
    const lawn = beside ? { share: 0 } : lawnAt(x, z);
    if (lawn.share) height += (lawn.level - height) * lawn.share;
    // The loop's old shelf lies 1.8 m below its road and is wider than the new one; a slope of 10 m joins them.
    // In the dig its own slope does that, except beside another road.
    const own = dig.share && dig.share * smooth((outsideResort(x, z) - outsideYard(x, z)) / 6);
    for (const { away, road } of edges) height += (road - SHELF - height) * (1 - smooth((away - LEVEL) / 10)) * (height > road - SHELF ? 1 - own : 1);
    // Between two lanes of the hill the land has a shape of its own, below the line from one to the other.
    const bedded = past < 17 && past > 0 ? bedAt(x, z) : null;
    if (bedded) height = Math.min(height + (bedded.level - UNDER_BED - height) * bedded.share, bedded.level - UNDER_BED);
    for (const { away, road } of [...shelves, ...edges]) if (away < LEVEL && !(bedded && away > HALF + 0.6)) height = Math.min(height, road - bed(away));
    return terrace.share === 1 ? Math.min(height, terrace.level) : height;
  }

  // Between two legs the hill would climb to the upper road as a cliff. Settled, it leaves that height to the retaining wall.
  const raw = new Map(), places = [], limits = new Map();
  for (let d = 0; d <= CLIMB_LENGTH; d += 24) {
    const { x, z } = climbFrame(d).point, wider = Math.max(plazaExtra(d, 1), plazaExtra(d, -1)), reach = Math.ceil((WILD + 12 + wider) / STEP);
    for (let i = Math.round(x / STEP) - reach; i <= x / STEP + reach; i++) for (let j = Math.round(z / STEP) - reach; j <= z / STEP + reach; j++) {
      const px = i * STEP, pz = j * STEP, key = px * 1e5 + pz, away = Math.hypot(px - x, pz - z) - wider;
      if (away > WILD + 12) continue;
      if (!raw.has(key)) { raw.set(key, reshape(px, pz, landAt(px, pz))); places.push([px, pz]); }
      limits.set(key, Math.min(away, limits.get(key) ?? Infinity));
    }
  }
  for (const [x, z] of places) {
    const key = x * 1e5 + z, away = limits.get(key), legs = away < 52 ? clearLegs(x, z, REACH).map(leg => ({ away: leg.clear, p: climbFrame(leg.distance).point })).sort((a, b) => a.p.y - b.p.y) : [];
    let limit = STEEPEST + 8 * smooth((away - CALM) / (WILD - CALM));
    if (legs.length > 1) {
      const low = legs[0], high = legs.at(-1), above = smooth((high.p.y - low.p.y - 6) / 6);
      const between = (low.p.x - x) * (high.p.x - x) + (low.p.z - z) * (high.p.z - z) < 0;
      if (high.away < (between ? 0 : 20)) limit += (HIDDEN - limit) * above;
      else if (between) limit += (BERM - limit) * above * (1 - smooth((low.away + high.away - 46) / 10));
    }
    limits.set(key, limit);
  }
  const settled = settle(places, raw, (x, z) => limits.get(x * 1e5 + z) ?? Infinity, STEP);
  /** Metres taken off a vertex, nothing beside the loop's own road. */
  const taken = (x, z) => {
    const key = x * 1e5 + z, cut = (raw.get(key) ?? 0) - (settled.get(key) ?? 0);
    return cut && cut * (x > -900 && z < 500 ? smooth((nearestLoopPoint(x, z).away - LEVEL) / 7) : 1);
  };

  const heights = new Map(), hill = new Map();
  /** The hill before the side road's cutting. */
  const hillAt = (x, z) => {
    const key = x * 1e5 + z;
    if (hill.has(key)) return hill.get(key);
    let height = raw.get(key) ?? reshape(x, z, landAt(x, z));
    if (x % STEP === 0 && z % STEP === 0) height -= taken(x, z);
    else {
      // Between two legs a small vertex keeps to the settled ground of its 6 m square.
      const px = Math.floor(x / STEP) * STEP, pz = Math.floor(z / STEP) * STEP, s = (x - px) / STEP, t = (z - pz) / STEP;
      const corners = s + t <= 1 ? [[px, pz, 1 - s - t], [px + STEP, pz, s], [px, pz + STEP, t]] : [[px + STEP, pz + STEP, s + t - 1], [px + STEP, pz, 1 - t], [px, pz + STEP, 1 - s]];
      const cut = Math.max(...corners.map(([cx, cz]) => taken(cx, cz)));
      if (cut > 0) height += (Math.min(height, corners.reduce((sum, [cx, cz, share]) => sum + hillAt(cx, cz) * share, 0)) - height) * smooth(cut);
    }
    hill.set(key, height);
    return height;
  };
  const underpass = cutUnderpass((x, z) => hillAt(Math.round(x / STEP) * STEP, Math.round(z / STEP) * STEP));
  const vertexAt = (x, z) => {
    const key = x * 1e5 + z;
    if (!heights.has(key)) heights.set(key, underpass.ground(x, z, hillAt(x, z)));
    return heights.get(key);
  };

  // Which cells get ground, and how detailed.
  const near = new Map(), gap = (c, p) => Math.max(c * CELL_SIZE - p, 0, p - (c + 1) * CELL_SIZE);
  for (const [x, z] of line) for (let i = Math.floor((x - COARSE_REACH) / CELL_SIZE); i <= (x + COARSE_REACH) / CELL_SIZE; i++) for (let j = Math.floor((z - COARSE_REACH) / CELL_SIZE); j <= (z + COARSE_REACH) / CELL_SIZE; j++) {
    const away = Math.hypot(gap(i, x), gap(j, z)), key = `${i}_${j}`;
    if (away <= COARSE_REACH) near.set(key, Math.min(away, near.get(key) ?? Infinity));
  }
  const layout = new Map(), wanted = new Set();
  for (const [key, away] of near) {
    const [i, j] = key.split('_').map(Number), x0 = i * CELL_SIZE, z0 = j * CELL_SIZE, x1 = x0 + CELL_SIZE, z1 = z0 + CELL_SIZE;
    if (x0 >= LOOP_AREA.minX && x1 <= LOOP_AREA.maxX && z0 >= LOOP_AREA.minZ && z1 <= LOOP_AREA.maxZ) continue;
    const touchesLoop = x1 >= LOOP_AREA.minX && x0 <= LOOP_AREA.maxX && z1 >= LOOP_AREA.minZ && z0 <= LOOP_AREA.maxZ;
    layout.set(key, away <= FINE_REACH || touchesLoop ? STEP : COARSE);
  }
  const stepAt = (x, z) => inside(x, z) ? STEP : layout.get(`${Math.floor(x / CELL_SIZE)}_${Math.floor(z / CELL_SIZE)}`) ?? STEP;
  const fine = new Map();
  /** Whether the 6 m square with this corner is split into small ones. */
  const isFine = (px, pz) => {
    const key = px * 1e5 + pz;
    if (!fine.has(key)) {
      const x = px + STEP / 2, z = pz + STEP / 2;
      fine.set(key, stepAt(x, z) === STEP && (outsideClimb(x, z) < FINE_ROAD - HALF || underpassAt(x, z).away < 16 || x > -900 && z < 500 && (loopLegs(x, z, FINE_ROAD).length > 0 || outsideSideRoads(x, z) < FINE_ROAD - HALF)));
    }
    return fine.get(key);
  };
  const line2 = (a, b, t) => a + (b - a) * t;
  /** Vertices on the border of a larger square lie on its straight edges: [x, z, share][]. */
  const sourcesOf = (x, z) => {
    const spread = (size, alongX) => {
      const value = alongX ? x : z, from = Math.floor(value / size) * size, t = (value - from) / size;
      return alongX ? [[from, z, 1 - t], [from + size, z, t]] : [[x, from, 1 - t], [x, from + size, t]];
    };
    const onX = x % STEP === 0, onZ = z % STEP === 0;
    if (onX !== onZ) {
      const px = Math.floor(x / STEP) * STEP, pz = Math.floor(z / STEP) * STEP;
      if (!isFine(px, pz) || !isFine(onX ? px - STEP : px, onX ? pz : pz - STEP)) return spread(STEP, !onX);
    }
    const cellX = x % CELL_SIZE === 0, cellZ = z % CELL_SIZE === 0;
    if (!onX || !onZ || !cellX && !cellZ || x % COARSE === 0 && z % COARSE === 0) return [[x, z, 1]];
    const i = Math.floor(x / CELL_SIZE), j = Math.floor(z / CELL_SIZE);
    const coarse = (cellX ? [i - 1, i] : [i]).some(a => (cellZ ? [j - 1, j] : [j]).some(b => layout.get(`${a}_${b}`) === COARSE));
    return coarse ? spread(COARSE, cellZ && !cellX) : [[x, z, 1]];
  };
  const builtAt = (x, z) => sourcesOf(x, z).reduce((sum, [px, pz, share]) => sum + vertexAt(px, pz) * share, 0);

  /** The triangle under a place: three corners [x, z, share]. */
  const cornersAt = (x, z) => {
    let step = stepAt(x, z);
    if (step === STEP && isFine(Math.floor(x / STEP) * STEP, Math.floor(z / STEP) * STEP)) step = FINE;
    const px = Math.floor(x / step) * step, pz = Math.floor(z / step) * step, s = (x - px) / step, t = (z - pz) / step;
    return s + t <= 1 ? [[px, pz, 1 - s - t], [px, pz + step, t], [px + step, pz, s]] : [[px + step, pz + step, s + t - 1], [px + step, pz, 1 - t], [px, pz + step, 1 - s]];
  };
  const heightAt = (x, z) => cornersAt(x, z).reduce((sum, [px, pz, share]) => share > 1e-9 ? sum + builtAt(px, pz) * share : sum, 0);

  // Where a triangle still reaches above the ledge, the drain or the pavement, its corners come down.
  const beside = roadside();
  for (let pass = 0; pass < 8; pass++) {
    let lowered = 0;
    for (const { x, z, most } of beside) {
      const over = heightAt(x, z) - most;
      if (over <= 1e-3) continue;
      lowered++;
      const from = new Set(cornersAt(x, z).filter(([, , share]) => share > 1e-9).flatMap(([px, pz]) => sourcesOf(px, pz).filter(([, , share]) => share > 0).map(([a, b]) => `${a},${b}`)));
      for (const place of from) { const [a, b] = place.split(',').map(Number); heights.set(a * 1e5 + b, vertexAt(a, b) - over - 1e-3); }
    }
    if (!lowered) break;
  }

  const inRect = (x, z, step) => x >= LOOP_AREA.minX && x + step <= LOOP_AREA.maxX && z >= LOOP_AREA.minZ && z + step <= LOOP_AREA.maxZ;
  /** Small squares in the corner of a cell: all their edges but two are borders, so a simplified triangle there could not be lowered. */
  const inCorner = (px, pz) => [px, pz].every(v => { const at = (v % CELL_SIZE + CELL_SIZE) % CELL_SIZE; return at === 0 || at === CELL_SIZE - STEP; }) && isFine(px, pz);
  /** The ground of a cell. The far version has 6 m squares only, but the same vertices along the cell's border; `corners` holds what it leaves out. */
  function meshOf(key, step, version) {
    const far = version === 'far', corners = version === 'corners';
    const [x, z] = key.split('_').map(Number), x0 = x * CELL_SIZE, z0 = z * CELL_SIZE, mesh = { positions: [], normals: [], indices: [] }, ids = new Map();
    const vertex = (px, pz, reach) => {
      const id = px * 1e5 + pz;
      if (!ids.has(id)) {
        ids.set(id, mesh.positions.length / 3);
        mesh.positions.push(px, builtAt(px, pz), pz);
        const dx = heightAt(px + reach, pz) - heightAt(px - reach, pz), dz = heightAt(px, pz + reach) - heightAt(px, pz - reach), length = Math.hypot(dx, 2 * reach, dz);
        mesh.normals.push(-dx / length, 2 * reach / length, -dz / length);
      }
      return ids.get(id);
    };
    /** Half a square around corner o; the other two corners follow anticlockwise from above. */
    const half = (o, a, b, manyA, manyB) => {
      const parts = STEP / FINE, side = (to, many) => Array.from({ length: many ? parts + 1 : 2 }, (_, i) => vertex(line2(o[0], to[0], many ? i / parts : i), line2(o[1], to[1], many ? i / parts : i), many ? FINE : step));
      const p = side(a, manyA), q = side(b, manyB);
      if (manyA && manyB) {
        mesh.indices.push(p[0], p[1], q[1]);
        for (let i = 1; i < parts; i++) mesh.indices.push(q[i], p[i], p[i + 1], q[i], p[i + 1], q[i + 1]);
      } else if (manyA) for (let i = 0; i < parts; i++) mesh.indices.push(q[1], p[i], p[i + 1]);
      else if (manyB) for (let i = 0; i < parts; i++) mesh.indices.push(p[1], q[i + 1], q[i]);
      else mesh.indices.push(p[0], p[1], q[1]);
    };
    for (let px = x0; px < x0 + CELL_SIZE; px += step) for (let pz = z0; pz < z0 + CELL_SIZE; pz += step) {
      const within = inRect(px, pz, STEP);
      if (step === COARSE ? inRect(px, pz, step) : outer(px, pz, within)) continue;
      const own = step === STEP && isFine(px, pz);
      if (corners && !(own && inCorner(px, pz)) || far && own && inCorner(px, pz)) continue;
      if (own && !far) {
        for (let u = px; u < px + STEP; u += FINE) for (let v = pz; v < pz + STEP; v += FINE) {
          const a = vertex(u, v, FINE), b = vertex(u, v + FINE, FINE), c = vertex(u + FINE, v, FINE), d = vertex(u + FINE, v + FINE, FINE);
          mesh.indices.push(a, b, c, c, b, d);
        }
        continue;
      }
      // Small squares next door put more vertices on this one's edges.
      const many = (dx, dz, border) => step === STEP && (far ? border ? own || isFine(px + dx, pz + dz) : inCorner(px + dx, pz + dz) : isFine(px + dx, pz + dz));
      const a = [px, pz], b = [px, pz + step], c = [px + step, pz], d = [px + step, pz + step];
      half(a, b, c, many(-STEP, 0, px === x0), many(0, -STEP, pz === z0));
      half(d, c, b, many(STEP, 0, px + step === x0 + CELL_SIZE), many(0, STEP, pz + step === z0 + CELL_SIZE));
    }
    return mesh;
  }
  // Cells of the loop's rectangle that the climb does not reach hold ground inside the rectangle only.
  const outer = (px, pz, within) => !within && !layout.has(cellKey(px, pz));
  for (let x = LOOP_AREA.minX; x < LOOP_AREA.maxX; x += STEP) for (let z = LOOP_AREA.minZ; z < LOOP_AREA.maxZ; z += STEP) wanted.add(cellKey(x, z));
  for (const key of layout.keys()) wanted.add(key);
  let cells;
  const makeCells = () => [...wanted].map(key => {
    const step = layout.get(key) ?? STEP, [x, z] = key.split('_').map(Number);
    return { key, x, z, step, mesh: meshOf(key, step, 'near'), far: meshOf(key, step, 'far'), corners: meshOf(key, step, 'corners') };
  }).filter(cell => cell.mesh.indices.length);

  /** Places across both roads up to WALL_FOOT, with the greatest height the ground may have there. */
  function roadside() {
    const places = [], across = [0, 2, 4, HALF - 0.1, HALF + 0.6, HALF + 1.2, HALF + 1.8, HALF + 2.4, HALF + 3, WALL_FOOT, WALL_FOOT + 0.5];
    /** Surface beside a small road. On the loop, whose own places count there, nothing is asked. */
    const clearOfLoop = (x, z) => nearestLoopPoint(x, z).away < LEVEL ? Infinity : roadSurfaceHeightAt(x, z);
    const add = ({ point, right }, surface, extra = () => 0) => {
      const put = (offset, away) => {
        const x = point.x + right.x * offset, z = point.z + right.z * offset;
        places.push({ x, z, most: surface(x, z) + groundLimit(away) });
      };
      for (const side of [-1, 1]) {
        const more = extra(side);
        if (more === -Infinity) continue;
        for (const away of across) put(side * (away + more), away);
        for (let inner = 0; inner < more; inner += 2) put(side * inner, 0);
      }
    };
    for (let d = 0; d <= CLIMB_LENGTH; d += 0.5) add(climbFrame(d), (x, z) => climbSurfaceAt(d, x, z), side => plazaExtra(d, side));
    for (let d = 0; d < ROAD_LENGTH; d += 0.5) add(roadFrame(d / ROAD_LENGTH), roadSurfaceHeightAt);
    // The small roads, and the car park: across its edge, and a net of places inside.
    for (const name of [...ROAD_NAMES, 'ring']) for (let s = 0; s <= roadLength(name); s += 0.5) { const { x, z, rx, rz } = resortFrame(name, s); add({ point: { x, z }, right: { x: rx, z: rz } }, clearOfLoop, side => halfAt(name, s, side) - HALF); }
    for (const { x, z, ox, oz } of YARD_EDGE) add({ point: { x, z }, right: { x: ox, z: oz } }, roadSurfaceHeightAt, side => side > 0 ? -HALF : -Infinity);
    // The land between two lanes of the hill, in a net as fine as the beds are narrow.
    const [hx, hz] = ['x', 'z'].map(axis => HILL_ROADS.flatMap(name => [0, 0.25, 0.5, 0.75, 1].map(t => resortFrame(name, t * roadLength(name))[axis])));
    for (let x = Math.min(...hx) - 20; x < Math.max(...hx) + 20; x += 0.5) for (let z = Math.min(...hz) - 20; z < Math.max(...hz) + 20; z += 0.5) {
      const out = outsideSideRoads(x, z), bedded = out > 0.1 && out < 8.5 && nearestLoopPoint(x, z).away > LEVEL ? bedAt(x, z) : null;
      if (bedded) places.push({ x, z, most: bedded.level - UNDER_BED / 2 });
    }
    const xs = YARD_EDGE.map(p => p.x), zs = YARD_EDGE.map(p => p.z);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 2) for (let z = Math.min(...zs); z < Math.max(...zs); z += 2) if (outsideYard(x, z) < 0) places.push({ x, z, most: roadSurfaceHeightAt(x, z) + groundLimit(0) });
    for (let s = 9; s < UNDERPASS_LENGTH - 9; s++) for (let o = -4; o <= 4; o++) { const { x, z, rx, rz } = underpassFrame(s); places.push({ x: x + rx * o, z: z + rz * o, most: underpass.floorAt(s) - 0.1 }); }
    return places;
  }
  /**
   * Lowers the corners of a simplified mesh, border aside, until it too stays below pavement, ledge and drain.
   * The places of one cell are few enough to look at each triangle's box.
   */
  function pressFar({ positions, indices }, key) {
    const x0 = +key.split('_')[0] * CELL_SIZE, z0 = +key.split('_')[1] * CELL_SIZE, SIZE = 12, bins = new Map();
    const near = beside.filter(({ x, z }) => x >= x0 && x <= x0 + CELL_SIZE && z >= z0 && z <= z0 + CELL_SIZE);
    if (!near.length) return;
    for (let i = 0; i < indices.length; i += 3) {
      const p = [0, 1, 2].map(k => indices[i + k] * 3), of = axis => p.map(v => positions[v + axis]);
      const [xs, zs] = [of(0), of(2)], cell = (v, from) => Math.floor((v - from) / SIZE);
      for (let u = cell(Math.min(...xs), x0); u <= cell(Math.max(...xs), x0); u++) for (let v = cell(Math.min(...zs), z0); v <= cell(Math.max(...zs), z0); v++) {
        const at = u * 100 + v;
        if (!bins.has(at)) bins.set(at, []);
        bins.get(at).push(i);
      }
    }
    const fixed = v => (positions[v * 3] - x0) % CELL_SIZE === 0 || (positions[v * 3 + 2] - z0) % CELL_SIZE === 0;
    for (let pass = 0; pass < 20; pass++) {
      let lowered = false;
      for (const { x, z, most } of near) for (const i of bins.get(Math.floor((x - x0) / SIZE) * 100 + Math.floor((z - z0) / SIZE)) ?? []) {
        const v = [0, 1, 2].map(k => indices[i + k]), [ax, ay, az, bx, by, bz, cx, cy, cz] = v.flatMap(k => [positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]]);
        const area = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), s = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / area, t = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / area, shares = [s, t, 1 - s - t];
        if (!(Math.min(...shares) >= -1e-6)) continue;
        const over = ay * s + by * t + cy * shares[2] - most, free = v.map((k, n) => fixed(k) ? 0 : Math.max(0, shares[n])), sum = free.reduce((a, b) => a + b * b, 0);
        if (over <= 1e-3 || sum < 1e-4) continue;
        lowered = true;
        v.forEach((k, n) => { positions[k * 3 + 1] -= (over + 1e-3) * free[n] / sum; });
      }
      if (!lowered) break;
    }
  }

  return {
    /** Made on first use, because most readers only ask for heights. */
    get cells() { return cells ??= makeCells(); },
    pressFar,
    outsideClimb,
    /** Heights of the road that passes under the climb in Gohtong Jaya. */
    underpass,
    /** New height of a vertex of the loop's old 6 m terrain. Between them the ground has small squares: use heightAt. */
    loopVertex: (x, y, z) => vertexAt(x, z),
    /** Height of the built triangles. */
    heightAt,
    /** Slope of the built triangle in degrees. */
    steepness(x, z) {
      const [[ax, az], [bx, bz], [cx, cz]] = cornersAt(x, z), a = builtAt(ax, az);
      return Math.atan(Math.hypot((builtAt(bx, bz) - a) / (bx - ax + bz - az), (builtAt(cx, cz) - a) / (cx - ax + cz - az))) * 180 / Math.PI;
    },
  };
}
