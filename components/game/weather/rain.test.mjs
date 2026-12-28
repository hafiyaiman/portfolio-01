import test from 'node:test';
import assert from 'node:assert/strict';
import { rainAt, rainOf, wetnessAt } from './rain.ts';

const MINUTE = 60_000, START = Date.UTC(2026, 11, 28);
/** Quarters of an hour that end at 15, 30, ... minutes after START. */
const steps = (...mm) => mm.map((mm, i) => ({ at: START + (i + 1) * 15 * MINUTE, mm, storm: false }));
const at = minutes => START + minutes * MINUTE;
const between = (value, low, high) => assert.ok(value >= low && value <= high, `${value} is not between ${low} and ${high}`);

test('rain grows with the millimetres of an hour, quickly at first', () => {
  assert.deepEqual([0, 0.05].map(rainOf), [0, 0]);
  between(rainOf(1), 0.3, 0.4);
  assert.deepEqual([8, 80].map(rainOf), [1, 1]);
});

test('the rain of now is that of its quarter of an hour, and flows into the next', () => {
  const rain = steps(0, 0, 2, 2, 0, 0);
  assert.equal(rainAt(rain, at(5)).rain, 0);
  assert.equal(rainAt(rain, at(45)).rain, 1);
  assert.equal(rainAt(rain, at(85)).rain, 0);
  let last = 0;
  for (let t = 0; t <= 90; t += 0.25) {
    const { rain: now } = rainAt(rain, at(t));
    assert.ok(Math.abs(now - last) < 0.12, `${t} min: ${last} to ${now}`);
    last = now;
  }
  assert.deepEqual(rainAt(rain, at(-60)), { rain: 0, storm: 0 });
  assert.deepEqual(rainAt(rain, at(300)), { rain: 0, storm: 0 });
  assert.deepEqual(rainAt([], at(0)), { rain: 0, storm: 0 });
});

test('thunder comes and goes with its quarter of an hour', () => {
  const rain = steps(2, 2, 2, 2).map((step, i) => ({ ...step, storm: i === 1 || i === 2 }));
  assert.equal(rainAt(rain, at(30)).storm, 1);
  assert.equal(rainAt(rain, at(4)).storm, 0);
});

test('drizzle makes the road damp, heavy rain makes it wet, and it dries slowly', () => {
  assert.equal(wetnessAt([], at(0)), 0);
  between(wetnessAt(steps(0.25, 0.25, 0.25, 0.25, 0.25), at(60)), 0.45, 0.6);
  assert.ok(wetnessAt(steps(3, 3, 3, 3, 3), at(60)) > 0.95);
  const shower = steps(3, 3, 3, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  // The last drops fall in the middle of the quarter after the last wet one.
  between(wetnessAt(shower, at(60 + 7.5 + 25)), 0.3, 0.45);
  assert.ok(wetnessAt(shower, at(60 + 7.5 + 120)) < 0.02);
});

test('friends who ask at the same moment get the same road, whatever was asked before', () => {
  const rain = steps(0.2, 1, 0, 0, 3, 0), again = rain.map(step => ({ ...step }));
  for (let t = 0; t < 90; t += 7) wetnessAt(rain, at(t));
  assert.equal(wetnessAt(rain, at(71)), wetnessAt(again, at(71)));
});

test('the wetness never jumps from one second to the next', () => {
  const rain = steps(0, 4, 4, 0, 0.3, 0, 0);
  let last = wetnessAt(rain, at(0));
  for (let t = 0; t < 105; t += 1 / 60) {
    const wet = wetnessAt(rain, at(t));
    assert.ok(Math.abs(wet - last) < 0.03, `${t}: ${last} to ${wet}`);
    last = wet;
  }
});
