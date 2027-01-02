// Run: node --experimental-strip-types --test scripts/scenery/edges.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { Triangle, Vector3 } from 'three';
import { CLIMB_LENGTH, climbFrame } from '../../components/game/environment/climb.ts';
import { drawnEdge } from '../../components/game/environment/roadsideTable.ts';
import { ROAD_LENGTH, ROAD_WIDTH, roadFrame } from '../../components/game/environment/track.ts';
import { readGround } from '../climb/ground.mjs';
import { buildRoads, edgeRuns, LEDGE, outline, RAIL } from '../climb/road.mjs';
import { buildEdgeGround, buildEdges, CORES, createFlat, SEAM } from './edges.mjs';
import { Mesh } from './roadside.mjs';

const HALF = ROAD_WIDTH / 2, BARRIER = RAIL - HALF, BARRIER_SHA = '7ef6e9df27b33b6d7046f40381943cfd68c76a97';
const ground = await readGround(), runs = edgeRuns(ground), roads = buildRoads(ground);
// Leaves have a place of their own in this picture, so that they can be told from stone.
const SIDE = { u0: 0, v0: 0, u1: 1, v1: 1 }, LEAVES = { u0: 10, v0: 10, u1: 11, v1: 11 }, uv = new Proxy({}, { get: (_, tile) => tile === 'leaves' ? LEAVES : SIDE });
const pointOf = ({ positions: p }, i) => new Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
const trianglesOf = mesh => Array.from({ length: mesh.indices.length / 3 }, (_, i) => [0, 1, 2].map(k => pointOf(mesh, mesh.indices[i * 3 + k])));
const isLeaf = (mesh, i) => mesh.uvs[mesh.indices[i * 3] * 2] >= 10;

