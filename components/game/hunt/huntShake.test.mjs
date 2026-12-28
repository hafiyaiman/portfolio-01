import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HuntShake } from './huntShake.ts';

const STEP = 0.035, CALM = { beats: 7, beat: 0.8, knocks: 3, caught: false };
/** Asserts what is felt at each step after `now` has come, for two seconds. */
function feels(now, pulses, strength, shake = started()) {
  for (let i = 0; i * STEP < 2; i++) {
    const at = i * STEP, felt = shake.step(STEP, { ...CALM, ...now }), on = pulses.some(([from, to]) => at >= from && at < to);
    assert.ok(Math.abs(felt - (on ? strength : 0)) < 1e-9, `${felt} at ${at.toFixed(3)} s`);
  }
}
function started() {
  const shake = new HuntShake();
  assert.equal(shake.step(STEP, CALM), 0);
  return shake;
}
const THUD = [[0, 0.09], [0.17, 0.26]], KNOCKS = [[0, 0.09], [0.21, 0.3], [0.5, 0.59]];

test('what the hands feel', async t => {
  await t.test('a heartbeat is a double thud', () => feels({ beats: 8 }, THUD, 0.48));
  await t.test('a knock is three', () => feels({ knocks: 4 }, KNOCKS, 0.8));
  await t.test('being caught is one long shake', () => feels({ caught: true }, [[0, 0.9]], 1));
  await t.test('what was there before is not felt', () => feels({ beats: 90, knocks: 40, caught: true }, [], 0, new HuntShake()));
  await t.test('many at once are felt as one', () => {
    feels({ beats: 12 }, THUD, 0.48);
    feels({ knocks: 8 }, KNOCKS, 0.8);
  });
  await t.test('the stronger one is felt', () => {
    const shake = started();
    assert.equal(shake.step(STEP, { ...CALM, beats: 8, knocks: 4 }), 0.8);
    assert.equal(shake.step(STEP, { ...CALM, beats: 8, knocks: 4, caught: true }), 1);
  });
  await t.test('a long step counts as 0.1 s', () => {
    const shake = started(), now = { ...CALM, caught: true };
    const felt = Array.from({ length: 11 }, () => shake.step(5, now));
    assert.deepEqual([felt.slice(0, 9).every(strength => strength === 1), felt[10]], [true, 0]);
  });
  await t.test('a new run ends the long shake, and can shake again', () => {
    const shake = started();
    assert.equal(shake.step(STEP, { ...CALM, caught: true }), 1);
    assert.equal(shake.step(STEP, CALM), 0);
    feels({ caught: true }, [[0, 0.9]], 1, shake);
  });
});
