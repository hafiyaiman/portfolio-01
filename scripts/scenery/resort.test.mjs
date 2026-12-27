import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { Matrix4, Quaternion, Triangle, Vector3 } from 'three';
import { readAccessor, readGlb } from '../lib/glb.mjs';
import { ROAD_LENGTH, ROAD_WIDTH, roadFrame } from '../../components/game/environment/track.ts';
import { outsideYard } from '../../components/game/environment/hotelDrive.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { readGround } from '../climb/ground.mjs';
import { TILES, buildResort, COVERED_WALK, STATION_ROOF, CARPARK_DECK, HELIPAD, HELIPAD_HOUSE, HELIPAD_RAMP, fanColor } from './resort.mjs';

const { gltf, views } = await readGlb('public/maps/genting/blender/course.glb');
function readPrimitive(node, p) {
  const matrix = new Matrix4().compose(new Vector3(...(node.translation ?? [0, 0, 0])), new Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new Vector3(...(node.scale ?? [1, 1, 1])));
  const read = name => p.attributes[name] === undefined ? null : readAccessor(gltf, views, p.attributes[name]);
  const mesh = { positions: read('POSITION'), normals: read('NORMAL'), uvs: read('TEXCOORD_0'), colors: read('COLOR_0'), indices: readAccessor(gltf, views, p.indices) };
  const v = new Vector3();
  for (let i = 0; i < mesh.positions.length; i += 3) {
    v.fromArray(mesh.positions, i).applyMatrix4(matrix).toArray(mesh.positions, i);
    v.fromArray(mesh.normals, i).transformDirection(matrix).toArray(mesh.normals, i);
  }
  return mesh;
}
const { heightAt } = await readGround(), resort = await buildResort({ gltf, views, readPrimitive, heightAt });
const meshes = new Map(resort.meshes.map(m => [m.name, m]));
const sources = gltf.nodes.filter(n => /^(building_|Landmark_)/.test(n.name)).map(node => {
  const points = gltf.meshes[node.mesh].primitives.flatMap(p => {
    const { positions: v } = readPrimitive(node, p);
    return Array.from({ length: v.length / 3 }, (_, i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]);
  });
  const roof = gltf.meshes[node.mesh].primitives.flatMap(p => {
    const { positions: v, indices } = readPrimitive(node, p), corner = i => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
    return Array.from({ length: indices.length / 3 }, (_, t) => [0, 1, 2].map(c => corner(indices[t * 3 + c])));
  }).filter(([a, b, c]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 1e-3);
  // Two roofs are lower than the source has them.
  const lowered = [STATION_ROOF, CARPARK_DECK].find(r => r.name === node.name);
  if (lowered) { const { max } = boundsOf(points); for (const p of [...points, ...roof.flat()]) if (p[1] > max[1] - 0.01) p[1] = lowered.top; }
  return { name: node.name, points, roof, ...boundsOf(points) };
});
/** Walls inside another building are left out on purpose. */
const enclosed = (own, x, z, height) => sources.some(({ name, roof, max }) => name !== own.name && max[1] >= Math.min(height, own.max[1]) - 0.1 && roof.some(t => t.every((a, i) => {
  const b = t[(i + 1) % 3];
  return (b[2] - a[2]) * (x - a[0]) - (b[0] - a[0]) * (z - a[2]) >= -0.01;
})));
function boundsOf(points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) p.forEach((v, i) => { min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v); });
  return { min, max };
}
const pointsOf = mesh => Array.from({ length: mesh.positions.length / 3 }, (_, i) => [...mesh.positions.subarray(i * 3, i * 3 + 3)]);
const near = (a, b, limit, what) => assert.ok(Math.abs(a - b) <= limit, `${what}: ${a} is not within ${limit} of ${b}`);

