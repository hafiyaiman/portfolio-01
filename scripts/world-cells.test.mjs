import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGN } from './climb/entrance.mjs';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { readAccessor, readGlb } from './lib/glb.mjs';
import { loadGeometryGLB } from './load-gltf-geometry.mjs';
import { CELL_SIZE, cellDistance, cellKey } from '../components/game/world/cells.ts';
import { readGround, terraceOfYard } from './climb/ground.mjs';
import { buildRoads, railPosts, YELLOW_PAINT } from './climb/road.mjs';
import { outsideCarpark } from './climb/tunnels.mjs';
import { buildUnderpass } from './climb/underpass.mjs';
import { buildRouteRoadside, buildTollPlaza, planRoute } from './scenery/climbRoadside.mjs';
import { CORES } from './scenery/edges.mjs';
import { CLIMB_LENGTH, climbFrame, outsideClimb } from '../components/game/environment/climb.ts';
import { outsideYard, yardLevel } from '../components/game/environment/hotelDrive.ts';
import { PLAZA, terraceAt } from '../components/game/environment/papanSuhu.ts';
import { outsideResort, resortFrame, ROAD_NAMES, roadLength, TUNNELS } from '../components/game/environment/resortRoads.ts';
import { outsideBuilding } from '../components/game/environment/roofDeck.ts';
import { outsideSideRoads } from '../components/game/environment/sideRoads.ts';
import { drawnKerb } from '../components/game/environment/roadsideTable.ts';
import { ROUTE_LENGTH } from '../components/game/environment/route.ts';
import { TOLL } from '../components/game/environment/toll.ts';
import { nearestLoopPoint, papanSuhuPlace, ROAD_LENGTH, ROAD_WIDTH, SPAWN, roadFrame, roadSurfaceHeightAt } from '../components/game/environment/track.ts';

const root = process.env.WORLD_CELLS ?? 'public/maps/genting/world/';
const manifest = JSON.parse(fs.readFileSync(root + 'manifest.json', 'utf8'));
const RAPIER = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');

/** Every primitive in world space: { node, material, positions, indices, colors }. */
async function readMeshes(file) {
  const { gltf, views } = await readGlb(file);
  const list = [];
  for (const node of gltf.nodes) {
    const matrix = new Matrix4().compose(new Vector3(...(node.translation ?? [0, 0, 0])),
      new Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new Vector3(...(node.scale ?? [1, 1, 1])));
    for (const p of gltf.meshes[node.mesh].primitives) {
      const positions = readAccessor(gltf, views, p.attributes.POSITION), point = new Vector3();
      for (let i = 0; i < positions.length; i += 3) point.fromArray(positions, i).applyMatrix4(matrix).toArray(positions, i);
      list.push({ node: node.name, material: gltf.materials?.[p.material], positions, indices: readAccessor(gltf, views, p.indices),
        colors: p.attributes.COLOR_0 !== undefined ? readAccessor(gltf, views, p.attributes.COLOR_0) : null,
        uvs: p.attributes.TEXCOORD_0 !== undefined ? readAccessor(gltf, views, p.attributes.TEXCOORD_0) : null });
    }
  }
  return { list, gltf };
}
const source = (await readMeshes('public/maps/genting/blender/course.glb')).list;
const cells = [];
for (const entry of manifest.cells) cells.push({ entry, meshes: (await readMeshes(root + entry.file)).list });
const materials = (await readMeshes(root + 'materials.glb')).gltf.materials;

