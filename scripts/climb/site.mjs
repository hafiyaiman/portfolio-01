// What plants along the climb must respect: ground, both roads, buildings, roadside objects and views.
import fs from 'node:fs/promises';
import { CLIMB_LENGTH, CLIMB_WIDEST, clearLegs, climbFrame, outsideClimb } from '../../components/game/environment/climb.ts';
import { BILLBOARDS, billboardHeight, billboardPlaces, onBillboard } from '../../components/game/environment/billboards.ts';
import { drivingFrame, readerAt } from '../../components/game/environment/route.ts';
import { loopClearance, ROAD_LENGTH, ROAD_WIDTH, roadFrame } from '../../components/game/environment/track.ts';
import { CELL_SIZE } from '../../components/game/world/cells.ts';
import { crownRadius, HIDDEN, loopVariant, lowestView, openingAt, plantKind, prepareTrees, resortViewAt, treeTop } from '../../components/game/world/forestCells.ts';
import { readAccessor, readGlb } from '../lib/glb.mjs';
import { planRoute } from '../scenery/climbRoadside.mjs';
import { HELIPAD } from '../scenery/resort.mjs';
import { frontOf, HIDDEN_SHOPS, planTowns, townFootprints } from '../scenery/towns.mjs';
import { readGround } from './ground.mjs';
import { LOOP_AREA } from './land.mjs';
import { buildRoads, VERGE } from './road.mjs';
import { readMap } from './sources.mjs';
import { underpassOutlines } from './underpass.mjs';

/** Tops of the highest resort towers, read from the built world cells. */
const SKYLINE = [{ x: 963, y: 566, z: -1425 }, { x: 1260, y: 554, z: -1673 }, { x: 735, y: 548, z: -1726 }];
const HALF = ROAD_WIDTH / 2, BIN = 48;
/** Between these distances from the climb and from the loop, the climb's forest grows alone. Elsewhere it only fills gaps. */
export const CLIMB_REACH = 230, LOOP_REACH = 62;
export const FOREST = 'public/maps/genting/blender/forest.json', COURSE = 'public/maps/genting/blender/course.glb';
/** Steepest ground plants hold on to, over 6 m: 60 degrees. */
const STEEPEST = Math.tan(Math.PI / 3);
/** Radius of the trunk's foot at scale 1, buttresses included, for every variant with a bare stem. */
export const TRUNK = { 0: 2.1, 1: 2.2, 2: 0.5, 3: 1.7, 4: 0.25, 5: 0.25, 10: 0.3 };
/** The camera rides this far behind the car and this high; the line from it to the road ahead crosses the inside of bends. */
const CAMERA = { back: 8.5, up: 4.1 }, AHEAD = 40, TARGET = 0.6;
/** Share of a tree's height below its crown. */
const STEM = 0.35;
const HALL = 'building_07b85bd1-88e5-41d1-aa8c-8fad683b258b_part_1', PAGODA = 'Landmark_ChinSwee_Pagoda';
/** Loop distances from which the terrain lets a driver see the hall or pagoda of Chin Swee. */
const CHIN_SWEE_VIEWS = [1300, 1325, 1350, 1375, 1400, 1425, 1450, 1475, 1500, 1525, 1550];

/** Height of the highest triangle over a point, or NaN outside the mesh. */
export function surface(meshes, bin = 8) {
  const bins = new Map();
  meshes.forEach(({ positions: p, indices }, mesh) => {
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
      const x0 = Math.floor(Math.min(p[a], p[b], p[c]) / bin), x1 = Math.floor(Math.max(p[a], p[b], p[c]) / bin);
      const z0 = Math.floor(Math.min(p[a + 2], p[b + 2], p[c + 2]) / bin), z1 = Math.floor(Math.max(p[a + 2], p[b + 2], p[c + 2]) / bin);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const key = x * 100003 + z;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(mesh, a, b, c);
      }
    }
  });
  return (x, z) => {
    const list = bins.get(Math.floor(x / bin) * 100003 + Math.floor(z / bin)) ?? [];
    let best = NaN;
    for (let i = 0; i < list.length; i += 4) {
      const p = meshes[list[i]].positions, a = list[i + 1], b = list[i + 2], c = list[i + 3];
      const det = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
      if (Math.abs(det) < 1e-9) continue;
      const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / det;
      const v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = p[a + 1] * u + p[b + 1] * v + p[c + 1] * (1 - u - v);
      if (!(y <= best)) best = y;
    }
    return best;
  };
}

