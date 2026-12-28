import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { mayLook, swingBack } from './lookAround.ts';

test('the camera turns only while the car stands', () => {
  assert.equal(mayLook(0, false), true);
  assert.equal(mayLook(5, false), false);
  assert.equal(mayLook(2, false), false, 'not while it still rolls to a stop');
  assert.equal(mayLook(2, true), true, 'a small push does not take the view away');
  assert.equal(mayLook(5, true), false);
  assert.equal(mayLook(-5, true), false, 'nor in reverse');
});

test('it swings round the car to its place behind it, never through it', () => {
  const behind = new Vector3(0, 3.4, -8.5);
  for (const from of [new Vector3(0.01, 2, 6), new Vector3(-9, 6, 1), new Vector3(3, 1, 4)]) {
    const at = from.clone();
    let nearest = Infinity, left = false, frames = 0;
    for (; frames < 600 && !(left = swingBack(at, behind, 1 / 60)); frames++) nearest = Math.min(nearest, Math.hypot(at.x, at.z));
    assert.ok(left && at.distanceTo(behind) < 0.5, `${at.toArray()}`);
    assert.ok(nearest > Math.min(Math.hypot(from.x, from.z), 8.5) - 0.1, `came within ${nearest} m`);
    assert.ok(frames < 180, `${frames} frames`);
  }
});
