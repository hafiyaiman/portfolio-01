// Run: node --experimental-strip-types --test scripts/scenery/dividers.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { Triangle, Vector3 } from 'three';
import { drawnDivider, HELD } from '../../components/game/environment/roadsideTable.ts';
import { lowerWallAt, MEDIAN, TOLL, WALL } from '../../components/game/environment/toll.ts';
import { burns } from '../build-lamps.mjs';
import { ISLAND } from '../climb/entrance.mjs';
import { readGround } from '../climb/ground.mjs';
import { buildRoads, wallRuns, wallTypeAt } from '../climb/road.mjs';
import { buildRouteRoadside, planRoute } from './climbRoadside.mjs';
import { buildDividers } from './dividers.mjs';
import { CORES, createFlat } from './edges.mjs';
import { buildPapanSuhu } from './papanSuhu.mjs';
import { Mesh, putTwinLamp } from './roadside.mjs';
import { buildToll } from './toll.mjs';

// What cars run into, and the lamps, as they were before the dividers.
const MEDIAN_SHA = '58bc5499a64b8adfb70d3a46d476abea4f8623fb', LAMPS_SHA = '79b2eb0f647880d2b0731a3db71c141c000978f7';
const sha1 = (...parts) => parts.reduce((hash, part) => hash.update(part), crypto.createHash('sha1')).digest('hex');
const ground = await readGround(), roads = buildRoads(ground), runs = wallRuns(), { lamps } = (await planRoute(ground)).climb;
const DRESSED = ['stone', 'hedge', 'planter', 'strip', 'rail'], isPlain = type => type === 'concrete' || type === 'today';

// Every tile has a place of its own in this picture, so that leaves can be told from stone.
const TILES = ['rubble', 'leaves', 'turf', 'concrete', 'metal', 'white'], uv = Object.fromEntries(TILES.map((tile, i) => [tile, { u0: i * 10, v0: 0, u1: i * 10 + 1, v1: 1 }]));
const tileOf = (mesh, i) => TILES[Math.floor(mesh.uvs[mesh.indices[i * 3] * 2] / 10)];
const pointOf = ({ positions: p }, i) => new Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
const trianglesOf = mesh => Array.from({ length: mesh.indices.length / 3 }, (_, i) => [0, 1, 2].map(k => pointOf(mesh, mesh.indices[i * 3 + k])));

/** The straight pieces of each run, by where they lie. */
const BIN = 8, binOf = (x, z) => `${Math.floor(x / BIN)}:${Math.floor(z / BIN)}`, piecesOf = new Map(runs.map(({ places }) => {
  const bins = new Map();
  places.slice(1).forEach((b, i) => { const a = places[i]; for (const key of new Set([-1, 0, 1].flatMap(j => [-1, 0, 1].map(k => binOf(a.x + j * 4, a.z + k * 4))))) { if (!bins.has(key)) bins.set(key, []); bins.get(key).push([a, b]); } });
  return [places, bins];
}));
/** Where a point lies on a run: metres of the climb, across from the middle of the solid wall, and above its foot. Undefined beyond the ends. */
function placeOn({ places }, p) {
  let best;
  (piecesOf.get(places).get(binOf(p.x, p.z)) ?? []).forEach(([a, b]) => {
    const at = t => { const mix = key => a[key] + (b[key] - a[key]) * t, dx = p.x - mix('x'), dz = p.z - mix('z'), long = Math.hypot(mix('ox'), mix('oz')); return { cross: dx * mix('oz') - dz * mix('ox'), across: (dx * mix('ox') + dz * mix('oz')) / long ** 2, up: p.y - mix('y'), d: mix('d') }; };
    let [low, high] = [-0.01, 1.01];
    const from = at(low).cross;
    if (from * at(high).cross > 0) return;
    for (let k = 0; k < 40; k++) { const middle = (low + high) / 2; if (at(middle).cross * from > 0) low = middle; else high = middle; }
    const found = at(low);
    if (Math.abs(found.across) < 1 && (!best || Math.abs(found.across) < Math.abs(best.across))) best = found;
  });
  return best;
}
/** Each run on its own: what is drawn of it in the picture, its cores, and its steel or concrete from the road. */
const built = runs.map(run => {
  const mesh = new Mesh(uv), flat = createFlat(), near = [];
  buildDividers(mesh, flat, [run], lamps);
  for (const part of isPlain(run.type) ? [roads.Median, roads.MedianLight, roads.MedianDark] : run.type === 'rail' ? [roads.MedianRail] : []) for (let i = 0; i < part.indices.length; i += 3) {
    const corners = [0, 1, 2].map(k => pointOf(part, part.indices[i + k]));
    if (corners[0].distanceTo(run.places[0]) > run.to - run.from + 20) continue;
    const spots = corners.map(p => placeOn(run, p));
    if (spots.every(Boolean)) near.push({ corners, spots });
  }
  const own = trianglesOf(mesh).map((corners, i) => ({ corners, spots: corners.map(p => placeOn(run, p)), tile: tileOf(mesh, i) })).concat(trianglesOf(mesh.turf).map(corners => ({ corners, spots: corners.map(p => placeOn(run, p)), tile: 'turf' })));
  const drawn = [...own, ...near], bins = new Map();
  for (const { spots } of drawn) if (spots.every(Boolean)) for (let d = Math.floor(Math.min(...spots.map(spot => spot.d))); d <= Math.max(...spots.map(spot => spot.d)); d++) { if (!bins.has(d)) bins.set(d, []); bins.get(d).push(spots); }
  return { ...run, mesh, flat, own, drawn, bins };
});
const dressed = built.filter(({ type }) => DRESSED.includes(type)), nameOf = ({ type, way, from }) => `${type} ${way} from ${from.toFixed(0)}`;
function* dividerPoints() { for (const run of dressed) for (const { spots } of run.drawn) for (const spot of spots) yield { ...spot, name: nameOf(run) }; }

