import assert from 'node:assert/strict';
import { test } from 'node:test';
import { road, winRate } from './drivers.mjs';
import { Hunter } from './hunter.ts';
import { NIGHTS } from './nights.ts';

for (const [name, night, low, high] of [['good', 1, 0.85, 1], ['good', 2, 0.62, 0.82], ['good', 3, 0.24, 0.44], ['new', 1, 0.63, 0.83], ['asleep', 1, 0, 0], ['asleep', 2, 0, 0], ['asleep', 3, 0, 0]])
  test(`night ${night}: ${name} escapes ${low * 100} to ${high * 100}%`, () => {
    const rate = winRate(name, chance => new Hunter(road, chance, NIGHTS[night]));
    assert.ok(rate >= low && rate <= high, `${rate}`);
  });
