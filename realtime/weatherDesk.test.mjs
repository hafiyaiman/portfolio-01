import test from 'node:test';
import assert from 'node:assert/strict';
import { readForecast, WeatherDesk } from './weatherDesk.ts';

const MINUTE = 60_000, AT = 1_798_341_300;
const place = (temperature, more) => ({ current: { time: AT, temperature_2m: temperature, relative_humidity_2m: 93, cloud_cover_low: 75, visibility: 4800, ...more } });
const answer = (top = 15.6, foot = 22.6) => [place(top), place(foot)];

test("the service's answer becomes the weather at the top and at Sempah", () => {
  assert.deepEqual(readForecast(answer()), {
    at: AT * 1000,
    top: { temperature: 15.6, humidity: 93, lowCloud: 75, visibility: 4800 },
    foot: { temperature: 22.6, humidity: 93, lowCloud: 75, visibility: 4800 },
  });
});

test('nonsense from the service is no weather', () => {
  for (const bad of [null, {}, [], [place(15)], answer(NaN), answer(80), [place(15), place(22, { relative_humidity_2m: 'wet' })], [place(15, { time: 'now' }), place(22)]])
    assert.equal(readForecast(bad), null, JSON.stringify(bad));
  assert.equal(readForecast([place(15, { visibility: null }), place(22)]).top.visibility, null);
});

test('everyone together asks the service once in 15 minutes', async () => {
  let now = 0, asked = 0;
  const desk = new WeatherDesk(null, async () => { asked++; return answer(15 + asked); }, () => now, () => {});
  const both = await Promise.all([desk.ask(), desk.ask()]);
  assert.deepEqual(both.map(weather => weather.top.temperature), [16, 16]);
  now = 14 * MINUTE;
  assert.equal((await desk.ask()).top.temperature, 16);
  now = 15 * MINUTE;
  assert.equal((await desk.ask()).top.temperature, 17);
  assert.equal(asked, 2);
});

test('a failure keeps the last answer and is not repeated at once', async () => {
  let now = 0, asked = 0, broken = false;
  const desk = new WeatherDesk(null, async () => { asked++; if (broken) throw new Error('down'); return answer(); }, () => now, () => {});
  await desk.ask();
  broken = true;
  now = 20 * MINUTE;
  assert.equal((await desk.ask()).top.temperature, 15.6);
  assert.equal((await desk.ask()).top.temperature, 15.6);
  assert.equal(asked, 2);
});

test('what was saved is used after the server slept', async () => {
  let saved = null, asked = 0;
  const ask = async () => { asked++; return answer(); };
  await new WeatherDesk(null, ask, () => 1000, state => { saved = state; }).ask();
  const woken = new WeatherDesk(saved, ask, () => 1000 + 5 * MINUTE, () => {});
  assert.equal((await woken.ask()).top.temperature, 15.6);
  assert.equal(asked, 1);
});
