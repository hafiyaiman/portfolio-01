import assert from 'node:assert/strict';
import test from 'node:test';
import { JOKES, nextJoke, showCrash, useCrash } from './crashJokes.ts';

test('the next joke is never the one just told, and all get their turn', () => {
  const told = new Set();
  for (const last of [null, ...JOKES]) for (let r = 0; r < 1; r += 0.01) { const joke = nextJoke(last, r); assert.ok(JOKES.includes(joke)); assert.notEqual(joke, last); told.add(joke); }
  assert.equal(told.size, JOKES.length);
});

test('one crash tells one joke', () => {
  showCrash(true);
  const { joke } = useCrash.getState();
  assert.ok(joke);
  showCrash(true);
  assert.equal(useCrash.getState().joke, joke);
  showCrash(false);
  assert.equal(useCrash.getState().joke, null);
  showCrash(true);
  assert.notEqual(useCrash.getState().joke, joke);
  showCrash(false);
});
