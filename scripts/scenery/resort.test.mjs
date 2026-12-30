import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { Matrix4, Quaternion, Triangle, Vector3 } from 'three';
import { readAccessor, readGlb } from '../lib/glb.mjs';
import { ROAD_LENGTH, ROAD_WIDTH, roadFrame, roadSurfaceHeightAt } from '../../components/game/environment/track.ts';
import { outsideYard, yardAt } from '../../components/game/environment/hotelDrive.ts';
import { halfAt, outsideRoad, resortFrame, resortPlaces, roadLength, tunnelAt } from '../../components/game/environment/resortRoads.ts';
import { outsideSideRoads } from '../../components/game/environment/sideRoads.ts';
import { readGround, terraceOfYard } from '../climb/ground.mjs';
import { TILES, buildResort, COVERED_WALK, STATION_ROOF, CARPARK_DECK, deckLevel, HELIPAD, HELIPAD_FOOTWAY, HELIPAD_HOUSE, HELIPAD_RAMP, HOTEL_FRONT, HOTEL_MOUTH, fanColor, inside } from './resort.mjs';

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
  // This roof is lower than the source has it.
  const lowered = [STATION_ROOF].find(r => r.name === node.name);
  if (lowered) { const { max } = boundsOf(points); for (const p of [...points, ...roof.flat()]) if (p[1] > max[1] - 0.01) p[1] = lowered.top; }
  return { name: node.name, points, roof, ...boundsOf(points) };
});
/** Metres along the rows of the car park, and across them towards the screen. */
const [U, V] = [yardAt(1, 0), yardAt(0, 1)].map(p => { const o = yardAt(0, 0); return [p.x - o.x, p.z - o.z]; });
const inYard = (x, z) => { const o = yardAt(0, 0); return [U, V].map(([a, b]) => (x - o.x) * a + (z - o.z) * b); };
// Highlands Hotel is set back for the road along its front: there, and nowhere else, its corners are other ones than in the source.
/** Gives a source other corners: `gone` are places in the yard, `come` the new ones, each with its height. */
function recorner(name, gone, come) {
  const source = sources.find(s => s.name === name), low = source.min[1], place = ([u, v]) => { const { x, z } = yardAt(u, v); return [x, z]; }, old = gone.map(place), is = ([x, , z]) => old.findIndex(p => Math.hypot(p[0] - x, p[1] - z) < 0.2);
  assert.equal(new Set(source.points.map(is).filter(i => i >= 0)).size, gone.length, `${name} has other corners`);
  source.points = [...source.points.filter(p => is(p) < 0), ...come.flatMap(([u, v]) => { const [x, z] = place([u, v]); return [[x, low, z], [x, source.max[1], z]]; })];
  return source;
}
{
  const hotel = recorner(HOTEL_FRONT.name, [[-13.83, -5.52], [102.43, -7.38], [148.85, -22.34], [175.54, -46.12]], [[-14.08, -12.85], ...HOTEL_FRONT.line.slice(1, -1), [185.01, -51.32]]);
  // It is also lower than on the map.
  const high = hotel.max[1];
  for (const p of hotel.points) if (p[1] === high) p[1] = HOTEL_FRONT.top;
  Object.assign(hotel, boundsOf(hotel.points));
  // The car park gives way to both roads onto its roof, and its deck lies at their height.
  const deck = recorner(CARPARK_DECK.name, CARPARK_DECK.cuts.flatMap(cut => cut.gone), CARPARK_DECK.cuts.flatMap(cut => cut.come)), roof = deck.max[1];
  for (const p of deck.points) if (p[1] === roof) p[1] = deckLevel(p[0], p[2]);
  deck.roof = [];
  Object.assign(deck, boundsOf(deck.points));
}
/** Walls inside another building are left out on purpose. */
const enclosed = (own, x, z, height) => sources.some(({ name, roof, max }) => name !== own.name && max[1] >= Math.min(height, own.max[1]) - 0.1 && roof.some(t => t.every((a, i) => {
  const b = t[(i + 1) % 3];
  return (b[2] - a[2]) * (x - a[0]) - (b[0] - a[0]) * (z - a[2]) >= -0.01;
})));
/** Places at most `step` apart on every triangle of a mesh. */
function* onFaces({ positions: p, indices }, step) {
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => p.subarray(indices[t + k] * 3, indices[t + k] * 3 + 3)), long = Math.max(...[[a, b], [b, c], [c, a]].map(([m, n]) => Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]))), n = Math.ceil(long / step) || 1;
    for (let i = 0; i <= n; i++) for (let k = 0; k <= n - i; k++) yield [0, 1, 2].map(axis => (a[axis] * i + b[axis] * k + c[axis] * (n - i - k)) / n);
  }
}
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
      assert.ok(box.min[axis] >= min[axis] - 2.8 && box.max[axis] <= max[axis] + 2.8, `${name} grows sideways: ${box.min[axis] - min[axis]}, ${box.max[axis] - max[axis]}`);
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

