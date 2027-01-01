import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { closeUp, ghosted, nearest, shownAt } from './remoteView.ts';

test('cars vanish before the road under them does', () => {
  assert.equal(shownAt(false, 200, 250), true);
  assert.equal(shownAt(false, 220, 250), false);
  assert.equal(shownAt(true, 220, 250), true, 'without flickering at the edge');
  assert.equal(shownAt(true, 226, 250), false);
  assert.equal(shownAt(false, 430, 1800), false, 'too small to see');
});

const FAR = new Vector3(0, 4, -100), here = new Vector3(100, 5, 20), ahead = new Quaternion();
const at = (x, z, y = 0) => new Vector3(100 + x, 5 + y, 20 + z);

test('a car becomes see-through only where it overlaps mine', () => {
  assert.equal(ghosted(false, at(0, 1), here, ahead, FAR), true);
  assert.equal(ghosted(false, at(2, 0), here, ahead, FAR), false, 'door to door');
  assert.equal(ghosted(false, at(0, 5), here, ahead, FAR), false, 'bumper to bumper');
  assert.equal(ghosted(false, at(0, 0, 8), here, ahead, FAR), false, 'on the leg above');
  assert.equal(ghosted(true, at(1.8, 0), here, ahead, FAR), true);
  assert.equal(ghosted(true, at(2.1, 0), here, ahead, FAR), false);
  const across = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  assert.equal(ghosted(false, at(3, 0), here, across, FAR), true, 'along my car when I am sideways');
});

test('a car that bumps into mine is not see-through, except in the camera', () => {
  assert.equal(ghosted(false, at(0, 1), here, ahead, FAR, true), false);
  assert.equal(ghosted(true, at(0, 1), here, ahead, FAR, true), false);
  assert.equal(ghosted(false, at(0, -9), here, ahead, at(0, -10, 2), true), true);
});

test('a car in the camera is see-through', () => {
  assert.equal(ghosted(false, at(0, -9), here, ahead, at(0, -10, 2)), true);
  assert.equal(ghosted(false, at(0, -14), here, ahead, at(0, -10, 2)), false);
});

test('the nearest four', () => {
  assert.deepEqual([...nearest([[1, 50], [2, 10], [3, 40], [4, 30], [5, 20]], 4)].sort(), [2, 3, 4, 5]);
  assert.equal(nearest([[1, 5]], 4).size, 1);
});

test('the three nearest within reach get more detail, and do not take turns', () => {
  const none = new Set();
  assert.deepEqual([...closeUp(none, [[1, 50], [2, 10], [3, 40], [4, 30], [5, 20]])].sort(), [2, 4, 5]);
  assert.equal(closeUp(none, [[1, 46]]).size, 0);
  assert.equal(closeUp(new Set([1]), [[1, 46]]).size, 1, 'it keeps it for some metres');
  assert.equal(closeUp(new Set([1]), [[1, 60]]).size, 0);
  assert.deepEqual([...closeUp(new Set([1, 2, 3]), [[1, 20], [2, 20], [3, 21], [4, 20]])].sort(), [1, 2, 3]);
});
