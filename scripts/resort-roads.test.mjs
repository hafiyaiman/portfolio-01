// The small roads round the resort as they stand in the built cells. Run: node --experimental-strip-types --test scripts/resort-roads.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { outsideSolids } from '../components/game/environment/papanSuhu.ts';
import { halfAt, inTunnel, outsideOf, resortFrame, resortPlaces, ROAD_NAMES, roadLength, tunnelAt, tunnelClear, TUNNELS } from '../components/game/environment/resortRoads.ts';
import { floorLevel, FLOORS, isStrip } from '../components/game/environment/parkingFloors.ts';
import { outsideBuilding, outsideRoof, roofLevel } from '../components/game/environment/roofDeck.ts';
import { nearestLoopPoint, roadSurfaceHeightAt } from '../components/game/environment/track.ts';
import { cellDistance } from '../components/game/world/cells.ts';
import { openTunnels, tunnelLamps, tunnelPieces } from './climb/tunnels.mjs';
import { readAccessor, readGlb } from './lib/glb.mjs';

const root = process.env.WORLD_CELLS ?? 'public/maps/genting/world/', ALL = [...ROAD_NAMES, 'ring'];
const line = ALL.flatMap(name => Array.from({ length: Math.ceil(roadLength(name) / 30) }, (_, i) => resortFrame(name, i * 30)));
const drawn = [];
for (const { file } of JSON.parse(fs.readFileSync(`${root}manifest.json`, 'utf8')).cells.filter(cell => line.some(p => cellDistance(cell, p.x, p.z) < 20))) {
  const { gltf, views } = await readGlb(root + file);
  for (const node of gltf.nodes) if (!node.name.startsWith('Col_')) { const [p] = gltf.meshes[node.mesh].primitives; drawn.push({ name: node.name, positions: readAccessor(gltf, views, p.attributes.POSITION), indices: readAccessor(gltf, views, p.indices), colors: p.attributes.COLOR_0 === undefined ? null : readAccessor(gltf, views, p.attributes.COLOR_0) }); }
}
/** Every triangle by the 4 m squares it touches. */
const bins = new Map();
for (const mesh of drawn) for (let i = 0; i < mesh.indices.length; i += 3) {
  const t = [0, 1, 2].map(k => Array.from(mesh.positions.subarray(mesh.indices[i + k] * 3, mesh.indices[i + k] * 3 + 3))), xs = t.map(p => p[0]), zs = t.map(p => p[2]);
  for (let a = Math.floor(Math.min(...xs) / 4); a <= Math.max(...xs) / 4; a++) for (let b = Math.floor(Math.min(...zs) / 4); b <= Math.max(...zs) / 4; b++) { const key = `${a}:${b}`; if (!bins.has(key)) bins.set(key, []); bins.get(key).push([mesh.name, t]); }
}
/** Names and heights of what a plumb line meets at a place. */
function above(x, z) {
  const found = [];
  for (const [name, [a, b, c]] of bins.get(`${Math.floor(x / 4)}:${Math.floor(z / 4)}`) ?? []) {
    const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
    if (Math.min(u, v, 1 - u - v) >= -1e-6) found.push([name, a[1] * u + b[1] * v + c[1] * (1 - u - v)]);
  }
  return found;
}
const places = function* (step) { for (const name of ALL) for (let s = 0.3; s < roadLength(name); s += step) { const f = resortFrame(name, s), [left, right] = [-1, 1].map(side => halfAt(name, s, side) - 0.25); for (const o of [-left, -left / 2, 0.37, right / 2, right]) yield { name, s, o, x: f.x + f.rx * o, z: f.z + f.rz * o }; } };
/** Minimum free height, allowing the lower portal beams and the transition into open air. */
const clearOver = (x, z) => {
  const near = resortPlaces(x, z).find(p => {
    const span = TUNNELS[p.name];
    return span && outsideOf(p) < 0.65 && p.s >= span[0] - 1 && p.s <= span[1] + 1;
  });
  return near ? Math.min(4.5, tunnelClear(near.name) - 0.22) : 4.5;
};

test('asphalt lies everywhere on them, the hill below it and nothing over it up to 4.5 m but the islands and barriers cars keep clear of', () => {
  for (const { name, s, o, x, z } of places(1.3)) {
    const level = roadSurfaceHeightAt(x, z), met = above(x, z), clear = clearOver(x, z), label = `${name} ${s.toFixed(1)} m, ${o.toFixed(1)}`;
    assert.ok(met.some(([mesh, y]) => ['Pavement', 'Mat_Tunnel'].includes(mesh) && Math.abs(y - level) < 0.12), `no asphalt at ${label}`);
    for (const [mesh, y] of met) {
      if (mesh.startsWith('Terrain_')) assert.ok(y < level || y > level + clear, `${mesh} ${(y - level).toFixed(2)} m over ${label}`);
      else if (mesh !== 'Mat_Toll' || outsideSolids(x, z) > 0) assert.ok(y < level + 0.12 || y > level + clear, `${mesh} hangs ${(y - level).toFixed(2)} m over ${label}`);
    }
  }
});