const outlineOf = place => place.outline.map(p => Array.isArray(p) ? [p[0], p.at(-1)] : [p.x, p.z]);

/** Distance to a closed outline, 0 inside it. */
function outlineDistance(outline, x, z) {
  let best = Infinity, within = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[j], [bx, bz] = outline[i], dx = bx - ax, dz = bz - az;
    if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) within = !within;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return within ? 0 : best;
}

/** Where cars drive on the climb, up (1) or down (-1), between its two ends. */
export const lane = (d, way) => drivingFrame(Math.max(0, Math.min(CLIMB_LENGTH, d)), way).point;

/** Lines of sight across the inside of bends, as points with the height nothing may reach. The hill hides some of them anyway. */
function cornerLines(heightAt) {
  const points = new Map(), roads = [
    [CLIMB_LENGTH, d => lane(d, 1), [1]],
    [CLIMB_LENGTH, d => lane(d, -1), [-1]],
    [ROAD_LENGTH, d => roadFrame((d + ROAD_LENGTH) % ROAD_LENGTH / ROAD_LENGTH).point, [1, -1]],
  ];
  for (const [length, at, ways] of roads) for (let d = 0; d < length; d += 3) for (const way of ways) {
    const eye = at(d - way * CAMERA.back), end = at(d + way * AHEAD), line = [], paved = Array.from({ length: 20 }, (_, i) => at(d + way * i * AHEAD / 19));
    const steps = Math.ceil(Math.hypot(end.x - eye.x, end.z - eye.z) / 2), from = eye.y + CAMERA.up, to = end.y + TARGET;
    let open = true;
    for (let i = 1; i < steps && open; i++) {
      const t = i / steps, x = eye.x + (end.x - eye.x) * t, z = eye.z + (end.z - eye.z) * t, y = from + (to - from) * t;
      if (paved.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > HALF * HALF)) { open = heightAt(x, z) < y - 0.3; line.push({ x, y, z }); }
    }
    // Many lines cross the same place: the lowest and the highest say enough.
    if (open) for (const { x, y, z } of line) {
      const key = `${Math.round(x)}:${Math.round(z)}`, place = points.get(key);
      if (!place) points.set(key, { x, z, low: y, high: y });
      else { place.low = Math.min(place.low, y); place.high = Math.max(place.high, y); }
    }
  }
  return [...points.values()];
}

/** The ground that billboards stand on, as points where nothing else may stand. */
export const billboardFeet = billboardPlaces.flatMap((place, i) => {
  const half = BILLBOARDS[i].width / 2, columns = Math.ceil(half / 0.75);
  return Array.from({ length: columns + 1 }, (_, k) => [0.6, -0.8, -2].map(front => ({ ...onBillboard(place, half * (2 * k / columns - 1), 0, front), r: 0.4 }))).flat();
});

/** The view of drivers on the billboards, as points with the lowest and highest line of sight there. */
function billboardLines() {
  const points = [], FROM = 160, TO = 15;
  billboardPlaces.forEach((place, i) => {
    const { width } = BILLBOARDS[i], high = billboardHeight(BILLBOARDS[i]);
    for (let back = TO; back <= FROM; back += 5) {
      const { point: eye, tangent } = readerAt(BILLBOARDS[i], back), dx = place.x - eye.x, dz = place.z - eye.z, away = Math.hypot(dx, dz);
      // Not yet in the picture, or seen from the side.
      if ((dx * tangent.x + dz * tangent.z) / away / Math.hypot(tangent.x, tangent.z) < 0.8 || -(dx * Math.sin(place.turn) + dz * Math.cos(place.turn)) / away < 0.45) continue;
      for (let k = -2; k <= 2; k++) {
        const end = onBillboard(place, k * width / 4, 0, 0), steps = Math.ceil(Math.hypot(end.x - eye.x, end.z - eye.z) / 2);
        for (let j = 1; j <= steps; j++) {
          const t = j / steps, from = eye.y + CAMERA.up;
          points.push({ x: eye.x + (end.x - eye.x) * t, z: eye.z + (end.z - eye.z) * t, low: from + (place.y - from) * t, high: from + (place.y + high - from) * t });
        }
      }
    }
  });
  return points;
}

