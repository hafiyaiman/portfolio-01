import test from 'node:test';
import assert from 'node:assert/strict';
import { kabusOf, malaysiaHour, parseWeather, temperatureAt, usualWeather, weatherAt } from './weather.ts';

const HOUR = 3_600_000;
/** An instant when clocks in Malaysia show this hour. */
const clock = hour => Date.UTC(2026, 11, 27) + (hour - 8) * HOUR;
const sample = (temperature, humidity, lowCloud, visibility = 20_000) => ({ temperature, humidity, lowCloud, visibility });
const weather = (at, top = sample(12, 90, 50), foot = sample(20, 90, 50)) => ({ at, top, foot, cloud: null, rain: [], dust: null });

test('the hour is that of Malaysia, wherever the player is', () => {
  assert.equal(malaysiaHour(Date.UTC(2026, 11, 27, 16, 30)), 0.5);
  assert.equal(malaysiaHour(Date.UTC(2026, 11, 27, 4)), 12);
});

test("the server's weather is read, and anything else is refused", () => {
  const good = weather(5);
  assert.deepEqual(parseWeather(JSON.parse(JSON.stringify(good))), good);
  for (const bad of [null, 4, {}, { ...good, at: '5' }, { ...good, top: null }, weather(5, sample(99, 90, 50)), weather(5, sample(12, 190, 50)), weather(5, sample(12, 90, 50, 'far'))])
    assert.equal(parseWeather(bad), null, JSON.stringify(bad));
});

test('the last answer is good for three hours, then the usual weather of the hour stands in', () => {
  const live = weather(clock(12));
  assert.equal(weatherAt(live, clock(14.9)).top.temperature, 12);
  assert.deepEqual(weatherAt(live, clock(15.1)), usualWeather(clock(15.1)));
  assert.deepEqual(weatherAt(null, clock(3)), usualWeather(clock(3)));
});

test("usual weather follows a year at Genting: cold nights, milder noons, no step at midnight", () => {
  const night = usualWeather(clock(4)), noon = usualWeather(clock(13));
  assert.ok(night.top.temperature > 13 && night.top.temperature < 16, night.top.temperature);
  assert.ok(noon.top.temperature > 18 && noon.top.temperature < 22, noon.top.temperature);
  assert.ok(night.top.humidity > noon.top.humidity + 15);
  assert.ok(night.foot.temperature - night.top.temperature > 4);
  assert.ok(Math.abs(usualWeather(clock(23.99)).top.temperature - usualWeather(clock(24.01)).top.temperature) < 0.1);
});

test('it is colder on the way up, and no colder above the top', () => {
  const air = weather(0);
  assert.equal(temperatureAt(air, -593), 20);
  assert.equal(temperatureAt(air, 429), 12);
  assert.equal(temperatureAt(air, -82), 16);
  assert.ok(temperatureAt(air, 900) > 10);
});

test('kabus comes with damp, cold air and low cloud, and stays within 0 and 1', () => {
  const usual = 15;
  const dry = kabusOf(sample(20, 60, 10), usual), damp = kabusOf(sample(15, 97, 10), usual), cloud = kabusOf(sample(15, 97, 95, 700), usual);
  assert.ok(dry < 0.05, `dry ${dry}`);
  assert.ok(damp > 0.3 && damp < 0.65, `damp ${damp}`);
  assert.ok(cloud > 0.9, `cloud ${cloud}`);
  assert.ok(kabusOf(sample(12, 97, 10), usual) > damp, 'colder than usual');
  assert.ok(kabusOf(sample(18, 70, 100, 800), usual) > 0.6, 'inside a cloud by day');
  for (const t of [5, 15, 30]) for (const h of [0, 50, 100]) for (const c of [0, 100]) for (const v of [0, 50_000, null]) {
    const k = kabusOf(sample(t, h, c, v), usual);
    assert.ok(k >= 0 && k <= 1, `${t} ${h} ${c} ${v}: ${k}`);
  }
});

test('an answer from before the rain, or with a broken part, keeps everything else', () => {
  const { at, top, foot } = weather(5), step = { at: 900_000, mm: 0.4, storm: false };
  assert.deepEqual(parseWeather({ at, top, foot }), { at, top, foot, cloud: null, rain: [], dust: null });
  assert.deepEqual(parseWeather({ at, top, foot, cloud: 80, rain: [step], dust: 12 }), { at, top, foot, cloud: 80, rain: [step], dust: 12 });
  for (const bad of [{ ...step, mm: -1 }, { ...step, mm: 500 }, { ...step, mm: 'much' }, { mm: 1, storm: false }, { ...step, storm: 1 }, null])
    assert.deepEqual(parseWeather({ at, top, foot, cloud: 80, rain: [step, bad], dust: 12 }), { at, top, foot, cloud: 80, rain: [], dust: 12 }, JSON.stringify(bad));
  for (const rain of ['wet', {}, Array(41).fill(step), [step, step], [{ ...step, at: 1_800_000 }, step]]) assert.deepEqual(parseWeather({ at, top, foot, rain }).rain, []);
  assert.equal(parseWeather({ at, top, foot, cloud: 180, dust: -4 }).cloud, null);
  assert.equal(parseWeather({ at, top, foot, cloud: 180, dust: -4 }).dust, null);
});

test('the usual weather has no rain and no haze', () => {
  const { rain, dust } = usualWeather(clock(15));
  assert.deepEqual([rain, dust], [[], null]);
});