/** The highest that is drawn of a run right at a metre of it: the cut through every triangle there. */
function topOf(run, d) {
  let top = -Infinity;
  for (const spots of run.bins.get(Math.floor(d)) ?? []) for (let k = 0; k < 3; k++) {
    const a = spots[k], b = spots[(k + 1) % 3];
    if ((a.d - d) * (b.d - d) > 0) continue;
    top = Math.max(top, a.d === b.d ? Math.max(a.up, b.up) : a.up + (b.up - a.up) * (d - a.d) / (b.d - a.d));
  }
  return top;
}
const runAt = (d, way) => built.find(run => run.way === way && d >= run.from && d <= run.to);
/** Hedges and shrubs are round at their ends, so what is less than half a metre from one counts there. */
const highestDrawnAt = (d, way) => { const run = runAt(d, way); return topOf(run, Math.max(run.from + 0.5, Math.min(run.to - 0.5, d))); };

test('the solid wall is the same as before', () => assert.equal(sha1(roads.CollisionMedian.positions, roads.CollisionMedian.indices), MEDIAN_SHA));

test('the lamps are where they were', () => {
  const twins = new Mesh(uv), anywhere = new Proxy({}, { get: () => uv.rubble });
  for (const { d, p, twin } of lamps) if (burns(d)) putTwinLamp(twins, p.clone().setY(p.y + 0.6), twin.right, twin.tangent, twin.arms, twin.low);
  const all = [...twins.lamps, ...buildToll(anywhere).lamps, ...buildPapanSuhu(anywhere, ground.heightAt).lamps];
  assert.equal(sha1(Float64Array.from(all.flatMap(({ p, arms }) => [p, ...arms].flatMap(v => v.toArray())))), LAMPS_SHA);
});

test('every run has the type of the table, and today\'s wall where that waits', () => {
  assert.deepEqual([...new Set(runs.map(({ type }) => type))].sort(), ['concrete', ...DRESSED, 'today'].sort());
  for (const { way, type, from, to, places } of runs) {
    assert.ok(to - from >= 3, `${type} of ${to - from} m at ${from}`);
    assert.ok(from >= ISLAND.to && to <= WALL.to && (way === 'down' || to <= TOLL.distance + MEDIAN.from || from >= TOLL.distance + MEDIAN.to), `${from} to ${to}`);
    assert.deepEqual([places[0].d, places.at(-1).d], [from, to]);
    // A stretch too short to see takes the type of its neighbour.
    for (let d = from + 3; d < to - 3; d++) assert.equal(type, drawnDivider(d, way), `${way} at ${d}`);
    for (const [a, b] of HELD) assert.ok(type === 'today' || Math.min(to, b) - Math.max(from, a) < 3, `${type} at ${from}`);
  }
});

test('the runs lie on the solid wall, all of it but the guardhouse', () => {
  const { positions: p } = roads.CollisionMedian, corners = new Map(), key = (x, z) => `${Math.floor(x)}:${Math.floor(z)}`;
  for (let i = 0; i < p.length; i += 3) { const name = key(p[i], p[i + 2]); if (!corners.has(name)) corners.set(name, []); corners.get(name).push(p.slice(i, i + 3)); }
  let checked = 0;
  for (const { places, ...run } of runs) for (const { x, y, z, ox, oz } of places.slice(1, -1)) for (const side of [0.3, -0.3]) {
    const wanted = [x + ox * side, y + 1.4, z + oz * side], near = [-1, 0, 1].flatMap(i => [-1, 0, 1].flatMap(j => corners.get(key(wanted[0] + i, wanted[2] + j)) ?? []));
    // The way up may be a centimetre higher on one side of its wall.
    assert.ok(near.some(c => Math.hypot(c[0] - wanted[0], c[2] - wanted[2]) < 1e-3 && Math.abs(c[1] - wanted[1]) < 0.01), `${nameOf(run)}: ${x}, ${z}`);
    checked++;
  }
  assert.ok(checked > 8000, `${checked}`);
});

