// Shows that a change to the generators left the road and what a car can hit as they were: a SHA-1 of the positions and
// indices of Pavement, Terrain_0 and every Col_* node of every world cell. With an older file of these, prints what
// differs and exits 1 if anything does.
// Usage: node --experimental-strip-types scripts/stage-check.mjs <cells folder> <out.json> [older.json]
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readAccessor, readGlb } from './lib/glb.mjs';

const [folder, output, older] = process.argv.slice(2);
// Read first: the older file may be the one written below.
const before = older && JSON.parse(await fs.readFile(older, 'utf8'));

const hashes = {};
for (const file of (await fs.readdir(folder)).filter(name => /^cell_.*\.glb$/.test(name)).sort()) {
  const { gltf, views } = await readGlb(path.join(folder, file));
  for (const { name, mesh } of gltf.nodes) {
    if (!/^(Pavement$|Terrain_0$|Col_)/.test(name)) continue;
    const hash = crypto.createHash('sha1');
    for (const { attributes, indices } of gltf.meshes[mesh].primitives) for (const id of [attributes.POSITION, indices]) hash.update(readAccessor(gltf, views, id));
    hashes[`${file} ${name}`] = hash.digest('hex');
  }
}
await fs.writeFile(output, `${JSON.stringify(hashes, null, 1)}\n`);
console.log(`${Object.keys(hashes).length} meshes hashed`);

if (before) {
  const differences = [...new Set([...Object.keys(before), ...Object.keys(hashes)])].sort().filter(key => before[key] !== hashes[key]);
  for (const key of differences) console.log(`${!(key in before) ? 'added' : !(key in hashes) ? 'missing' : 'changed'}: ${key}`);
  console.log(`${differences.length} differences`);
  process.exitCode = differences.length ? 1 : 0;
}
