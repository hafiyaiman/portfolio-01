import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };
globalThis.window = { location: { href: 'http://localhost:3000/game', hostname: 'localhost' } };
process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';
const { askWeather, followWeather, gentingNow, loadWeather, serverNow, skiesNow, temperatureNow, useWeatherStore, weatherNow } = await import('./useWeatherStore.ts');
const { usualWeather } = await import('./weather.ts');

const state = () => useWeatherStore.getState();
const sample = temperature => ({ temperature, humidity: 90, lowCloud: 50, visibility: 9000 });
const answers = (value, status = 200) => { globalThis.fetch = async url => { assert.equal(url, 'https://rooms.test/weather'); return Response.json(value, { status }); }; };

test('the server gives the weather and corrects a wrong clock', async () => {
  const now = Date.now() + 5 * 3_600_000, weather = { at: now - 60_000, top: sample(11), foot: sample(19), cloud: 90, rain: [], dust: 8 };
  answers({ now, weather });
  await askWeather();
  assert.deepEqual(state().weather, weather);
  assert.ok(Math.abs(gentingNow() - now) < 2000);
  assert.equal(weatherNow().top.temperature, 11);
});

test('a small difference of clocks is only the way of the message', async () => {
  answers({ now: Date.now() + 900, weather: null });
  await askWeather();
  assert.ok(Math.abs(gentingNow() - Date.now()) < 50);
});

test('a server that is down, limited or talks nonsense changes nothing', async () => {
  const weather = { at: Date.now(), top: sample(12), foot: sample(20), cloud: null, rain: [], dust: null };
  answers({ now: Date.now(), weather });
  await askWeather();
  answers({ error: 'daily' }, 503);
  await askWeather();
  answers('hello');
  await askWeather();
  answers({ now: Date.now(), weather: { top: 4 } });
  await askWeather();
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await askWeather();
  assert.deepEqual(state().weather, weather);
});

test('without any answer it is the usual weather', () => {
  useWeatherStore.setState({ weather: null });
  const now = weatherNow();
  assert.equal(now.top.temperature, usualWeather(now.at).top.temperature);
});

const load = (...kept) => {
  stored.clear();
  for (const [key, value] of kept) stored.set(key, value);
  useWeatherStore.setState({ time: 'real', choice: 'real' });
  loadWeather();
  return [state().time, state().choice];
};
const TIME = 'genting_drift_time', WEATHER = 'genting_drift_weather';

test('both choices are kept, and start with the real ones', () => {
  assert.deepEqual(load(), ['real', 'real']);
  state().setTime('night');
  state().setChoice('storm');
  useWeatherStore.setState({ time: 'real', choice: 'real' });
  loadWeather();
  assert.deepEqual([state().time, state().choice], ['night', 'storm']);
  assert.deepEqual(load([TIME, 'teatime'], [WEATHER, 'snow']), ['real', 'real']);
});

test('who had the clear day of before keeps it, and who chooses Clear today keeps the real time', () => {
  assert.deepEqual(load([WEATHER, 'clear']), ['afternoon', 'clear']);
  assert.deepEqual(load([WEATHER, 'real']), ['real', 'real']);
  load();
  state().setChoice('clear');
  useWeatherStore.setState({ choice: 'real' });
  loadWeather();
  assert.deepEqual([state().time, state().choice], ['real', 'clear']);
});

test('a chosen time moves the sun, not the rain', () => {
  load([TIME, 'night']);
  assert.ok(Math.abs(serverNow() - Date.now()) < 2000);
  assert.notEqual(gentingNow(), serverNow());
  const now = Date.now(), rain = Array.from({ length: 12 }, (_, i) => ({ at: now + (i - 8) * 900_000, mm: 3, storm: false }));
  useWeatherStore.setState({ weather: { at: now, top: sample(12), foot: sample(20), cloud: 90, rain, dust: null } });
  assert.ok(skiesNow(429, null).rain === 1 && skiesNow(429, null).wet > 0.9);
  assert.equal(skiesNow(429, 'dry').rain, 0);
});

test('a chosen time has its usual temperature, a little lower in the rain', () => {
  const now = Date.now();
  useWeatherStore.setState({ weather: { at: now, top: sample(9), foot: sample(17), cloud: null, rain: [], dust: null } });
  load();
  assert.equal(temperatureNow(429), 9);
  load([TIME, 'noon']);
  const noon = temperatureNow(429);
  assert.ok(noon > 17 && noon < 22, `${noon}`);
  state().setChoice('storm');
  assert.equal(temperatureNow(429), noon - 3);
  load();
});

test('a question without an answer is asked again after a minute, an answered one after a quarter of an hour', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  let asked = 0, up = false;
  globalThis.fetch = async () => { asked++; if (!up) throw new TypeError('offline'); return Response.json({ now: Date.now(), weather: null }); };
  const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise(setImmediate); }, minutes = async n => { for (let i = 0; i < n; i++) { t.mock.timers.tick(60_000); await settle(); } };
  const stop = followWeather();
  await settle();
  await minutes(2);
  assert.equal(asked, 3);
  up = true;
  await minutes(1);
  assert.equal(asked, 4);
  await minutes(14);
  assert.equal(asked, 4);
  await minutes(1);
  assert.equal(asked, 5);
  stop();
});