test('dividers stay inside the solid wall', () => {
  let count = 0;
  for (const { across, up, name } of dividerPoints()) { assert.ok(Math.abs(across) <= 0.301, `${name}: ${across} across`); assert.ok(up <= 1.4, `${name}: ${up} up`); assert.ok(up > -0.2, `${name}: ${up}`); count++; }
  assert.ok(count > 50000, `${count}`);
});

test('each type has its height', () => {
  const HEIGHTS = { stone: [0.84, 0.86], hedge: [1.15, 1.301], planter: [0.7, 0.801], strip: [0.72, 0.801], rail: [0.74, 0.76] }, SOLID = { stone: 0.85, hedge: 0.5, planter: 0.45, strip: 0.15 };
  for (const run of dressed) {
    const ups = run.drawn.flatMap(({ spots }) => spots.map(({ up }) => up)), top = Math.max(...ups), [low, high] = HEIGHTS[run.type];
    assert.ok(top >= low && top <= high || run.to - run.from < 12, `${nameOf(run)}: ${top}`);
    if (run.type in SOLID) assert.ok(Math.abs(Math.max(...run.own.filter(({ tile }) => ['rubble', 'concrete'].includes(tile)).flatMap(({ spots }) => spots.map(({ up }) => up))) - SOLID[run.type]) < 0.011, nameOf(run));
  }
});

test('the solid wall is never invisible', () => {
  let checked = 0;
  for (const way of ['up', 'down']) for (let d = WALL.from + 2; d < WALL.to - 2; d += 2) if (runAt(d, way)) { checked++; assert.ok(highestDrawnAt(d, way) >= 0.6, `${way} at ${d}, ${runAt(d, way).type}: ${highestDrawnAt(d, way)}`); }
  assert.ok(checked > 7000, `${checked}`);
});

test('neighbouring types meet without a gap', () => {
  const gapsOver = most => {
    const gaps = [], STEP = 0.1;
    for (const way of ['up', 'down']) {
      let open = 0, before = null;
      for (const run of built.filter(run => run.way === way)) {
        // Between the pieces lie the openings, the toll and the single wall.
        if (!before || Math.abs(before.to - run.from) > 1e-9) open = 0;
        for (let d = run.from + STEP / 2; d < run.to; d += STEP) { open = topOf(run, d) > 0.1 ? 0 : open + STEP; if (open > most) gaps.push(`${way} at ${d}`); }
        before = run;
      }
    }
    return gaps.slice(0, 5);
  };
  assert.deepEqual(gapsOver(0.5), []);
  for (let i = 1; i < runs.length; i++) if (runs[i].way === runs[i - 1].way && Math.abs(runs[i].from - runs[i - 1].to) < 3) assert.equal(runs[i].from, runs[i - 1].to);
});

test('every wall is closed but for its foot in the ground', () => {
  const openEdges = (triangles, run) => {
    const edges = new Map(), name = p => p.toArray().map(v => Math.round(v * 2000)).join();
    for (const t of triangles) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const key = [name(t[a]), name(t[b])].sort().join('|'); edges.set(key, { count: (edges.get(key)?.count ?? 0) + 1, ends: [t[a], t[b]] }); }
    return [...edges.values()].filter(({ count, ends }) => count % 2 && !ends.every(p => placeOn(run, p).up < -0.05));
  };
  for (const run of dressed) if (run.type !== 'rail') {
    const open = openEdges(run.own.filter(({ tile }) => ['rubble', 'concrete'].includes(tile)).map(({ corners }) => corners), run);
    assert.equal(open.length, 0, `${nameOf(run)}: ${open.length} open, first ${open[0]?.ends.map(p => JSON.stringify(placeOn(run, p)))}`);
  }
  // Round the end of a rail the two beams are joined: nothing of it is open but the long edges above and below.
  for (const run of dressed) if (run.type === 'rail') for (const [d, out] of [[run.from, -1], [run.to, 1]]) {
    const caps = run.drawn.filter(({ tile, spots }) => !tile && spots.every(spot => Math.abs(spot.d - d) < 1e-3)), acrosses = caps.flatMap(({ spots }) => spots.map(({ across }) => across));
    assert.ok(Math.min(...acrosses) < -0.2 && Math.max(...acrosses) > 0.2, `${nameOf(run)}: no end at ${d}, ${out}`);
  }
});

