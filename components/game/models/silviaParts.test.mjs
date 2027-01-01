import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Box3, Group, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CATALOG, CATEGORIES, DEFAULT_BUILD, selectedParts } from '../garage/catalog.ts';
import { isPartShown } from './mergeCar.ts';

const load = async name => {
  const bytes = await fs.readFile(new URL(`../../../public/models/${name}`, import.meta.url));
  return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')).scene;
};
const base = await load('silvia-s15.glb'), car = new Group();
car.add(base.getObjectByName('Body'), await load('silvia-customization.glb'));
car.updateMatrixWorld(true);
const meshes = [];
car.traverse(node => { if (node.isMesh) meshes.push(node); });
const withParts = parts => selectedParts({ ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, ...parts } });
const shown = parts => { const selected = withParts(parts); return meshes.filter(mesh => isPartShown(mesh.userData.sourcePart, selected)); };
const builds = CATEGORIES.flatMap(category => CATALOG[category].options.map((_, i) => ({ [category]: i })));

const faces = new Map(meshes.map(mesh => {
  const { position } = mesh.geometry.attributes, { array } = mesh.geometry.index, keys = new Set();
  const corner = i => [position.getX(i), position.getY(i), position.getZ(i)].map(v => Math.round(v * 5000)).join();
  for (let i = 0; i < array.length; i += 3) keys.add([corner(array[i]), corner(array[i + 1]), corner(array[i + 2])].sort().join(' '));
  return [mesh, keys];
}));

test('no two parts draw the same surface, in any build', () => {
  const doubles = new Set();
  for (const build of builds) {
    const owner = new Map(), shared = new Map();
    for (const mesh of shown(build)) for (const key of faces.get(mesh)) {
      const other = owner.get(key);
      if (!other) owner.set(key, mesh);
      else { const pair = `${other.name} + ${mesh.name}`; shared.set(pair, (shared.get(pair) ?? 0) + 1); }
    }
    for (const [pair, count] of shared) if (count > 8) doubles.add(`${pair}: ${count}`);
  }
  assert.deepEqual([...doubles], []);
});

test('only one part of each kind is fitted', () => {
  // Parts of the kit that replace one another: they take up the same place.
  const EXCLUSIVE = {
    'body frame': [282, 284], 'body shell': [103, 104, 105, 106], 'boot lid': [9, 10, 11], engine: [229, 230, 231],
    intake: [285, 286, 287, 288], intercooler: [149, 150, 151], radiator: [100, 101, 102], turbo: [205, 206, 207, 208],
    'front knuckles': [161, 162], 'front subframe': [35, 36], 'left seat': [88, 89], 'right seat': [90, 91], interior: [152, 153], dashboard: [243, 249],
    'badge -x': [79, 80], 'badge +x': [81, 82], 'mirror -x': [120, 121], 'mirror +x': [122, 123], 'rear badge': [144, 145, 148],
    'lamp housing -x': [21, 23], 'lamp housing +x': [26, 28], 'lamp inside -x': [22, 24, 25], 'lamp inside +x': [27, 29],
    'headlamp bezel -x': [173, 186], 'headlamp bezel +x': [190, 203], 'fog lamps': [58, 267, 269, 276],
  };
  for (const build of builds) {
    const ids = new Set(shown(build).map(mesh => mesh.userData.sourcePart));
    for (const [place, parts] of Object.entries(EXCLUSIVE)) {
      const fitted = parts.filter(id => ids.has(id));
      assert.ok(fitted.length <= 1, `${JSON.stringify(build)} ${place}: ${fitted}`);
    }
    for (const id of [11, 106, 153, 283, 284]) assert.ok(!ids.has(id), `part ${id} belongs to the convertible`);
  }
});

test('the whole rear window can be seen', () => {
  const visible = shown({}), glass = visible.find(mesh => mesh.userData.sourcePart === 98);
  const box = new Box3().setFromObject(glass), hits = [], ray = new Raycaster();
  for (const across of [-0.5, 0, 0.5]) for (const along of [0.2, 0.5, 0.8]) {
    const from = new Vector3(across * box.max.x, 3, box.min.z + along * (box.max.z - box.min.z));
    ray.set(from, new Vector3(0, -1, 0));
    hits.push(ray.intersectObjects(visible, false)[0]?.object.userData.sourcePart);
  }
  assert.deepEqual(hits, Array(9).fill(98));
});

test('the car has mirrors, an interior and a steering wheel on the right', () => {
  const ids = new Set(shown({}).map(mesh => mesh.userData.sourcePart));
  for (const id of [120, 122, 152, 243, 250, 46, 87, 89, 91]) assert.ok(ids.has(id), `missing part ${id}`);
  const place = new Box3().setFromObject(shown({}).find(mesh => mesh.userData.sourcePart === 46)).getCenter(new Vector3());
  assert.ok(place.distanceTo(new Vector3(-0.37, 0.8, 0.12)) < 0.05, JSON.stringify(place));
});

test('lamps shine outwards', () => {
  // Friends' cars draw lamps from one side only.
  for (const mesh of meshes) {
    const { role } = mesh.userData;
    if (!['head', 'signal', 'tail', 'brake', 'reverse'].includes(role)) continue;
    const { position } = mesh.geometry.attributes, { array } = mesh.geometry.index;
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    let out = 0;
    for (let i = 0; i < array.length; i += 3) {
      a.fromBufferAttribute(position, array[i]); b.fromBufferAttribute(position, array[i + 1]).sub(a); c.fromBufferAttribute(position, array[i + 2]).sub(a);
      out += b.cross(c).z;
    }
    assert.ok(out * (role === 'head' || role === 'signal' ? 1 : -1) > 0, `${mesh.name} faces into the car`);
  }
});

test('every part says what it is', () => {
  for (const mesh of meshes) assert.ok(mesh.userData.label && mesh.userData.kind, mesh.name);
});
