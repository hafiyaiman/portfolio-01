import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Box3, Matrix4, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CATALOG, CATEGORIES, DEFAULT_BUILD } from '../garage/catalog.ts';
import { CARS } from '../garage/cars.ts';
import { S15, S15_WHEELS } from '../physics/s15Physics.ts';
import { buildRemoteBody, createRemoteParts, wheelMatrix } from './remoteModel.ts';

const bytes = await fs.readFile(new URL('../../../public/models/silvia-drive-low.glb', import.meta.url));
const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
const parts = createRemoteParts(scene, CARS.s15);
const withParts = change => ({ ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, ...change } });
const triangles = meshes => meshes.reduce((sum, { geometry }) => sum + geometry.index.count / 3, 0);
const wheels = 4 * triangles(parts.wheels);

test('every build is four meshes within the triangle limit', () => {
  const builds = CATEGORIES.flatMap(category => CATALOG[category].options.map((_, i) => withParts({ [category]: i })));
  const heaviest = withParts({ front: 3, bonnet: 2, skirts: 2, spoiler: 4, fenders: 4 });
  for (const build of [...builds, heaviest]) {
    const car = buildRemoteBody(parts, build);
    assert.equal(car.group.children.length, 4);
    const count = triangles(car.group.children) + wheels;
    assert.ok(count > 30_000 && count < 46_000, `${JSON.stringify(build.parts)}: ${count}`);
    car.dispose();
  }
  assert.equal(parts.wheels.length, 2);
});

test('the car has its real size and stands around its mass centre', () => {
  const box = new Box3().setFromObject(buildRemoteBody(parts, DEFAULT_BUILD).group), size = box.getSize(new Vector3());
  assert.ok(Math.abs(size.z - 4.445) < 0.1, `long ${size.z}`);
  assert.ok(size.x > 1.65 && size.x < 2, `wide ${size.x}`);
  assert.ok(box.min.y > -S15.cgHeight && box.min.y < -0.2 && box.max.y < 0.9, `${box.min.y} to ${box.max.y}`);
});

test('two equal cars are independent', () => {
  const [a, b] = [buildRemoteBody(parts, DEFAULT_BUILD), buildRemoteBody(parts, DEFAULT_BUILD)];
  const own = car => new Set(car.group.children.flatMap(mesh => [mesh, mesh.geometry]));
  assert.equal([...own(a)].filter(item => own(b).has(item)).length, 0);
  let lost = 0;
  b.group.children.forEach(({ geometry }) => geometry.addEventListener('dispose', () => lost++));
  parts.trim.addEventListener('dispose', () => lost++);
  a.dispose();
  assert.equal(lost, 0);
});

test('paint follows the build', () => {
  const red = buildRemoteBody(parts, { ...DEFAULT_BUILD, paint: '#af2029' });
  assert.equal(red.paint.color.getHexString(), 'af2029');
  red.setGhost(true);
  assert.equal(red.group.children[0].material.color.getHexString(), 'af2029');
});

test('a new sky reaches the paint of cars that exist already', () => {
  const own = createRemoteParts(scene, CARS.s15), car = buildRemoteBody(own, DEFAULT_BUILD), sky = new Texture();
  own.setEnvironment(sky);
  assert.equal(car.paint.envMap, sky);
  car.setGhost(true);
  car.group.traverse(node => { if (node.material?.isMeshStandardMaterial) assert.equal(node.material.envMap, sky); });
  car.dispose();
  assert.equal(own.painted.size, 0);
  own.dispose();
});

