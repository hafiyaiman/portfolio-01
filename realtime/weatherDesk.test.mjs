import test from 'node:test';
import assert from 'node:assert/strict';
import { readDust, readForecast, WeatherDesk } from './weatherDesk.ts';

const MINUTE = 60_000, AT = 1_798_341_300;
const place = (temperature, more) => ({ current: { time: AT, temperature_2m: temperature, relative_humidity_2m: 93, cloud_cover_low: 75, visibility: 4800, ...more } });
const answer = (top = 15.6, foot = 22.6) => [place(top), place(foot)];

test("the service's answer becomes the weather at the top and at Sempah", () => {
  assert.deepEqual(readForecast(answer()), {
    at: AT * 1000,
    top: { temperature: 15.6, humidity: 93, lowCloud: 75, visibility: 4800 },
    foot: { temperature: 22.6, humidity: 93, lowCloud: 75, visibility: 4800 },
    cloud: null, rain: [], dust: null,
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

const steps = (mm, codes = mm.map(() => 61)) => ({ minutely_15: { time: mm.map((_, i) => AT + 900 * i), precipitation: mm, weather_code: codes } });
test('the wetter of the two places gives the rain of the whole road', () => {
  const { rain } = readForecast([{ ...place(15), ...steps([0, 0.5]) }, { ...place(22), ...steps([0.2, 0.1]) }]);
  assert.deepEqual(rain, [{ at: AT * 1000, mm: 0.2, storm: false }, { at: (AT + 900) * 1000, mm: 0.5, storm: false }]);
});

test('only thunder makes a storm', () => {
  const storms = codes => readForecast([{ ...place(15), ...steps([1, 1, 1, 1], codes) }, { ...place(22), ...steps([0, 0, 0, 0], [3, 3, 3, 3]) }]).rain.map(step => step.storm);
  assert.deepEqual(storms([95, 96, 99, 80]), [true, true, true, false]);
  const below = readForecast([{ ...place(15), ...steps([1], [3]) }, { ...place(22), ...steps([0], [95]) }]);
  assert.equal(below.rain[0].storm, true);
});

test('broken rain leaves the rest of the forecast, and one good place is enough', () => {
  const broken = { minutely_15: { time: 'x', precipitation: [1] } };
  assert.deepEqual(readForecast([{ ...place(15), ...broken }, { ...place(22), ...broken }]).rain, []);
  assert.equal(readForecast([{ ...place(15), ...broken }, { ...place(22), ...steps([0.3]) }]).rain[0].mm, 0.3);
  assert.equal(readForecast([{ ...place(15), ...steps([null, 0.3]) }, { ...place(22), ...steps([0.1, 0.1]) }]).rain[1].mm, 0.3);
});

test('the clouds are those over the top, and the dust comes from its own service', () => {
  const now = readForecast([place(15, { cloud_cover: 98 }), place(22, { cloud_cover: 10 })], 81);
  assert.deepEqual([now.cloud, now.dust], [98, 81]);
  assert.equal(readDust({ current: { pm2_5: 81.5 } }), 81.5);
  for (const bad of [null, {}, { current: { pm2_5: null } }, { current: { pm2_5: 'x' } }]) assert.equal(readDust(bad), null);
});

test('the air is asked about once an hour, and its failure changes nothing else', async () => {
  let now = 0, asked = 0, broken = false;
  const desk = new WeatherDesk(null, async () => answer(), () => now, () => {}, async () => { asked++; if (broken) throw new Error('down'); return { current: { pm2_5: 90 } }; });
  assert.equal((await desk.ask()).dust, 90);
  for (now of [15, 30, 45].map(minutes => minutes * MINUTE)) assert.equal((await desk.ask()).dust, 90);
  assert.equal(asked, 1);
  broken = true;
  now = 60 * MINUTE;
  const later = await desk.ask();
  assert.deepEqual([asked, later.dust, later.top.temperature], [2, 90, 15.6]);
  now = 5 * 60 * MINUTE;
  assert.equal((await desk.ask()).dust, null, 'too old to believe');
});

test('what a server from before the rain saved can be opened', async () => {
  const { at, top, foot } = readForecast(answer());
  const desk = new WeatherDesk({ weather: { at, top, foot }, asked: 0 }, async () => answer(), () => MINUTE, () => {}, async () => null);
  assert.deepEqual((await desk.ask()).rain, []);
});
