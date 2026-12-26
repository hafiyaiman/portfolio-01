import test from 'node:test';
import assert from 'node:assert/strict';
import { turboMix } from './turboMix.ts';

const pull = { boost: 1, load: 1, rpm: 3000, cut: 1 };

test('the tuned car keeps its turbo sound', () => {
  const { whistle, intake, intakeTone } = turboMix(pull, false);
  assert.ok(Math.abs(whistle - 0.12) < 1e-9 && Math.abs(intake - 0.29) < 1e-9);
  assert.equal(intakeTone, 400 + 3000 * 0.22 + 1400);
});

test('a stock turbo stays far below the tuned one at every speed of the engine', () => {
  for (const rpm of [1500, 3000, 6000]) for (const load of [0.3, 1]) {
    const tuned = turboMix({ ...pull, rpm, load }, false), stock = turboMix({ ...pull, rpm, load }, true);
    assert.ok(stock.whistle <= tuned.whistle * 0.1 + 1e-9);
    assert.ok(stock.intake <= tuned.intake * 0.25);
    assert.ok(stock.intakeTone < tuned.intakeTone);
  }
});

test('no boost, no whistle', () => assert.equal(turboMix({ ...pull, boost: 0 }, true).whistle, 0));