test('Highlands Hotel leaves room for the road along its front', () => {
  const hotel = meshes.get(HOTEL_FRONT.name);
  let nearest = -Infinity;
  for (const [x, y, z] of onFaces(hotel, 1)) {
    const [u, v] = inYard(x, z), road = roadSurfaceHeightAt(x, z), away = outsideSideRoads(x, z);
    // Pillars and ledges higher up may stick out as they do everywhere.
    if (away > 30 || y > road + 4.8) continue;
    if (u > 0 && u < 118) nearest = Math.max(nearest, v);
    assert.ok(away > 1.5, `a wall ${away.toFixed(1)} m from the asphalt at ${u.toFixed(0)}, ${v.toFixed(1)}`);
  }
  assert.ok(nearest <= -11.2 && nearest > -12, `the front stands at ${nearest}`);
  // Seen from above it ends where the front does, but for ledges and eaves.
  for (const [x, , z] of pointsOf(hotel)) assert.ok(outsideSideRoads(x, z) > 0.3, `${x}, ${z} hangs over the road`);
});

test('no wall stands within a metre of the roads up the hill, only a footway no higher than a kerb', () => {
  for (const [name, mesh] of meshes) {
    const { min, max } = boundsOf(pointsOf(mesh));
    if (max[0] < 700 || min[0] > 830 || max[2] < -1690 || min[2] > -1490) continue;
    for (const [x, y, z] of onFaces(mesh, 0.5)) if (x < 830 && outsideSideRoads(x, z) < 1) assert.ok(y > roadSurfaceHeightAt(x, z) + 4.8 || y < roadSurfaceHeightAt(x, z) + 0.2, `${name} at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
  }
});

const RAY = new Vector3();
/** Metres along a ray to the first face of `faces` it meets, and whether that shows its front. */
function meet(faces, from, way) {
  let best = null;
  for (const [a, b, c, n] of faces) {
    const slope = way.dot(n), t = RAY.copy(a).sub(from).dot(n) / slope;
    if (!(t > 1e-6) || best && t >= best.t) continue;
    RAY.copy(way).multiplyScalar(t).add(from);
    if (Triangle.containsPoint(RAY, a, b, c)) best = { t, front: slope < 0 };
  }
  return best;
}
/** Faces of buildings within `reach` metres of a place, as corners and their way out. */
const facesNear = (x, z, reach) => [...meshes.values()].flatMap(({ positions: p, indices }) => {
  const list = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromArray(p, indices[t + k] * 3));
    if (Math.max(a.x, b.x, c.x) < x - reach || Math.min(a.x, b.x, c.x) > x + reach || Math.max(a.z, b.z, c.z) < z - reach || Math.min(a.z, b.z, c.z) > z + reach) continue;
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.length() > 1e-6) list.push([a, b, c, n.normalize()]);
  }
  return list;
});

test('no building stands on or within a metre of the asphalt of any small road', () => {
  const mouth = roadLength('passage') - 8;
  for (const [name, mesh] of meshes) {
    const { min, max } = boundsOf(pointsOf(mesh));
    if (max[0] < 690 || min[0] > 1000 || max[2] < -1720 || min[2] > -1380) continue;
    for (const [x, y, z] of onFaces(mesh, 0.6)) {
      const away = outsideSideRoads(x, z);
      if (away >= 1 || tunnelAt(x, z)) continue;
      const road = roadSurfaceHeightAt(x, z), where = `${name} ${away.toFixed(2)} m from the asphalt at ${inYard(x, z).map(v => v.toFixed(1))}, ${(y - road).toFixed(2)} m over it`;
      if (y < road + 0.2 || y > road + 4.8) continue;
      // The mouth under the hotel stands round its road, and posts on the roof beside the ways in.
      if (outsideRoad('passage', x, z) < 1 && resortPlaces(x, z).some(p => p.name === 'passage' && p.s > mouth)) { assert.ok(away > 0.2 || y > road + 3.1, where); continue; }
      const end = ['roofWest', 'roofEast'].find(road => outsideRoad(road, x, z) < 1 && resortPlaces(x, z).some(p => p.name === road && p.s > roadLength(road) - 1.2));
      assert.ok(end && away > 0.15, where);
    }
  }
});

test('the mouth under the hotel is a room about 3.5 m high with a closed dark end', () => {
  const { x, z } = resortFrame('passage', HOTEL_MOUTH.front), faces = facesNear(x, z, 16), spot = (s, o, up) => { const f = resortFrame('passage', s), px = f.x + f.rx * o, pz = f.z + f.rz * o; return new Vector3(px, roadSurfaceHeightAt(px, pz) + up, pz); };
  // Straight in, the first face is the end, behind the last asphalt.
  for (const o of [-2.8, 0, 2.8]) for (const up of [0.3, 1.5, 3.2]) {
    const from = spot(8, o, up), to = spot(roadLength('passage') - 0.5, o, up), hit = meet(faces, from, to.clone().sub(from).normalize());
    assert.ok(hit?.front && hit.t > from.distanceTo(to) && hit.t < from.distanceTo(to) + 3, `the way in is not free at ${o}, ${up}: ${hit?.t}`);
  }
  const high = meet(faces, spot(HOTEL_MOUTH.front + 1, 0, 0.5), new Vector3(0, 1, 0));
  assert.ok(high.front && high.t + 0.5 > 3.3 && high.t + 0.5 < 3.8, `${high.t + 0.5} m high`);
  // From inside every ray meets a face that looks at it, but for those that leave by the way in.
  const { tx, tz } = resortFrame('passage', HOTEL_MOUTH.front);
  let seen = 0;
  for (const from of [spot(16, 0, 1.5), spot(17, 2.5, 0.4), spot(20, -2.5, 3), spot(20.6, 0, 1.2)]) for (let i = 0; i < 1500; i++) {
    const y = 1 - 2 * (i + 0.5) / 1500, r = Math.sqrt(1 - y * y), way = new Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r);
    const hit = meet(faces, from, way), out = way.x * tx + way.z * tz < 0;
    if (out && (!hit || hit.t * -(way.x * tx + way.z * tz) > (from.x - x) * tx + (from.z - z) * tz - 0.5)) continue;
    assert.ok(hit?.front && hit.t < 12, `open to the void at ${way.toArray().map(v => v.toFixed(2))}`);
    seen++;
  }
  assert.ok(seen > 3500, `${seen} rays`);
});

test('the deck of the roof car park is whole, clear of the land, and level with both ways in', () => {
  const deck = meshes.get(CARPARK_DECK.name), corners = sources.find(s => s.name === CARPARK_DECK.name).points, { min, max } = boundsOf(corners), up = [], stands = new Vector3(0, -1, 0);
  for (let t = 0; t < deck.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => new Vector3().fromArray(deck.positions, deck.indices[t + k] * 3)), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (n.y > 0.9) up.push([a, b, c, n]);
  }
  const over = (x, z) => up.filter(([a, b, c]) => x > Math.min(a.x, b.x, c.x) - 0.1 && x < Math.max(a.x, b.x, c.x) + 0.1 && z > Math.min(a.z, b.z, c.z) - 0.1 && z < Math.max(a.z, b.z, c.z) + 0.1);
  // Its outline in metres of the yard, with the corners of both ways in.
  const loop = [[55.58, 70.93], [52.9, 74.55], [40, 78.6], [32.37, 79.64], [14.1, 107.7], [2.7, 113.2], [-22.9, 109.2], [-27.3, 128.6], [37.9, 144.5], [89.4, 202.5], [127, 176.2], [106.1, 146.6], [127.66, 130.28], [124.75, 124.79], [110.5, 131.55], [102.5, 118.75], [110.51, 112.08], [92.09, 91.77]].map(p => { const { x, z } = yardAt(...p); return [x, z]; });
  let places = 0;
  for (let x = min[0]; x < max[0]; x += 2.3) for (let z = min[2]; z < max[2]; z += 2.3) {
    if (![[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3]].every(([i, k]) => inside([x + i, z + k], loop))) continue;
    places++;
    const y = deckLevel(x, z), ray = meet(over(x, z), new Vector3(x, y + 0.03, z), stands);
    assert.ok(ray && ray.t < 0.06, `a hole in the deck at ${inYard(x, z)}`);
    assert.ok(heightAt(x, z) < y - 0.05, `the hill comes through the deck by ${(heightAt(x, z) - y).toFixed(2)} m at ${inYard(x, z)}`);
  }
  assert.ok(places > 1500, `${places} places`);
  const faces = [...facesNear(872.2, -1586.6, 14), ...facesNear(948.9, -1578.2, 14)];
  for (const name of ['roofWest', 'roofEast']) {
    const end = roadLength(name), f = resortFrame(name, end), at = (s, o, y) => new Vector3(f.x + f.tx * s + f.rx * o, y, f.z + f.tz * s + f.rz * o), road = roadSurfaceHeightAt(f.x, f.z);
    for (let o = -halfAt(name, end, -1) + 0.1; o < halfAt(name, end, 1); o += 0.4) {
      const p = at(0.5, o, 0);
      assert.ok(Math.abs(deckLevel(p.x, p.z) - roadSurfaceHeightAt(...[at(-0.1, o, 0)].flatMap(q => [q.x, q.z]))) < 0.05, `a step at ${name}`);
      // Nothing stands in the way in, and the deck begins where the asphalt ends.
      for (const h of [0.15, 0.6, 1.2]) { const hit = meet(faces, at(-3, o, road + h), new Vector3(f.tx, 0, f.tz)); assert.ok(!hit || hit.t > 8, `${name} is not open at ${o.toFixed(1)}`); }
      for (const s of [0, 0.1, 0.4]) assert.ok(meet(faces, at(s, o, road + 0.3), stands)?.t < 0.36, `a gap at the end of ${name}`);
    }
    // Beside it the upstand goes on.
    for (const o of [-halfAt(name, end, -1) - 0.6, halfAt(name, end, 1) + 0.6]) assert.ok(meet(faces, at(-2, o, road + 0.5), new Vector3(f.tx, 0, f.tz))?.t < 3, `no wall beside ${name}`);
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
    // Nor where the hill at Genting Grand was dug down to the car park.
    if (terraceOfYard(x, z).share) continue;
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
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]], e = 1 / 8192;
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

test('one repeatable atlas of at most 2048 by 2560 px', async () => {
  const { width, height, format } = await sharp(resort.material.texture).metadata();
  assert.ok(width <= 2048 && height <= 2560 && format === 'webp');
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
  const all = pointsOf(meshes.get('Landmark_Helipad')), { center: [x, z], radius } = HELIPAD, top = Math.max(...all.filter(p => Math.hypot(p[0] - x, p[2] - z) < 12).map(p => p[1])), pad = boundsOf(all.filter(p => p[1] > top - 0.6 && Math.hypot(p[0] - x, p[2] - z) < 25 && Math.abs(p[2] - z) < 12));
  near(pad.max[0] - pad.min[0], radius * 2 + 2, 0.1, 'width');
  for (let i = 0; i < 24; i++) assert.ok(heightAt(x + Math.cos(i) * radius, z + Math.sin(i) * radius) < top - 0.5, 'ground shows through');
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
  assert.ok(from < HELIPAD.deck);
  // It starts level with the deck and is paved from there to its foot without a step or a gap.
  const deck = HELIPAD.deck, high = Math.max(...pad.filter(p => Math.hypot(p[0] - center[0], p[2] - center[1]) < deck - 3).map(p => p[1])), paved = [...padFaces()].filter(({ n }) => n[1] > 0.7).map(f => f.corners);
  for (const a of [-1.2, 0.3, 1.2]) for (let s = from + 0.05, before = high - 0.06; s < end - 0.02; s += 0.2) {
    const [x, z] = place(s, a), y = Math.max(...paved.map(([p, q, r]) => {
      const area = (q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2]), u = ((x - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (z - p[2])) / area, v = ((q[0] - p[0]) * (z - p[2]) - (x - p[0]) * (q[2] - p[2])) / area;
      return u >= -1e-3 && v >= -1e-3 && u + v <= 1.001 ? p[1] + (q[1] - p[1]) * u + (r[1] - p[1]) * v : -Infinity;
    }));
    // The bars of the gate stand on it.
    if (Math.abs(y - before) > 1.2 && y > before) continue;
    assert.ok(Math.abs(y - before) < 0.08, `a step of ${(y - before).toFixed(2)} m in the ramp at ${s.toFixed(1)}`);
    assert.ok(y > heightAt(x, z) - 0.02, `the hill covers the ramp at ${s.toFixed(1)}`);
    before = y;
  }
  // Walls stand on the ground, or in it, along its whole length.
  for (let s = deck + 0.5; s < to; s += 0.5) for (const h of [-1, 1]) {
    const [x, z] = place(s, h * half), low = pad.filter(p => Math.hypot(p[0] - x, p[2] - z) < 1.3).map(p => p[1]);
    assert.ok(Math.min(...low) < heightAt(x, z) - 0.2, `the ramp's wall floats at ${s}`);
  }
  const { center: [hx, hz], long } = HELIPAD_HOUSE, corners = [...[from, end].flatMap(s => [place(s, -half), place(s, half)]), ...[-1, 1].flatMap(a => [-1, 1].map(b => [hx + a * long / 2, hz + b * long / 2]))];
  for (const [x, z] of corners) assert.ok(outsideSideRoads(x, z) > 3, `${x}, ${z} on the road`);
  // The guardhouse stands beside the ramp, on ground as high as its foot, and clear of the deck.
  const beside = (hx - center[0]) * way[1] - (hz - center[1]) * way[0], along = (hx - center[0]) * way[0] + (hz - center[1]) * way[1];
  assert.ok(Math.abs(beside) > half + 3.1 && Math.abs(beside) < half + 6 && along > radius + 4 && along < end, 'the guardhouse stands beside the ramp');
  near(heightAt(hx, hz), heightAt(...place(along, -Math.sign(beside) * half)), 0.8, 'the ground between ramp and guardhouse');
  for (const { name, roof } of sources) for (const [x, , z] of roof.flat()) assert.ok(corners.every(c => Math.hypot(c[0] - x, c[1] - z) > 2), `${name} stands on the ramp`);
});

/** Faces of the landing pad as corners with their way out. */
function* padFaces() {
  const { positions: p, normals: n, indices } = meshes.get('Landmark_Helipad');
  for (let t = 0; t < indices.length; t += 3) yield { corners: [0, 1, 2].map(k => [...p.subarray(indices[t + k] * 3, indices[t + k] * 3 + 3)]), n: [...n.subarray(indices[t] * 3, indices[t] * 3 + 3)] };
}
const { center: [PX, PZ] } = HELIPAD, fromPad = ([x, , z]) => Math.hypot(x - PX, z - PZ);

test('the roads below the landing pad stay free, and its deck hangs over the way up', () => {
  for (const [x, y, z] of onFaces(meshes.get('Landmark_Helipad'), 0.3)) if (outsideSideRoads(x, z) <= 0.3) assert.ok(y - roadSurfaceHeightAt(x, z) >= 4.8, `${(y - roadSurfaceHeightAt(x, z)).toFixed(2)} m over the asphalt at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  // The underside, by the way it looks: some of the asphalt lies under it, and the outer edge of that under open sky.
  const down = [...padFaces()].filter(({ corners, n }) => n[1] < -0.9 && corners.every(p => fromPad(p) > HELIPAD.drum - 0.1 && fromPad(p) < HELIPAD.deck + 0.1)).map(f => f.corners);
  const over = (x, z) => down.find(([a, b, c]) => { const side = (p, q) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]), s = [side(a, b), side(b, c), side(c, a)]; return s.every(v => v >= 0) || s.every(v => v <= 0); });
  let under = 0;
  for (let s = 0; s < roadLength('up'); s += 0.5) {
    const { x, z, rx, rz } = resortFrame('up', s), way = rx * (PX - x) + rz * (PZ - z) > 0 ? 1 : -1, half = halfAt('up', s, way), at = o => [x + rx * way * o, z + rz * way * o];
    const face = over(...at(half - 0.2));
    if (!face) continue;
    under++;
    const clear = face[0][1] - roadSurfaceHeightAt(...at(half - 0.2));
    assert.ok(clear >= 4.8 && clear < 8, `${clear.toFixed(1)} m below the deck at ${s}`);
    assert.ok(!over(...at(-half + 0.5)), `no sky over the outer edge at ${s}`);
  }
  assert.ok(under >= 16, `${under / 2} m of the way up lie under the deck`);
});

test('the landing pad stands on a closed round drum clear of every road', () => {
  const { drum } = HELIPAD, wall = [...padFaces()].filter(({ corners, n }) => Math.abs(n[1]) < 0.01 && corners.every(p => Math.abs(fromPad(p) - drum) < 0.01));
  const deck = Math.max(...pointsOf(meshes.get('Landmark_Helipad')).filter(p => fromPad(p) < 12).map(p => p[1]));
  for (const { corners, n } of wall) { const x = corners.reduce((sum, p) => sum + p[0] / 3, 0) - PX, z = corners.reduce((sum, p) => sum + p[2] / 3, 0) - PZ; assert.ok(n[0] * x + n[2] * z > drum * 0.98, 'the wall looks outward'); }
  for (let i = 0; i < 360; i++) {
    const a = (i + 0.37) * Math.PI / 180, x = PX + Math.cos(a) * drum, z = PZ + Math.sin(a) * drum;
    assert.ok(outsideSideRoads(x, z) >= 1.2, `the drum stands ${outsideSideRoads(x, z).toFixed(1)} m from the asphalt`);
    // Every upright line meets the wall from below the ground to below the deck, without a gap.
    const spans = wall.map(({ corners }) => {
      const turn = corners.map(p => { const d = Math.atan2(p[2] - PZ, p[0] - PX) - a; return Math.atan2(Math.sin(d), Math.cos(d)); }), ys = [];
      if (Math.max(...turn) - Math.min(...turn) > 1) return null;
      for (let k = 0; k < 3; k++) { const [m, q] = [turn[k], turn[(k + 1) % 3]]; if (m * q <= 0 && m !== q) ys.push(corners[k][1] + (corners[(k + 1) % 3][1] - corners[k][1]) * m / (m - q)); }
      return ys.length > 1 ? [Math.min(...ys), Math.max(...ys)] : null;
    }).filter(Boolean).sort((p, q) => p[0] - q[0]);
    assert.ok(spans.length && spans[0][0] < heightAt(x, z) - 0.5, `the drum floats at ${i}`);
    let top = spans[0][1];
    for (const [low, high] of spans) { assert.ok(low < top + 0.02, `a hole in the drum at ${i}`); top = Math.max(top, high); }
    assert.ok(top > deck - 0.8, `the drum ends below the deck at ${i}`);
  }
});

test('a footway runs between the kerb of the way up and the drum', () => {
  const { from, to, kerb } = HELIPAD_FOOTWAY, up = [...padFaces()].filter(({ n, corners }) => n[1] > 0.9 && corners.every(p => p[1] < roadSurfaceHeightAt(p[0], p[2]) + 0.5)).map(f => f.corners);
  let beside = 0;
  for (let s = from + 0.5; s < to; s += 1) {
    const { x, z, rx, rz } = resortFrame('up', s), way = 1;
    for (const o of [kerb + 0.1, 1, 1.4]) {
      const px = x + rx * way * (halfAt('up', s, way) + o), pz = z + rz * way * (halfAt('up', s, way) + o);
      const face = up.find(([a, b, c]) => { const side = (p, q) => (q[0] - p[0]) * (pz - p[2]) - (q[2] - p[2]) * (px - p[0]), t = [side(a, b), side(b, c), side(c, a)]; return t.every(v => v >= -1e-3) || t.every(v => v <= 1e-3); });
      assert.ok(face, `no footway at ${s}, ${o}`);
      const y = Math.min(...face.map(p => p[1]));
      assert.ok(Math.max(...face.map(p => p[1])) > heightAt(px, pz), `the ground covers the footway at ${s}, ${o}`);
      assert.ok(Math.abs(y - roadSurfaceHeightAt(px, pz)) < 0.45, `a step at ${s}`);
    }
    if (Math.hypot(x - PX, z - PZ) - halfAt('up', s, 1) - HELIPAD.drum < 2.4) beside++;
  }
  assert.ok(beside > 8, `${beside} m along the wall`);
});
