import assert from 'node:assert/strict';
import test from 'node:test';
import { slipOf } from './judge.ts';
import { NUDGE, Nudge } from './nudge.ts';

const dt = 1 / 120, free = () => false;
const car = (x, vx = 0, yaw = 0, vz = 13) => ({ x, z: 0, yaw, vx, vz });
/** Holds two cars against each other for `seconds` and adds up the push. */
function lean(own, partner, seconds, blocked = free, nudge = new Nudge()) {
  let x = 0, z = 0;
  for (let t = 0; t < seconds; t += dt) { const push = nudge.step(own, partner, dt, blocked); if (push) { x += push.x; z += push.z; } }
  return { x, z, nudge };
}

test('no push without a touch', () => {
  const { x, z, nudge } = lean(car(0), car(2), 1);
  assert.deepEqual([x, z, nudge.touching, nudge.touches], [0, 0, false, 0]);
});

test('a hard hit pushes away from the partner, and only lightly', () => {
  const { x, nudge } = lean(car(0), car(1.5, -6), 0.4);
  assert.ok(x < 0 && -x <= NUDGE.most + NUDGE.back * 0.4 + 1e-9, `${x}`);
  assert.ok(nudge.touching && nudge.touches === 1 && nudge.strength > 0.3);
});

test('leaning on for long gives no more than what comes back', () => {
  assert.ok(-lean(car(0), car(1.4, -3), 3).x <= NUDGE.most + NUDGE.back * 3 + 1e-9);
});

test('it turns the course of a car by a few degrees at most', () => {
  const own = car(0, 0, 0.6), { x, z } = lean(own, car(1.5, -8), 0.5);
  const turned = Math.abs(slipOf({ ...own, vx: own.vx + x, vz: own.vz + z }) - slipOf(own));
  assert.ok(turned < 6, `${turned} degrees`);
});

test('nothing is pushed into a barrier, or deeper into a wide slide', () => {
  assert.equal(lean(car(0), car(1.5, -6), 0.5, () => true).x, 0);
  const wide = car(0, 0, 1);
  for (const x of [1.4, -1.4]) {
    const push = new Nudge().step(wide, car(x, -Math.sign(x) * 4), dt, free);
    if (push) assert.ok(Math.abs(slipOf({ ...wide, vx: push.x, vz: 13 + push.z })) <= Math.abs(slipOf(wide)) + 1e-9);
  }
});
