import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH, climbFrame } from '../environment/climb.ts';
import { sunAt } from '../weather/sun.ts';
import { snapToTexel, SUN_DIRECTION } from './lightingSettings.ts';
import { sunDirection } from './sunlight.ts';

const at = (time, day = '2026-12-28') => Date.parse(`${day}T${time}:00+08:00`);
const degrees = (a, b) => a.angleTo(b) * 180 / Math.PI;

test('the sun rises in the east and sets in the west', () => {
  assert.ok(sunAt(at('09:00')).azimuth > 90 && sunAt(at('09:00')).azimuth < 130, `${sunAt(at('09:00')).azimuth}`);
  assert.ok(sunAt(at('17:00')).azimuth > 230 && sunAt(at('17:00')).azimuth < 270, `${sunAt(at('17:00')).azimuth}`);
});

test('north in the game is the way from Genting Sempah to the resort', () => {
  const way = climbFrame(CLIMB_LENGTH).point.clone().sub(climbFrame(0).point).setY(0).normalize();
  const north = sunDirection({ height: 20, azimuth: 0, night: 0, dusk: 0 }, new Vector3()).setY(0).normalize();
  assert.ok(degrees(way, north) < 15, `${degrees(way, north)}`);
  const east = sunDirection({ height: 20, azimuth: 90, night: 0, dusk: 0 }, new Vector3());
  assert.ok(east.x > 0.9);
});

test('the afternoon that stands still has the light of always', () => {
  assert.deepEqual(sunDirection(null, new Vector3()), SUN_DIRECTION.clone());
});

test('the light comes from the sun by day and from the moon by night, and never turns quickly', () => {
  assert.ok(degrees(sunDirection(sunAt(at('23:00')), new Vector3()), SUN_DIRECTION) < 0.01);
  for (const day of ['2026-03-21', '2026-06-21', '2026-12-28']) {
    let last = null;
    for (let minute = 0; minute < 1440; minute++) {
      const now = sunDirection(sunAt(at('00:00', day) + minute * 60_000), new Vector3());
      assert.ok(Math.abs(now.length() - 1) < 1e-9 && Math.asin(now.y) * 180 / Math.PI > 9.99, `${day} ${minute}`);
      if (last) assert.ok(degrees(now, last) < 6, `${day}, minute ${minute}: ${degrees(now, last)} degrees`);
      last = now;
    }
  }
});

test('the shadow camera moves in whole texels under any sun', () => {
  for (const sun of [SUN_DIRECTION, sunDirection(sunAt(at('08:00')), new Vector3()), sunDirection(sunAt(at('13:00', '2026-03-21')), new Vector3())]) {
    const right = new Vector3(0, 1, 0).cross(sun).normalize(), texel = 0.07;
    for (const place of [[3, 5, 9], [-812.3, 420.1, -77.7], [55, -593, 6468]]) {
      const target = new Vector3(...place), out = snapToTexel(target, texel, new Vector3(), sun);
      assert.ok(out.distanceTo(target) < texel);
      const steps = out.dot(right) / texel;
      assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6);
    }
  }
});
