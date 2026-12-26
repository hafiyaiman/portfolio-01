// What stands under the cable car lines: ground, road, buildings and every tree the game draws.
import fs from 'node:fs/promises';
import { readClimbForest } from '../../components/game/world/climbForest.ts';
import { crownRadius, prepareTrees, readPlants, treeTop } from '../../components/game/world/forestCells.ts';
import { readAccessor, readGlb } from '../lib/glb.mjs';

const WORLD = 'public/maps/genting/world/', bytesOf = async path => { const file = await fs.readFile(path); return file.buffer.slice(file.byteOffset, file.byteOffset + file.length); };

/** Every plant as [x, z, radius, top]. */
export async function readTreeTops() {
  const climb = readClimbForest(await bytesOf('public/maps/genting/scenery/climb-forest.bin'));
  const loop = prepareTrees(JSON.parse(await fs.readFile('public/maps/genting/blender/forest.json', 'utf8')), climb.moves);
  const plants = readPlants(await bytesOf('public/maps/genting/scenery/plants.bin'));
  return [...loop, ...plants, ...climb.tiles.flatMap(climb.plantsOf)].map(([x, y, z, scale, , variant]) => [x, z, crownRadius(variant) * scale, y + treeTop(variant) * scale]);
}

/** Calls visit(name, x, y, z) for points no more than `step` metres apart on everything built in the cells that `wanted` accepts. */
export async function visitBuilt(wanted, visit, step = 1.5) {
  const { cells } = JSON.parse(await fs.readFile(`${WORLD}manifest.json`, 'utf8'));
  await Promise.all(cells.filter(({ bounds: { min, max } }) => wanted(min[0], min[2], max[0], max[2])).map(async ({ file }) => {
    const { gltf, views } = await readGlb(WORLD + file);
    for (const { name, mesh } of gltf.nodes) {
      if (!/^(Terrain_0|Pavement|Flat|Mat_)/.test(name)) continue;
      const [part] = gltf.meshes[mesh].primitives, p = readAccessor(gltf, views, part.attributes.POSITION), indices = readAccessor(gltf, views, part.indices);
      for (let t = 0; t < indices.length; t += 3) {
        const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3], low = k => Math.min(p[a + k], p[b + k], p[c + k]), high = k => Math.max(p[a + k], p[b + k], p[c + k]);
        if (!wanted(low(0), low(2), high(0), high(2))) continue;
        const n = Math.max(1, Math.ceil(Math.max(high(0) - low(0), high(1) - low(1), high(2) - low(2)) / step));
        for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
          const u = i / n, v = j / n, w = 1 - u - v, at = k => p[a + k] * w + p[b + k] * u + p[c + k] * v;
          visit(name, at(0), at(1), at(2));
        }
      }
    }
  }));
}
