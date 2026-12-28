import test from 'node:test';
import assert from 'node:assert/strict';
import { LAMP_LIGHT } from './carFit.ts';
import { beamOf, GLARE, glareOf, joined, reverseBeamOf } from './headlights.ts';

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

test('reverse lamps are a weak, short glow, and the headlights stay on in front', () => {
  for (const night of [0, 1]) {
    const back = reverseBeamOf(night), low = beamOf('low', night), front = joined(low);
    assert.ok(back.intensity > 0 && back.intensity <= low.intensity * 0.015, `${back.intensity} of ${low.intensity}`);
    assert.ok(back.distance <= 14, 'it ends a few metres behind the car');
    assert.ok(back.angle > low.angle * 2 && back.penumbra === 1, 'wide, without an edge');
    assert.equal(front.intensity, low.intensity * 2, 'one beam for both headlights');
    assert.equal(front.out, 0);
  }
  assert.equal(joined(beamOf('off', 1)).intensity, 0);
  assert.ok(LAMP_LIGHT.reversing < LAMP_LIGHT.braking, 'the glass glows less than a brake lamp');
});
