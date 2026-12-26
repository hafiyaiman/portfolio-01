import test from 'node:test';
import assert from 'node:assert/strict';
import { turboMix } from './turboMix.ts';

const pull = { boost: 1, load: 1, rpm: 3000, cut: 1 };

test('the tuned car keeps its turbo sound', () => {
  const { whistle, intake, intakeTone } = turboMix(pull, false);
  assert.ok(Math.abs(whistle - 0.12) < 1e-9 && Math.abs(intake - 0.29) < 1e-9);
  assert.equal(intakeTone, 400 + 3000 * 0.22 + 1400);
});

test('a stock turbo makes no sound of its own', () => {
  for (const rpm of [1500, 3000, 6000]) for (const load of [0, 0.3, 1]) {
    const { whistle, intake } = turboMix({ ...pull, rpm, load }, true);
    assert.deepEqual([whistle, intake], [0, 0]);
  }
});

test('no boost, no whistle', () => assert.equal(turboMix({ ...pull, boost: 0 }, false).whistle, 0));
