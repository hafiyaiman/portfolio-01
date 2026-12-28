import test from 'node:test';
import assert from 'node:assert/strict';
import { airAt, createAir } from './lightingSettings.ts';
import { edgeFog, mistShare, thickenAir } from './thickMist.ts';

const left = (density, metres) => Math.exp(-((density * metres) ** 2));

test('thick mist leaves half of the contrast at 20 m, at every height and at night', () => {
  for (const daylight of [null, { night: 1, dusk: 0 }]) for (const altitude of [-600, 0, 447]) {
    const air = airAt(altitude, 650, createAir(), null, daylight), before = air.haze.clone();
    thickenAir(air, 1);
    assert.ok(Math.abs(left(air.density, 20) - 0.5) < 0.01, `${left(air.density, 20)}`);
    // At night it is not lighter than by day.
    if (daylight) assert.ok(air.haze.g < before.g + 0.12, `${air.haze.g}`);
  }
});

test('without it the air stays as it is', () => {
  const air = airAt(0, 650, createAir()), same = airAt(0, 650, createAir());
  thickenAir(air, 0);
  assert.deepEqual(air, same);
});

test('edge lines and kerbs within 40 m of the car keep a third, and nothing changes without mist', () => {
  for (let away = 0; away <= 47; away++) assert.ok(1 - edgeFog(1 - left(0.0416, away), away, 1) >= 1 / 3 - 1e-9, `${away} m`);
  assert.equal(edgeFog(0.9, 30, 0), 0.9);
  assert.equal(edgeFog(1, 70, 1), 1);
});

test('mist comes and goes in 0.4 s', () => {
  assert.deepEqual([-1, 0, 200, 400, 1500, 2600, 2800, 3000, 3100].map(age => mistShare(age, 3000 - age)), [0, 0, 0.5, 1, 1, 1, 0.5, 0, 0]);
});
