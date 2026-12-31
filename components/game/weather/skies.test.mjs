import test from 'node:test';
import assert from 'node:assert/strict';
import { skiesOf, WEATHER_CHOICES } from './skies.ts';
import { kabusAt, usualWeather } from './weather.ts';

const MINUTE = 60_000, NOW = Date.UTC(2026, 11, 28, 6), TOP = 429, FOOT = -593;
const live = (more = {}) => ({ ...usualWeather(NOW), at: NOW - 5 * MINUTE, ...more });
const rainy = (mm, storm = false) => Array.from({ length: 16 }, (_, i) => ({ at: NOW + (i - 8) * 15 * MINUTE, mm, storm }));
const of = (choice, height = TOP, race = null, weather = live()) => skiesOf(choice, weather, NOW, height, race);

test('every weather that can be chosen looks as designed', () => {
  const table = {
    clear: [0, 0, 0, 0, 0, null], cloudy: [1, 0, 0, 0, 0, 0.1], kabus: [0.6, 0, 0, 0, 0, 0.9],
    drizzle: [0.9, 0.3, 0.5, 0, 0, 0.35], sunshower: [0.55, 0.4, 0.85, 0, 0, 0.2], wetkabus: [1, 0.35, 0.85, 0, 0, 0.85], heavy: [1, 0.85, 1, 0, 0, 0.45], storm: [1, 1, 1, 1, 0, 0.5], haze: [0.2, 0, 0, 0, 0.85, 0],
  };
  assert.deepEqual([...WEATHER_CHOICES], ['real', ...Object.keys(table)]);
  for (const [choice, [cloud, rain, wet, storm, haze, mist]] of Object.entries(table)) assert.deepEqual(of(choice), { cloud, rain, wet, storm, haze, mist }, choice);
  assert.equal(of('kabus', FOOT).mist, 0.45);
});

test('the real sky follows the answer of the server', () => {
  const dry = of('real');
  assert.deepEqual([dry.rain, dry.wet, dry.storm, dry.haze], [0, 0, 0, 0]);
  assert.equal(dry.mist, kabusAt(live(), NOW, TOP));
  assert.equal(of('real', TOP, null, live({ cloud: 80 })).cloud, 0.8);
  const wet = of('real', TOP, null, live({ rain: rainy(3, true) }));
  assert.deepEqual([wet.rain, wet.storm, wet.cloud], [1, 1, 1]);
  assert.ok(wet.wet > 0.95);
  assert.deepEqual([0, 55, 127.5, 200, 400].map(dust => of('real', TOP, null, live({ dust })).haze), [0, 0, 0.5, 1, 1]);
});

test('kabus rises from a road that is still wet after the rain', () => {
  const rain = rainy(3).map(step => step.at > NOW - 20 * MINUTE ? { ...step, mm: 0 } : step);
  const after = of('real', TOP, null, live({ rain }));
  assert.equal(after.rain, 0);
  assert.ok(after.mist > kabusAt(live(), NOW, TOP) + 0.1 && after.mist <= 1, `${after.mist}`);
});

test('an answer older than three hours brings neither rain nor haze', () => {
  const old = live({ at: NOW - 181 * MINUTE, rain: rainy(3, true), dust: 300 });
  const { rain, wet, storm, haze } = of('real', TOP, null, old);
  assert.deepEqual([rain, wet, storm, haze], [0, 0, 0, 0]);
});

test('a dry race is dry in every weather, and nothing else changes', () => {
  for (const choice of WEATHER_CHOICES) {
    const weather = live({ rain: rainy(3, true), dust: 90 }), free = of(choice, TOP, null, weather), race = of(choice, TOP, 'dry', weather);
    assert.deepEqual([race.rain, race.wet, race.storm], [0, 0, 0], choice);
    assert.deepEqual([race.cloud, race.haze], [free.cloud, free.haze], choice);
  }
  assert.equal(of('clear', TOP, 'dry').mist, null);
});

test('a wet race is wet in every weather, with the same road for everyone', () => {
  for (const choice of WEATHER_CHOICES) {
    const race = of(choice, TOP, 'wet');
    assert.equal(race.wet, 1, choice);
    assert.ok(race.rain >= 0.85 && race.cloud === 1 && race.haze === 0 && race.mist !== null, choice);
    assert.equal(race.storm, choice === 'storm' ? 1 : 0, choice);
  }
});
