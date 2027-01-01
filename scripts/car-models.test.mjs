import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Box3, DoubleSide, Group, Matrix4, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CARS } from '../components/game/garage/cars.ts';
import { CAR_LIVERIES, CATALOG, DEFAULT_BUILD, liveryOf, selectedParts } from '../components/game/garage/catalog.ts';
import { mergeCar } from '../components/game/models/mergeCar.ts';
import { numberPlates } from '../components/game/models/numberPlate.ts';
import { buildRemoteBody, createRemoteParts, wheelMatrix } from '../components/game/multiplayer/remoteModel.ts';

// GLTFLoader opens pictures only with these.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

/** Published sizes in metres. A body kit is a little longer; the mirrors, above 0.95 m, are wider. */
const SIZES = { s70: [1.809, 4.602], saga: [1.689, 4.331], x50: [1.8, 4.33], axia: [1.62, 3.645], myvi: [1.735, 3.895], civic: [1.877, 4.557], satria: [1.8, 3.9] };
const LIMITS = { full: [240_000, 4], medium: [105_000, 3], low: [34_000, 2] };
const load = async (car, level) => {
  const bytes = await fs.readFile(new URL(`../public${car.files[level][0].split('?')[0]}`, import.meta.url));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return { scene, body: scene.getObjectByName('Body'), wheel: scene.getObjectByName('Wheel') };
};

for (const [id, [width, length]] of Object.entries(SIZES)) {
const car = CARS[id], build = { ...DEFAULT_BUILD, car: id };
for (const [level, [most, wheelMeshes]] of Object.entries(LIMITS)) test(`${id} ${level}: size, lamps, paint and triangle limit`, async () => {
  const { scene, body, wheel } = await load(car, level), shell = mergeCar(body, selectedParts({ ...build, plate: 'WXY 1234' })), round = mergeCar(wheel, new Set());
  assert.ok(shell.triangles + 4 * round.triangles <= most, `${shell.triangles} + 4 x ${round.triangles}`);
  const liveries = CAR_LIVERIES[id] ?? [];
  for (const livery of liveries) {
    const { triangles } = mergeCar(body, selectedParts({ ...build, livery, plate: 'WXY 1234' }));
    assert.ok(triangles + 4 * round.triangles <= most, `${livery}: ${triangles} + 4 x ${round.triangles}`);
  }
  assert.ok(round.group.children.length <= wheelMeshes);
  // The Civic has two roof lights more.
  assert.ok(shell.group.children.length <= (car.police ? 13 : 12));
  if (!liveries.length) scene.traverse(node => assert.ok(!node.material?.map, 'the original textures stay out'));
  assert.deepEqual(new Set(shell.group.children.map(mesh => mesh.userData.role).filter(Boolean)), new Set(['head', 'tail', 'brake', 'reverse', ...(car.police ? ['beaconLeft', 'beaconRight'] : [])]));
  const high = new Box3().setFromObject(shell.group.children.find(mesh => mesh.userData.role === 'brake')), middle = high.getCenter(new Vector3());
  assert.ok(Math.abs(middle.x) < 0.03 && middle.y > 0.9 && middle.z < -1, `the third brake light is high in the middle: ${middle.toArray()}`);
  const behind = new Raycaster(new Vector3(0, middle.y, -5), new Vector3(0, 0, 1)), solid = shell.group.children.filter(mesh => !mesh.material.transparent);
  for (const mesh of solid) mesh.material.side = DoubleSide;
  assert.equal(behind.intersectObjects(solid)[0]?.object.userData.role, 'brake', 'nothing covers it');
  assert.ok(shell.group.children.some(mesh => mesh.material.name === car.paint));
  const paint = new Box3(), spots = shell.group.children.find(mesh => mesh.material.name === car.paint).geometry.attributes.position, spot = new Vector3();
  for (let v = 0; v < spots.count; v++) if (spot.fromBufferAttribute(spots, v).y < 0.95) paint.expandByPoint(spot);
  const size = paint.getSize(new Vector3());
  assert.ok(Math.abs(size.x - width) < 0.06 && Math.abs(size.z - length) < 0.12, size.toArray().join(' '));
  const tire = new Box3().setFromObject(round.group).getSize(new Vector3());
  assert.ok(Math.abs(tire.y / 2 - car.spec.radius) < 0.006, `${tire.y / 2}`);
  assert.ok(Math.abs((paint.min.z + paint.max.z) / 2 - car.middle) < 0.06, `${(paint.min.z + paint.max.z) / 2}`);
});

test(`${id}: a friend in it is at most four meshes, standing on its own wheels`, async () => {
  const { scene } = await load(car, 'low'), parts = createRemoteParts(scene, car), friend = buildRemoteBody(parts, { ...build, paint: '#af2029' });
  assert.equal(friend.group.children.length, CAR_LIVERIES[id] ? 3 : 4);
  assert.equal(friend.paint.color.getHexString(), 'af2029');
  const size = options => buildRemoteBody(parts, { ...build, ...options }).group.children.reduce((sum, { geometry }) => sum + geometry.index.count / 3, 0);
  assert.ok(size({ plate: 'WXY 1234' }) > size({ plate: '' }));
  assert.equal(buildRemoteBody(parts, { ...build, plate: 'WXY 1234' }).group.children.length, friend.group.children.length, 'plates are no extra draw call');
  if (CAR_LIVERIES[id]) assert.ok(friend.paint.map, 'the place of the livery');
  if (id === 'satria') assert.ok(size({ livery: 'rally' }) > size({ livery: 'normal' }), 'letters on the windows');
  if (car.police) {
    assert.ok(size({ livery: 'normal' }) < size({ livery: 'polis' }), 'only the police car has the roof lights');
    assert.ok(size({ livery: 'spoon' }) > size({ livery: 'normal' }), 'letters on the windows');
    const colors = friend.lamps.geometry.attributes.color, dark = colors.array.slice();
    friend.setBeacons(1, 0);
    const left = colors.array.filter((value, i) => value > dark[i]).length;
    assert.ok(left > 0);
    friend.setBeacons(0, 0);
    assert.deepEqual(colors.array, dark);
  }
  const hub = new Vector3().setFromMatrixPosition(wheelMatrix(car, 0, 0, 0, new Matrix4()));
  assert.ok(Math.abs(hub.y - car.spec.radius + car.spec.cgHeight) < 1e-9);
  assert.ok(hub.z > 0 && hub.x < 0);
});
}

