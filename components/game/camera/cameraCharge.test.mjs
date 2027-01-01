import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA_MODES } from './cameraModes.ts';
import { driftInCharge, onboardInCharge } from './cameraCharge.ts';

const clear = { hunting: false, falling: false, spins: false, noRoom: false };

test('the drift styles hold the camera, the others never', () => {
  assert.deepEqual(CAMERA_MODES.filter(({ id }) => driftInCharge({ mode: id, ...clear })).map(({ id }) => id), ['chase', 'sideways', 'low', 'orbit', 'replay']);
  assert.deepEqual(CAMERA_MODES.filter(({ id }) => onboardInCharge({ mode: id, ...clear })).map(({ id }) => id), ['bonnet', 'bumper', 'cockpit']);
});

test('a hunt, a fall, a spin by a pack and a tight place give it to the follow camera', () => {
  for (const reason of Object.keys(clear)) assert.equal(driftInCharge({ mode: 'chase', ...clear, [reason]: true }), false, reason);
  for (const reason of ['hunting', 'falling', 'spins']) assert.equal(onboardInCharge({ mode: 'bonnet', ...clear, [reason]: true }), false, reason);
});
