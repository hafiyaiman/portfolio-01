// Run: node --experimental-strip-types --test scripts/scenery/roadside.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { CLIMB_LENGTH, outsideClimb } from '../../components/game/environment/climb.ts';
import { tunnelAt } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { isRoadsidePosition, RAIL_OFFSET, ROAD_LENGTH, ROAD_WIDTH, roadFrame } from '../../components/game/environment/track.ts';
import { edgeRuns, railPosts as postsOfRail } from '../climb/road.mjs';
import { createAtlas } from './signs.mjs';
import { WALL_FOOT } from '../climb/ground.mjs';
import { buildRoadside, GRID, LEFT, planRoadside, RIGHT } from './roadside.mjs';

const layout = await planRoadside(), source = await buildRoadside(layout);
const { uv } = await createAtlas(layout.guides, layout.kilometrePosts);
const { course, signs, slopes, chevrons, lamps, railPosts, kilometrePosts } = layout;
const meshOf = name => source.meshes.find(m => m.name === name);
const vertex = (mesh, i) => new Vector3().fromArray(mesh.positions, i * 3);
const UP = new Vector3(0, 1, 0);
const frame = d => roadFrame((((d % ROAD_LENGTH) + ROAD_LENGTH) % ROAD_LENGTH) / ROAD_LENGTH);
function* triangles(mesh) {
  for (let i = 0; i < mesh.indices.length; i += 3) yield [0, 1, 2].map(k => mesh.indices[i + k]);
}

test('one material with one atlas, and complete finite meshes', async () => {
  const { width, height, format } = await sharp(source.material.texture).metadata();
  assert.ok(width <= 2048 && height <= 2048);
  assert.equal(`image/${format}`, source.material.mimeType);
  assert.equal(source.material.name, 'Roadside');
  for (const { name, positions, normals, uvs, colors, indices } of source.meshes) {
    const count = positions.length / 3;
    assert.deepEqual([normals.length, uvs.length, colors.length], [count * 3, count * 2, count * 3], name);
    for (const values of [positions, normals, uvs, colors]) assert.ok(values.every(Number.isFinite), name);
    assert.ok(uvs.every(v => v >= 0 && v <= 1) && colors.every(v => v >= 0 && v <= 1), name);
    assert.ok(indices.length > 0 && indices.every(i => i < count), name);
  }
});

test('nothing stands or hangs over the pavement', () => {
  for (const mesh of source.meshes.flatMap(mesh => [mesh, { name: mesh.name, ...mesh.turf }])) {
    let bad = 0;
    for (const t of triangles(mesh)) {
      const p = t.map(i => vertex(mesh, i));
      p.push(p[0].clone().add(p[1]).multiplyScalar(0.5), p[1].clone().add(p[2]).multiplyScalar(0.5), p[2].clone().add(p[0]).multiplyScalar(0.5));
      if (p.some(q => !isRoadsidePosition(q, ROAD_WIDTH / 2 + 0.55) || outsideClimb(q.x, q.z) < 0.4)) bad++;
    }
    assert.equal(bad, 0, mesh.name);
  }
});

test('signs face their traffic from the correct side and stand on the ground', () => {
  for (const { name, d, side, heading, p, normal, across, height, bottom } of signs) {
    const { tangent, right, point } = frame(d);
    assert.ok(normal.dot(tangent.setY(0).normalize()) * heading < -0.95, `${name} faces oncoming traffic`);
    assert.ok(Math.sign(p.clone().sub(point).dot(right)) === side, `${name} side`);
    assert.ok(name === 'welcome' || side === (heading === 1 ? LEFT : RIGHT), `${name} is on the driver's left`);
    assert.ok(across.clone().cross(UP).dot(normal) > 0.99, name);
    assert.ok(course.top(p.x, p.z) < p.y + bottom && height > 0.5, `${name} is not buried`);
  }
  for (let i = 0; i < signs.length; i++) for (const other of signs.slice(i + 1)) assert.ok(signs[i].p.distanceTo(other.p) > 3, `${signs[i].name} ${other.name}`);
});

