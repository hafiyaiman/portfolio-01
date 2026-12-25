import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGeometryGLB } from '../../../scripts/load-gltf-geometry.mjs';
import { GROUND_KINDS, mergeGround, planMeshes } from './mergeGround.ts';

const root = 'public/maps/genting/world/', { cells } = JSON.parse(fs.readFileSync(`${root}manifest.json`, 'utf8'));
const full = ['Terrain_0', 'Terrain_1', 'Pavement', 'Mat_Galvanized steel', 'Mat_Resort', 'Mat_Roadside', 'Mat_Verge', 'Flat'];
const read = async file => new Map((await loadGeometryGLB(fs.readFileSync(root + file))).scene.children
  .filter(o => !o.userData.name.startsWith('Col_')).map(o => [o.userData.name, o.geometry]));

test('a far cell with a road takes two draws and a near one six, with nothing lost', () => {
  assert.deepEqual(planMeshes(full, 1), [
    { name: 'Far', material: 'Ground', reflected: true, parts: ['Terrain_1', 'Mat_Verge', 'Pavement', 'Flat'] },
    { name: 'Mat_Resort', material: 'Resort', reflected: false, parts: ['Mat_Resort'] },
  ]);
  const near = planMeshes(full, 0);
  assert.equal(near.length, 6);
  assert.deepEqual(near.flatMap(m => m.parts).sort(), full.filter(n => n !== 'Terrain_1').sort());
  assert.deepEqual(near.filter(m => m.reflected).map(m => m.name).sort(), ['Pavement', 'Terrain_0']);
  assert.deepEqual(near.find(m => m.name === 'Edge'), { name: 'Edge', material: 'Ground', reflected: false, parts: ['Mat_Verge', 'Flat'] });
});

test('a mesh with nothing to join keeps its own material', () => {
  assert.deepEqual(planMeshes(['Terrain_0', 'Terrain_1'], 1), [{ name: 'Terrain_1', material: 'Terrain', reflected: true, parts: ['Terrain_1'] }]);
  assert.deepEqual(planMeshes(['Terrain_0', 'Terrain_1', 'Flat'], 0).map(m => [m.name, m.material]), [['Terrain_0', 'Terrain'], ['Flat', 'Flat']]);
});

test('joining keeps every triangle, normal and colour of a real cell', async () => {
  const picked = cells.toSorted((a, b) => b.bytes - a.bytes).slice(0, 3);
  for (const { file } of picked) for (const detail of [0, 1]) {
    const parts = await read(file);
    for (const { name, parts: names } of planMeshes([...parts.keys()], detail)) {
      if (names.length < 2) continue;
      const joined = mergeGround(names.map(n => ({ name: n, geometry: parts.get(n) }))), { position, normal, color, groundKind } = joined.attributes;
      let vertex = 0, at = 0;
      for (const n of names) {
        const g = parts.get(n), count = g.attributes.position.count;
        for (let i = 0; i < g.index.count; i++) assert.equal(joined.index.getX(at + i), vertex + g.index.getX(i));
        for (let i = 0; i < count; i++) for (const axis of ['getX', 'getY', 'getZ']) {
          assert.equal(position[axis](vertex + i), g.attributes.position[axis](i));
          assert.ok(Math.abs(normal[axis](vertex + i) - g.attributes.normal[axis](i)) < 2e-4);
          assert.ok(Math.abs(color[axis](vertex + i) - (n === 'Flat' ? g.attributes.color[axis](i) : 1)) < 1e-6);
        }
        for (let i = 0; i < count; i += 97) assert.equal(groundKind.getX(vertex + i), GROUND_KINDS[n]);
        vertex += count;
        at += g.index.count;
      }
      assert.equal(at, joined.index.count, name);
      assert.equal(vertex, position.count);
    }
  }
});