/** How far the middle and the ends of the visible side of a plate stand out from the car behind it. */
function clearances(car, body, build, level) {
  const root = new Group(), place = new Group();
  root.add(place);
  place.scale.set(...car.bodyScale);
  place.add(body.clone(true));
  const { group } = mergeCar(root, selectedParts(build));
  for (const mesh of group.children) mesh.material = new MeshBasicMaterial({ side: DoubleSide });
  const { width, front, rear } = car.plates;
  return [[front[build.parts.front] ?? front[0], 1], [rear, -1]].flatMap(([{ y, z, lean }, way]) => [-0.45, 0, 0.45].map(share => {
    const [hit] = new Raycaster(new Vector3(share * width, y, way * 5), new Vector3(0, 0, -way)).intersectObjects(group.children);
    assert.ok(hit, `${car.id} ${level}: nothing is behind the plate`);
    return way * (z - hit.point.z) + 0.005 / Math.cos(lean);
  }));
}

for (const car of Object.values(CARS).filter(({ plates }) => plates)) for (const level of car.id === 's15' ? ['medium'] : Object.keys(LIMITS)) test(`${car.id} ${level}: its number plates lie on the car and face out`, async () => {
  const { body } = await load(car, level);
  for (let front = 0; front < (car.id === 's15' ? CATALOG.front.options.length : 1); front++) for (let rear = 0; rear < (car.id === 's15' ? CATALOG.rear.options.length : 1); rear++) {
    const build = { ...DEFAULT_BUILD, car: car.id, plate: 'WXY 1234', parts: { ...DEFAULT_BUILD.parts, front, rear } };
    const out = clearances(car, body, build, level);
    assert.ok(out.every(gap => gap > 0 && gap < 0.2), `bumpers ${front} and ${rear}: ${out.map(gap => gap.toFixed(3)).join(' ')}`);
    const { geometry } = numberPlates(car, build, new MeshBasicMaterial()), { normal, plateUv } = geometry.attributes;
    const ways = new Set();
    for (let v = 0; v < plateUv.count; v++) {
      assert.ok(plateUv.getX(v) >= 1);
      if (plateUv.getX(v) === 2) ways.add(Math.sign(normal.getZ(v)));
    }
    assert.deepEqual(ways, new Set([1, -1]));
  }
});

test('a car whose livery does not fit wears its own', () => {
  const worn = (car, livery) => liveryOf({ car, livery });
  assert.deepEqual([worn('civic', 'spoon'), worn('civic', 'rally'), worn('satria', 'polis'), worn('satria', 'normal'), worn('myvi', 'polis')], ['spoon', 'polis', 'rally', 'normal', 'normal']);
});

test('no text is no plate', () => {
  for (const car of Object.values(CARS)) assert.equal(numberPlates(car, { ...DEFAULT_BUILD, car: car.id, plate: '' }, new MeshBasicMaterial()), null);
});

test('satria: only the two round lamps on each side light up as tail lights', async () => {
  for (const level of Object.keys(LIMITS)) {
    const { body } = await load(CARS.satria, level), { group } = mergeCar(body, selectedParts({ ...DEFAULT_BUILD, car: 'satria' }));
    const { geometry } = group.children.find(mesh => mesh.userData.role === 'tail'), spots = geometry.attributes.position, spot = new Vector3();
    for (const side of [-1, 1]) {
      const across = [], up = [];
      for (let v = 0; v < spots.count; v++) if (spot.fromBufferAttribute(spots, v).x * side > 0) { across.push(spot.x * side); up.push(spot.y); }
      across.sort((a, b) => a - b);
      // The widest gap between points divides the two lamps.
      const gaps = across.slice(1).map((x, i) => x - across[i]), wide = Math.max(...gaps), split = gaps.indexOf(wide) + 1;
      const inner = across[split - 1] - across[0], outer = across.at(-1) - across[split], tall = Math.max(...up) - Math.min(...up);
      console.log(level, side, [wide, inner, outer, tall].map(x => x.toFixed(3)).join(' '));
      for (const size of [inner, outer]) assert.ok(size > 0.05 && size < 0.14, `${level}: ${size}`);
      assert.ok(tall < 0.16, `${level}: ${tall}`);
    }
  }
});