test('the loop is one-way: who drives it backwards sees only no-entry signs, all the way round', () => {
  const against = signs.filter(s => s.heading < 0);
  assert.ok(against.every(s => s.name === 'noEntry'), against.map(s => s.name).join(' '));
  const places = against.map(s => s.d).sort((a, b) => a - b);
  assert.ok(ROAD_LENGTH - places.at(-1) < 200, 'one at the exit, for those who come up the climb');
  places.forEach((d, i) => assert.ok((places[i + 1] ?? ROAD_LENGTH + places[0]) - d < 1700, `none for ${d}`));
  assert.ok(signs.some(s => s.name === 'oneWay' && s.d < 300));
});

test('no lettering is mirrored or upside down', () => {
  const tiles = Object.entries(uv).filter(([name]) => signs.some(s => s.panels.some(p => p[0] === name)) || /^km\d/.test(name));
  let checked = 0;
  for (const mesh of [meshOf('Signs'), meshOf('KilometrePosts')]) for (const t of triangles(mesh)) {
    const [a, b, c] = t.map(i => vertex(mesh, i)), [ta, tb, tc] = t.map(i => [mesh.uvs[i * 2], mesh.uvs[i * 2 + 1]]);
    const u = (ta[0] + tb[0] + tc[0]) / 3, v = (ta[1] + tb[1] + tc[1]) / 3;
    if (!tiles.some(([, r]) => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1)) continue;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), across = UP.clone().cross(normal);
    const [e1, e2] = [b.clone().sub(a), c.clone().sub(a)], [u1, v1, u2, v2] = [tb[0] - ta[0], tb[1] - ta[1], tc[0] - ta[0], tc[1] - ta[1]], area = u1 * v2 - u2 * v1;
    assert.ok(e1.clone().multiplyScalar(v2).addScaledVector(e2, -v1).divideScalar(area).dot(across) > 0);
    assert.ok(e2.clone().multiplyScalar(u1).addScaledVector(e1, -u2).divideScalar(area).y < 0);
    checked++;
  }
  assert.ok(checked > signs.length * 2);
});

test('chevrons point the way the road turns', () => {
  const mesh = meshOf('Chevrons'), { u0, u1, v0, v1 } = uv.chevron;
  const fronts = [];
  for (let i = 0; i < mesh.positions.length / 3; i += 4) {
    const u = [0, 1, 2, 3].map(k => mesh.uvs[(i + k) * 2]), v = mesh.uvs[i * 2 + 1];
    if (Math.min(...u) >= u0 - 1e-6 && Math.max(...u) <= u1 + 1e-6 && v >= v0 - 1e-6 && v <= v1 + 1e-6) fronts.push(u[1] > u[0] ? RIGHT : LEFT);
  }
  assert.deepEqual(fronts, chevrons.map(c => c.turn));
  assert.ok(chevrons.length > 150, `${chevrons.length} chevrons`);
  for (const { d, turn, p, normal } of chevrons) {
    assert.equal(Math.sign(p.clone().sub(frame(d).point).dot(frame(d).right)), -turn, `outside of the bend at ${d}`);
    assert.equal(Math.sign(frame(d - 10).tangent.cross(frame(d + 10).tangent).y), turn, `turn at ${d}`);
    assert.ok(normal.dot(frame(d - 14).point.sub(p)) > 0, `faces traffic at ${d}`);
  }
});

