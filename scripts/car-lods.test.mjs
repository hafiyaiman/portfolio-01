import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CATALOG, CATEGORIES, CUSTOM_PARTS, DEFAULT_BUILD, selectedParts } from '../components/game/garage/catalog.ts';
import { mergeCar } from '../components/game/models/mergeCar.ts';

const LIMITS = { medium: 130_000, low: 45_000 };
const load = async name => {
  const bytes = await fs.readFile(new URL(`../public/models/${name}`, import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return { scene, bytes: bytes.length, body: scene.getObjectByName('Body'), wheel: scene.getObjectByName('Wheel') };
};
const sources = [await load('silvia-s15.glb'), await load('silvia-customization.glb')];
const cars = {};
const car = async level => cars[level] ??= await load(`silvia-drive-${level}.glb`);
const meshesOf = object => { const list = []; object.traverse(node => { if (node.isMesh) list.push(node); }); return list; };
const partsOf = objects => new Set(objects.flatMap(meshesOf).map(mesh => `${mesh.userData.sourcePart}/${mesh.userData.role ?? ''}`));
const withParts = parts => selectedParts({ ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, ...parts } });
const triangles = ({ body, wheel }, parts) => mergeCar(body, withParts(parts)).triangles + 4 * mergeCar(wheel, withParts(parts)).triangles;

for (const level of Object.keys(LIMITS)) {
  test(`${level}: every source part and catalogue option is kept`, async () => {
    const { body, wheel } = await car(level);
    assert.deepEqual(partsOf([body, wheel]), partsOf(sources.map(source => source.scene)));
    const ids = new Set(meshesOf(body).map(mesh => mesh.userData.sourcePart));
    for (const id of CUSTOM_PARTS) assert.ok(ids.has(id), `missing part ${id}`);
  });

  test(`${level}: every closed-bonnet option stays within the triangle limit`, async () => {
    const model = await car(level);
    for (const category of CATEGORIES) CATALOG[category].options.forEach((option, index) => {
      if (option.name === 'Exposed engine') return;
      const count = triangles(model, { [category]: index });
      assert.ok(count > 0 && count <= LIMITS[level], `${category} ${option.name}: ${count}`);
    });
  });

  test(`${level}: the exposed engine is drawn`, async () => {
    const { body } = await car(level);
    const merged = mergeCar(body, withParts({ bonnet: 2 }));
    assert.ok(meshesOf(merged.group).some(mesh => mesh.material.name === 'SR20 Red Cam Cover'));
    const bay = meshesOf(body).filter(mesh => mesh.userData.kind === 'bay').reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0);
    const bonnet = meshesOf(body).filter(mesh => CATALOG.bonnet.options[0].parts.includes(mesh.userData.sourcePart)).reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0);
    assert.ok(bay > 2500, `${bay} triangles`);
    assert.equal(merged.triangles, mergeCar(body, withParts({})).triangles - bonnet + bay);
  });

  test(`${level}: the default build merges to at most 30 body meshes`, async () => {
    const { body, wheel } = await car(level);
    assert.ok(meshesOf(mergeCar(body, withParts({})).group).length <= 30);
    assert.ok(meshesOf(mergeCar(wheel, withParts({})).group).length <= 2);
  });

  test(`${level}: panels keep their outline and the wheel keeps its radius and pivot`, async () => {
    const reduced = await car(level), tolerance = level === 'medium' ? 0.002 : 0.01;
    const exterior = new Set([...CUSTOM_PARTS, 240, 241, 289]);
    const originals = sources.flatMap(source => meshesOf(source.scene)).filter(mesh => exterior.has(mesh.userData.sourcePart));
    const copies = new Map(meshesOf(reduced.scene).map(mesh => [mesh.name, mesh]));
    for (const mesh of originals) {
      const before = new Box3().setFromObject(mesh), after = new Box3().setFromObject(copies.get(mesh.name));
      assert.ok(before.min.distanceTo(after.min) < tolerance && before.max.distanceTo(after.max) < tolerance, mesh.name);
    }
    const wheel = new Box3().setFromObject(reduced.wheel);
    assert.ok(wheel.getCenter(new Vector3()).length() < 0.02);
    assert.ok(Math.abs(wheel.getSize(new Vector3()).y / 2 - 0.32) < 0.01);
  });

  test(`${level}: materials match the source and the credit is kept`, async () => {
    const { scene, bytes } = await car(level);
    const describe = mesh => { return JSON.stringify({ ...mesh.material.toJSON(), uuid: undefined }); };
    const originals = new Map(sources.flatMap(source => meshesOf(source.scene)).map(mesh => [mesh.name, describe(mesh)]));
    for (const mesh of meshesOf(scene)) assert.equal(describe(mesh), originals.get(mesh.name), mesh.name);
    const credit = scene.getObjectByName('SilviaS15').userData;
    assert.match(credit.author, /ZapupaNekra/);
    assert.match(credit.license, /CC-BY|CC BY/);
    assert.ok(bytes < sources[0].bytes);
  });
}
