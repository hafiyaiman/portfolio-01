import test from 'node:test';
import assert from 'node:assert/strict';
import { addFlash, airAt, createAir, skyPixels, SUN_DIRECTION } from './lightingSettings.ts';

const light = color => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
const sky = more => ({ cloud: 0, rain: 0, wet: 0, storm: 0, haze: 0, mist: 0, ...more });
const CLOUDY = sky({ cloud: 1, mist: 0.1 }), HEAVY = sky({ cloud: 1, rain: 1, wet: 1, mist: 0.45 }), STORM = sky({ ...HEAVY, storm: 1, mist: 0.5 }), HAZE = sky({ haze: 1 }), THICK = sky({ mist: 1 });
const HEIGHTS = [-593, -300, -10, 0, 220, 429, 450], VIEWS = [250, 400, 650, 1100, 1800];
const by = (skies, night = 0, y = 429, view = 650) => airAt(y, view, createAir(), skies, { night, dusk: 0 });

test('without clouds, rain or haze the sky is only that of the kabus', () => {
  for (const y of HEIGHTS) for (const view of VIEWS) assert.deepEqual(by(sky({ wet: 1 }), 0, y, view), by(sky(), 0, y, view));
  assert.equal(by(sky()).cover, 0);
});

test('clouds take the sun and leave soft light, but no sight', () => {
  for (const y of HEIGHTS) {
    const clear = by(sky({ mist: 0.1 }), 0, y), cloudy = by(CLOUDY, 0, y);
    assert.ok(cloudy.sun < 0.35 * clear.sun && cloudy.fill > clear.fill && cloudy.cover === 1, `${y}`);
    assert.equal(cloudy.density, clear.density);
  }
});

test('the road can be made out 120 m ahead in every weather, and rain shortens the sight', () => {
  for (const y of HEIGHTS) for (const view of VIEWS) for (const skies of [CLOUDY, HEAVY, STORM, HAZE, THICK, sky({ rain: 1, storm: 1, haze: 1, mist: 1, cloud: 1 })]) for (const night of [0, 1]) {
    const { density } = by(skies, night, y, view), thinnest = by(sky(), night, y, view).density;
    assert.ok(density <= Math.max(0.0118, thinnest) + 1e-9, `${density}`);
  }
  for (const y of HEIGHTS) for (const mist of [0, 0.5]) assert.ok(by(sky({ cloud: 1, rain: 1, mist }), 0, y).density >= 0.007);
});

test('the worse the weather, the darker the day', () => {
  for (const y of HEIGHTS) {
    const [cloudy, heavy, storm] = [CLOUDY, HEAVY, STORM].map(skies => by(skies, 0, y));
    assert.ok(light(storm.haze) < 0.8 * light(heavy.haze) && light(heavy.haze) < 0.9 * light(cloudy.haze), `${y}: ${[storm, heavy, cloudy].map(air => light(air.haze))}`);
    assert.ok(storm.fill < heavy.fill && heavy.fill < cloudy.fill && storm.fill > 0.8);
  }
});

test('at night nothing shines brighter than thick kabus', () => {
  for (const skies of [CLOUDY, HEAVY, STORM, HAZE]) {
    const air = by(skies, 1);
    assert.ok(light(air.haze) <= light(by(THICK, 1).haze) + 1e-9 && light(air.haze) > 0.005);
    assert.ok(air.fill > 0.25);
  }
});

test('jerebu is brown, with a dull orange sun and no far hills', () => {
  const clear = by(sky()), haze = by(HAZE);
  assert.ok(haze.haze.r > haze.haze.b * 1.15 && haze.sunColor.r > 1.6 * haze.sunColor.b);
  assert.ok(haze.sun <= 0.45 * clear.sun && haze.clarity < 0.15);
  assert.ok(haze.density > clear.density);
});

test('a little more of anything is only a little change', () => {
  for (const what of ['cloud', 'rain', 'storm', 'haze']) {
    let last = by(sky({ mist: 0.2 }));
    for (let share = 0.02; share <= 1.001; share += 0.02) {
      const now = by(sky({ mist: 0.2, [what]: Math.min(1, share) }));
      assert.ok(Math.abs(light(now.haze) - light(last.haze)) < 0.03 && Math.abs(now.sun - last.sun) < 0.16 && Math.abs(now.density - last.density) < 0.0006, `${what} ${share}`);
      last = now;
    }
  }
});

test('the fixed reflection follows the clouds and the sun', () => {
  const middle = pixels => { let sum = 0; for (let i = 0; i < pixels.length; i += 4) sum += pixels[i + 2]; return sum / pixels.length * 4; };
  const day = { night: 0, dusk: 0, cover: 0, gloom: 0, haze: 0 };
  assert.deepEqual(skyPixels(32, 16, day), skyPixels(32, 16));
  assert.ok(middle(skyPixels(32, 16, { ...day, cover: 1, gloom: 1 })) < middle(skyPixels(32, 16)) - 20);
  const other = SUN_DIRECTION.clone();
  other.x *= -1;
  assert.notDeepEqual(skyPixels(32, 16, day, other), skyPixels(32, 16, day));
});

test('a flash lights the clouds and a little of the land, less than the day does', () => {
  const dark = () => airAt(0, 650, createAir(), STORM, { night: 1, dusk: 0 }), before = dark(), flashed = addFlash(dark(), 1), day = airAt(0, 650, createAir());
  assert.ok(flashed.fill > before.fill && flashed.fill - before.fill <= day.fill / 3 + 1e-9);
  assert.ok(flashed.haze.g > before.haze.g && flashed.haze.g < 0.2, 'never a white screen');
  assert.deepEqual(addFlash(dark(), 0), before);
});