const terrain = new Map();
{
  const node = gltf.nodes.find(n => n.name === 'Terrain'), { positions: p } = readPrimitive(node, gltf.meshes[node.mesh].primitives[0]);
  let bottom = Infinity;
  for (let i = 1; i < p.length; i += 3) bottom = Math.min(bottom, p[i]);
  for (let i = 0; i < p.length; i += 3) if (p[i + 1] > bottom + 1) {
    const key = `${Math.floor(p[i] / 16)},${Math.floor(p[i + 2] / 16)}`;
    if (!terrain.has(key)) terrain.set(key, []);
    terrain.get(key).push([p[i], p[i + 1], p[i + 2]]);
  }
}
function groundNear(x, z) {
  let best = Infinity, height = null;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of terrain.get(`${Math.floor(x / 16) + i},${Math.floor(z / 16) + j}`) ?? []) {
    const d = Math.hypot(p[0] - x, p[2] - z);
    if (d < best) { best = d; height = p[1]; }
  }
  return best < 6 ? height : null;
}

// Mapped twice in the source, as a footprint and as a part.
const TWICE = 'building_3be171ad-eda3-477c-8eca-b9b270a80236_footprint_base';

test('no two buildings draw a wall or roof in the same place', () => {
  const planes = new Map();
  for (const { name, positions: p, indices } of resort.meshes) for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromArray(p, indices[i + k] * 3)), n = b.clone().sub(a).cross(c.clone().sub(a)), area = n.length() / 2;
    if (area < 2) continue;
    n.normalize();
    const key = [...n.toArray().map(v => Math.round(v * 200)), Math.round(n.dot(a) * 20)].join();
    if (!planes.has(key)) planes.set(key, []);
    planes.get(key).push({ name, area, t: new Triangle(a, b, c) });
  }
  const shared = new Map(), spot = new Vector3(), near = new Vector3();
  for (const list of planes.values()) for (const one of list) for (const other of list) {
    if (one.name >= other.name) continue;
    other.t.closestPointToPoint(one.t.getMidpoint(spot), near);
    if (near.distanceTo(spot) < 0.03) shared.set(`${one.name} ${other.name}`, (shared.get(`${one.name} ${other.name}`) ?? 0) + one.area);
  }
  const worst = [...shared].filter(([, area]) => area > 20).sort((a, b) => b[1] - a[1]);
  assert.deepEqual(worst, []);
});

test('every source building and landmark is rebuilt once', () => {
  // The landing pad comes from the map instead of the course file.
  assert.deepEqual([...meshes.keys()].sort(), [...sources.map(s => s.name).filter(name => name !== TWICE), 'Landmark_Helipad'].sort());
  assert.equal(resort.meshes.length, meshes.size);
});

test('buildings keep their footprint and height', () => {
  for (const { name, points, min, max } of sources.filter(s => !s.name.startsWith('Landmark') && ![TWICE, COVERED_WALK].includes(s.name))) {
    const built = pointsOf(meshes.get(name)), box = boundsOf(built);
    for (const axis of [0, 2]) {
      // Eaves and balconies stick out a little, and buried or enclosed walls are left out.
      assert.ok(box.min[axis] >= min[axis] - 2.8 && box.max[axis] <= max[axis] + 2.8, `${name} grows sideways`);
      near(box.min[axis], min[axis], 2.8, `${name} low edge`); near(box.max[axis], max[axis], 2.8, `${name} high edge`);
    }
    const temple = name === 'building_07b85bd1-88e5-41d1-aa8c-8fad683b258b_part_1';
    assert.ok(box.max[1] >= max[1] - 0.01 && box.max[1] <= max[1] + (temple ? 7 : 14), `${name} height`);
    const roof = built.filter(p => Math.abs(p[1] - max[1]) < 0.01);
    assert.ok(roof.length >= 2, `${name} has no roof at its mapped height`);
    const flat = !(new Set(points.map(p => `${p[0].toFixed(1)},${p[2].toFixed(1)}`)).size === 4 && max[1] - min[1] < 14);
    if (flat) for (const p of points.filter(q => max[1] - q[1] < 0.01)) assert.ok(roof.some(q => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.05), `${name} lost a corner`);
  }
});

