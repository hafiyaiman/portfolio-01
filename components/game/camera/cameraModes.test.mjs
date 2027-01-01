import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA_MODES, cameraOf, isDriftMode, isOnboard, readMode, stepMode } from './cameraModes.ts';

test('the cameras step both ways and come round', () => {
  const ids = CAMERA_MODES.map(({ id }) => id);
  assert.deepEqual(ids, ['follow', 'close', 'bonnet', 'bumper', 'cockpit', 'chase', 'sideways', 'low', 'orbit', 'replay', 'free']);
  ids.forEach((id, i) => { assert.equal(stepMode(id, 1, 's15'), ids[(i + 1) % 11]); assert.equal(stepMode(ids[(i + 1) % 11], -1, 's15'), id); });
  assert.deepEqual(ids.filter(isOnboard), ['bonnet', 'bumper', 'cockpit']);
  assert.deepEqual(ids.filter(isDriftMode), ['chase', 'sideways', 'low', 'orbit', 'replay']);
});

test('a car without a cockpit leaves it out, and shows the bonnet where it was chosen in another', () => {
  assert.equal(stepMode('bumper', 1, 'myvi'), 'chase');
  assert.equal(stepMode('chase', -1, 'myvi'), 'bumper');
  assert.equal(cameraOf('cockpit', 'myvi').name, 'Bonnet');
  assert.equal(cameraOf('cockpit', 's15').name, 'Cockpit');
  assert.equal(stepMode('cockpit', 1, 'myvi'), 'bumper');
});

test('free and unknown cameras are not restored', () => {
  assert.equal(readMode('low'), 'low');
  assert.equal(readMode('cockpit'), 'cockpit');
  for (const saved of ['free', 'roof', null, 5, undefined]) assert.equal(readMode(saved), 'follow');
});