/** Things in squares of BIN metres, each entered `reach` beyond its box. */
function binned(things, boxOf, reach) {
  const bins = new Map();
  for (const thing of things) {
    const [x0, z0, x1, z1] = boxOf(thing).map((v, i) => Math.floor((v + (i < 2 ? -reach : reach)) / BIN));
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const key = `${i}:${j}`;
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(thing);
    }
  }
  return (x, z) => bins.get(`${Math.floor(x / BIN)}:${Math.floor(z / BIN)}`) ?? [];
}

/** slopeAt(x, z): how far a point lies behind the wall or face of a slope (negative: on it or in front) and the turf height there, or null. Where two stretches of a bend overlap, a point on the cover of either counts as on it. */
export function slopeLookup(slopes) {
  const reachOf = ({ cover, fill }) => Math.max(cover, fill.at(-1)[0]) + 0.5;
  const near = binned(slopes.flatMap(slope => slope.nodes), node => { const { toe } = node, reach = Math.max(reachOf(node), 3) + node.half; return [toe.x - reach, toe.z - reach, toe.x + reach, toe.z + reach]; }, 0);
  return (x, z) => {
    let best = null, nearest = Infinity, covered = Infinity;
    for (const node of near(x, z)) {
      const { toe, out, cover, half, fill } = node, dx = x - toe.x, dz = z - toe.z, back = dx * out.x + dz * out.z, across = Math.abs(dx * out.z - dz * out.x);
      if (back < -3 || back > reachOf(node) || across > half) continue;
      if (back > 0) covered = Math.min(covered, back - cover);
      if (across > nearest) continue;
      nearest = across;
      const past = fill.findIndex(([at]) => at >= back), k = past < 0 ? fill.length - 1 : Math.max(1, past), [x0, y0] = fill[k - 1], [x1, y1] = fill[k];
      best = { behind: back - cover, top: y0 + (y1 - y0) * Math.min(1, Math.max(0, (back - x0) / (x1 - x0 || 1))) };
    }
    return best && covered < 0 ? { ...best, behind: Math.min(best.behind, covered) } : best;
  };
}

/** Stops with a side that falls away far enough to look out over the forest, and stops that see a resort tower. */
export function findViews(heightAt) {
  const candidates = [];
  for (let d = 150; d < CLIMB_LENGTH - 250; d += 25) {
    const { point, tangent, right } = climbFrame(d);
    for (const side of [-1, 1]) {
      let depth = 0, open = true;
      for (const lean of [-0.3, 0, 0.3, 0.7]) for (let out = 30; out <= 420 && open; out += 30) {
        const x = point.x + right.x * side * out + tangent.x * lean * out, z = point.z + right.z * side * out + tangent.z * lean * out;
        const below = point.y + 2.4 - 0.05 * out - heightAt(x, z);
        if (below < (out < 60 ? 1 : 6)) open = false;
        depth += Math.min(below, 60);
      }
      if (open) candidates.push({ d, side, depth });
    }
  }
  const chosen = [];
  for (const c of candidates.sort((a, b) => b.depth - a.depth)) if (chosen.every(o => Math.abs(o.d - c.d) >= 260)) chosen.push(c);
  const openings = chosen.sort((a, b) => a.d - b.d).map(({ d, side }) => [d, side]);

  // Terrain hides the resort from much of the road. Where 35 m of a tower clear it ahead of the car, the trees make way.
  const sights = [];
  for (let d = 5000; d < CLIMB_LENGTH - 100; d += 50) {
    const { point, tangent } = climbFrame(d), eye = point.y + 3;
    const [best] = SKYLINE.map(top => {
      const reach = Math.hypot(top.x - point.x, top.z - point.z), toX = (top.x - point.x) / reach, toZ = (top.z - point.z) / reach;
      let rise = -Infinity;
      for (let along = 20; along < reach - 80; along += 20) rise = Math.max(rise, (heightAt(point.x + toX * along, point.z + toZ * along) - eye) / along);
      const shown = top.y - eye - rise * reach;
      return { d, target: { ...top, y: top.y - Math.min(60, shown - 5) }, shown, turn: Math.acos(Math.min(1, (toX * tangent.x + toZ * tangent.z) / Math.hypot(tangent.x, tangent.z))) };
    }).filter(({ shown, turn }) => shown > 35 && turn < 0.7).sort((p, q) => p.turn - q.turn);
    if (best) sights.push(best);
  }
  const resort = [];
  for (const sight of sights.sort((p, q) => p.turn - q.turn)) if (resort.every(o => Math.abs(o.d - sight.d) >= 250)) resort.push(sight);
  resort.sort((p, q) => p.d - q.d);
  return { openings, resort };
}

