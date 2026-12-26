import test from 'node:test';
import assert from 'node:assert/strict';
import { countdownSign, nextStep } from './raceSteps.ts';

const now = more => ({ phase: 'countdown', outcome: 'racing', placed: false, carReady: true, elapsed: -5000, ...more });

test('a racer is put on the start line, held, and let go', () => {
  assert.equal(nextStep(now()), 'place');
  assert.equal(nextStep(now({ placed: true })), 'hold');
  assert.equal(nextStep(now({ placed: true, elapsed: 0 })), 'drive', 'also when the server says Go a moment later');
  assert.equal(nextStep(now({ placed: true, phase: 'racing', elapsed: -20 })), 'hold');
});

test('a page that was hidden at Go still gets its place, and then drives', () => {
  assert.equal(nextStep(now({ phase: 'racing', elapsed: 20_000 })), 'place');
  assert.equal(nextStep(now({ phase: 'racing', elapsed: 20_000, placed: true })), 'drive');
});

test('a car that is still loading is waited for', () => assert.equal(nextStep(now({ carReady: false })), 'wait'));

test('everyone else drives freely', () => {
  for (const more of [{ phase: null }, { phase: 'joining' }, { phase: 'finished' }, { outcome: null }, { outcome: 'out' }, { outcome: 'finished' }]) assert.equal(nextStep(now(more)), 'free', JSON.stringify(more));
});

test('the signs of the countdown', () => {
  const signs = [[-3001, null], [-3000, '3'], [-2001, '3'], [-2000, '2'], [-1000, '1'], [-1, '1'], [0, 'Go'], [999, 'Go'], [1000, null]];
  for (const [at, sign] of signs) assert.equal(countdownSign(at), sign, `${at}`);
});
