import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH, climbClearance, climbFrame, outsideClimb, TURNAROUND } from '../../components/game/environment/climb.ts';
import { nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadFrame, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { buildRoads, LEDGE, outline, RAIL, railPosts } from './road.mjs';

// Level ground close below the road, so that only the road itself is under test.
const roads = buildRoads({ heightAt: () => -1e4 }), HALF = ROAD_WIDTH / 2, start = climbFrame(0).point;
const away = (x, z) => Math.min(climbClearance(x, z), nearestLoopPoint(x, z).away), inCircle = (x, z) => Math.hypot(x - start.x, z - start.z);
const point = (mesh, i) => Array.from(mesh.positions.subarray(i * 3, i * 3 + 3));

/** Pieces of a mesh that hang together: their vertex numbers. */
function pieces(mesh) {
  const parent = Array.from({ length: mesh.positions.length / 3 }, (_, i) => i), find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < mesh.indices.length; i += 3) for (const k of [1, 2]) parent[find(mesh.indices[i + k])] = find(mesh.indices[i]);
  const groups = new Map();
  for (const i of new Set(mesh.indices)) { const root = find(i); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(i); }
  return [...groups.values()];
}

test('the road is 12 m wide on both roads', () => {
  assert.equal(ROAD_WIDTH, 12);
  assert.ok(Math.abs(RAIL - 6.65) < 1e-9);
  for (let i = 0; i < roads.Pavement.positions.length / 3; i++) { const [x, , z] = point(roads.Pavement, i); assert.ok(away(x, z) < HALF + 1.6 || inCircle(x, z) < TURNAROUND + 0.01, `${x}, ${z}`); }
});

test('one dashed line runs down the middle, 4.5 m marks every 12 m, through the join and on', () => {
  const marks = pieces(roads.Center).map(ids => {
    const p = ids.sort((a, b) => a - b).map(i => point(roads.Center, i)), mean = axis => p.reduce((sum, q) => sum + q[axis], 0) / p.length;
    const x = mean(0), z = mean(2), loop = nearestLoopPoint(x, z), rows = Array.from({ length: p.length / 2 }, (_, i) => [0, 2].map(axis => (p[2 * i][axis] + p[2 * i + 1][axis]) / 2));
    const length = rows.slice(1).reduce((sum, [px, pz], i) => sum + Math.hypot(px - rows[i][0], pz - rows[i][1]), 0);
    return { x, z, length, off: away(x, z), loop };
  });
  const wanted = (CLIMB_LENGTH + ROAD_LENGTH) / 12;
  assert.ok(Math.abs(marks.length - wanted) < 5, `${marks.length} marks`);
  // The loop's distance runs a little fast in its tightest bends.
  assert.ok(marks.filter(({ length }) => length < 4.1).length < 12);
  for (const { length, off, x, z } of marks) assert.ok(off < 0.6 && length > 3.5 && length < 4.6, `${length} m long, ${off} m beside the middle at ${x}, ${z}`);
  // Along the climb and into the loop each mark follows the last at the same distance.
  let gaps = 0;
  marks.slice(1).forEach((mark, i) => {
    const gap = Math.hypot(mark.x - marks[i].x, mark.z - marks[i].z);
    if (gap < 8.5 || gap > 12.1) gaps++;
  });
  assert.equal(gaps, 0, `${gaps} breaks in the rhythm`);
  for (let i = 0; i < marks.length; i++) for (let k = i + 1; k < marks.length; k++) assert.ok(Math.hypot(marks[i].x - marks[k].x, marks[i].z - marks[k].z) > 4.5, `two marks at ${marks[i].x}, ${marks[i].z}`);
});

