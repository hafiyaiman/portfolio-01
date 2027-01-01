import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DEFAULT_BUILD } from '../garage/catalog.ts';
import { CARS, CAR_IDS } from '../garage/cars.ts';
import { buildRemoteBody, createRemoteParts } from './remoteModel.ts';

// Node has no pictures, and only whether a material has one matters here.
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });

async function partsOf(id, detail) {
  const bytes = await fs.readFile(new URL(`../../../public${CARS[id].files[detail][0].split('?')[0]}`, import.meta.url));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return createRemoteParts(scene, CARS[id]);
}
const triangles = ({ group }) => group.children.reduce((sum, { geometry }) => sum + geometry.index.count / 3, 0);

for (const id of CAR_IDS) test(`the near ${id} has more detail, its lamps and its pictures`, async () => {
  const [low, medium] = await Promise.all([partsOf(id, 'low'), partsOf(id, 'medium')]), build = { ...DEFAULT_BUILD, car: id };
  const far = buildRemoteBody(low, build), near = buildRemoteBody(medium, build);
  assert.ok(triangles(near) > triangles(far) * 1.5, `${triangles(near)} and ${triangles(far)}`);
  assert.equal(medium.pictured.size > 0, id === 'civic' || id === 'satria');
  for (const { geometry, material } of near.group.children) {
    for (const name of ['position', 'normal']) assert.ok(geometry.attributes[name].array.every(Number.isFinite), name);
    if (material.map) assert.ok(geometry.attributes.uv, `${material.name} has a place for its picture`);
    if (material.vertexColors) assert.ok(geometry.attributes.color);
  }
  const versions = () => near.group.children.reduce((sum, { geometry }) => sum + (geometry.attributes.color?.version ?? 0), 0);
  for (const change of [[true, false], [false, true], [false, false, true, 'high'], [false, false, false, 'off']]) {
    const before = versions();
    near.setLamps(...change);
    assert.ok(versions() > before, change.join());
  }
  near.setGhost(true);
  for (const { material } of near.group.children) assert.ok(material.transparent);
  near.setGhost(false);
  far.dispose();
  near.dispose();
});