const ground = await readGround(), roads = buildRoads(ground), toll = await buildTollPlaza(ground), { flat: edges, atlas, meshes: roadside } = await buildRouteRoadside(ground), { lamps } = (await planRoute(ground)).climb;
/** Material of each road part in the cells. */
const PARTS = { Pavement: 'Pavement', Verge: 'Verge', Rail: 'Galvanized steel', MedianRail: 'Galvanized steel', Edge: 'White paint', Center: 'White paint', Shoulder: 'Concrete', Wall: 'Concrete', KerbLight: 'light', KerbYellow: 'yellow', Yellow: 'paint', KerbDark: 'dark', KerbPlain: 'Concrete', Median: 'weathered', MedianDark: 'dark', Tunnel: 'Tunnel' };
/** Cores of walls of concrete are `weathered` like the dividing wall. */
const KERBS = { light: [0.62, 0.62, 0.57], yellow: [0.7, 0.4, 0.02], paint: YELLOW_PAINT, weathered: CORES.concrete, stone: CORES.stone, hedge: CORES.hedge, chevron: CORES.chevron, dark: [0.03, 0.032, 0.034] };
const triangles = list => list.reduce((sum, m) => sum + m.indices.length / 3, 0);
const drawn = cell => cell.meshes.filter(m => !m.node.startsWith('Col_'));
const all = name => cells.flatMap(c => c.meshes.filter(m => m.node === name));

