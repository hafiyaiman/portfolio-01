import test from 'node:test';
import assert from 'node:assert/strict';
import { DIALS, gearName, glow, lampsOf, needleTurn, wheelTurn } from './dials.ts';

test('a needle goes clockwise from the low end to the high end, and no farther', () => {
  for (const dial of Object.values(DIALS)) {
    const { from, to } = dial;
    assert.ok(needleTurn(dial, from) > needleTurn(dial, (from + to) / 2) && needleTurn(dial, (from + to) / 2) > needleTurn(dial, to));
    assert.equal(needleTurn(dial, to * 3 + 1), needleTurn(dial, to));
    assert.equal(needleTurn(dial, from - 5), needleTurn(dial, from));
    assert.equal(needleTurn(dial, NaN), needleTurn(dial, from));
  }
});

test('half way round the speedometer the needle points straight up', () => {
  const speed = { from: 0, to: 220 };
  assert.ok(Math.abs(needleTurn(speed, (speed.from + speed.to) / 2)) < 1e-9);
});

test('gears are shown as on the dial of the screen', () => assert.deepEqual([-1, 0, 1, 6].map(gearName), ['R', 'N', '1', '6']));

test('the steering wheel turns with the front wheels, the same way', () => {
  assert.ok(wheelTurn(0.3) > 0.5 && wheelTurn(-0.3) < -0.5);
  assert.equal(wheelTurn(0), 0);
});

test('the lamps tell what the car does', () => {
  const car = { handbrake: false, highBeam: false };
  assert.equal(lampsOf(car), 0);
  const each = Object.keys(car).map(key => lampsOf({ ...car, [key]: true }));
  assert.equal(new Set(each).size, 2);
  assert.equal(lampsOf({ handbrake: true, highBeam: true }), each.reduce((a, b) => a | b));
});

test('with the lamps off at night the cabin stays dark, and the dials go out', () => {
  const surface = { day: 0.1, night: 0.005 }, dial = { day: 0.35, night: 0.9, unlit: 0.08 };
  for (const lightsOff of [false, true]) {
    assert.equal(glow(surface, 1, lightsOff), surface.night);
    assert.equal(glow(surface, 0, lightsOff), surface.day);
    assert.equal(glow(dial, 0, lightsOff), dial.day);
  }
  assert.equal(glow(dial, 1, false), dial.night);
  assert.equal(glow(dial, 1, true), dial.unlit);
});
