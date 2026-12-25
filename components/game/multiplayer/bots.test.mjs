import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { routeFrame } from '../environment/route.ts';
import { botState } from './bots.ts';

test('a test driver moves the way its speed says and stands on the road', () => {
  for (const time of [1000, 5000, 9000]) {
    const a = botState(2, 4000, time), b = botState(2, 4000, time + 10);
    const moved = new Vector3().fromArray(b.position).sub(new Vector3().fromArray(a.position)).divideScalar(0.01);
    assert.ok(moved.distanceTo(new Vector3().fromArray(a.velocity)) < 0.5, `${time}`);
    const road = routeFrame(a.routeDistance).point;
    assert.ok(new Vector3().fromArray(a.position).distanceTo(road) < 5);
    assert.ok(Math.abs(a.position[1] - road.y - 0.47) < 0.6);
  }
});

test('test drivers slide', () => {
  let widest = 0;
  for (let time = 0; time < 12_000; time += 100) {
    const { rotation, velocity } = botState(1, 4000, time);
    const nose = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(rotation));
    widest = Math.max(widest, nose.angleTo(new Vector3().fromArray(velocity)) * 180 / Math.PI);
  }
  assert.ok(widest > 20 && widest < 50, `${widest}`);
});