/** Outline around all points, for the ground between a building and the stretch of road that looks at it. */
function hull(points) {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = list => list.reduce((line, p) => {
    while (line.length > 1 && (line.at(-1)[0] - line.at(-2)[0]) * (p[1] - line.at(-2)[1]) <= (line.at(-1)[1] - line.at(-2)[1]) * (p[0] - line.at(-2)[0])) line.pop();
    return [...line, p];
  }, []).slice(0, -1);
  return [...chain(sorted), ...chain(sorted.toReversed())];
}

/** Buildings this close to the climb show their front to it. */
const FACING = 70;
/** The open ground in front of each building that faces the climb, once for each way. Buildings the hill hides from a way get none there, and HIDDEN_SHOPS get none at all. */
export function townFronts(buildings, heightAt) {
  return buildings.filter(({ id }) => !HIDDEN_SHOPS.has(id)).flatMap(({ prism, road, distance, special, bay }) => [1, -1].flatMap(way => {
    const { loop, base, top } = prism, point = lane(distance, way), away = outlineDistance(loop, point.x, point.z), eye = point.y + 3.4;
    if (away > FACING || special === 'canopy' && prism.area < 200) return [];
    const { a, b } = frontOf(loop, road), front = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], high = base + (top - base) * 0.8;
    for (let s = 0.1; s < 0.95; s += 0.05) if (heightAt(point.x + (front[0] - point.x) * s, point.z + (front[1] - point.z) * s) > eye + (high - eye) * s) return [];
    // Farther from the road, a building comes into view earlier. A narrow bay needs more room than a whole row.
    const reach = bay ? Math.min(110, 60 + away) : Math.min(75, 30 + away), stretch = [-1, -0.5, 0, 0.5, 1].map(s => lane(distance + s * reach, way));
    return [{ loop, eye, sill: base + 0.8, outline: hull([...loop, ...stretch.map(p => [p.x, p.z])]) }];
  }));
}

/** Buildings and landmarks of the loop from above: the triangles of their roofs, and the box and height of Chin Swee's two. */
async function readLoopBuildings() {
  const { gltf, views } = await readGlb(COURSE), outlines = [], temple = {};
  for (const node of gltf.nodes) if (/^(building_|Landmark_)/.test(node.name)) for (const primitive of gltf.meshes[node.mesh].primitives) {
    const p = readAccessor(gltf, views, primitive.attributes.POSITION), indices = readAccessor(gltf, views, primitive.indices);
    for (let t = 0; t < indices.length; t += 3) {
      const corners = [0, 1, 2].map(k => [p[indices[t + k] * 3], p[indices[t + k] * 3 + 2]]), [a, b, c] = corners;
      if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 1e-3) outlines.push(corners);
    }
    if (node.name !== HALL && node.name !== PAGODA) continue;
    const [x, y, z] = [0, 1, 2].map(axis => p.filter((_, i) => i % 3 === axis)), middle = v => (Math.min(...v) + Math.max(...v)) / 2;
    temple[node.name] = { x: middle(x), z: middle(z), base: Math.min(...y), top: Math.max(...y), outline: [[Math.min(...x), Math.min(...z)], [Math.max(...x), Math.min(...z)], [Math.max(...x), Math.max(...z)], [Math.min(...x), Math.max(...z)]] };
  }
  const hall = temple[HALL], pagoda = temple[PAGODA];
  // The pagoda is drawn on a terrace wider than its place in the course file.
  outlines.push(Array.from({ length: 12 }, (_, i) => [pagoda.x + Math.cos(i * Math.PI / 6) * 11.9, pagoda.z + Math.sin(i * Math.PI / 6) * 11.9]));
  // The landing pad is not in the course file.
  outlines.push(Array.from({ length: 24 }, (_, i) => [HELIPAD.center[0] + Math.cos(i * Math.PI / 12) * (HELIPAD.radius + 1), HELIPAD.center[1] + Math.sin(i * Math.PI / 12) * (HELIPAD.radius + 1)]));
  return { outlines, hall, pagoda, forecourt: hull([...hall.outline, ...pagoda.outline]) };
}

