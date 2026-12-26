import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Box3, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CARS } from '../components/game/garage/cars.ts';
import { DEFAULT_BUILD } from '../components/game/garage/catalog.ts';
import { mergeCar } from '../components/game/models/mergeCar.ts';
import { buildRemoteBody, createRemoteParts, wheelMatrix } from '../components/game/multiplayer/remoteModel.ts';

const car = CARS.s70, build = { ...DEFAULT_BUILD, car: 's70' };
const LIMITS = { full: [240_000, 4], medium: [105_000, 3], low: [20_000, 2] };
const load = async level => {
  const bytes = await fs.readFile(new URL(`../public${car.files[level][0].split('?')[0]}`, import.meta.url));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return { scene, body: scene.getObjectByName('Body'), wheel: scene.getObjectByName('Wheel') };
};

for (const [level, [most, wheelMeshes]] of Object.entries(LIMITS)) test(`${level}: size, lamps, paint and triangle limit`, async () => {
  const { scene, body, wheel } = await load(level), shell = mergeCar(body, new Set()), round = mergeCar(wheel, new Set());
  assert.ok(shell.triangles + 4 * round.triangles <= most, `${shell.triangles} + 4 x ${round.triangles}`);
  assert.equal(round.group.children.length, wheelMeshes);
  assert.ok(shell.group.children.length <= 12);
  scene.traverse(node => assert.ok(!node.material?.map, 'the original textures stay out'));
  assert.deepEqual(new Set(shell.group.children.map(mesh => mesh.userData.role).filter(Boolean)), new Set(['head', 'tail', 'reverse']));
  assert.ok(shell.group.children.some(mesh => mesh.material.name === car.paint));
  // Published: 4602 x 1809 x 1466 mm. The body kit is a little longer; the mirrors, above 0.95 m, are wider.
  const paint = new Box3(), spots = shell.group.children.find(mesh => mesh.material.name === car.paint).geometry.attributes.position, spot = new Vector3();
  for (let v = 0; v < spots.count; v++) if (spot.fromBufferAttribute(spots, v).y < 0.95) paint.expandByPoint(spot);
  const size = paint.getSize(new Vector3());
  assert.ok(Math.abs(size.x - 1.809) < 0.06 && Math.abs(size.z - 4.602) < 0.12, size.toArray().join(' '));
  const tire = new Box3().setFromObject(round.group).getSize(new Vector3());
  assert.ok(Math.abs(tire.y / 2 - car.spec.radius) < 0.006, `${tire.y / 2}`);
  assert.ok(Math.abs((paint.min.z + paint.max.z) / 2 - car.middle) < 0.06, `${(paint.min.z + paint.max.z) / 2}`);
});

test('a friend in the S70 is four meshes, standing on its own wheels', async () => {
  const { scene } = await load('low'), parts = createRemoteParts(scene, car), friend = buildRemoteBody(parts, { ...build, paint: '#af2029' });
  assert.equal(friend.group.children.length, 4);
  assert.equal(friend.paint.color.getHexString(), 'af2029');
  const hub = new Vector3().setFromMatrixPosition(wheelMatrix(car, 0, 0, 0, new Matrix4()));
  assert.ok(Math.abs(hub.y - car.spec.radius + car.spec.cgHeight) < 1e-9);
  assert.ok(hub.z > 0 && hub.x < 0);
});
