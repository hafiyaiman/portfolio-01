import test from 'node:test';
import assert from 'node:assert/strict';
import { clearDrivingInput, drivingInput, steering } from './useDrivingInput.ts';

const hold = (left, right, steerAxis = 0) => { Object.assign(drivingInput, { left, right, steerAxis }); return steering(); };
test.beforeEach(() => { clearDrivingInput(); steering(); });

test('one side steers that way, none goes straight', () => {
  assert.deepEqual([hold(true, false), hold(false, false), hold(false, true)], [1, 0, -1]);
});

test('the side pressed last wins while the other is still down', () => {
  assert.deepEqual([hold(true, false), hold(true, true), hold(true, true), hold(false, true)], [1, -1, -1, -1]);
  assert.deepEqual([hold(true, true), hold(true, false)], [1, 1]);
});

test('letting go of the newer side goes back to the one still held', () => {
  assert.deepEqual([hold(false, true), hold(true, true), hold(false, true)], [-1, 1, -1]);
});

test('a stick that drifts does not take over from a key or a pad', () => {
  assert.equal(hold(true, false, -0.13), 1);
  assert.equal(hold(false, true, 0.13), -1);
  assert.equal(hold(false, false, -0.5), -0.5);
  assert.equal(hold(false, false, 0.01), 0);
});
