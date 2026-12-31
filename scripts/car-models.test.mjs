import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Box3, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CARS } from '../components/game/garage/cars.ts';
import { DEFAULT_BUILD, LIVERIES, selectedParts } from '../components/game/garage/catalog.ts';
import { mergeCar } from '../components/game/models/mergeCar.ts';
import { buildRemoteBody, createRemoteParts, wheelMatrix } from '../components/game/multiplayer/remoteModel.ts';

// GLTFLoader opens pictures only with these.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

/** Published sizes in metres. A body kit is a little longer; the mirrors, above 0.95 m, are wider. */
const SIZES = { s70: [1.809, 4.602], saga: [1.689, 4.331], x50: [1.8, 4.33], axia: [1.62, 3.645], myvi: [1.735, 3.895], civic: [1.877, 4.557] };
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
  if (car.police) for (const livery of LIVERIES) {
    const { triangles } = mergeCar(body, selectedParts({ ...build, livery, plate: 'WXY 1234' }));
    assert.ok(triangles + 4 * round.triangles <= most, `${livery}: ${triangles} + 4 x ${round.triangles}`);
  }
  assert.ok(round.group.children.length <= wheelMeshes);
  assert.ok(shell.group.children.length <= 12);
  if (!car.police) scene.traverse(node => assert.ok(!node.material?.map, 'the original textures stay out'));
  assert.deepEqual(new Set(shell.group.children.map(mesh => mesh.userData.role).filter(Boolean)), new Set(['head', 'tail', 'reverse', ...(car.police ? ['beaconLeft', 'beaconRight'] : [])]));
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
  assert.equal(friend.group.children.length, id === 'civic' ? 3 : 4);
  assert.equal(friend.paint.color.getHexString(), 'af2029');
  if (car.police) {
    assert.ok(friend.paint.map, 'the lamps, the badges and the places of the livery and the plate');
    const size = options => buildRemoteBody(parts, { ...build, ...options }).group.children.reduce((sum, { geometry }) => sum + geometry.index.count / 3, 0);
    assert.ok(size({ livery: 'normal' }) < size({ livery: 'polis' }), 'only the police car has the roof lights');
    assert.ok(size({ livery: 'spoon' }) > size({ livery: 'normal' }), 'letters on the windows');
    assert.ok(size({ plate: 'WXY 1234' }) > size({ plate: '' }));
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
