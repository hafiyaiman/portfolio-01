import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH, climbFrame } from '../environment/climb.ts';
import { drivingFrame, ROUTE_LENGTH, routeFrame, START_POINTS } from '../environment/route.ts';
import { downAt, LAYBYS, SPLIT, WALL } from '../environment/toll.ts';
import { RouteTracker } from './routeTracker.ts';

const STEP = 3, SPEED = 30;
/** Drives the centreline (or beside it) and returns the largest distance error. */
function drive(tracker, from, to, offset = 0) {
  const sign = Math.sign(to - from);
  let worst = 0;
  for (let d = from; sign * (to - d) > 0; d += sign * STEP) {
    const { point, tangent, right } = routeFrame(d);
    tracker.follow(point.addScaledVector(right, offset), tangent.multiplyScalar(sign * SPEED), SPEED, STEP / SPEED);
    worst = Math.max(worst, Math.abs(tracker.distance - d));
  }
  return worst;
}
const facing = (frame, d) => frame.tangent.dot(routeFrame(d).tangent);

test('distance follows the car up the climb, through the join and round the loop', () => {
  const tracker = new RouteTracker(60);
  assert.ok(drive(tracker, 60, CLIMB_LENGTH - 40) < 1);
  assert.ok(drive(tracker, CLIMB_LENGTH - 40, CLIMB_LENGTH + 40) < 14);
  assert.ok(drive(tracker, CLIMB_LENGTH + 40, ROUTE_LENGTH - 40) < 1);
  assert.equal(tracker.direction, 1);
  const { point, tangent } = routeFrame(ROUTE_LENGTH + 60);
  for (let d = ROUTE_LENGTH - 40; d < ROUTE_LENGTH + 60; d += STEP) {
    const f = routeFrame(d);
    tracker.follow(f.point, f.tangent.multiplyScalar(SPEED), SPEED, STEP / SPEED);
  }
  assert.ok(Math.abs(tracker.distance - CLIMB_LENGTH - 60) < 6, 'a second lap starts at the join again');
  assert.ok(tangent && point);
});

test('driving down from the loop finds the climb', () => {
  const tracker = new RouteTracker(CLIMB_LENGTH + 250);
  tracker.direction = -1;
  drive(tracker, CLIMB_LENGTH + 250, CLIMB_LENGTH - 60);
  assert.ok(Math.abs(tracker.distance - CLIMB_LENGTH + 60) < 6);
  assert.ok(drive(tracker, CLIMB_LENGTH - 60, 10) < 1);
  assert.equal(tracker.direction, -1);
});

test('positions beside the road keep the distance', () => {
  for (const offset of [-8, 8]) assert.ok(drive(new RouteTracker(60), 60, CLIMB_LENGTH - 60, offset) < 12);
});

test('turning round is noticed, reversing is not', () => {
  const tracker = new RouteTracker(3000), { point, tangent } = routeFrame(3000);
  for (let i = 0; i < 30; i++) tracker.follow(point, tangent.clone().multiplyScalar(-5), -5, 0.1);
  assert.equal(tracker.direction, 1);
  for (let i = 0; i < 30; i++) tracker.follow(point, tangent.clone().multiplyScalar(-5), 5, 0.1);
  assert.equal(tracker.direction, -1);
});

test('recovery keeps the direction of travel, uphill and downhill', () => {
  for (const d of [900, 8400, CLIMB_LENGTH - 6, CLIMB_LENGTH + 30, CLIMB_LENGTH + 5000]) for (const direction of [1, -1]) {
    const tracker = new RouteTracker(d);
    tracker.direction = direction;
    const { point } = drivingFrame(d, direction), { right } = routeFrame(d), back = tracker.recover(point.clone().addScaledVector(right, direction * 4));
    assert.ok(Math.hypot(back.point.x - point.x, back.point.z - point.z) < 6, `${d}`);
    assert.ok(facing(back, d) * direction > 0.8, `${d} faces the wrong way`);
  }
  const end = new RouteTracker(5);
  end.direction = -1;
  assert.ok(facing(end.recover(climbFrame(5).point), 5) > 0.9, 'faces the road at the closed lower end');
});