test('the covered walk is a roof on posts that follows the slope over its mapped outline', () => {
  const { min, max } = sources.find(s => s.name === COVERED_WALK), built = pointsOf(meshes.get(COVERED_WALK)), box = boundsOf(built), over = built.map(([x, y, z]) => y - heightAt(x, z));
  for (const axis of [0, 2]) { near(box.min[axis], min[axis], 0.5, 'low edge'); near(box.max[axis], max[axis], 0.5, 'high edge'); }
  assert.ok(Math.max(...over) < 8, `${Math.max(...over)} m high`);
  assert.ok(over.filter(h => h < 0).length > 100, 'posts reach the ground');
  assert.ok(over.every(h => h < 0.2 || h > 2.2), `head room: ${over.filter(h => h >= 0.2 && h <= 2.2).slice(0, 5)}`);
});

test('no building floats over the ground', () => {
  const walls = new Map();
  for (const mesh of meshes.values()) for (const [x, y, z] of pointsOf(mesh)) {
    const key = `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
    if (!walls.has(key)) walls.set(key, []);
    walls.get(key).push([x, y, z]);
  }
  for (const source of sources.filter(s => ![TWICE, COVERED_WALK].includes(s.name) && (s.name.startsWith('building_') || s.name.includes('FirstWorld')))) for (const [x, y, z] of source.points) {
    if (y > source.min[1] + 0.01) continue;
    const ground = heightAt(x, z), { name } = source;
    let lowest = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of walls.get(`${Math.floor(x / 4) + i},${Math.floor(z / 4) + j}`) ?? []) {
      if (Math.hypot(p[0] - x, p[2] - z) < 2.5) lowest = Math.min(lowest, p[1]);
    }
    assert.ok(lowest <= ground - 0.5 || enclosed(source, x, z, lowest), `${name} floats ${(lowest - ground).toFixed(1)} m at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
});

test('buildings of the loop still sit on the ground that moved for the climb', async () => {
  let worst = 0;
  for (const { points, min } of sources) for (const [x, y, z] of points) {
    if (y > min[1] + 0.01) continue;
    const before = groundNear(x, z);
    // The yard of Highlands Hotel is built up against its front; and the small roads are cut into the land; no wall may float there, which the test above sees to.
    if (before === null || outsideSideRoads(x, z) < 16) continue;
    // Beside the straightened junction the road's shelf moved, but the floor there still meets the ground.
    worst = Math.max(worst, Math.min(Math.abs(heightAt(Math.round(x / 6) * 6, Math.round(z / 6) * 6) - before), Math.abs(heightAt(x, z) - min[1])));
  }
  console.log(`ground under the resort moved at most ${worst.toFixed(2)} m`);
  // The shelf of the 12 m road ends closer to its edge than the old one, so the hill behind it reaches some corners higher up.
  assert.ok(worst < 1.25);
});

test('the road corridor stays clear', () => {
  const roads = new Map(), steps = Math.ceil(ROAD_LENGTH / 2);
  for (let i = 0; i < steps; i++) {
    const { point } = roadFrame(i / steps), key = `${Math.floor(point.x / 16)},${Math.floor(point.z / 16)}`;
    if (!roads.has(key)) roads.set(key, []);
    roads.get(key).push(point);
  }
  for (const [name, { positions: p, indices }] of meshes) for (let t = 0; t < indices.length; t += 3) for (let a = 0; a < 3; a++) {
    const i = indices[t + a] * 3, j = indices[t + (a + 1) % 3] * 3, steps = Math.ceil(Math.hypot(p[i] - p[j], p[i + 2] - p[j + 2]) / 3) || 1;
    for (let s = 0; s < steps; s++) {
      const x = p[i] + (p[j] - p[i]) * s / steps, z = p[i + 2] + (p[j + 2] - p[i + 2]) * s / steps;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of roads.get(`${Math.floor(x / 16) + u},${Math.floor(z / 16) + v}`) ?? []) {
        assert.ok(Math.hypot(q.x - x, q.z - z) > ROAD_WIDTH / 2 + 3, `${name} stands ${Math.hypot(q.x - x, q.z - z).toFixed(1)} m from the centre line`);
      }
    }
  }
});

