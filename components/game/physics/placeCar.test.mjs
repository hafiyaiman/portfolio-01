import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { drivingFrame } from '../environment/route.ts';
import { carBody, movedCar } from './carBody.ts';
import { climbFrame, climbSurfaceAt } from '../environment/climb.ts';
import { gridPlace, placeCar } from './placeCar.ts';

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

test('eight cars stand on the way up, clear of each other and of the edges', () => {
  const placed = Array.from({ length: 8 }, (_, grid) => {
    const { distance, aside } = gridPlace(grid);
    placeCar(distance, 0, 1, true, aside);
    assert.equal(movedCar.place.distance, distance);
    const { point, right } = climbFrame(distance), lane = drivingFrame(distance, 1).point;
    const across = (calls.at.x - point.x) * right.x + (calls.at.z - point.z) * right.z, middle = (lane.x - point.x) * right.x + (lane.z - point.z) * right.z;
    // The wall is at 0, and the pavement ends 4.25 m beyond the middle of the way up.
    assert.ok(across > 1 + 0.9 && across < middle + 4.25 - 1 - 0.9, `${grid}: ${across}`);
    assert.ok(Math.abs(calls.at.y - carBody.cgHeight - 0.25 - climbSurfaceAt(distance, calls.at.x, calls.at.z)) < 0.05, `${grid}`);
    return calls.at;
  });
  placed.forEach((a, i) => placed.slice(i + 1).forEach(b => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 3)));
  assert.deepEqual([gridPlace(0).distance, gridPlace(7).distance], [84, 60]);
});

test('impossible places are refused', () => {
  assert.throws(() => placeCar(NaN, 0));
  carBody.current = null;
  assert.throws(() => placeCar(10, 0));
});