test('in a race recovery faces the way of the race, after a spin and from the other side of the wall', () => {
  for (const way of [1, -1]) for (let d = 100; d < CLIMB_LENGTH - 20; d += 60) {
    const { point, tangent, right } = routeFrame(d), other = point.clone().addScaledVector(right, way > 0 ? downAt(d) : SPLIT), own = drivingFrame(d, way).point;
    const tracker = new RouteTracker(d);
    tracker.place(d, way);
    for (let i = 0; i < 12; i++) tracker.follow(other, { x: -way * tangent.x * 10, z: -way * tangent.z * 10 }, 10, 0.1);
    const back = tracker.recover(other, way);
    assert.ok(facing(back, back.distance) * way > 0.8, `${d} faces the wrong way`);
    assert.ok(back.point.distanceTo(own) < 6, `${d}: on its own side`);
    assert.equal(tracker.direction, way);
  }
});

test('a car goes back to its own side of the wall, whichever way it faces', () => {
  const places = [...LAYBYS.map(({ side, from, to }) => [(from + to) / 2, side]), [6440, 1], [6440, -1], [2924, 1], [2924, -1]];
  for (const [d, side] of places) for (const way of [1, -1]) {
    const tracker = new RouteTracker(d), { point, right, tangent } = climbFrame(d);
    tracker.place(d, way);
    const at = point.addScaledVector(right, side > 0 ? SPLIT : downAt(d)), own = drivingFrame(d, side).point;
    assert.equal(tracker.placeOf(at, tangent.clone().multiplyScalar(way)).direction, side, `${d}: the garage`);
    tracker.place(d, way);
    assert.ok(tracker.recover(at).point.distanceTo(own) < 3, `${d}: recovery`);
  }
  // Across a gap cars turn round, so there the way they face counts.
  const gap = WALL.gaps[1], tracker = new RouteTracker(gap), { point, tangent } = climbFrame(gap);
  for (const way of [1, -1]) assert.equal(tracker.placeOf(point, tangent.clone().multiplyScalar(way)).direction, way);
});

test('recovery takes the leg at the height of the car', () => {
  let checked = 0;
  const stops = Array.from({ length: Math.floor(CLIMB_LENGTH / 12) }, (_, i) => climbFrame(i * 12).point);
  for (let i = 0; i < stops.length; i++) for (let j = i + 15; j < stops.length; j++) {
    const low = stops[i], high = stops[j];
    if (Math.hypot(low.x - high.x, low.z - high.z) > 34 || Math.abs(low.y - high.y) < 5) continue;
    const between = low.clone().lerp(high, 0.6).setY(low.y);
    // It fell from the upper leg to the lower one.
    assert.ok(Math.abs(new RouteTracker(j * 12).recover(between).distance - i * 12) < 60);
    const tracker = new RouteTracker(j * 12);
    tracker.follow(between.setY(high.y), { x: 0, z: 0 }, 0, 0.1);
    assert.ok(Math.abs(tracker.distance - j * 12) < 60);
    checked++;
  }
  assert.ok(checked > 10, `${checked} pairs`);
});

test('a car far from every road still finds one', () => {
  const tracker = new RouteTracker(START_POINTS.gohtong.distance), lost = routeFrame(3000).point;
  lost.x += 900; lost.y -= 200;
  tracker.follow(lost, { x: 0, z: 0 }, 0, 0.1);
  assert.ok(tracker.recover(lost).point.distanceTo(lost) < 1500);
  tracker.place(ROUTE_LENGTH + 500);
  assert.ok(Math.abs(tracker.distance - CLIMB_LENGTH - 500) < 1e-6);
});
