import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { classFor, LEAST, RIDES } from '../garage/carClass.ts';
import { FIT, formulaPoints, gripOf, powerOf } from './carPoints.ts';
import { fitTo, STRETCHES } from './classDriver.mjs';

const recorded = JSON.parse(fs.readFileSync(new URL('./classTimes.recorded.json', import.meta.url), 'utf8'));
const near = (value, wanted, by) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not within ${by} of ${wanted}`);

test('power and grip come from the physics figures', () => {
  near(powerOf({ car: 'axia', setup: 'stock' }), 63, 1);
  near(powerOf({ car: 'civic', setup: 'modded' }), 198, 1);
  near(powerOf({ car: 's15', setup: 'drift' }), 270, 1);
  // 270 PS from four driven wheels, 82% of it on the road, for 1,275 kg.
  near(powerOf({ car: 'satria', setup: 'stock' }), 174, 1);
  near(gripOf({ car: 's70', setup: 'modded' }), 1.51, 0.01);
  near(gripOf({ car: 's15', setup: 'drift' }), 0.94, 0.001);
  near(gripOf({ car: 'satria', setup: 'modded' }), 1.625, 0.001);
});

test('every car with each of its setups has a time on every stretch', () => {
  assert.equal(RIDES.length, 17);
  assert.deepEqual(recorded.map(({ car, setup }) => ({ car, setup })), RIDES);
  for (const { seconds, profiles } of recorded) {
    assert.ok(seconds.length === STRETCHES.length && seconds.every(time => time > 60 && time < 300), `${seconds}`);
    assert.deepEqual(profiles.map(profile => profile.length), STRETCHES.map(([from, to]) => Math.abs(to - from) / 5 + 1));
  }
});

test('the formula agrees with the recorded times', () => {
  // Fitting again to the rides it was made from gives the same numbers. The Satria came later and did not change it.
  const fitted = fitTo(recorded.filter(({ car }) => car !== 'satria'));
  for (const key of ['base', 'power', 'grip']) near(fitted[key], FIT[key], 0.001);
  assert.equal(Math.max(...RIDES.map(formulaPoints)), 891);
});

test('no class holds only one car', () => {
  for (const name of Object.keys(LEAST)) {
    const cars = new Set(RIDES.filter(ride => classFor(formulaPoints(ride)) === name).map(({ car }) => car));
    assert.ok(cars.size > 1, `${name}: ${[...cars]}`);
  }
});
