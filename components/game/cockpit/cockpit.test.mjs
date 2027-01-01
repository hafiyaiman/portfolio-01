import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DoubleSide, Raycaster, Vector3 } from 'three';
import { loadGeometryGLB } from '../../../scripts/load-gltf-geometry.mjs';
import { onboardLens, onboardSpot, onboardTilt } from '../camera/onboardShots.ts';
import { CARS } from '../garage/cars.ts';
import { COCKPITS } from './cockpits.ts';
import { paneOf } from './mirrorView.ts';

const PUBLIC = new URL('../../../public/', import.meta.url);

for (const [id, { file, eye }] of Object.entries(COCKPITS)) test(`${id}: the driver sees the road and every dial`, async () => {
  const bytes = await fs.readFile(new URL(file.split('?')[0].slice(1), PUBLIC));
  assert.ok(bytes.length < 2_200_000, `${bytes.length} bytes to fetch while driving`);
  assert.match(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)), /"author":/, 'the credit stays in the file');
  const { scene } = await loadGeometryGLB(bytes), scale = new Vector3(...CARS[id].bodyScale);
  scene.scale.copy(scale);
  scene.updateMatrixWorld(true);
  const solid = [];
  scene.traverse(node => {
    if (!node.isMesh) return;
    node.material.side = DoubleSide;
    if (!/glass/.test(node.name)) solid.push(node);
    if (!/glass/.test(node.name)) assert.ok(node.geometry.attributes.uv && node.geometry.attributes.color, `${node.name} can carry a texture and has its shading`);
  });
  const at = new Vector3(...eye), hits = to => new Raycaster(at, to.clone().sub(at).normalize()).intersectObjects(solid, true)[0]?.distance ?? Infinity;
  assert.deepEqual(onboardSpot('cockpit', id), [...eye]);
  // The road from a few metres before the nose to the horizon, half a lane to each side.
  for (const x of [-1.5, 0, 1.5]) for (const z of [14, 25, 60]) assert.equal(hits(new Vector3(eye[0] + x, 0, z)), Infinity, `road ${x} ${z}`);
  // The picture begins 0.1 m from the eye.
  const half = onboardLens('cockpit', 0, true) * Math.PI / 360;
  for (const x of [-1, -0.5, 0, 0.5, 1]) for (const y of [-1, -0.5, 0, 0.5, 1]) {
    const up = y * half - onboardTilt('cockpit', id), side = x * Math.atan(Math.tan(half) * 2.2);
    assert.ok(hits(at.clone().add(new Vector3(Math.tan(side), Math.tan(up), 1))) > 0.14, `too near at ${x} ${y}`);
  }
  for (const name of ['DialSpeed', 'DialRevs', ...id === 's15' ? ['DialFuel', 'DialBoost'] : []]) {
    const dial = scene.getObjectByName(name), middle = dial.getWorldPosition(new Vector3()), facing = new Vector3(0, 0, 1).transformDirection(dial.matrixWorld);
    assert.ok(facing.dot(at.clone().sub(middle).normalize()) > 0.8, `${name} faces the driver`);
    assert.ok(hits(middle) > middle.distanceTo(at) - 0.004, `${name} is hidden`);
    assert.ok(dial.userData.radius > 0.02 && dial.userData.radius < 0.06);
  }
  assert.ok(scene.getObjectByName('DialFuel') || scene.getObjectByName('Lamps'), 'a place for the lamps');
  assert.ok(scene.getObjectByName('Screen') && scene.getObjectByName('SteeringWheel'));
});

test('s15: the glass of each mirror is one pane, without its housing', async () => {
  const { scene } = await loadGeometryGLB(await fs.readFile(new URL('models/cockpit/s15.glb', PUBLIC))), boxes = {};
  scene.traverse(node => {
    if (!node.isMesh || !/mirror/.test(node.name)) return;
    const { index, attributes: { position } } = node.geometry, at = new Vector3();
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map(k => at.fromBufferAttribute(position, index.getX(i + k)).applyMatrix4(node.matrixWorld).clone());
      const box = boxes[paneOf((corners[0].x + corners[1].x + corners[2].x) / 3)] ??= { count: 0, min: corners[0].clone(), max: corners[0].clone() };
      box.count++;
      for (const corner of corners) { box.min.min(corner); box.max.max(corner); }
    }
  });
  const size = name => boxes[name].max.clone().sub(boxes[name].min);
  assert.deepEqual(Object.keys(boxes).sort(), ['left', 'middle', 'right']);
  assert.ok(size('middle').x > 0.22 && size('middle').x < 0.24 && size('middle').y < 0.065);
  for (const side of ['left', 'right']) assert.ok(size(side).x > 0.12 && size(side).x < 0.145 && size(side).y > 0.09 && size(side).y < 0.105, `${side} ${boxes[side].count} ${size(side).toArray()}`);
});

test('the dials of a car reach past its red line', () => {
  for (const [id, { revs }] of Object.entries(COCKPITS)) assert.ok(revs > CARS[id].engine.redline && revs < CARS[id].engine.redline + 2500, id);
});

test('nothing of the plain cabin that the Civic shows from outside stays in front of its dials', async () => {
  for (const level of ['full', 'medium']) {
    const { scene } = await loadGeometryGLB(await fs.readFile(new URL(`models/civic-${level}.glb`, PUBLIC))), carbon = scene.getObjectByName('Body_carbon');
    scene.updateMatrixWorld(true);
    const { attributes: { position }, index } = carbon.geometry, corner = position.clone().applyMatrix4(carbon.matrixWorld);
    let inside = 0;
    // The black trim is hidden from the seat, the carbon is not: it is also on the bumpers and sills.
    for (const v of index.array) if (Math.abs(corner.getX(v)) < 0.6 && corner.getY(v) > 0.8 && corner.getZ(v) > -0.8 && corner.getZ(v) < 0.5) inside++;
    assert.equal(inside, 0, level);
  }
});