test('braking lights only the tail lamps, reversing only the white ones', () => {
  const car = buildRemoteBody(parts, DEFAULT_BUILD), colors = car.lamps.geometry.attributes.color;
  const changed = change => {
    const before = colors.array.slice();
    change();
    let up = 0, down = 0;
    const raised = new Set();
    for (let i = 0; i < before.length; i++) { if (colors.array[i] > before[i]) { up++; raised.add(Math.floor(i / 3)); } else if (colors.array[i] < before[i]) down++; }
    return { up, down, raised };
  };
  const on = changed(() => car.setLamps(true, false));
  assert.ok(on.up > 0 && on.down === 0, JSON.stringify(on));
  assert.ok(on.raised.size < colors.count, 'other lamps stay as they are');
  const version = colors.version;
  car.setLamps(true, false);
  assert.equal(colors.version, version, 'nothing is uploaded without a change');
  assert.equal(changed(() => car.setLamps(false, false)).down, on.up);
  const back = changed(() => car.setLamps(false, true)).raised;
  assert.ok(back.size > 0);
  assert.equal([...back].filter(vertex => on.raised.has(vertex)).length, 0, 'no vertex belongs to both');
});

test('the third brake light is dark until the driver brakes, also at night', () => {
  const car = buildRemoteBody(parts, DEFAULT_BUILD), { position, color } = car.lamps.geometry.attributes;
  // In the middle of the car. The tail lamps are at its sides.
  const high = Array.from({ length: position.count }, (_, v) => v).filter(v => Math.abs(position.getX(v)) < 0.15 && position.getZ(v) < 0);
  const red = () => Math.max(...high.map(v => color.getX(v)));
  assert.ok(high.length > 0);
  const dark = red();
  car.setLamps(false, false, true, 'low');
  assert.equal(red(), dark, 'the tail lamps do not switch it on');
  car.setLamps(true, false, true, 'low');
  assert.ok(red() > dark + 1);
  car.setLamps(false, false, true, 'low');
  assert.equal(red(), dark);
  car.dispose();
});

test('a see-through car swaps materials without changing them', () => {
  const car = buildRemoteBody(parts, DEFAULT_BUILD), solid = car.group.children.map(({ material }) => material);
  const versions = solid.map(({ version }) => version);
  car.setGhost(true);
  for (const { material } of car.group.children) assert.ok(material.transparent && material.forceSinglePass);
  car.setGhost(false);
  assert.deepEqual(car.group.children.map(({ material }) => material), solid);
  assert.deepEqual(solid.map(({ version }) => version), versions);
});

test('wheels stand on the ground, steer to the left and roll forwards', () => {
  const out = new Matrix4(), hub = index => new Vector3().setFromMatrixPosition(wheelMatrix(CARS.s15, index, 0, 0, out));
  for (let i = 0; i < 4; i++) {
    assert.ok(hub(i).distanceTo(new Vector3(S15_WHEELS[i][0], hub(i).y, S15_WHEELS[i][2])) < 1e-6);
    assert.ok(Math.abs(hub(i).y - S15.radius + S15.cgHeight) < 0.02, `${hub(i).y}`);
  }
  const nose = new Vector3(0, 0, 1).transformDirection(wheelMatrix(CARS.s15, 1, 0.5, 0, out));
  assert.ok(nose.x > 0.4, '+x is the left of the driver');
  const top = new Vector3(0, 1, 0).transformDirection(wheelMatrix(CARS.s15, 1, 0, 0.3, out));
  assert.ok(top.z > 0.2, 'the top of the wheel moves forwards');
});

test('the headlamps follow the switch, and with the lights off the tail lamps are dark too', () => {
  const car = buildRemoteBody(parts, DEFAULT_BUILD), colors = car.lamps.geometry.attributes.color, low = colors.array.slice(), { version } = colors;
  const sum = array => array.reduce((all, value) => all + value, 0), near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-6);
  car.setLamps(false, false, false, 'low');
  assert.equal(colors.version, version);
  car.setLamps(false, false, false, 'high');
  const raised = colors.array.filter((value, i) => value > low[i]).length;
  assert.ok(raised > 0 && raised < colors.array.length);
  car.setLamps(false, false, true, 'off');
  assert.ok(sum(colors.array) < sum(low) / 2);
  const dark = colors.array.slice();
  car.setLamps(false, false, false, 'off');
  assert.ok(near(colors.array, dark), 'night changes nothing');
  car.setLamps(false, false, false, 'low');
  assert.ok(near(colors.array, low));
});
