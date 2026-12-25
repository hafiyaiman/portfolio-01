// Reads the source kit and writes finished parts, for the two prepare scripts.
import fs from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { finishedParts, partId } from './silviaParts.mjs';

/** Every finished part of the kit, with the credit stored in the source. */
export async function readKit(path) {
  if (!path) throw new Error('Provide the original nissan_silvia_200sx_s15.glb path.');
  const bytes = await fs.readFile(path);
  const { asset } = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const meshes = [];
  scene.traverse(node => { if (node.isMesh) meshes.push(node); });
  const find = id => meshes.filter(mesh => partId(mesh) === id);
  return { parts: meshes.flatMap(mesh => finishedParts(mesh, find)), credit: asset.extras };
}

export async function writeModel(root, name) {
  // GLTFExporter uses FileReader for binary buffers; Node supplies Blob but not FileReader.
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then(result => { this.result = result; this.onloadend?.(); }); }
  };
  const data = Buffer.from(await new GLTFExporter().parseAsync(root, { binary: true }));
  await fs.writeFile(new URL(`../../../public/models/${name}`, import.meta.url), data);
  let meshes = 0, triangles = 0;
  root.traverse(node => { if (node.isMesh) { meshes++; triangles += node.geometry.index.count / 3; } });
  console.log(`${name}: ${meshes} meshes, ${triangles} triangles, ${(data.length / 1024).toFixed(0)} KiB`);
}
