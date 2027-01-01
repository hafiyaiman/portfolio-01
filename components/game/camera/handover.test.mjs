import test from 'node:test';
import assert from 'node:assert/strict';
import { GivingBack, ResetHold } from './handover.ts';

const now = { holds: false, paused: false, drift: true, far: false, dt: 1 / 60 };

test('the view turns over in 0.8 seconds once the drift camera lets go', () => {
  const back = new GivingBack();
  assert.equal(back.step(now), 1, 'nothing to turn before it was held');
  back.step({ ...now, holds: true });
  const parts = Array.from({ length: 60 }, () => back.step(now));
  assert.ok(parts[0] < 0.01 && parts[24] > 0.4 && parts[24] < 0.6 && parts[50] === 1);
  parts.forEach((part, i) => { if (i) assert.ok(part >= parts[i - 1]); });
});

test('from far away it cuts', () => {
  const back = new GivingBack();
  back.step({ ...now, holds: true });
  assert.equal(back.step({ ...now, far: true }), 1);
  assert.equal(back.cut, true);
  back.step(now);
  assert.equal(back.cut, false, 'once');
});

test('another camera chosen in pause is there at once, and nothing turns after it', () => {
  const back = new GivingBack();
  back.step({ ...now, holds: true });
  assert.equal(back.step({ ...now, paused: true, drift: false }), 1);
  assert.equal(back.cut, true);
  assert.equal(back.step({ ...now, drift: false }), 1);
  assert.equal(back.cut, false);
});

test('a pause in a drift style changes nothing', () => {
  const back = new GivingBack();
  back.step({ ...now, holds: true });
  back.step({ ...now, holds: true, paused: true });
  assert.ok(back.step(now) < 0.01, 'the turn is still to come');
});

test('a reset holds until the car has been put in its place', () => {
  const hold = new ResetHold();
  assert.equal(hold.step(1 / 144), true, 'at the start');
  for (let i = 0; i < 20; i++) hold.step(1 / 144);
  assert.equal(hold.step(1 / 144), false);
  hold.ask();
  // A step of the physics is 1/120 s and may fall in one of the next frames.
  for (let i = 0; i < 4; i++) assert.equal(hold.step(1 / 240), true);
  for (let i = 0; i < 20; i++) hold.step(1 / 240);
  assert.equal(hold.step(1 / 240), false);
  hold.ask();
  assert.equal(hold.step(1), true, 'a slow frame does not use it up');
});
