import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Box3, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DEFAULT_BUILD } from '../components/game/garage/catalog.ts';
import { HUNTER } from '../components/game/hunt/hunterBody.ts';
import { mergeCar } from '../components/game/models/mergeCar.ts';
import { buildRemoteBody, createRemoteParts, wheelMatrix } from '../components/game/multiplayer/remoteModel.ts';

// GLTFLoader opens pictures only with these.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

const bytes = await fs.readFile(new URL(`../public${HUNTER.files.low[0].split('?')[0]}`, import.meta.url));
const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
const body = scene.getObjectByName('Body'), wheel = scene.getObjectByName('Wheel');
const shell = mergeCar(body, new Set()), round = mergeCar(wheel, new Set());
const pointsOf = ({ geometry: { attributes: { position } } }) => Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
const lamps = role => shell.group.children.filter(mesh => mesh.userData.role === role).flatMap(pointsOf);

test('small enough for a phone, and nothing of the cabin', () => {
  assert.ok(shell.triangles + 4 * round.triangles <= 34_000, `${shell.triangles} + 4 x ${round.triangles}`);
  assert.ok(bytes.length < 1.5e6, `${bytes.length} bytes`);
  assert.ok(round.group.children.length <= 3);
  scene.traverse(({ name }) => assert.ok(!name.includes('cockpit'), name));
});

test('lamps are where they belong', () => {
  assert.deepEqual(new Set(shell.group.children.map(mesh => mesh.userData.role).filter(Boolean)), new Set(['head', 'tail']));
  assert.ok(lamps('head').every(({ y, z }) => z > 0 && y < 0.72));
  assert.ok(lamps('tail').every(({ x, z }) => z < 0 && Math.abs(x) > 0.05));
  for (const role of ['head', 'tail']) for (const side of [-1, 1]) assert.ok(lamps(role).some(({ x }) => x * side > 0.4), `${role} ${side}`);
  assert.ok(shell.group.children.some(mesh => mesh.material.transparent && !mesh.userData.role));
});

test('paint and wheel keep their pictures', () => {
  assert.ok(shell.group.children.find(mesh => mesh.material.name === HUNTER.paint)?.material.map);
  assert.ok(round.group.children.some(mesh => mesh.material.map && mesh.geometry.attributes.uv));
});

test('the windows are smooth and solid, not flat paint', () => {
  const windows = shell.group.children.find(mesh => mesh.material.name === 'Beetle dark glass');
  assert.ok(windows.material.transparent, 'the smooth material of a friend\'s car is for transparent ones');
  assert.equal(windows.material.opacity, 1);
});

test('it has the size of a real one, and its wheels fit', () => {
  const size = new Box3().setFromObject(shell.group).getSize(new Vector3());
  assert.ok(size.x > 1.45 && size.x < 1.65 && size.z > 4 && size.z < 4.2, size.toArray().join(' '));
  const tire = new Box3().setFromObject(round.group), { y, z } = tire.getSize(new Vector3());
  assert.ok(Math.abs(y / 2 - HUNTER.spec.radius) < 0.006 && Math.abs(z / 2 - HUNTER.spec.radius) < 0.006, `${y / 2} ${z / 2}`);
  // The hub cap stands out farther than the back of the wheel.
  assert.ok(tire.max.x > -tire.min.x, `${tire.min.x} ${tire.max.x}`);
});

test('in the hunt it is four meshes with its picture, and stands on the road', () => {
  const friend = buildRemoteBody(createRemoteParts(scene, HUNTER), { ...DEFAULT_BUILD, car: HUNTER.id, paint: '#ffffff' });
  assert.equal(friend.group.children.length, 4);
  for (const ghost of [false, true]) {
    friend.setGhost(ghost);
    const [paint] = friend.group.children;
    assert.ok(paint.material.map && paint.geometry.attributes.uv);
  }
  const road = -HUNTER.spec.cgHeight, box = new Box3().setFromObject(friend.group);
  for (let i = 0; i < 4; i++) {
    const place = wheelMatrix(HUNTER, i, 0, 0, new Matrix4());
    for (const mesh of round.group.children) for (const point of pointsOf(mesh)) box.expandByPoint(point.applyMatrix4(place));
  }
  assert.ok(Math.abs(box.min.y - road) < 0.01, `${box.min.y - road}`);
});
