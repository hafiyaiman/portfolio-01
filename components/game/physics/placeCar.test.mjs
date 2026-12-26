import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { drivingFrame } from '../environment/route.ts';
import { carBody, movedCar } from './carBody.ts';
import { placeCar } from './placeCar.ts';

const calls = {};
const rb = { setTranslation: v => { calls.at = v; }, setRotation: q => { calls.turn = q; }, setLinvel: v => { calls.speed = v; }, setAngvel: v => { calls.spin = v; } };
test.beforeEach(() => { carBody.current = rb; movedCar.place = null; });

test('a jump puts the car on the road, facing along it', () => {
  for (const direction of [1, -1]) {
    placeCar(5000, 0, direction, true);
    const { point, tangent } = drivingFrame(5000, direction);
    assert.ok(Math.hypot(calls.at.x - point.x, calls.at.z - point.z) < 1e-6);
    assert.ok(calls.at.y > point.y + 0.4 && calls.at.y < point.y + 1);
    assert.ok(new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(calls.turn)).dot(tangent) > 0.9);
    assert.deepEqual(movedCar.place, { distance: 5000, direction, jump: true });
  }
});

test('a glide step is not a jump', () => {
  placeCar(5000, 20);
  assert.equal(movedCar.place.jump, false);
  assert.ok(Math.abs(Math.hypot(calls.speed.x, calls.speed.y, calls.speed.z) - 20) < 0.01);
});

test('before the start the car stands at the start', () => {
  placeCar(-50, 10, 1, true);
  assert.equal(movedCar.place.distance, 0);
  assert.equal(Math.hypot(calls.speed.x, calls.speed.z), 0);
});

test('impossible places are refused', () => {
  assert.throws(() => placeCar(NaN, 0));
  carBody.current = null;
  assert.throws(() => placeCar(10, 0));
});