export async function readSite() {
  const ground = await readGround(), [map, towns, { climb: plan, loop: loopPlan }, loop] = await Promise.all([readMap(), townFootprints(ground), planRoute(ground), readLoopBuildings()]);
  const { heightAt } = ground;
  const distanceTo = outlines => {
    const near = binned(outlines, o => [Math.min(...o.map(p => p[0])), Math.min(...o.map(p => p[1])), Math.max(...o.map(p => p[0])), Math.max(...o.map(p => p[1]))], 40);
    return (x, z) => near(x, z).reduce((best, outline) => Math.min(best, outlineDistance(outline, x, z)), Infinity);
  };
  const outlines = [...[...map.places, ...towns].map(outlineOf).filter(o => o.length > 2), ...underpassOutlines()];
  const mappedDistance = distanceTo(outlines), buildingDistance = distanceTo([...outlines, ...loop.outlines]);

  const fronts = townFronts((await planTowns(ground)).buildings, heightAt);
  const frontsNear = binned(fronts, ({ outline: o }) => [Math.min(...o.map(p => p[0])), Math.min(...o.map(p => p[1])), Math.max(...o.map(p => p[0])), Math.max(...o.map(p => p[1]))], 12);

  const furniture = [...plan.signs, ...plan.chevrons, ...plan.lamps, ...plan.kilometrePosts].map(({ p, width = 1.4 }) => ({ x: p.x, z: p.z, r: Math.min(2, width / 2) })).concat(billboardFeet);
  const slopeAt = slopeLookup(plan.slopes);
  // Signs and chevrons stay in sight from the lane of the drivers they face, also where that is across the other way.
  const sight = [...plan.signs, ...plan.chevrons].flatMap(({ p: o, normal }) => {
    const [leg] = clearLegs(o.x, o.z, 16);
    return !leg ? [] : [24, 40].flatMap(away => {
      const { tangent } = climbFrame(leg.distance), way = normal.x * tangent.x + normal.z * tangent.z > 0 ? -1 : 1;
      const point = lane(leg.distance - way * away, way), steps = 16;
      return Array.from({ length: steps - 1 }, (_, i) => ({ x: o.x + (point.x - o.x) * (i + 1) / steps, z: o.z + (point.z - o.z) * (i + 1) / steps, r: 0 }));
    });
  });
  const hits = (list, reach) => {
    const near = binned(list, ({ x, z, r }) => [x - r, z - r, x + r, z + r], reach);
    return (x, z, radius) => near(x, z).some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (radius + o.r) ** 2);
  };

  const line = Array.from({ length: Math.ceil(CLIMB_LENGTH / 12) + 1 }, (_, i) => climbFrame(i * 12).point), RASTER = 24;
  /** `exact` near the road, and an even slope between raster points beyond `near`, a few metres short halfway between two legs. */
  const roadDistance = (measure, exact, near) => {
    const field = new Map(), node = (i, j) => {
      const key = i * 100003 + j;
      if (!field.has(key)) field.set(key, measure(i * RASTER, j * RASTER));
      return field.get(key);
    };
    return (x, z) => {
      const u = x / RASTER, v = z / RASTER, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
      const rough = (node(i, j) * (1 - s) + node(i + 1, j) * s) * (1 - t) + (node(i, j + 1) * (1 - s) + node(i + 1, j + 1) * s) * t;
      return rough > near ? rough : exact(x, z);
    };
  };
  /** Metres to the climb's centreline; the turning area counts as road. outsideClimb knows no legs beyond 64 m. */
  const besideClimb = roadDistance((x, z) => Math.sqrt(line.reduce((best, p) => Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2), Infinity)), (x, z) => outsideClimb(x, z) + HALF, 48);
  // At the toll and where the ways lie apart the centreline says little about where the pavement ends.
  const climbDistance = (x, z) => {
    const distance = besideClimb(x, z);
    return distance > 40 && distance < 64 + CLIMB_WIDEST ? Math.min(distance, outsideClimb(x, z) + HALF) : distance;
  };
  const loopAway = (x, z) => loopClearance(x, z), loopNear = roadDistance(loopAway, loopAway, 90);
  const loopDistance = (x, z) => x > -900 && z < 500 ? loopNear(x, z) : Infinity;

  /** Rise per metre over 6 m, in the steepest of four directions. */
  const steepness = (x, z) => Math.max(...[[3, 0], [0, 3], [2.12, 2.12], [2.12, -2.12]].map(([dx, dz]) => Math.abs(heightAt(x + dx, z + dz) - heightAt(x - dx, z - dz)))) / 6;

  const onWall = hits(plan.walls.flat().map(({ p }) => ({ x: p.x, z: p.z, r: 1.4 })), 3);
  /** Whether nothing holds on here: a cliff, or the face of a retaining wall. */
  const bare = (x, z) => steepness(x, z) > STEEPEST || onWall(x, z, 0);

  const verge = surface([buildRoads(ground).Verge]);
  /** Ground a small plant stands on, NaN on a wall or cliff: beside both roads the verge strip covers the terrain. */
  const footing = (x, z) => {
    if (bare(x, z)) return NaN;
    const land = heightAt(x, z), slope = slopeAt(x, z);
    if (slope) return slope.behind < 1 ? NaN : Math.max(land, slope.top);
    const strip = verge(x, z);
    if (Number.isFinite(strip)) return Math.max(land, strip);
    // Where the strip is missing this close to a road, a retaining wall stands instead.
    return Math.min(climbDistance(x, z), loopDistance(x, z)) < VERGE - 0.3 ? NaN : land;
  };

  /** How far a stem goes into the ground, so that its foot shows nowhere on a slope. */
  const sink = (x, z, variant, scale) => {
    const reach = (TRUNK[variant] ?? 0) * scale, land = heightAt(x, z);
    let low = land;
    for (let i = 0; reach && i < 16; i++) for (const r of [reach, reach / 2]) low = Math.min(low, heightAt(x + Math.cos(i * Math.PI / 8) * r, z + Math.sin(i * Math.PI / 8) * r));
    return land - low + (reach ? 0.05 : 0);
  };

  const cornersNear = binned([...cornerLines(heightAt), ...billboardLines()], ({ x, z }) => [x, z, x, z], 12);
  /** Whether a plant hides the road ahead from a driver in a bend, or a billboard. Below its crown a tree lets the view through. */
  const hidesCorner = (x, y, z, scale, variant) => {
    const top = treeTop(variant) * scale, low = plantKind(variant) === 'tree' ? y + top * STEM : y, radius = crownRadius(variant) * scale + 0.4;
    return cornersNear(x, z).some(o => o.high > low && o.low < y + top && (o.x - x) ** 2 + (o.z - z) ** 2 < radius * radius);
  };

  const { openings, resort } = findViews(heightAt);
  const views = { openings: openings.map(([d, side]) => openingAt(climbFrame, d, side)), resort: resort.map(({ d, target }) => resortViewAt(climbFrame(d).point, 40, target)) };
  // The road looks up at Chin Swee over bushes: the upper half of the hall shows, and the pagoda from its second storey.
  const temple = [[loop.hall, 0.5], [loop.pagoda, 0.3]].flatMap(([{ x, z, base, top }, share]) => CHIN_SWEE_VIEWS.map(d => {
    const viewTo = y => ({ openings: [], resort: [resortViewAt(roadFrame(d / ROAD_LENGTH).point, 24, { x, z, y })] });
    return { low: viewTo(base + (top - base) * share), roof: viewTo(top) };
  }));
  // The hill rises close below these sight lines, so nothing tall may stand on it unless it hides even the roof.
  const templeLimit = (x, y, z) => temple.reduce((limit, { low, roof }) => lowestView(roof, x, y, z) === Infinity ? limit : Math.min(limit, lowestView(low, x, -Infinity, z)), Infinity);
  const built = new Set(ground.cells.map(({ key }) => key));
  return {
    ground, heightAt, footing, slopeAt, steepness, bare, sink, hidesCorner,
    /** The roadside plan of the loop: signs, lamps, slopes. */
    loopPlan,
    /** Ground under a tree or clump: the terrain, or the turf laid behind a concrete slope. */
    standing: (x, z) => Math.max(heightAt(x, z), slopeAt(x, z)?.top ?? -Infinity),
    /** Metres to the nearest building of the map, the towns or the loop, Infinity beyond 40 m. */
    buildingDistance,
    /** The same without the loop's buildings, which the loop's own forest already keeps clear of. */
    mappedDistance,
    /** Metres to the ground between the hall and the pagoda of Chin Swee. */
    forecourtDistance: (x, z) => outlineDistance(loop.forecourt, x, z),
    climbDistance, loopDistance, openings, resort,
    /** Whether a sign, lamp or post stands within `radius`. */
    furniture: hits(furniture, 14),
    /** Whether a plant of this radius hides one from the drivers. */
    signView: hits(sight, 10),
    /** Highest a plant may reach without closing one of the climb's views. */
    viewLimit: (x, y, z) => Math.min(lowestView(views, x, y, z), Math.hypot(x - loop.hall.x, z - loop.hall.z) < 220 ? templeLimit(x, y, z) : Infinity),
    /** Highest a plant of this radius may reach without hiding a building front from the climb, or Infinity where none looks at the road. */
    frontLimit: (x, z, radius) => frontsNear(x, z).reduce((limit, { loop, eye, sill, outline }) => {
      if (outlineDistance(outline, x, z) > radius) return limit;
      const away = climbDistance(x, z), rest = outlineDistance(loop, x, z);
      return Math.min(limit, eye + (sill - eye) * away / (away + rest));
    }, Infinity),
    /** Whether ground is built here. */
    hasGround: (x, z) => x >= LOOP_AREA.minX && x <= LOOP_AREA.maxX && z >= LOOP_AREA.minZ && z <= LOOP_AREA.maxZ || built.has(`${Math.floor(x / CELL_SIZE)}_${Math.floor(z / CELL_SIZE)}`),
  };
}

