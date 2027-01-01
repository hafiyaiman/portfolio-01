import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { ClearView } from './clearView.ts';

const box = { half: 2.2, wide: 0.9, roof: 1.3, yaw: 0 }, car = new Vector3();
const open = { ground: () => 0, free: () => 1, tunnel: camera => camera };
/** From the camera to the nearest side of the car, seen from above, or to its roof. */
const away = ({ x, y, z }) => Math.hypot(Math.max(0, Math.abs(x) - box.wide), Math.max(0, Math.abs(z) - box.half), Math.max(0, y - box.roof));
const settle = (view, wanted, probes, frames = 60) => { let at, room; for (let i = 0; i < frames; i++) { at = wanted.clone(); room = view.fit(at, car, box, Math.PI, probes, 1 / 60); } return { at, room }; };
/** A wall across x. */
const wall = x => (from, to) => to.x <= x ? 1 : (x - from.x) / (to.x - from.x);

test('on the open road the camera is left alone', () => {
  const wanted = new Vector3(4, 1.2, -6), { at, room } = settle(new ClearView(), wanted, open);
  assert.ok(at.equals(wanted) && room);
});

test('it stands over a slope, never in it', () => {
  const ground = (x, y, z) => -z * 0.3, { at, room } = settle(new ClearView(), new Vector3(0, 0.5, -6), { ...open, ground });
  assert.ok(room && at.y - ground(at.x, at.y, at.z) >= 0.35 - 1e-9);
});

test('a wall at the side turns it back behind the car', () => {
  const wanted = new Vector3(7, 1.2, -2), { at, room } = settle(new ClearView(), wanted, { ...open, free: wall(3) }, 360);
  assert.ok(room && at.x < 3 && at.z < -3 && away(at) >= 0.8, `${at.toArray()}`);
  assert.ok(Math.abs(Math.hypot(at.x, at.z) - Math.hypot(7, 2)) < 1.5, 'it does not come nearer than it must');
});

test('it never stands right against a wall', () => {
  // Free of the wall by a hand's breadth.
  const { at, room } = settle(new ClearView(), new Vector3(2.9, 1.2, -5), { ...open, free: wall(3) }, 360);
  // Half a metre along the line of sight, which meets the wall at a slant.
  assert.ok(room && at.x <= 2.8, `${at.x}`);
});

test('under a low roof it comes nearer, but never in', () => {
  const tunnel = (camera, from) => camera.distanceTo(from) > 4 ? camera.sub(from).setLength(4).add(from) : camera, { at, room } = settle(new ClearView(), new Vector3(0, 2.4, -8), { ...open, tunnel });
  assert.ok(room && at.distanceTo(new Vector3(0, box.roof, 0)) <= 4 + 1e-6 && away(at) >= 0.8, `${at.toArray()}`);
});

test('a wanted place in the car is moved out of it', () => {
  const { at } = settle(new ClearView(), new Vector3(0, 0.6, -2), open);
  assert.ok(away(at) >= 0.8 - 1e-9);
});

test('no room at all is said', () => {
  assert.equal(settle(new ClearView(), new Vector3(0, 2, -8), { ...open, free: () => 0.1 }).room, false);
});

test('it gives way at once and comes back slowly', () => {
  const view = new ClearView(), wanted = new Vector3(7, 1.2, -2), blocked = { ...open, free: wall(3) };
  settle(view, wanted, open);
  assert.ok(settle(view, wanted, blocked, 7).at.x < 3, 'within a tenth of a second');
  const before = settle(view, wanted, blocked).at, after = settle(view, wanted, open, 1).at;
  assert.ok(before.distanceTo(after) < 0.3, `${before.distanceTo(after)}`);
  assert.ok(settle(view, wanted, open, 420).at.distanceTo(wanted) < 0.1);
});

test('it asks for few rays', () => {
  let asked = 0;
  const count = { ground: () => (asked++, 0), free: () => (asked++, 1), tunnel: camera => camera };
  const view = new ClearView();
  for (let i = 0; i < 60; i++) { asked = 0; view.fit(new Vector3(4, 1.2, -6), car, box, Math.PI, count, 1 / 60); assert.ok(asked <= 4, `${asked}`); }
  for (let i = 0; i < 60; i++) { asked = 0; view.fit(new Vector3(7, 1.2, -2), car, box, Math.PI, { ...count, free: (from, to) => (asked++, wall(3)(from, to)) }, 1 / 60); assert.ok(asked <= 8, `${asked}`); }
});
