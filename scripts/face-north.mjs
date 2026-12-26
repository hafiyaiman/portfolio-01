// Turned the exported scenes from +Z north, which showed the mountain as its mirror image, to -Z north. A file it has turned says so and is left alone.
// Run: node scripts/face-north.mjs, then node scripts/optimize-game-assets.mjs
import fs from 'node:fs/promises';
import { open, readPlain, writePlain } from './lib/plainGlb.mjs';

const root = 'public/maps/genting/', NORTH = '-Z';
async function turnScene(name) {
  const file = await readPlain(root + name), { gltf } = file, done = new Set();
  if (gltf.asset.extras?.north === NORTH) return console.log(`${name}: already turned`);
  const swapped = new Set();
  const once = (id, turn, seen = done) => { if (!seen.has(id)) { seen.add(id); turn(open(file, id)); } };
  const swap = ({ accessor, width, get, set }) => {
    for (let i = 0; i + 2 < accessor.count; i += 3) for (let k = 0; k < width; k++) {
      const second = get(i + 1, k);
      set(i + 1, k, get(i + 2, k));
      set(i + 2, k, second);
    }
  };
  for (const { primitives } of gltf.meshes) for (const { mode = 4, attributes, indices, targets, extensions } of primitives) {
    if (mode !== 4 || targets || extensions) throw new Error(`${name}: unexpected kind of mesh`);
    for (const key of ['POSITION', 'NORMAL', 'TANGENT']) if (attributes[key] !== undefined) once(attributes[key], ({ accessor, get, set }) => {
      for (let i = 0; i < accessor.count; i++) {
        set(i, 2, -get(i, 2));
        if (key === 'TANGENT') set(i, 3, -get(i, 3));
      }
      if (accessor.min) [accessor.min[2], accessor.max[2]] = [-accessor.max[2], -accessor.min[2]];
    });
    // A reflected triangle would face the other way.
    if (indices !== undefined) once(indices, swap);
    else for (const id of new Set(Object.values(attributes))) once(id, swap, swapped);
  }
  for (const node of gltf.nodes) {
    if (node.matrix || node.extensions) throw new Error(`${name}: unexpected kind of node`);
    if (node.translation) node.translation[2] *= -1;
    if (node.rotation) { node.rotation[0] *= -1; node.rotation[1] *= -1; }
  }
  gltf.asset = { ...gltf.asset, extras: { ...gltf.asset.extras, north: NORTH } };
  await writePlain(root + name, file);
  console.log(`${name}: turned ${done.size + swapped.size} arrays`);
}

const scenes = ['blender/course.glb', 'hybrid-scenery.glb', 'custom-scenery.glb'];
const turned = (await readPlain(root + scenes[0])).gltf.asset.extras?.north === NORTH;
const read = async name => JSON.parse(await fs.readFile(root + name, 'utf8'));
if (!turned) {
  // Rows are [x, y, z, size, yaw, variant] in the forest and [x, y, z, sizes] in the older scenes.
  const yaw = angle => Number(Math.atan2(Math.sin(Math.PI - angle), Math.cos(Math.PI - angle)).toFixed(4));
  await fs.writeFile(`${root}blender/forest.json`, JSON.stringify((await read('blender/forest.json')).map(([x, y, z, size, angle, variant]) => [x, y, -z, size, yaw(angle), variant])));
  for (const name of ['hybrid-trees.json', 'custom-trees.json']) {
    const trees = await read(name);
    for (const rows of Object.values(trees)) for (const row of rows) row[2] *= -1;
    await fs.writeFile(root + name, JSON.stringify(trees));
  }
}
const manifest = await read('blender/asset-manifest.json');
if (manifest.north !== NORTH) {
  for (const offset of Object.values(manifest.setbacks)) offset[2] *= -1;
  await fs.writeFile(`${root}blender/asset-manifest.json`, JSON.stringify({ ...manifest, north: NORTH }, null, 2));
}
for (const name of scenes) await turnScene(name);