test('no wall of a building, no post and no sign stands on them', () => {
  const upright = [];
  for (const { name, positions, indices } of drawn) if (['Mat_Resort', 'Mat_Roadside', 'Mat_Galvanized steel'].includes(name)) for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => positions.subarray(indices[i + k] * 3, indices[i + k] * 3 + 3));
    for (const [u, v] of [[1, 0], [0, 1], [0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.33, 0.33]]) {
      const [x, y, z] = [0, 1, 2].map(k => a[k] * u + b[k] * v + c[k] * (1 - u - v));
      if (nearestLoopPoint(x, z).away < 8) continue;
      const on = resortPlaces(x, z).find(p => outsideOf(p) < 0.1), level = on && roadSurfaceHeightAt(x, z);
      if (on && y > level + 0.12 && y < level + clearOver(x, z)) upright.push(`${name} ${on.name} ${on.s.toFixed(0)} m, ${(y - level).toFixed(1)} m up`);
    }
  }
  assert.deepEqual(upright.slice(0, 5), [], `${upright.length} points`);
});

test('a tunnel has a roof all the way, and light on its road', () => {
  for (const { name, s, x, z } of places(2)) if (inTunnel(name, s) && inTunnel(name, s + 1)) { const level = roadSurfaceHeightAt(x, z); assert.ok(above(x, z).some(([mesh, y]) => mesh === 'Mat_Tunnel' && Math.abs(y - level - tunnelClear(name)) < 0.09), `${name} ${s} m`); }
  for (const { colors } of drawn.filter(mesh => mesh.name === 'Mat_Tunnel')) assert.ok(colors && Math.max(...colors.slice(0, 4000)) > 0);
  const lamps = tunnelLamps();
  assert.ok(lamps.length > 60);
  for (const { x, y, z } of lamps) assert.ok(Math.abs(y - roadSurfaceHeightAt(x, z) - tunnelClear(tunnelAt(x, z).name)) < 0.1);
});

test('the roof deck has pavement, and the car park below it is hollow', () => {
  let surface = 0;
  for (let x = 850; x < 999; x += 3) for (let z = -1670; z < -1550; z += 3) {
    // In place of the strip behind it, RaisedStrip.tsx draws the floor.
    if (outsideRoof(x, z) > -0.4 || isStrip(x, z)) continue;
    assert.ok(above(x, z).some(([mesh, y]) => mesh === 'Pavement' && Math.abs(y - roofLevel(x, z)) < 0.04), `roof at ${x}, ${z}`);
    surface++;
  }
  assert.ok(surface > 450);
  // Its floors are no part of the world: CarParkLevels.tsx draws them. Only the road comes in, by 2 m.
  for (let x = 848; x < 1000; x += 1.7) for (let z = -1676; z < -1564; z += 1.7) {
    if (outsideBuilding(x, z) > -0.8 || resortPlaces(x, z).some(place => outsideOf(place) < 0.5)) continue;
    for (const [mesh, y] of above(x, z)) assert.ok(y < floorLevel(FLOORS, x, z) || y < 445 || y > roofLevel(x, z) - 0.5, `${mesh} ${(y - roofLevel(x, z)).toFixed(1)} m from the roof at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});

test('the opening through a building takes exactly the room of the tunnel', () => {
  const [from] = TUNNELS.tunnel, { corners, low, high } = tunnelPieces()[20], [cx, cz] = [0, 1].map(axis => corners.reduce((sum, p) => sum + p[axis], 0) / 4), y = (low + high) / 2;
  const plate = (half, at) => ({ name: 'plate', positions: Float32Array.from([cx - half, at, cz - half, cx - half, at, cz + half, cx + half, at, cz + half, cx + half, at, cz - half]), normals: new Float32Array(12), uvs: new Float32Array(8), colors: new Float32Array(12), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]) });
  const area = ({ positions: p, indices }) => { let sum = 0; for (let i = 0; i < indices.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => indices[i + k] * 3); sum += Math.abs((p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2])) / 2; } return sum; };
  assert.ok(from > 0);
  assert.equal(area(openTunnels(plate(0.5, y))), 0);
  assert.ok(Math.abs(area(openTunnels(plate(0.5, high + 3))) - 1) < 1e-3);
  const wide = area(openTunnels(plate(20, y)));
  assert.ok(wide > 900 && wide < 1300, `${wide} of 1600 m2 left`);
});