/** Things by where they lie, to find those near a place. */
function binsOf(things, cornersOf, SIZE = 2) {
  const bins = new Map();
  for (const thing of things) {
    const corners = cornersOf(thing), span = axis => [Math.min(...corners.map(c => c[axis])), Math.max(...corners.map(c => c[axis]))].map(v => Math.floor(v / SIZE)), [x0, x1] = span('x'), [z0, z1] = span('z');
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const key = `${x}:${z}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(thing); }
  }
  return ({ x, z }, reach = 1) => {
    const found = new Set(), at = Math.floor(x / SIZE), to = Math.floor(z / SIZE);
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (const thing of bins.get(`${at + i}:${to + j}`) ?? []) found.add(thing);
    return found;
  };
}
/** Whether a triangle covers a place on the map, and its height there. */
function heightOn([a, b, c], x, z) {
  const area = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
  if (Math.abs(area) < 1e-9) return;
  const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / area, v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / area;
  if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return a.y * u + b.y * v + c.y * (1 - u - v);
}

/** Each run built on its own, with `place(p)` -> metres from the pavement and above the road, measured from the built barrier. */
const built = runs.filter(({ type }) => type !== 'rail' && type !== 'verge').map(run => {
  const mesh = new Mesh(uv), flat = createFlat();
  buildEdges(mesh, flat, [run]);
  const line = run.places.map(({ x, y, z, ox, oz, rail }) => ({ x: x + ox * rail, y, z: z + oz * rail, ox, oz })), pieces = line.slice(1).map((b, i) => [line[i], b]), near = binsOf(pieces, piece => piece);
  const place = p => {
    let best = { away: Infinity }, straight = 0.5;
    for (const [a, b] of near(p)) {
      const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))), x = p.x - a.x - dx * t, z = p.z - a.z - dz * t, away = Math.hypot(x, z);
      if (away < best.away) best = { away, off: BARRIER + away * Math.sign(x * a.ox + z * a.oz), up: best.up };
      // The road's height counts where a line straight out from it meets the place.
      const aside = t => { const lx = p.x - a.x - dx * t, lz = p.z - a.z - dz * t, ox = a.ox + (b.ox - a.ox) * t, oz = a.oz + (b.oz - a.oz) * t; return { cross: lx * oz - lz * ox, out: (lx * ox + lz * oz) / Math.hypot(ox, oz) }; };
      let low = -1e-4, high = 1 + 1e-4;
      const from = aside(low).cross;
      if (from * aside(high).cross > 0) continue;
      for (let k = 0; k < 30; k++) { const middle = (low + high) / 2; if (aside(middle).cross * from > 0) low = middle; else high = middle; }
      const { out } = aside(low);
      if (out > -0.1 && out < straight) { straight = out; best.up = p.y - a.y - (b.y - a.y) * low; }
    }
    return best;
  };
  return { ...run, mesh, flat, place };
});
const whole = new Mesh(uv), paving = new Mesh(uv);
buildEdges(whole, createFlat(), runs);
buildEdgeGround(paving, runs);
/** Paving of footways, and turf. */
const laid = [...trianglesOf(paving), ...trianglesOf(paving.turf)];

/** Every drawn corner of a wall or hedge: metres from the pavement, above the road, and what it belongs to. */
function* wallPoints() {
  for (const { mesh, place, type, places } of built) for (let i = 0; i < mesh.positions.length / 3; i++) { const { off, up } = place(pointOf(mesh, i)); yield [off, up, `${type} at ${places[0].d.toFixed(0)}`]; }
}

test('the barrier is the same as before', () => {
  const { positions, indices } = roads.CollisionRail;
  assert.equal(crypto.createHash('sha1').update(positions).update(indices).digest('hex'), BARRIER_SHA);
});

test('a run has one type, that of the table, and its neighbour begins where it ends', () => {
  const all = new Set(runs.map(({ type }) => type));
  assert.deepEqual([...all].sort(), ['chevron', 'footway', 'hedge', 'parapet', 'rail', 'stained', 'stone', 'verge']);
  let shared = 0;
  const starts = new Set(runs.map(({ places: [p] }) => `${p.x},${p.z}`));
  for (const { type, road, side, places } of runs) {
    if (starts.has(`${places.at(-1).x},${places.at(-1).z}`)) shared++;
    for (const { d, rail } of places.slice(1, -1)) {
      const wanted = drawnEdge(road === 'climb' ? Math.min(d, CLIMB_LENGTH - 0.01) : CLIMB_LENGTH + d, side);
      assert.ok(wanted === type || type === 'rail' && wanted === 'verge', `${type} instead of ${wanted} at ${road} ${d}`);
      assert.equal(rail, BARRIER);
    }
  }
  assert.ok(shared > runs.length * 0.8, `${shared} of ${runs.length}`);
});

test('every metre of both roads has an edge that a driver can see', () => {
  const named = new Set(runs.flatMap(({ places }) => places.slice(1).map(({ x, z }) => `${x},${z}`))), STEP = 0.1;
  const walls = binsOf(trianglesOf(whole), t => t), turf = binsOf(laid, t => t), rails = binsOf(trianglesOf(roads.Rail), t => t);
  const over = (near, x, y, z) => [...near({ x, z }, 0)].some(t => Math.abs((heightOn(t, x, z) ?? Infinity) - y) < 1.3);
  const beside = new Triangle(), spot = new Vector3(), nearest = new Vector3();
  const steel = (x, y, z) => [...rails({ x, z })].some(t => beside.set(...t).closestPointToPoint(spot.set(x, y + 0.6, z), nearest).distanceTo(spot) < 0.08);
  let checked = 0, gap = 0, both = 0, worst = 0, most = 0;
  for (const { places } of outline()) places.forEach((b, i) => {
    const a = places.at(i - 1);
    // Small roads and the corners they leave at keep their rail; the lawn at Genting Sempah has the hedge of entrance.mjs.
    if (!['climb', 'loop'].includes(b.road) || b.mix || !named.has(`${b.x},${b.z}`) && b.road === 'climb' && b.d > 57 && b.d < 103) { gap = both = 0; return; }
    const long = Math.hypot(b.x - a.x, b.z - a.z), count = Math.ceil(long / STEP);
    for (let k = 0; k < count; k++) {
      const at = (key, out) => a[key] + (b[key] - a[key]) * (k + 0.5) / count + (key === 'x' ? a.ox : key === 'z' ? a.oz : 0) * out, y = at('y', 0);
      const wall = over(walls, at('x', BARRIER + 0.2), y, at('z', BARRIER + 0.2)), rail = steel(at('x', BARRIER), y, at('z', BARRIER)), ground = over(turf, at('x', 0.6), y, at('z', 0.6));
      gap = wall || rail || ground ? 0 : gap + long / count;
      both = wall && rail ? both + long / count : 0;
      worst = Math.max(worst, gap); most = Math.max(most, both);
      assert.ok(gap < 0.5, `nothing at ${b.road} ${b.d}`);
      assert.ok(both < 0.5, `a wall behind the rail at ${b.road} ${b.d}`);
      checked += long / count;
    }
  });
  console.log(`${checked.toFixed(0)} m looked at, longest gap ${worst.toFixed(2)} m, longest overlap ${most.toFixed(2)} m`);
  assert.ok(checked > 1.9 * (CLIMB_LENGTH + ROAD_LENGTH));
});

test('no verge lies above a drop', () => {
  const groundBehind = ({ x, z, ox, oz, rail }, far) => ground.heightAt(x + ox * (rail + far), z + oz * (rail + far));
  for (const { type, places } of runs) if (type === 'verge') for (const p of places) for (const o of [2, 4, 8, 13]) assert.ok(p.y - groundBehind(p, o) < 3, `${p.d}, ${o} m behind`);
});

test('no rail is shorter than 12 m, and no verge between two rails than 20 m', () => {
  const long = ({ places }) => places.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - places[i].x, p.z - places[i].z), 0), same = (a, b) => a.x === b.x && a.z === b.z;
  for (const run of runs) {
    const before = runs.find(other => same(other.places.at(-1), run.places[0])), after = runs.find(other => same(other.places[0], run.places.at(-1)));
    if (run.type === 'rail' && before && after) assert.ok(long(run) >= 12, `rail of ${long(run)} m at ${run.road} ${run.places[0].d}`);
    if (run.type === 'verge' && before?.type === 'rail' && after?.type === 'rail') assert.ok(long(run) >= 20, `verge of ${long(run)} m at ${run.road} ${run.places[0].d}`);
  }
});

test('walls stand behind the barrier and before the posts', () => {
  let high = 0;
  const bad = [];
  for (const [off, up, name] of wallPoints()) {
    if (!(off >= 0.66 && off <= 1.04)) bad.push(`${name}: ${off} m out, ${up} m up`);
    assert.ok(up > -0.24 && up < 1.22, `${name}: ${up} m up`);
    high = Math.max(high, up);
  }
  assert.deepEqual(bad, []);
  assert.ok(high > 1.1, `${high}`);
});

test('pieces are at most 1.5 m long, and none reaches through the seam at 0.12 m', () => {
  for (const { mesh, flat, place, type } of built) for (const part of [mesh, flat]) for (const t of trianglesOf(part)) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) assert.ok(Math.hypot(t[a].x - t[b].x, t[a].z - t[b].z) < 1.5, type);
    const ups = t.map(p => place(p).up);
    assert.ok(Math.min(...ups) > SEAM - 0.07 || Math.max(...ups) < SEAM + 0.07, `${type}: from ${Math.min(...ups)} to ${Math.max(...ups)}`);
  }
});

test('the core lies inside the textured wall', () => {
  const triangle = new Triangle(), found = new Vector3(), bad = [];
  for (const { mesh, flat, type, places, place } of built) {
    // A hedge has two cores, one in its stone and one in its leaves. The leaves begin inside the stone, where nobody sees them.
    const [inStone, inLeaves] = [false, true].map(leaf => binsOf(trianglesOf(mesh).filter((_, i) => isLeaf(mesh, i) === leaf), t => t, 1));
    /** Metres to the nearest face of the wall, negative for a place that is not under its top. */
    const depth = (p, near) => {
      let covered = false, least = Infinity;
      for (const t of near(p)) {
        least = Math.min(least, triangle.set(...t).closestPointToPoint(p, found).distanceTo(p));
        covered ||= heightOn(t, p.x, p.z) > p.y;
      }
      return covered ? least : -least;
    };
    assert.ok(flat.indices.length > 0);
    for (let i = 0; i < flat.positions.length / 3; i++) { const p = pointOf(flat, i), deep = depth(p, flat.colors[i * 3] === CORES.hedge[0] ? inLeaves : inStone); if (deep < 0.03) bad.push(`${type} from ${places[0].d.toFixed(0)}: ${deep.toFixed(3)} m at ${JSON.stringify(place(p))}, place ${p.toArray()}`); }
  }
  assert.deepEqual(bad, []);
});

test('every core has the colour of its wall', () => {
  const wanted = { stone: [CORES.stone], footway: [CORES.stone], parapet: [CORES.concrete], stained: [CORES.concrete], chevron: [CORES.chevron], hedge: [CORES.stone, CORES.hedge] };
  for (const { type, flat } of built) assert.deepEqual([...new Set(Array.from({ length: flat.colors.length / 3 }, (_, i) => flat.colors.slice(i * 3, i * 3 + 3).join()))], wanted[type].map(color => color.join()), type);
});

test('every wall is closed but for its foot in the ground', () => {
  for (const { mesh, place, type, places } of built) {
    const edges = new Map(), name = p => p.toArray().map(v => Math.round(v * 2000)).join(), corners = trianglesOf(mesh);
    corners.forEach((t, i) => {
      // The clipped hedge is round at its ends and open below, inside the stone.
      if (isLeaf(mesh, i)) return;
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const key = [name(t[a]), name(t[b])].sort().join('|'); edges.set(key, { count: (edges.get(key)?.count ?? 0) + 1, ends: [t[a], t[b]] }); }
    });
    const open = [...edges.values()].filter(({ count, ends }) => count % 2 && !ends.every(p => place(p).up < -0.1) && ends[0].distanceTo(ends[1]) > 1e-3);
    assert.equal(open.length, 0, `${type} from ${places[0].d.toFixed(0)}: ${open.length} open, first ${open[0]?.ends.map(p => JSON.stringify(place(p)))}`);
  }
});

test('faces look away from the wall', () => {
  // Those of the hedges are looked at in hedge.test.mjs.
  for (const { mesh, type } of built) for (let i = 0; i < mesh.indices.length; i += 3) if (!isLeaf(mesh, i / 3)) {
    const [a, b, c] = [0, 1, 2].map(k => pointOf(mesh, mesh.indices[i + k])), face = b.clone().sub(a).cross(c.clone().sub(a)), drawn = new Vector3().fromArray(mesh.normals, mesh.indices[i] * 3);
    if (face.length() > 1e-5) assert.ok(face.normalize().dot(drawn) > 0.5, `${type}: ${face.dot(drawn)} at ${a.toArray()}`);
  }
  // And the fronts look at the road.
  for (const { mesh, place, places, type } of built) {
    let fronts = 0;
    for (const t of trianglesOf(mesh)) {
      const middle = t[0].clone().add(t[1]).add(t[2]).divideScalar(3), normal = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0]));
      // Where a band ends at a cut it leaves splinters too thin to have a side.
      if (normal.length() < 1e-5) continue;
      normal.normalize();
      if (place(middle).off > 0.69 || Math.abs(normal.y) > 0.3) continue;
      const near = places.reduce((best, p) => Math.hypot(p.x - middle.x, p.z - middle.z) < Math.hypot(best.x - middle.x, best.z - middle.z) ? p : best);
      fronts++;
      if (places.indexOf(near) % (places.length - 1)) assert.ok(normal.x * near.ox + normal.z * near.oz < 0.3, `${type} shows its back at ${middle.toArray()}`);
    }
    assert.ok(fronts > 0, type);
  }
});

test('the bands of a chevron wall lean the way the bend turns', () => {
  let checked = 0;
  for (const { type, mesh, place, road, side, places } of built) if (type === 'chevron') {
    const frame = d => road === 'climb' ? climbFrame(d) : roadFrame(d / ROAD_LENGTH), down = road === 'climb' && side < 0;
    // Faces are fans: corners of one polygon follow each other.
    for (let i = 0; i < mesh.indices.length;) {
      const first = mesh.indices[i], own = new Set();
      for (; mesh.indices[i] === first; i += 3) for (let k = 0; k < 3; k++) own.add(mesh.indices[i + k]);
      const corners = [...own].map(v => pointOf(mesh, v)), spots = corners.map(place);
      if (spots.some(({ off, up }) => off > 0.83 || up < SEAM - 0.02)) continue;
      const near = places.reduce((best, p) => Math.hypot(p.x - corners[0].x, p.z - corners[0].z) < Math.hypot(best.x - corners[0].x, best.z - corners[0].z) ? p : best);
      const [a, b] = [-10, 10].map(s => frame(near.d + (down ? -s : s)).tangent.clone().multiplyScalar(down ? -1 : 1)), turnsRight = a.clone().cross(b).y < 0;
      if (Math.abs(a.clone().cross(b).y) < 0.15) continue;
      // Right, as seen by one who stands on the road and looks at the wall.
      const right = new Vector3(near.ox, 0, near.oz).cross(new Vector3(0, 1, 0));
      // Of each side of a band that neither runs along the wall nor straight up it.
      corners.forEach((p, k) => {
        const q = corners[(k + 1) % corners.length], along = q.clone().sub(p).dot(right), rise = spots[(k + 1) % corners.length].up - spots[k].up;
        if (Math.abs(rise) < 0.2 || Math.abs(along) < 0.1) return;
        assert.ok(Math.abs(Math.abs(along / rise) - 1) < 0.15, `45 degrees at ${near.d}: ${along / rise}`);
        assert.equal(along / rise > 0, turnsRight, `${road} ${near.d.toFixed(0)}, side ${side}`);
        checked++;
      });
    }
  }
  console.log(`${checked} bands looked at`);
  assert.ok(checked > 200, `${checked}`);
});

test('turf and paving lie on the shoulder, outside the pavement', () => {
  const near = binsOf(trianglesOf(roads.Shoulder), t => t), asphalt = binsOf(trianglesOf(roads.Pavement), t => t, 4);
  const bad = [];
  let count = 0;
  for (const t of laid) for (const p of t.map(corner => corner.clone().lerp(t[0].clone().add(t[1]).add(t[2]).divideScalar(3), 0.05))) {
    const heights = [...near(p, 0)].map(s => heightOn(s, p.x, p.z)).filter(y => y !== undefined && Math.abs(y - p.y) < 0.5), above = p.y - Math.max(...heights);
    if (heights.length) { count++; if (!(above > 0 && above <= 0.03)) bad.push(`${above.toFixed(3)} m above the shoulder at ${p.toArray()}`); }
    assert.ok([...asphalt(p, 0)].every(s => !(Math.abs((heightOn(s, p.x, p.z) ?? Infinity) - p.y) < 0.5)), `on the pavement at ${p.toArray()}`);
  }
  assert.deepEqual(bad, []);
  assert.ok(count > laid.length * 3 * 0.99, `${count} of ${laid.length * 3}`);
  assert.ok(paving.indices.length && paving.turf.indices.length);
  assert.ok(Math.abs(LEDGE - HALF - 1.2) < 1e-9);
});
