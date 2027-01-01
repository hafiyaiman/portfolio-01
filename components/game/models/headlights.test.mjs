import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LAMP_LIGHT } from './carFit.ts';
import { AIR_GLOW, beamOf, GLARE, glareOf, HIGH_FALL, LOW_FALL, reverseGlow, shapedBeam } from './headlights.ts';

/** How much of the lamp's light leaves it at this many degrees above the horizon. */
const sent = ({ down, angle, penumbra }, degrees) => {
  const off = Math.abs(degrees * Math.PI / 180 + down), outer = Math.cos(angle), inner = Math.cos(angle * (1 - penumbra));
  const t = Math.min(1, Math.max(0, (Math.cos(off) - outer) / (inner - outer)));
  return t * t * (3 - 2 * t);
};

test('the low beam stays below eye level, the high beam does not', () => {
  const low = beamOf('low', 1), high = beamOf('high', 1);
  assert.ok(sent(low, 2) < 0.02, 'nothing in the eyes of others');
  assert.ok(sent(low, -1.4) > 0.1, 'but the road is lit 25 m ahead');
  assert.ok(sent(high, 2) > 0.7);
  assert.ok(high.distance > low.distance * 1.5 && high.intensity > low.intensity);
});

test('the beams are stronger at night', () => {
  for (const on of ['low', 'high']) assert.ok(beamOf(on, 1).intensity > beamOf(on, 0).intensity);
});

test('only someone in front of a car is dazzled, by the high beam far more', () => {
  assert.equal(glareOf('high', 1, -0.5), 0);
  assert.equal(glareOf('low', 0, 1), 0, 'low beams do not dazzle by day');
  assert.ok(glareOf('high', 1, 1) > 2 * glareOf('low', 1, 1));
  assert.ok(glareOf('high', 0, 1) > 0.4, 'a flash shows by day');
  assert.ok(GLARE.high > GLARE.low);
  assert.equal(glareOf('off', 1, 1), 0);
  assert.equal(beamOf('off', 1).intensity, 0);
});

test('the own high beam lights the far road, without a white wall before the driver', () => {
  const onRoad = (lights, metres) => { const { intensity } = shapedBeam(lights, 1), below = 0.65 / metres; return intensity * Math.exp(-below * (lights === 'high' ? HIGH_FALL : LOW_FALL)) / metres ** 1.5; };
  for (const near of [4, 6, 8]) assert.ok(onRoad('high', near) <= onRoad('low', near) * 1.05, `${near} m`);
  for (const far of [40, 60]) assert.ok(onRoad('high', far) > onRoad('low', far) * 1.15, `${far} m`);
  // The high beam is as high as the eye, so as much of it in the air would hide far more.
  assert.ok(AIR_GLOW.high < AIR_GLOW.low);
});

test('reverse lamps are a weak glow at night, and their glass is weaker than a brake lamp', () => {
  assert.equal(reverseGlow(0), 0);
  assert.ok(reverseGlow(1) > 0 && reverseGlow(1) <= beamOf('low', 1).intensity * 0.015);
  assert.ok(LAMP_LIGHT.reversing < LAMP_LIGHT.braking);
});

test('the headlights do not know about the gear, so they stay the same in reverse', () => {
  const source = readFileSync(new URL('./VehicleLights.tsx', import.meta.url), 'utf8');
  const beams = source.slice(source.indexOf('beams.current.forEach'), source.indexOf('uReverse'));
  assert.ok(beams.includes('beam.intensity') && !/gear|revers/i.test(beams));
});