test('solid lines at 3.55 m never double, cross a lane or end', () => {
  const { Edge } = roads, uses = new Map();
  for (let i = 0; i < Edge.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => point(Edge, Edge.indices[i + k]));
    const x = (a[0] + b[0] + c[0]) / 3, z = (a[2] + b[2] + c[2]) / 3, circle = inCircle(x, z) - TURNAROUND + HALF;
    const middle = Math.min(away(x, z), circle > -HALF ? circle : Infinity);
    assert.ok(middle > 3.35 && middle < 4.6, `line ${middle.toFixed(2)} m from the middle at ${x}, ${z}`);
    for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const key = [Edge.indices[i + p], Edge.indices[i + q]].sort((m, n) => m - n).join(); uses.set(key, (uses.get(key) ?? 0) + 1); }
  }
  // Every piece is a ring: across its width no edge is left with one triangle.
  for (const [key, count] of uses) if (count === 1) { const [p, q] = key.split(',').map(i => point(Edge, +i)); assert.ok(p && q && Math.abs(+key.split(',')[0] - +key.split(',')[1]) !== 1, 'a line ends'); }
});

test('rails run round in closed lines, clear of the pavement, with rounded ends between two roads and inside tight bends', () => {
  const uses = new Map(), { CollisionRail } = roads;
  for (let i = 0; i < CollisionRail.indices.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) {
    const [a, b] = [CollisionRail.indices[i + p], CollisionRail.indices[i + q]], [m, n] = [point(CollisionRail, a), point(CollisionRail, b)];
    if (Math.hypot(m[0] - n[0], m[2] - n[2]) < 1e-6) { const key = Math.min(a, b); uses.set(key, (uses.get(key) ?? 0) + 1); }
  }
  assert.ok([...uses.values()].every(count => count === 2), `${[...uses.values()].filter(count => count !== 2).length} open ends`);
  for (let i = 0; i < CollisionRail.positions.length / 3; i++) { const [x, , z] = point(CollisionRail, i); assert.ok(outsideClimb(x, z) > 0.55 && nearestLoopPoint(x, z).away > HALF + 0.55, `${x}, ${z}`); }
  let sharpest = 0;
  for (const { places } of outline()) places.forEach((p, i) => { const q = places.at(i - 1); sharpest = Math.max(sharpest, Math.acos(Math.min(1, p.ox * q.ox + p.oz * q.oz))); });
  assert.ok(sharpest < 0.45, `the edge turns by ${sharpest} at once`);
});

test('kerb, ledge and rail lie side by side everywhere', () => {
  for (const { places } of outline()) for (const { x, z, ox, oz } of places) for (const [out, least] of [[RAIL - HALF, RAIL], [LEDGE - HALF, LEDGE]]) {
    const px = x + ox * out, pz = z + oz * out;
    assert.ok(Math.min(away(px, pz), inCircle(px, pz) - TURNAROUND + HALF) > least - 0.12, `${px}, ${pz}`);
  }
});

test('posts stand on the rail on both roads', () => {
  const posts = railPosts(9);
  assert.ok(Math.abs(posts.length - 2 * (CLIMB_LENGTH + ROAD_LENGTH) / 9) < 120, `${posts.length}`);
  for (const { p, out, side, road, d } of posts) {
    const off = Math.min(away(p.x, p.z), inCircle(p.x, p.z) - TURNAROUND + HALF);
    assert.ok(off > RAIL - 0.12 && off < RAIL + 2.6, `${off} at ${road} ${d}: ${p.x} ${p.z}`);
    if (road !== 'loop') continue;
    const { right } = roadFrame(d / ROAD_LENGTH);
    assert.ok((right.x * out.x + right.z * out.z) * side > -0.2);
  }
});