test('landmarks stay where the map puts them', () => {
  for (const { name, min, max } of sources.filter(s => s.name.startsWith('Landmark') && !s.name.endsWith('Sign'))) {
    const box = boundsOf(pointsOf(meshes.get(name)));
    for (const axis of [0, 2]) near((box.min[axis] + box.max[axis]) / 2, (min[axis] + max[axis]) / 2, 1, `${name} centre`);
  }
  const sign = boundsOf(pointsOf(meshes.get('Landmark_GentingGrand_Sign'))), crown = boundsOf(sources.find(s => s.name.endsWith('Crown')).points);
  assert.ok(sign.min[1] >= crown.min[1] && sign.max[1] <= crown.max[1] + 0.5);
  const pagoda = boundsOf(pointsOf(meshes.get('Landmark_ChinSwee_Pagoda'))), mapped = sources.find(s => s.name.includes('Pagoda'));
  assert.ok(pagoda.max[1] - mapped.min[1] > 32 && pagoda.max[1] - mapped.min[1] < 44);
});

test('name boards read left to right from outside', () => {
  for (const [tile, names] of [['firstWorld', ['Landmark_FirstWorld_Tower_1', 'Landmark_FirstWorld_Tower_2']], ['grand', ['Landmark_GentingGrand_Sign']]]) for (const name of names) {
    const { positions: p, normals: n, uvs, indices } = meshes.get(name), [u0, v0, u1, v1] = TILES[tile];
    let boards = 0;
    for (let t = 0; t < indices.length; t += 6) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]], e = 1e-6;
      if (![a, b, c].every(i => uvs[i * 2] > u0 - e && uvs[i * 2] < u1 + e && uvs[i * 2 + 1] > v0 - e && uvs[i * 2 + 1] < v1 + e)) continue;
      const right = [p[b * 3] - p[a * 3], p[b * 3 + 2] - p[a * 3 + 2]], seen = [n[a * 3 + 2], -n[a * 3]];
      assert.ok(right[0] * seen[0] + right[1] * seen[1] > 0 && uvs[b * 2] > uvs[a * 2] && uvs[c * 2 + 1] < uvs[b * 2 + 1] && p[c * 3 + 1] > p[b * 3 + 1], `${name} is mirrored`);
      boards++;
    }
    assert.ok(boards >= 2, `${name} has no name on both sides`);
  }
});

test('geometry is sound and within budget', () => {
  let triangles = 0;
  for (const [name, m] of meshes) {
    const vertices = m.positions.length / 3;
    assert.deepEqual([m.normals.length, m.uvs.length, m.colors.length], [vertices * 3, vertices * 2, vertices * 3], name);
    for (const key of ['positions', 'normals', 'uvs', 'colors']) assert.ok(m[key].every(Number.isFinite), `${name} ${key}`);
    assert.ok(m.uvs.every(v => v >= 0 && v <= 1) && m.colors.every(v => v >= 0 && v <= 1), `${name} ranges`);
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [...m.indices.subarray(t, t + 3)].map(i => new Vector3().fromArray(m.positions, i * 3));
      const face = b.sub(a).cross(c.sub(a));
      // Folded slivers at tight corners of an offset outline are too small to see.
      if (face.length() > 0.25) assert.ok(face.normalize().dot(new Vector3().fromArray(m.normals, m.indices[t] * 3)) > 0.5, `${name} is wound inside out`);
    }
    triangles += m.indices.length / 3;
  }
  assert.ok(triangles <= 250_000, `${triangles} triangles`);
});

