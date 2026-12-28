import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CUSTOM_PARTS, DEFAULT_BUILD, selectedParts } from '../garage/catalog.ts';
import { carDetail, isPartShown, mergeCar } from './mergeCar.ts';

const LAMPS = ['head', 'signal', 'tail', 'reverse'];
const load = async name => {
  const bytes = await fs.readFile(new URL(`../../../public/models/${name}`, import.meta.url));
  return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')).scene;
};
const base = await load('silvia-s15.glb'), alternatives = await load('silvia-customization.glb');
const root = new Group();
root.add(base.getObjectByName('Body'), alternatives);
const withParts = parts => selectedParts({ ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, ...parts } });
const meshesOf = object => { const list = []; object.traverse(node => { if (node.isMesh) list.push(node); }); return list; };
const count = mesh => mesh.geometry.index.count / 3;
const total = meshes => meshes.reduce((sum, mesh) => sum + count(mesh), 0);

const part = (material, userData = {}) => {
  const mesh = new Mesh(new BoxGeometry(), material);
  mesh.userData = userData;
  return mesh;
};

test('only Potato gives the own car the light model', () => {
  assert.deepEqual(['potato', 'low', 'medium', 'high', 'ultra'].map(carDetail), ['low', 'medium', 'medium', 'full', 'full']);
});

test('merging keeps every shown triangle and leaves the source alone', () => {
  for (const parts of [{}, { bonnet: 2 }, { front: 3, rear: 2, skirts: 1, spoiler: 5, trunk: 2, fenders: 3, widebody: 1 }]) {
    const selected = withParts(parts), source = meshesOf(root), before = total(source);
    const shown = source.filter(mesh => isPartShown(mesh.userData.sourcePart, selected));
    const merged = mergeCar(root, selected);
    assert.equal(merged.triangles, total(shown));
    assert.equal(total(meshesOf(merged.group)), merged.triangles);
    assert.equal(total(meshesOf(root)), before);
  }
});

test('unselected garage parts are absent', () => {
  const selected = withParts({});
  for (const id of CUSTOM_PARTS) assert.equal(isPartShown(id, selected), selected.has(id), `part ${id}`);
  const material = new MeshStandardMaterial();
  const car = new Group();
  car.add(part(material, { sourcePart: 272 }), part(material, { sourcePart: 263 }), part(material));
  const invisible = part(material);
  invisible.visible = false;
  car.add(invisible);
  assert.equal(mergeCar(car, selected).triangles, 24);
});

test('the engine bay is drawn only without a bonnet', () => {
  for (const id of [38, 205, 229, 286, 2820]) {
    assert.equal(isPartShown(id, withParts({ bonnet: 0 })), false);
    assert.equal(isPartShown(id, withParts({ bonnet: 1 })), false);
    assert.equal(isPartShown(id, withParts({ bonnet: 2 })), true);
  }
  // Intercooler and piping show through the bumper opening.
  for (const id of [102, 151, 154, 157]) assert.equal(isPartShown(id, withParts({})), true);
  const cover = car => meshesOf(car.group).some(mesh => mesh.material.name === 'SR20 Red Cam Cover');
  assert.equal(cover(mergeCar(root, withParts({ bonnet: 2 }))), true);
  assert.equal(cover(mergeCar(root, withParts({}))), false);
});

test('paint, glass and each lamp role stay separate, in at most 30 body meshes', () => {
  const meshes = meshesOf(mergeCar(root, withParts({})).group);
  assert.ok(meshes.length <= 30, `${meshes.length} meshes`);
  for (const role of LAMPS) {
    const lamps = meshes.filter(mesh => mesh.userData.role === role);
    assert.ok(lamps.length >= 1, `missing ${role}`);
    const materials = new Set(lamps.map(mesh => mesh.material));
    const source = meshesOf(root).filter(mesh => mesh.userData.role === role && isPartShown(mesh.userData.sourcePart, withParts({})));
    assert.deepEqual(materials, new Set(source.map(mesh => mesh.material)));
    assert.equal(total(lamps), total(source));
  }
  for (const name of ['Silvia pearl silver', 'Smoked glass']) {
    const [mesh, ...others] = meshes.filter(item => item.material.name === name);
    assert.ok(mesh && !others.length, name);
    assert.equal(mesh.userData.role, undefined);
  }
});

test('one material used by a lamp and by trim is not merged across them', () => {
  const material = new MeshStandardMaterial(), car = new Group();
  car.add(part(material, { role: 'tail' }), part(material, { role: 'Panels' }), part(material, { role: 'Chassis' }), part(material, { role: 'tail' }));
  const meshes = meshesOf(mergeCar(car, new Set()).group);
  assert.deepEqual(meshes.map(mesh => [mesh.userData.role, count(mesh)]), [['tail', 24], [undefined, 24]]);
});

test('transforms are baked relative to the root', () => {
  const world = new Group(), car = new Group(), assembly = new Group(), mesh = part(new MeshStandardMaterial());
  world.position.set(100, 0, 0);
  car.position.set(0, 7, 0);
  assembly.position.set(1, 2, 3);
  mesh.rotation.y = Math.PI / 2;
  mesh.scale.set(1, 1, 4);
  world.add(car.add(assembly.add(mesh)));
  const merged = meshesOf(mergeCar(car, new Set()).group)[0].geometry;
  merged.computeBoundingBox();
  assert.ok(merged.boundingBox.getCenter(new Vector3()).distanceTo(new Vector3(1, 2, 3)) < 1e-6);
  assert.ok(merged.boundingBox.getSize(new Vector3()).distanceTo(new Vector3(4, 1, 1)) < 1e-6);
  const normal = new Vector3();
  for (let i = 0; i < merged.attributes.normal.count; i++) assert.ok(Math.abs(normal.fromBufferAttribute(merged.attributes.normal, i).length() - 1) < 1e-6);
});

test('a material with a picture keeps its place on it', () => {
  const pictured = new MeshStandardMaterial({ map: new Texture() }), car = new Group(), first = part(pictured), second = part(pictured);
  for (let i = 0; i < second.geometry.attributes.uv.count; i++) second.geometry.attributes.uv.setXY(i, 2 + i / 32, 3);
  car.add(first, second, part(new MeshStandardMaterial()));
  const [withPicture, plain] = meshesOf(mergeCar(car, new Set()).group);
  assert.deepEqual([...withPicture.geometry.attributes.uv.array], [first, second].flatMap(mesh => [...mesh.geometry.attributes.uv.array]));
  assert.equal(withPicture.geometry.attributes.uv.itemSize, 2);
  assert.equal(plain.geometry.attributes.uv, undefined);
});

test('dispose releases merged geometry and not the shared source', () => {
  const merged = mergeCar(root, withParts({}));
  let released = 0;
  for (const mesh of meshesOf(merged.group)) mesh.geometry.addEventListener('dispose', () => { released++; });
  const fail = () => assert.fail('source resource disposed');
  for (const mesh of meshesOf(root)) { mesh.geometry.addEventListener('dispose', fail); mesh.material.addEventListener('dispose', fail); }
  merged.dispose();
  assert.equal(released, meshesOf(merged.group).length);
});