test('where a wall takes over from the verge, the space under the verge is closed', () => {
  const { Verge, Wall } = buildRoads({ heightAt: (x, z) => Math.floor(z / 40) % 2 || nearestLoopPoint(x, z).away > 30 ? -1e4 : roadSurfaceHeightAt(x, z) - 0.6 }), uses = new Map(), walls = new Set();
  const edges = (mesh, visit) => { for (let i = 0; i < mesh.indices.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) visit(mesh.indices[i + p], mesh.indices[i + q]); };
  const key = (mesh, a, b) => [point(mesh, a), point(mesh, b)].map(String).sort().join('|');
  edges(Verge, (a, b) => { if (Math.abs(a - b) === 1) uses.set([a, b].sort((m, n) => m - n).join(), (uses.get([a, b].sort((m, n) => m - n).join()) ?? 0) + 1); });
  edges(Wall, (a, b) => walls.add(key(Wall, a, b)));
  const ends = [...uses].filter(([, count]) => count === 1).map(([edge]) => edge.split(',').map(Number));
  assert.ok(ends.length > 200, `${ends.length}`);
  const open = ends.filter(([a, b]) => !walls.has(key(Verge, a, b)));
  assert.equal(open.length, 0, `${open.length} of ${ends.length} open, first at ${point(Verge, open[0]?.[0] ?? 0)}`);
  // Those faces look away from the verge: just behind each, the verge goes on; in front of it there is none.
  const middles = [];
  for (let i = 0; i < Verge.indices.length; i += 3) { const p = [0, 1, 2].map(k => point(Verge, Verge.indices[i + k])); middles.push([0, 2].map(axis => (p[0][axis] + p[1][axis] + p[2][axis]) / 3)); }
  const known = new Set(ends.map(([a, b]) => key(Verge, a, b)));
  let checked = 0;
  for (let i = 0; i < Wall.indices.length; i += 3) {
    const ids = [0, 1, 2].map(k => Wall.indices[i + k]), p = ids.map(id => point(Wall, id));
    if (![[0, 1], [1, 2], [2, 0]].some(([m, n]) => known.has(key(Wall, ids[m], ids[n])))) continue;
    const u = [0, 1, 2].map(axis => p[1][axis] - p[0][axis]), v = [0, 1, 2].map(axis => p[2][axis] - p[0][axis]), n = [u[1] * v[2] - u[2] * v[1], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    const [x, z] = [0, 2].map(axis => (p[1][axis] + p[2][axis]) / 2), near = to => Math.min(...middles.map(m => Math.hypot(m[0] - x - n[0] / l * to, m[1] - z - n[1] / l * to)));
    if (++checked <= 40) assert.ok(near(-0.7) < near(0.7), `inside out at ${x}, ${z}`);
  }
  assert.ok(checked > 40);
});

/** Height of the pavement at a point, from the triangles near it; undefined beside it. */
const paved = (() => {
  const { indices } = roads.Pavement, cells = new Map(), key = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  for (let i = 0; i < indices.length; i += 3) {
    const t = [0, 1, 2].map(k => point(roads.Pavement, indices[i + k])), [x, z] = [0, 2].map(axis => t.map(p => p[axis]));
    for (let a = Math.floor(Math.min(...x) / 4); a <= Math.floor(Math.max(...x) / 4); a++) for (let b = Math.floor(Math.min(...z) / 4); b <= Math.floor(Math.max(...z) / 4); b++) {
      const k = `${a},${b}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(t);
    }
  }
  return (x, y, z) => {
    let top;
    for (const [a, b, c] of cells.get(key(x, z)) ?? []) {
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      if (Math.abs(area) < 1e-6) continue;
      const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const h = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
      // Another leg may pass above or below.
      if (Math.abs(h - y) < 1) top = Math.max(top ?? -Infinity, h);
    }
    return top;
  };
})();
/** Points of a mesh lying more than `depth` m under the pavement or, when `over`, above it. */
const against = (mesh, wrong) => Array.from({ length: mesh.positions.length / 3 }, (_, i) => point(mesh, i)).filter(([x, y, z]) => { const h = paved(x, y, z); return h !== undefined && wrong(y - h, x, z); });

test('the edge lines lie on the pavement, not in it', () => {
  // At the mouth of the turning circle two surfaces meet.
  const sunk = against(roads.Edge, (above, x, z) => above < -0.03 && inCircle(x, z) > TURNAROUND + 3);
  assert.equal(sunk.length, 0, `${sunk.length} points, first ${sunk[0]}`);
});

test('the shoulder does not show through the pavement', () => {
  const inner = against(roads.Shoulder, (above, x, z) => above > 0.001 && away(x, z) < HALF - 0.05);
  assert.equal(inner.length, 0, `${inner.length} points, first ${inner[0]}`);
});