/** Counts triangles by corner positions, ignoring which corner comes first. */
function countTriangles(counts, mesh, label, accepts = () => true) {
  const corner = i => `${mesh.positions[i * 3]},${mesh.positions[i * 3 + 1]},${mesh.positions[i * 3 + 2]}`;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    if (!accepts(mesh, i)) continue;
    const c = [0, 1, 2].map(k => corner(mesh.indices[i + k]));
    const first = c.indexOf([...c].sort()[0]);
    const key = `${label(mesh.indices[i])}|${c[first]}|${c[(first + 1) % 3]}|${c[(first + 2) % 3]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
}

test('manifest describes every cell file on disk', () => {
  assert.equal(manifest.version, 1);
  assert.equal(manifest.cellSize, CELL_SIZE);
  assert.ok(manifest.revision);
  assert.equal(new Set(manifest.cells.map(c => c.key)).size, manifest.cells.length);
  assert.deepEqual(fs.readdirSync(root).filter(f => f.startsWith('cell_')).sort(), manifest.cells.map(c => c.file).sort());
  for (const { entry, meshes } of cells) {
    assert.equal(cellKey((entry.x + 0.5) * CELL_SIZE, (entry.z + 0.5) * CELL_SIZE), entry.key);
    assert.equal(fs.statSync(root + entry.file).size, entry.bytes);
    for (const m of meshes.filter(m => !m.node.startsWith('Col_') || m.node === 'Col_Rail')) {
      for (let i = 0; i < m.positions.length; i++) {
        assert.ok(m.positions[i] >= entry.bounds.min[i % 3] && m.positions[i] <= entry.bounds.max[i % 3]);
      }
    }
    // Underground closing faces must not stretch a cell across the map.
    for (const axis of [0, 2]) assert.ok(entry.bounds.max[axis] - entry.bounds.min[axis] < CELL_SIZE * 2);
  }
});

test('collision holds every triangle of both roads and their ground', () => {
  const count = (...names) => names.reduce((sum, name) => sum + roads[name].indices.length / 3, 0), terrain = source.find(m => m.node === 'Terrain');
  const bottom = terrain.positions.reduce((low, y, i) => i % 3 === 1 ? Math.min(low, y) : low, Infinity);
  let closing = 0;
  for (let i = 0; i < terrain.indices.length; i += 3) if ([0, 1, 2].some(k => terrain.positions[terrain.indices[i + k] * 3 + 1] === bottom)) closing++;
  assert.equal(triangles(all('Col_Pavement')), count('Pavement'));
  assert.equal(triangles(all('Col_Shoulder')), count('Shoulder', 'Wall', 'CollisionGround', 'TunnelRoad'));
  assert.equal(triangles(all('Col_Terrain')), closing + ground.cells.reduce((sum, c) => sum + outsideCarpark(c.mesh).indices.length / 3, 0));
  assert.equal(triangles(all('Col_Rail')), count('CollisionRail', 'CollisionMedian', 'TunnelRoof') + toll.solid.indices.length / 3);
  assert.equal(triangles(all('Pavement')), triangles(all('Col_Pavement')));
});

test('the loop keeps its old terrain except beside its road and near the climb', () => {
  const before = source.find(m => m.node === 'Terrain').positions, heights = new Map();
  const bottom = before.reduce((low, y, i) => i % 3 === 1 ? Math.min(low, y) : low, Infinity);
  for (let i = 0; i < before.length; i += 3) if (before[i + 1] > bottom && outsideBuilding(before[i], before[i + 2]) > 0) heights.set(`${before[i]},${before[i + 2]}`, before[i + 1]);
  let same = 0, moved = 0;
  const found = new Set();
  for (const m of all('Terrain_0')) for (let i = 0; i < m.positions.length; i += 3) {
    const [x, y, z] = m.positions.subarray(i, i + 3), was = heights.get(`${x},${z}`);
    if (was === undefined) continue;
    found.add(`${x},${z}`);
    if (Math.abs(was - y) < 1e-3) { same++; continue; }
    moved++;
    assert.ok(x < 1000 && z > -520 || nearestLoopPoint(x, z).away < 22 || outsideSideRoads(x, z) < 16 || terraceAt(x, z).share > 0 || terraceOfYard(x, z).share > 0 && y < was, `Terrain moved at ${x}, ${z}`);
  }
  console.log(`${same} loop terrain vertices unchanged, ${moved} moved`);
  assert.equal(found.size, heights.size, 'no hole in the ground');
  assert.ok(same > moved * 3);
});

test('the hill stays below the paving at the Papan Suhu', () => {
  const { origin, across, front } = papanSuhuPlace();
  for (let a = -PLAZA.side; a <= PLAZA.side; a += 0.5) for (let b = PLAZA.back; b <= PLAZA.front; b += 0.5) {
    const x = origin.x + across.x * a + front.x * b, z = origin.z + across.z * a + front.z * b;
    if (outsideYard(x, z) > 1.7) assert.ok(ground.heightAt(x, z) < origin.y + PLAZA.level, `${a}, ${b}`);
  }
});

test('beside the road past Genting Grand the land is dug down to the car park, and rises again no steeper than 50 degrees', () => {
  let level = 0, slope = 0;
  for (let x = 900; x < 1040; x++) for (let z = -1580; z < -1420; z++) {
    const out = outsideYard(x, z);
    // Beside the road to First World that one shapes the land.
    if (terraceOfYard(x, z).share < 1 || out < 2.5 || out > 38 || outsideResort(x, z) < out + 8) continue;
    const above = ground.heightAt(x, z) - yardLevel(x, z);
    if (out < 5) { level++; assert.ok(Math.abs(above) < 0.6, `${above.toFixed(2)} m above the car park at ${x}, ${z}`); }
    assert.ok(ground.steepness(x, z) < 50.5, `${ground.steepness(x, z).toFixed(1)} degrees at ${x}, ${z}`);
    slope++;
  }
  assert.ok(level > 200 && slope > 2000, `${level}, ${slope}`);
});

/** Whether an edge of the ground runs along the wall of the roof car park, where the land ends. */
const alongCarpark = (...ends) => ends.every(([x, z]) => Math.abs(outsideBuilding(x, z)) < 0.01);
/** Beside that wall the cut split some triangles and not their neighbours, so that a corner of the one lies within a side of the other. */
const byCarpark = (...ends) => ends.every(([x, z]) => outsideBuilding(x, z) < 30);
/** Whether ground lies at a place, seen from above. */
function covered(m, x, z) {
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => [m.positions[m.indices[i + k] * 3], m.positions[m.indices[i + k] * 3 + 2]]);
    const [d, e, f] = [[a, b], [b, c], [c, a]].map(([p, q]) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]));
    if (d >= 0 && e >= 0 && f >= 0 || d <= 0 && e <= 0 && f <= 0) return true;
  }
  return false;
}

test('the ground has no crack: every edge inside a cell belongs to two triangles, but along the car park', () => {
  for (const { meshes } of cells) for (const detail of [0, 1]) {
    const m = meshes.find(m => m.node === `Terrain_${detail}`), edges = new Map(), at = i => `${m.positions[i * 3]},${m.positions[i * 3 + 2]}`;
    for (let i = 0; i < m.indices.length; i++) {
      const key = [at(m.indices[i]), at(m.indices[i % 3 === 2 ? i - 2 : i + 1])].sort().join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    for (const [key, count] of edges) if (count !== 2) {
      const [[ax, az], [bx, bz]] = key.split('|').map(p => p.split(',').map(Number));
      const long = Math.hypot(bx - ax, bz - az) || 1, beside = side => covered(m, (ax + bx) / 2 - (bz - az) / long * side, (az + bz) / 2 + (bx - ax) / long * side);
      if (count === 1 && alongCarpark([(ax + bx) / 2, (az + bz) / 2]) || byCarpark([ax, az], [bx, bz]) && (beside(0.01) && beside(-0.01) || alongCarpark([(ax + bx) / 2, (az + bz) / 2]))) continue;
      const onCell = (a, b) => a === b && a % CELL_SIZE === 0, outer = (a, b, sides) => a === b && sides.includes(a);
      assert.ok(count === 1 && (onCell(ax, bx) || onCell(az, bz) || outer(ax, bx, [-948, 2250]) || outer(az, bz, [690, -2430])), `${key} in ${count}`);
    }
  }
});

const replaced = node => /^(Detail_|building_|Landmark_|Pavement|Shoulder|Verge|Rail|CollisionRail|Curb|Edge|Center|Rumble)/.test(node);

test('every triangle of the roads and of what is kept of the course appears once with its material', () => {
  const expected = new Map(), actual = new Map();
  for (const m of source) if (m.node !== 'Terrain' && !replaced(m.node)) countTriangles(expected, m, () => m.material.name);
  for (const [name, label] of Object.entries(PARTS)) countTriangles(expected, roads[name], () => label);
  const underpass = buildUnderpass(ground);
  countTriangles(expected, underpass.built, () => undefined);
  countTriangles(expected, underpass.turf, () => 'Verge');
  // Beside the climb's pavement the cells leave out what is not made for it.
  for (const { turf, onRoad } of roadside) if (turf) {
    const mesh = { positions: Float32Array.from(turf.positions), indices: turf.indices }, middle = i => [0, 2].map(axis => [0, 1, 2].reduce((sum, k) => sum + mesh.positions[mesh.indices[i + k] * 3 + axis], 0) / 3);
    countTriangles(expected, mesh, () => 'Verge', (_, i) => onRoad || ground.outsideClimb(...middle(i)) >= 0.3);
  }
  const flat = source.map(m => m.material).filter(m => m.pbrMetallicRoughness.baseColorFactor), key = color => color.map(c => Math.round(c * 65535)).join();
  const byColor = new Map([...flat.map(m => [key(m.pbrMetallicRoughness.baseColorFactor.slice(0, 3)), m.name]), ...Object.entries(KERBS).map(([name, color]) => [key(color), name])]);
  for (const { positions, colors, indices } of [roads.TunnelShell, edges]) {
    const own = Float32Array.from(colors);
    countTriangles(expected, { positions: Float32Array.from(positions), indices }, i => byColor.get(key(Array.from(own.subarray(i * 3, i * 3 + 3)))));
  }
  for (const cell of cells) for (const m of drawn(cell)) {
    if (/^(Terrain_|Mat_Roadside|Mat_Resort|Mat_Toll)/.test(m.node)) continue;
    countTriangles(actual, m, i => m.node === 'Flat' ? byColor.get([...m.colors.subarray(i * 4, i * 4 + 3)].join()) : m.node.replace('Mat_', ''));
  }
  // Rumble strips are rebuilt, so they are not in the source.
  for (const key of actual.keys()) if (key.startsWith('Hazard yellow|')) actual.delete(key);
  const extra = [...actual.keys()].filter(key => !expected.has(key));
  assert.equal(extra.length, 0, `${extra.length} unknown triangles, first ${extra.slice(0, 3).join(' ; ')}`);
  assert.equal(actual.size, expected.size);
  for (const [key, count] of expected) if (actual.get(key) !== count) assert.fail(`${key}: ${actual.get(key)} instead of ${count}`);
});

test('kerbs alternate black with white, and with yellow where the table has it, in even shares', () => {
  const [light, yellow, b] = [roads.KerbLight, roads.KerbYellow, roads.KerbDark].map(m => m.indices.length), a = light + yellow;
  // The side roads have yellow outside the tunnels; beside the climb and the loop it is as the table says, and where that holds back, as it always was.
  const side = [...ROAD_NAMES, 'ring'].reduce((sum, name) => sum + roadLength(name), 0) - Object.values(TUNNELS).reduce((sum, [from, to]) => sum + to - from, 0);
  const metres = { yellow: 2 * side, white: 0, plain: 0, none: 0 };
  for (let at = 0; at < ROUTE_LENGTH; at++) for (const hand of [1, -1]) { const type = drawnKerb(at, hand); metres[type === 'today' ? at > TOLL.distance && at < CLIMB_LENGTH ? 'yellow' : 'white' : type]++; }
  const share = yellow / a, wanted = metres.yellow / (metres.yellow + metres.white);
  assert.ok(Math.abs(share - wanted) < 0.03, `${share} yellow, not ${wanted}`);
  assert.ok(a / b > 0.9 && a / b < 1.1, `${a} and ${b}`);
});

test('authored roadside and resort replace the old details', () => {
  for (const name of ['Mat_Roadside', 'Mat_Resort', 'Mat_Toll']) {
    assert.ok(triangles(all(name)) > 1000, name);
    for (const m of all(name)) assert.ok(m.colors);
  }
});

test('turf is painted like the ground it ends on, not with a picture of the roadside', () => {
  const { u0, v0, u1, v1 } = atlas.uv.turf, verge = all('Mat_Verge');
  let pictured = 0;
  for (const m of all('Mat_Roadside')) for (const i of m.indices) if (m.uvs[i * 2] > u0 && m.uvs[i * 2] < u1 && m.uvs[i * 2 + 1] > v0 && m.uvs[i * 2 + 1] < v1) pictured++;
  assert.equal(pictured, 0);
  // Close to the asphalt of two verges on the climb and one on the loop, all on the driver's left, where `right` points.
  for (const d of [357, 8500, 16100]) {
    const climbs = d < CLIMB_LENGTH, { point, right } = climbs ? climbFrame(d) : roadFrame((d - CLIMB_LENGTH) / ROAD_LENGTH);
    let out = ROAD_WIDTH / 2 + 0.6;
    while (climbs && outsideClimb(point.x + right.x * out, point.z + right.z * out) < 0.6) out += 0.05;
    const x = point.x + right.x * out, z = point.z + right.z * out;
    assert.ok(verge.some(m => covered(m, x, z)), `no turf ${out.toFixed(2)} m from the middle at ${d}`);
  }
});

test('stone and leaves of the divider reach the cells at KM 7.7', () => {
  const { point, right, tangent } = climbFrame(7700), counts = { rubble: 0, leaves: 0 };
  for (const m of all('Mat_Roadside')) for (let i = 0; i < m.indices.length; i += 3) {
    const v = m.indices[i], dx = m.positions[v * 3] - point.x, dz = m.positions[v * 3 + 2] - point.z;
    // On the middle of the road, where nothing but the wall between the ways stands.
    if (Math.abs(dx * right.x + dz * right.z) > 1 || Math.abs(dx * tangent.x + dz * tangent.z) > 15) continue;
    for (const name of Object.keys(counts)) { const { u0, v0, u1, v1 } = atlas.uv[name], [s, t] = [m.uvs[v * 2], m.uvs[v * 2 + 1]]; if (s > u0 - 1e-3 && s < u1 + 1e-3 && t > v0 - 1e-3 && t < v1 + 1e-3) counts[name]++; }
  }
  assert.ok(counts.leaves > 200 && counts.rubble > 100, JSON.stringify(counts));
});

test('geometry is finite and in range, and loads in Three.js under its node names', async () => {
  for (const { meshes } of cells) for (const m of meshes) {
    const vertices = m.positions.length / 3;
    assert.ok(m.positions.every(Number.isFinite));
    assert.ok(m.indices.every(i => i < vertices));
  }
  const { scene } = await loadGeometryGLB(fs.readFileSync(root + manifest.cells.find(c => c.key === cellKey(SPAWN.x, SPAWN.z)).file));
  const names = scene.children.map(o => o.userData.name);
  for (const name of ['Terrain_0', 'Terrain_1', 'Pavement', 'Flat', 'Col_Pavement', 'Col_Shoulder', 'Col_Terrain', 'Col_Rail']) assert.ok(names.includes(name), name);
});

test('both terrain details share border vertices, and far terrain is lighter', () => {
  const inside = ([ax, az], [bx, bz]) => !(ax === bx && ax % CELL_SIZE === 0 || az === bz && az % CELL_SIZE === 0);
  const ofCarpark = ends => inside(...ends) && byCarpark(...ends);
  const border = m => {
    const point = i => `${m.positions[i * 3]},${m.positions[i * 3 + 1]},${m.positions[i * 3 + 2]}`;
    const edges = new Set();
    for (let i = 0; i < m.indices.length; i++) edges.add(`${point(m.indices[i])}>${point(m.indices[i % 3 === 2 ? i - 2 : i + 1])}`);
    return [...edges].filter(e => !edges.has(e.split('>').reverse().join('>')) && !ofCarpark(e.split('>').map(p => p.split(',').map(Number)).map(([x, , z]) => [x, z]))).sort();
  };
  for (const { meshes } of cells) {
    const [near, far] = [0, 1].map(d => meshes.find(m => m.node === `Terrain_${d}`));
    assert.ok(near && far);
    assert.deepEqual(border(far), border(near));
  }
  const ratio = triangles(all('Terrain_1')) / triangles(all('Terrain_0'));
  assert.ok(ratio < 0.35, `Far terrain keeps ${(ratio * 100).toFixed(1)}%`);
});

test('cells draw at most 8 meshes with shared materials, or 9 at the entrance, the Papan Suhu, the roundabout and in the tunnels', () => {
  const names = materials.map(m => m.name), island = resortFrame('ring', 0);
  assert.equal(new Set(names).size, names.length);
  for (const cell of cells) {
    // The Papan Suhu stands in cells that already hold towns, roads and signs.
    const most = drawn(cell).some(m => m.node === 'Mat_Tunnel') || cellDistance(cell.entry, island.x, island.z) === 0 || drawn(cell).length > 8 && cellDistance(cell.entry, papanSuhuPlace().origin.x, papanSuhuPlace().origin.z) < 120 || cellDistance(cell.entry, SIGN.middle().x, SIGN.middle().z) < 30 ? 9 : 8;
    assert.ok(drawn(cell).length <= most, `${cell.entry.key} draws ${drawn(cell).length}`);
    for (const m of drawn(cell)) {
      const name = m.node.replace(/^Mat_/, '').replace(/^Terrain_\d$/, 'Terrain');
      assert.ok(names.includes(name), `Missing material ${name}`);
    }
  }
  for (const cell of cells) assert.ok(!fs.readFileSync(root + cell.entry.file).includes('image/png'));
});

test('the area around spawn is a small download', () => {
  const distance = ({ bounds: { min, max } }) => Math.hypot(
    Math.max(min[0] - SPAWN.x, 0, SPAWN.x - max[0]), Math.max(min[2] - SPAWN.z, 0, SPAWN.z - max[2]));
  const nearest = [...manifest.cells].sort((a, b) => distance(a) - distance(b)).slice(0, 16);
  const bytes = nearest.reduce((sum, c) => sum + c.bytes, 0) + ['manifest.json', 'materials.glb'].reduce((sum, f) => sum + fs.statSync(root + f).size, 0);
  console.log(`Spawn download: ${(bytes / 1e6).toFixed(2)} MB`);
  assert.ok(bytes < 12e6, `${bytes} bytes`);
});

test('the loop\'s surface lies where its road says, without a gap, and its colliders build quickly', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    let slowest = { ms: 0 }, slowestCell = { ms: 0 };
    for (const { entry, meshes } of cells) {
      let total = 0;
      for (const m of meshes.filter(m => m.node.startsWith('Col_'))) {
        const start = performance.now(), collider = world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, Uint32Array.from(m.indices))), ms = performance.now() - start;
        total += ms;
        if (ms > slowest.ms) slowest = { ms, name: m.node, key: entry.key, triangles: m.indices.length / 3 };
        if (m.node === 'Col_Rail') world.removeCollider(collider, false);
      }
      if (total > slowestCell.ms) slowestCell = { ms: total, key: entry.key };
    }
    world.step();
    let worst = 0, at, checks = 0;
    for (let d = 0; d < ROAD_LENGTH; d += 4) for (const offset of [-5.8, -3, 0, 3, 5.8, 6.2, -6.2, 7, -7]) {
      // At the join the climb's own pavement lies beside the loop's edge; climbPhysics drives over it.
      if (Math.abs(offset) > 6 && Math.min(d, ROAD_LENGTH - d) < 40) continue;
      const { point, right } = roadFrame(d / ROAD_LENGTH), x = point.x + right.x * offset, z = point.z + right.z * offset;
      // The ledge is level, at the height of the pavement's edge, also where the road is banked.
      const edge = Math.sign(offset) * Math.min(ROAD_WIDTH / 2, Math.abs(offset)), wanted = roadSurfaceHeightAt(point.x + right.x * edge, point.z + right.z * edge);
      const hit = world.castRay(new RAPIER.Ray({ x, y: wanted + 3, z }, { x: 0, y: -1, z: 0 }), 6, true);
      assert.ok(hit, `No ground at ${d} m, offset ${offset}`);
      const off = Math.abs(3 - hit.timeOfImpact);
      assert.ok(Math.abs(offset) > 6 || off < 0.09, `Pavement ${off.toFixed(3)} m off at ${d} m, ${offset}`);
      if (off > worst) { worst = off; at = `${d} m, ${offset}`; }
      checks++;
    }
    console.log(`${checks} rays, worst ${worst.toFixed(3)} m at ${at}. Slowest collider:`, slowest, 'slowest cell:', slowestCell);
    assert.ok(worst < 0.15, at);
  } finally { world.free(); }
});

test('far terrain stays below the road', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    for (const m of all('Terrain_1')) world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, Uint32Array.from(m.indices)));
    world.step();
    let worst = -Infinity;
    for (let d = 0; d < ROAD_LENGTH; d += 2) {
      const { point, right } = roadFrame(d / ROAD_LENGTH);
      for (let offset = -ROAD_WIDTH / 2; offset <= ROAD_WIDTH / 2; offset += 2) {
        const x = point.x + right.x * offset, z = point.z + right.z * offset, y = point.y + 5;
        const hit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 100, true);
        if (hit) worst = Math.max(worst, y - hit.timeOfImpact - roadSurfaceHeightAt(x, z));
      }
    }
    assert.ok(worst < 0, `Far terrain rises ${worst.toFixed(2)} m above the road`);
  } finally { world.free(); }
});

test('rumble strips lie on the pavement', async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    for (const m of all('Pavement')) world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, Uint32Array.from(m.indices)));
    world.step();
    const yellow = source.find(m => m.node === 'Rumble').material.pbrMetallicRoughness.baseColorFactor.slice(0, 3).map(c => Math.round(c * 65535)).join();
    let checked = 0;
    for (const m of all('Flat')) for (let i = 0; i < m.indices.length; i += 3) {
      const corners = [...m.indices.subarray(i, i + 3)];
      if ([...m.colors.subarray(corners[0] * 4, corners[0] * 4 + 3)].join() !== yellow) continue;
      const [x, y, z] = [0, 1, 2].map(axis => corners.reduce((sum, c) => sum + m.positions[c * 3 + axis], 0) / 3);
      // The striped blocks of the dividing wall have the same yellow.
      if (outsideClimb(x, z) < 0) continue;
      const hit = world.castRay(new RAPIER.Ray({ x, y: y + 5, z }, { x: 0, y: -1, z: 0 }), 100, true);
      assert.ok(hit, `no pavement at ${x}, ${z}`);
      const above = hit.timeOfImpact - 5;
      assert.ok(above > 0.002 && above < 0.07, `${above} m above the road at ${x}, ${z}`);
      checked++;
    }
    assert.ok(checked > 500, `${checked} checked`);
  } finally { world.free(); }
});

test('the unused asphalt picture is not shipped', async () => {
  const { gltf } = await readGlb(root + 'materials.glb');
  assert.ok(!gltf.materials.find(m => m.name === 'Pavement').pbrMetallicRoughness.baseColorTexture);
});

test('the world library has a base and a full image for each atlas', async () => {
  const { gltf, views } = await readGlb(root + 'materials.glb');
  for (const image of gltf.images) {
    const base = await sharp(views[image.bufferView]).metadata();
    const full = await sharp(root + image.extras.highDetail).metadata();
    assert.equal(base.width * 4, full.width);
    assert.equal(base.height * 4, full.height);
  }
});

test('every lamp planned on the dividing wall is in the world', () => {
  const tall = all('Mat_Roadside').flatMap(({ positions: p }) => Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]])), bins = new Map();
  for (const v of tall) { const key = `${Math.round(v[0] / 4)}:${Math.round(v[2] / 4)}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push(v); }
  assert.ok(lamps.length > 200);
  for (const { d, p } of lamps) {
    const around = [-1, 0, 1].flatMap(i => [-1, 0, 1].flatMap(j => bins.get(`${Math.round(p.x / 4) + i}:${Math.round(p.z / 4) + j}`) ?? []));
    assert.ok(around.some(([x, y, z]) => Math.hypot(x - p.x, z - p.z) < 3 && y - p.y > 7), `no lamp at ${Math.round(d)} m`);
  }
});

test('no rail crosses the way into the car park below the roof', () => {
  const end = roadLength('roofLower'), { x, z, tx, tz } = resortFrame('roofLower', end), { positions, indices } = roads.Rail;
  let beside = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [px, py, pz] = [0, 1, 2].map(axis => [0, 1, 2].reduce((sum, k) => sum + positions[indices[i + k] * 3 + axis] / 3, 0)), along = (px - x) * tx + (pz - z) * tz, across = (pz - z) * tx - (px - x) * tz;
    if (Math.abs(along) > 6 || Math.abs(py - roadSurfaceHeightAt(x, z)) > 3 || Math.abs(across) > 8) continue;
    beside++;
    assert.ok(Math.abs(across) > 2.6, `${px}, ${pz}: ${across.toFixed(1)} m from the middle`);
  }
  assert.ok(beside > 0);
  for (const { p, open } of railPosts()) assert.ok(open || Math.hypot(p.x - x, p.z - z) > 2.6 || Math.abs(p.y - roadSurfaceHeightAt(x, z)) > 3, `a post at ${p.x}, ${p.z}`);
});