/** Whether a crown of the loop's own forest has to go: road, building, sign or view of the climb. */
export function inTheWay(site, x, z, radius, top, y) {
  const away = site.climbDistance(x, z);
  if (away > 420) return top > site.viewLimit(x, y, z);
  return away < 64 && (away < HALF + 5 || away - radius < HALF + 0.9) || site.mappedDistance(x, z) < 1.5
    || away < 80 && (site.furniture(x, z, Math.min(radius, 3)) || (site.slopeAt(x, z)?.behind ?? 9) < 1) || top > site.viewLimit(x, y, z);
}

/** Metres from a road within which trees on a slope stand deeper. */
export const FOOT_SEEN = 70;
/** New heights for forest.json trees whose ground moved, and trees to hide: [row, centimetres or HIDDEN][]. */
export async function fitLoopTrees(site) {
  const rows = JSON.parse(await fs.readFile(FOREST, 'utf8')), moves = [];
  rows.forEach(([x, y, z, scale, , variant], row) => {
    const land = site.heightAt(x, z), away = Math.min(site.climbDistance(x, z), site.loopDistance(x, z));
    // Farther from a road nobody sees a trunk's foot.
    const shiftOf = grown => Math.round((land - (away < FOOT_SEEN ? site.sink(x, z, grown, scale) : 0) - y) * 100);
    // The height of the foot decides what grows, so a sunk row can turn into another tree with a wider foot.
    const grown = loopVariant(rows[row], row, y + shiftOf(loopVariant(rows[row], row, land)) / 100), shift = shiftOf(grown), foot = y + shift / 100, top = foot + treeTop(variant) * scale;
    if (inTheWay(site, x, z, crownRadius(variant) * scale, top, land) || away < 60 && site.hidesCorner(x, foot, z, scale, grown)) moves.push([row, HIDDEN]);
    else if (Math.abs(shift) > 4) moves.push([row, shift]);
  });
  return { rows, moves, trees: prepareTrees(rows, new Map(moves)) };
}
