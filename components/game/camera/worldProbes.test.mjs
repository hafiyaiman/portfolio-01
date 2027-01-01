import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { R } from '../physics/climbDriver.mjs';
import { ClearView } from './clearView.ts';
import { probesOf } from './worldProbes.ts';

const box = { half: 2.2, wide: 0.9, roof: 1.3, yaw: 0 }, road = new Vector3();
/** Blocks as [half sizes, middle, friction]. */
function build(...blocks) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  for (const [half, middle, friction = 0.85] of blocks) world.createCollider(R.ColliderDesc.cuboid(...half).setTranslation(...middle).setFriction(friction));
  world.step();
  return probesOf({ world, rapier: R }, road);
}
const floor = [[50, 0.5, 50], [0, -0.5, 0]];
const settle = (probes, wanted) => { const view = new ClearView(); let at, room; for (let i = 0; i < 360; i++) { at = wanted.clone(); room = view.fit(at, road, box, Math.PI, probes, 1 / 60); } return { at, room }; };

test('in a car park it stays under the ceiling', () => {
  // The next storey is 3.6 m up, its slab 0.35 m thick.
  const probes = build(floor, [[50, 0.175, 50], [0, 3.425, 0]]);
  for (const y of [0.5, 1.2, 2.4, 2.8]) {
    const wanted = new Vector3(0, y, -7.5), { at, room } = settle(probes, wanted);
    assert.ok(room && at.distanceTo(wanted) < 1e-6, `${y}: ${at.toArray()}`);
  }
});

test('behind the crest of a slope it stands before the ground or on it, never in it', () => {
  const { at } = settle(build(floor, [[5, 0.4, 2], [0, 0.4, -7]]), new Vector3(0, 0.5, -6));
  assert.ok(at.z > -5 || at.y >= 0.8 + 0.35 - 1e-4, `${at.toArray()}`);
});

test('a rail does not count, a wall does', () => {
  const at = new Vector3(6, 1, 0), eye = new Vector3(0, 1.3, 0);
  assert.equal(build(floor, [[0.1, 0.7, 50], [3, 0.7, 0], 0.25]).free(eye, at.setY(0.6)), 1);
  const wall = build(floor, [[0.1, 4, 50], [3, 4, 0], 0.25]).free(eye, at);
  assert.ok(Math.abs(wall - 2.9 / 6) < 0.01, `${wall}`);
  // Ground behind a rail still counts.
  const both = build(floor, [[0.1, 0.7, 50], [3, 0.7, 0], 0.25], [[0.1, 1, 50], [4.5, 1, 0]]).free(eye, at);
  assert.ok(Math.abs(both - 4.4 / 6) < 0.01, `${both}`);
});