test('lamps and rail posts keep their mapped positions', () => {
  const clear = p => isRoadsidePosition(p, ROAD_WIDTH / 2 + 0.6) && outsideClimb(p.x, p.z) >= 0.6, beside = (d, offset) => { const { point, right } = frame(d); return point.addScaledVector(right, offset); };
  const same = (expected, actual) => {
    assert.equal(actual.length, expected.length);
    expected.forEach((p, i) => assert.ok(Math.hypot(p.x - actual[i].x, p.z - actual[i].z) < 1e-6));
  };
  const mapped = Array.from({ length: Math.floor(ROAD_LENGTH / 55) }, (_, i) => beside(20 + i * 55, RAIL_OFFSET + 1.05)).filter(clear), missing = mapped.filter(p => !lamps.some(l => Math.hypot(p.x - l.p.x, p.z - l.p.z) < 1e-6));
  same(mapped.filter(p => !missing.includes(p)), lamps.filter(l => !l.road).map(l => l.p));
  // The few that are left out would stand in front of a sign.
  assert.ok(missing.length <= 8, `${missing.length} lamps missing`);
  for (const lamp of missing) assert.ok(signs.some(({ d, heading, p, width }) => Array.from({ length: 23 }, (_, i) => 15 + i * 2.5).some(away => {
    const { point: eye } = frame(d - heading * away), t = (lamp.clone().sub(eye).setY(0).dot(p.clone().sub(eye).setY(0))) / Math.hypot(p.x - eye.x, p.z - eye.z) ** 2;
    return t > 0 && t < 1 && Math.hypot(eye.x + (p.x - eye.x) * t - lamp.x, eye.z + (p.z - eye.z) * t - lamp.z) < width / 2 + 2;
  })), `lamp at ${lamp.toArray()}`);
  // Along the small roads they stand as far behind the rail, never in a tunnel or a building.
  const small = lamps.filter(l => l.road);
  assert.ok(small.length > 30, `${small.length} lamps on the small roads`);
  for (const { p } of small) assert.ok(clear(p) && outsideSideRoads(p.x, p.z) < RAIL_OFFSET - ROAD_WIDTH / 2 + 1.2 && !tunnelAt(p.x, p.z) && !course.built(p.x, p.z), `lamp at ${p.toArray()}`);
  same(postsOfRail().filter(({ road }) => !['climb', 'circle'].includes(road)).map(({ p }) => p), railPosts.map(p => p.p));
  const steel = edgeRuns(course.ground).filter(({ type, road }) => type === 'rail' && road === 'loop').reduce((sum, { places }) => sum + places.slice(1).reduce((long, p, i) => long + Math.hypot(p.x - places[i].x, p.z - places[i].z), 0), 0);
  const posts = postsOfRail().filter(({ road }) => road === 'loop').length;
  assert.ok(steel > 1000 && Math.abs(posts - steel / 9) < 60, `${posts} posts on ${steel} m`);
  // The kilometres count from Genting Sempah, so the first post of the loop is 14.
  assert.deepEqual(kilometrePosts.map(post => post.km), [14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
  kilometrePosts.forEach(({ km, p }) => {
    const expected = beside(km * 1000 - CLIMB_LENGTH, -RAIL_OFFSET - 0.75);
    assert.ok(Math.hypot(p.x - expected.x, p.z - expected.z) < 1e-6 && p.y < course.bottom(p.x, p.z));
  });
});

test('every sign post, chevron post and lamp reaches into the ground', () => {
  const near = (mesh, p, radius) => {
    let low = Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) if (Math.hypot(mesh.positions[i] - p.x, mesh.positions[i + 2] - p.z) < radius) low = Math.min(low, mesh.positions[i + 1]);
    return low;
  };
  for (const { name, p, width, across } of signs) for (const s of width > 2.5 ? [-1, 1] : [0]) {
    const foot = p.clone().addScaledVector(across, s * width * 0.34);
    assert.ok(near(meshOf('Signs'), foot, 0.4) < course.bottom(foot.x, foot.z), name);
  }
  for (const { p, d } of chevrons) assert.ok(near(meshOf('Chevrons'), p, 0.3) < course.bottom(p.x, p.z), `chevron ${d}`);
  for (const { p, d } of lamps) assert.ok(near(meshOf('Lamps'), p, 0.4) < course.bottom(p.x, p.z), `lamp ${d}`);
});

test('cut slopes start below ground, lean back, end in the hill and stay clear of every road', () => {
  assert.ok(slopes.length > 5);
  for (const { side, nodes } of slopes) for (const node of nodes) {
    const { d, toe, out, base, rows, fill, ground } = node, { right } = frame(d);
    assert.ok(out.dot(right) * side > 0.99);
    assert.ok(base < ground + 1.2, `foot near ground at ${d}: ${base - ground}`);
    assert.ok(rows >= 0 && fill[0][0] > GRID.run * rows, `leans back at ${d}`);
    const [x, y] = fill.at(-1), end = toe.clone().addScaledVector(out, x);
    assert.ok(y - course.top(end.x, end.z) < 0.6, `joins the hill at ${d}: ${y - course.top(end.x, end.z)}`);
    for (const [distance] of [[0], ...fill]) assert.ok(isRoadsidePosition(toe.clone().addScaledVector(out, distance), GRID.offset - 0.2), `road clearance at ${d}`);
  }
});

/** Places 0 to 8 m behind the foot of a wall, every 5 m on both sides, that are steeper than `limit` and that no slope covers. Turf covers only where it is flatter itself. */
function bareSteepPlaces(limit) {
  const nodes = slopes.flatMap(s => s.nodes), bare = [];
  const covered = (x, z) => nodes.some(({ toe, out, cover, half, fill }) => {
    const dx = x - toe.x, dz = z - toe.z, back = dx * out.x + dz * out.z;
    if (back <= -0.5 || Math.abs(dx * out.z - dz * out.x) >= half) return false;
    return back < cover + 0.3 || fill.some(([x1, y1], k) => k && back >= fill[k - 1][0] && back < x1 && Math.atan2(Math.abs(y1 - fill[k - 1][1]), x1 - fill[k - 1][0]) * 180 / Math.PI < limit);
  });
  for (let d = 0; d < ROAD_LENGTH; d += 5) for (const side of [LEFT, RIGHT]) {
    const { point, right } = frame(d), open = Array.from({ length: 9 }, (_, o) => point.clone().addScaledVector(right, side * (WALL_FOOT + o))).filter(p =>
      course.ground.steepness(p.x, p.z) > limit && !course.built(p.x, p.z) && isRoadsidePosition(p, WALL_FOOT - 0.2) && outsideClimb(p.x, p.z) >= 3.5 && outsideSideRoads(p.x, p.z) >= 3.5 && !covered(p.x, p.z));
    if (open.length) bare.push(`${d} ${side === LEFT ? 'left' : 'right'}`);
  }
  return bare;
}
test('steep ground beside the loop is covered by rock', () => {
  // With the grids these 37 places were bare, counted the same way; 12 of them still are, where the ground falls away from the road. None may join them.
  const BEFORE = { left: [1285, 1290, 1295, 1300, 1305, 1310, 1315, 1440, 1445, 1450, 1455, 1460, 1465, 1480, 1485, 1495, 4095, 4100, 4105, 4205, 4210, 6560, 6565, 6575, 6580, 6590, 6605], right: [4185, 4615, 4620, 4625, 4630, 6750, 6760, 6765, 6770, 6775] };
  const bare = bareSteepPlaces(52);
  console.log(`${bare.length} steep places bare: ${bare.join(', ')}`);
  assert.deepEqual(bare.filter(place => { const [d, side] = place.split(' '); return !BEFORE[side].includes(+d); }), []);
});

test('no guide sign, wall or chevron stands inside a building', () => {
  for (const p of [...signs.map(s => s.p), ...chevrons.map(c => c.p), ...slopes.flatMap(s => s.nodes.map(n => n.toe))]) assert.ok(!course.built(p.x, p.z));
});

test('at most 120,000 triangles within 350 m of any point of the lap', () => {
  const centres = source.meshes.flatMap(mesh => [mesh, mesh.turf]).flatMap(mesh => [...triangles(mesh)].map(([a]) => [mesh.positions[a * 3], mesh.positions[a * 3 + 2]]));
  let most = 0;
  for (let d = 0; d < ROAD_LENGTH; d += 100) {
    const { x, z } = frame(d).point;
    most = Math.max(most, centres.filter(c => Math.hypot(c[0] - x, c[1] - z) < 350).length);
  }
  console.log(`${centres.length} triangles in total, at most ${most} within 350 m`);
  assert.ok(most <= 120000);
});

test('the same input gives the same output', async () => {
  const again = await buildRoadside(layout);
  assert.ok(again.material.texture.equals(source.material.texture));
  again.meshes.forEach((mesh, i) => assert.deepEqual(mesh.positions, source.meshes[i].positions));
});
