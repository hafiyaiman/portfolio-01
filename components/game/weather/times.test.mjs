import test from 'node:test';
import assert from 'node:assert/strict';
import { sunAt } from './sun.ts';
import { instantOf, TIME_CHOICES } from './times.ts';
import { malaysiaHour } from './weather.ts';

const DAYS = ['2026-03-21', '2026-06-21', '2026-12-28'].map(day => Date.parse(`${day}T10:20:00+08:00`));
const malaysiaDay = now => Math.floor((now + 8 * 3_600_000) / 86_400_000);

test('dawn and sunset follow the sun of the day', () => {
  for (const now of DAYS) {
    const [dawn, sunset] = ['dawn', 'sunset'].map(choice => instantOf(choice, now));
    for (const at of [dawn, sunset]) assert.ok(sunAt(at).height > 0 && sunAt(at).height < 3, `${sunAt(at).height}`);
    assert.ok(malaysiaHour(dawn) < 8 && malaysiaHour(sunset) > 18.5);
  }
});

test('the other times are fixed hours of the same day in Malaysia', () => {
  for (const day of DAYS) for (const now of [day, day - 10 * 3_600_000, day + 13 * 3_600_000]) {
    const hours = Object.fromEntries(['morning', 'noon', 'afternoon', 'night'].map(choice => [choice, Math.round(malaysiaHour(instantOf(choice, now)) * 100) / 100]));
    assert.deepEqual(hours, { morning: 9, noon: 13.25, afternoon: 16, night: 22 });
    for (const choice of TIME_CHOICES) assert.equal(malaysiaDay(instantOf(choice, now)), malaysiaDay(now), choice);
  }
});

test('the real time is now, and a chosen one stands still', () => {
  assert.equal(instantOf('real', DAYS[0]), DAYS[0]);
  for (const choice of TIME_CHOICES.slice(1)) assert.equal(instantOf(choice, DAYS[0]), instantOf(choice, DAYS[0] + 3_600_000), choice);
});
