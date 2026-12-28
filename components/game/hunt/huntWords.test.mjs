import test from 'node:test';
import assert from 'node:assert/strict';
import { overWords } from './huntWords.ts';

const CAUGHT = { caught: true, night: 1, left: 640, seconds: 100, car: 's15', newBest: false, opened: null, closest: false, firstTime: false, best: undefined, nearest: undefined };
const ESCAPED = { ...CAUGHT, caught: false, left: 0, seconds: 178.41, best: 178.41 };

test('what the card says', () => {
  for (const [name, result, title, lines, buttons] of [
    ['caught, closest', { ...CAUGHT, closest: true, nearest: 640 }, 'It got you', ['640 m from the resort. Your closest yet.'], ['again', 'leave']],
    ['caught, not closest, never escaped', { ...CAUGHT, left: 900, nearest: 640 }, 'It got you', ['900 m from the resort.', 'Your closest: 640 m.'], ['again', 'leave']],
    ['caught, escaped before', { ...CAUGHT, left: 900, best: 178.41 }, 'It got you', ['900 m from the resort.'], ['again', 'leave']],
    ['first escape of Night 1', { ...ESCAPED, newBest: true, opened: 2, firstTime: true }, 'You made it', ['2:58.41. Your fastest in the S15.', 'Night 2 is open.'], ['next', 'again', 'leave']],
    ['later escape, slower', { ...ESCAPED, seconds: 190.02 }, 'You made it', ['3:10.02.', 'Your fastest in the S15: 2:58.41.'], ['again', 'leave']],
    ['later escape, fastest', { ...ESCAPED, night: 3, newBest: true }, 'You made it', ['2:58.41. Your fastest in the S15.'], ['again', 'leave']],
    ['first escape of Night 3', { ...ESCAPED, night: 3, newBest: true, firstTime: true }, 'You made it', ['2:58.41. Your fastest in the S15.', 'You survived all three nights.'], ['again', 'leave']],
  ]) assert.deepEqual(overWords(result), { title, lines, buttons }, name);
});