test('one repeatable atlas of at most 2048 px', async () => {
  const { width, height, format } = await sharp(resort.material.texture).metadata();
  assert.ok(width <= 2048 && height <= 2048 && format === 'webp');
  assert.deepEqual([resort.material.name, resort.material.mimeType, resort.material.doubleSided], ['Resort', 'image/webp', false]);
  const again = await buildResort({ gltf, views, readPrimitive, heightAt });
  assert.ok(again.material.texture.equals(resort.material.texture));
  again.meshes.forEach((m, i) => assert.deepEqual(m.positions, resort.meshes[i].positions));
});

test("First World's front is the fan of the photo: a green wedge, yellow to red on its left, orange to lilac on its right", () => {
  const front = { fans: [[0, 1, 0.5, 'gold', 'rose']] }, seen = u => [...new Set(Array.from({ length: 60 }, (_, i) => fanColor(front, u, 1 - (i + 0.5) / 60)))];
  assert.equal(new Set(Array.from({ length: 20 }, (_, i) => fanColor(front, 0.5, i / 19))).size, 1, 'the middle is one colour');
  assert.deepEqual([seen(0.01), seen(0.99)], [['#f8e98e', '#1c9be2', '#e9b91c', '#d9242c'], ['#f0833f', '#2b62c8', '#f59a70', '#a98fd0']]);
  const wide = v => Array.from({ length: 200 }, (_, i) => fanColor(front, i / 199, v)).filter(c => c === fanColor(front, 0.5, v)).length;
  assert.ok(wide(0.98) > wide(0.5) * 1.8 && wide(0.5) > wide(0.05), 'the wedge narrows downwards');
});

test('the landing pad lies flat over its ground, clear of every building', () => {
  const pad = boundsOf(pointsOf(meshes.get('Landmark_Helipad'))), { center: [x, z], radius } = HELIPAD;
  near(pad.max[0] - pad.min[0], radius * 2 + 1.4, 0.1, 'width');
  for (let i = 0; i < 24; i++) assert.ok(heightAt(x + Math.cos(i) * radius, z + Math.sin(i) * radius) < pad.max[1] - 0.5, 'ground shows through');
  for (const { name, roof } of sources) for (const [px, , pz] of roof.flat()) assert.ok(Math.hypot(px - x, pz - z) > radius + 1, `${name} stands on the pad`);
});

test('a ramp leads from the landing pad to the ground, and ramp and guardhouse stand clear of road and buildings', () => {
  const { center, radius } = HELIPAD, { way, half, from, to, apron } = HELIPAD_RAMP, place = (s, a) => [center[0] + way[0] * s - way[1] * a, center[1] + way[1] * s + way[0] * a];
  near(Math.hypot(...way), 1, 1e-3, 'way');
  const pad = pointsOf(meshes.get('Landmark_Helipad')), end = to + apron;
  // The paving meets the ground over its whole width.
  for (const a of [-half, 0, half]) {
    const [x, z] = place(end, a), tops = pad.filter(p => Math.hypot(p[0] - x, p[2] - z) < 0.05).map(p => p[1]);
    assert.ok(tops.length && Math.abs(Math.max(...tops) - heightAt(x, z)) < 0.1, `the ramp ends in the air at ${a}`);
  }
  // The wall of rubble along the road, 4.35 m from its edge and 0.45 m thick, passes it.
  for (const a of [-half, half]) assert.ok(outsideYard(...place(end, a)) > 4.85, `the ramp runs into the wall at ${a}`);
  assert.ok(from < radius - 3.6);
  const { center: [hx, hz], long } = HELIPAD_HOUSE, corners = [...[from, end].flatMap(s => [place(s, -half), place(s, half)]), ...[-1, 1].flatMap(a => [-1, 1].map(b => [hx + a * long / 2, hz + b * long / 2]))];
  for (const [x, z] of corners) assert.ok(outsideSideRoads(x, z) > 3, `${x}, ${z} on the road`);
  for (const { name, roof } of sources) for (const [x, , z] of roof.flat()) assert.ok(corners.every(c => Math.hypot(c[0] - x, c[1] - z) > 2), `${name} stands on the ramp`);
});
