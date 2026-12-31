import test from 'node:test';
import assert from 'node:assert/strict';
import { CalmView } from './calmView.ts';

const dt = 1 / 60, DEGREE = Math.PI / 180, wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
/** The heading of the camera while the car turns round once in 2 s, on a road that turns too. */
function spin(view, { from = 0, bend = 0 } = {}) {
  const seen = [];
  for (let time = 0; time <= 2; time += dt) { const share = time / 2; seen.push(view.step(wrap(from + bend * time + 2 * Math.PI * share * share * (3 - 2 * share)), true, dt)); }
  return seen;
}

test('the camera keeps its heading while the car spins', () => {
  for (const from of [0, 3, -3]) for (const bend of [0, 0.5, -0.5]) {
    const seen = spin(new CalmView(), { from, bend });
    assert.ok(seen.every(heading => Math.abs(wrap(heading - from)) < 20 * DEGREE), `from ${from}`);
  }
});

test('after the spin it turns to the way of the car without a jump, also in a bend', () => {
  const view = new CalmView(), end = 1;
  let before = spin(view, { bend: end / 2 }).at(-1), heading = end;
  for (let time = 0; time < 2; time += dt) {
    heading += 0.5 * dt;
    const now = view.step(wrap(heading), false, dt);
    assert.ok(Math.abs(wrap(now - before)) < 6 * DEGREE, `${wrap(now - before) / DEGREE} degrees in a frame`);
    before = now;
  }
  assert.ok(Math.abs(wrap(before - heading)) < DEGREE);
});

test('a car that does not spin, or was put somewhere, is followed exactly', () => {
  const view = new CalmView();
  for (const heading of [0, 1, -3, 3]) assert.equal(view.step(heading, false, dt), heading);
  spin(view, { bend: 0.5 });
  view.clear();
  assert.equal(view.step(2, false, dt), 2);
});
