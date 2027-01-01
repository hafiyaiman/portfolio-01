import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA_MODES, isDriftMode, readMode, stepMode } from './cameraModes.ts';

test('the cameras step both ways and come round', () => {
  const ids = CAMERA_MODES.map(({ id }) => id);
  assert.deepEqual(ids, ['follow', 'chase', 'sideways', 'low', 'orbit', 'replay', 'free']);
  ids.forEach((id, i) => { assert.equal(stepMode(id, 1), ids[(i + 1) % 7]); assert.equal(stepMode(ids[(i + 1) % 7], -1), id); });
  assert.deepEqual(ids.filter(isDriftMode), ['chase', 'sideways', 'low', 'orbit', 'replay']);
});

test('free and unknown cameras are not restored', () => {
  assert.equal(readMode('low'), 'low');
  for (const saved of ['free', 'cockpit', null, 5, undefined]) assert.equal(readMode(saved), 'follow');
});