test('faces look away from the wall', () => {
  for (const run of dressed) {
    const middle = new Vector3();
    for (const { corners: [a, b, c], spots, tile } of run.drawn) {
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      if (tile === 'leaves' || tile === 'metal' || face.length() < 1e-5 || spots.every(({ across }) => Math.abs(across) < 0.14)) continue;
      const across = spots.reduce((sum, spot) => sum + spot.across / 3, 0), near = run.places.reduce((best, p) => middle.copy(a).setY(p.y).distanceTo(p) < best.away ? { p, away: middle.distanceTo(p) } : best, { away: Infinity }).p;
      face.normalize();
      // The long faces look to their own side, the tops up.
      if (Math.abs(face.x * near.ox + face.z * near.oz) > 0.5) assert.ok((face.x * near.ox + face.z * near.oz) * across > 0, `${nameOf(run)}: a side looks in`);
      else if (Math.abs(face.y) > 0.9) assert.ok(face.y > 0, `${nameOf(run)}: a top looks down`);
    }
  }
});

test('the cores lie inside what is drawn, in its colours and in long pieces', () => {
  const COLORS = { stone: [CORES.stone], hedge: [CORES.stone, CORES.hedge], planter: [CORES.stone, CORES.hedge], strip: [CORES.concrete, CORES.hedge], rail: [] }, triangle = new Triangle(), found = new Vector3();
  let most = 0;
  for (const run of dressed) {
    const { flat, type, own } = run, colors = Array.from({ length: flat.colors.length / 3 }, (_, i) => flat.colors.slice(i * 3, i * 3 + 3).join());
    assert.deepEqual([...new Set(colors)], COLORS[type].map(color => color.join()), nameOf(run));
    for (let i = 0; i < flat.positions.length / 3; i++) {
      const p = pointOf(flat, i), leaf = colors[i] === CORES.hedge.join();
      let least = Infinity;
      for (const { corners, tile } of own) if ((tile === 'leaves') === leaf && tile !== 'turf' && corners[0].distanceTo(p) < 4) least = Math.min(least, triangle.set(...corners).closestPointToPoint(p, found).distanceTo(p));
      const spot = placeOn(run, p);
      assert.ok(least >= 0.025 && Math.abs(spot.across) < 0.25, `${nameOf(run)}: a core ${least} m deep at ${JSON.stringify(spot)}`);
    }
    for (const t of trianglesOf(flat)) most = Math.max(most, Math.hypot(t[0].x - t[1].x, t[0].z - t[1].z));
  }
  assert.ok(most > 3 && most <= 6.3, `${most}`);
});

test('a twin lamp stands on what its divider carries it with', () => {
  const seen = new Set();
  for (const { d, p, twin } of lamps) if (d > ISLAND.to) {
    const run = runAt(d, twin.arms?.length === 1 && twin.arms[0] < 0 ? 'down' : 'up'), foot = p.y + 0.6 - (twin.low ?? 0);
    assert.equal(run.type, wallTypeAt(d, run.way));
    let top = -Infinity;
    // Shrubs carry nothing.
    for (const { corners: [a, b, c], tile } of run.drawn) if (!['leaves', 'turf'].includes(tile)) {
      const area = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z), u = ((b.z - c.z) * (p.x - c.x) + (c.x - b.x) * (p.z - c.z)) / area, v = ((c.z - a.z) * (p.x - c.x) + (a.x - c.x) * (p.z - c.z)) / area;
      if (Math.abs(area) > 1e-9 && u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) top = Math.max(top, a.y * u + b.y * v + c.y * (1 - u - v));
    }
    assert.ok(top >= foot - 0.01, `${nameOf(run)}: a lamp ${(foot - top).toFixed(2)} m above it at ${d.toFixed(0)}`);
    seen.add(run.type);
  }
  assert.ok(DRESSED.every(type => type === 'stone' || seen.has(type)), [...seen].join());
});

test('a lamp on a low divider differs from others only in its pole', () => {
  const [plain, low] = [0, 0.45].map(by => { const mesh = new Mesh(uv); putTwinLamp(mesh, new Vector3(0, 0.6, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1), undefined, by); return mesh; });
  assert.deepEqual(low.lamps, plain.lamps);
  const above = mesh => mesh.positions.filter((_, i) => mesh.positions[i - i % 3 + 1] > 1);
  assert.deepEqual(above(low), above(plain));
  assert.ok(Math.abs(Math.min(...low.positions.filter((_, i) => i % 3 === 1)) - 0.15) < 1e-9);
});

test('stone and leaves of the dividers are kept for the cells', async () => {
  const { meshes } = await buildRouteRoadside(ground), mesh = meshes.find(({ name }) => name === 'Dividers');
  assert.equal(mesh.onRoad, true);
  assert.ok(mesh.indices.length / 3 > 50000, `${mesh.indices.length / 3}`);
  assert.ok(Math.abs(lowerWallAt(7700)) < 1, 'one wall at KM 7.7, where world-cells.test.mjs looks');
});
