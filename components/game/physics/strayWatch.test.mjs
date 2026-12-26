import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { betweenWays, CLIMB_LENGTH, climbFrame, outsideClimb, TURNAROUND } from '../environment/climb.ts';
import { ROUTE_LENGTH, routeFrame } from '../environment/route.ts';
import { bandAt, plazaExtra, SPLIT } from '../environment/toll.ts';
import { nearestLoopPoint, ROAD_WIDTH } from '../environment/track.ts';
import { RouteTracker } from './routeTracker.ts';
import { StrayWatch } from './strayWatch.ts';

const DT = 0.1, STILL = { x: 0, z: 0 };
/** Seconds until the car is brought back, or Infinity. */
function wait(tracker, position, seconds = 5) {
  const watch = new StrayWatch();
  for (let t = DT; t <= seconds; t += DT) {
    tracker.follow(position, STILL, 0, DT);
    if (watch.step(tracker.off, DT, position)) return t;
  }
  return Infinity;
}

test('never on the road, wherever the tracker thought the car was', () => {
  let farthest = 0;
  for (let d = 0; d < ROUTE_LENGTH; d += 10) for (const offset of [-8, 0, 8]) {
    const { point, right } = routeFrame(d), position = point.addScaledVector(right, offset).setY(point.y + 0.6);
    // Its own place, and one on another leg or far away.
    for (const from of [d, (d + 700) % ROUTE_LENGTH, (d + 9000) % ROUTE_LENGTH]) {
      const tracker = new RouteTracker(from);
      tracker.follow(position, STILL, 0, DT);
      farthest = Math.max(farthest, tracker.off);
    }
  }
  console.log(`on the road at most ${farthest.toFixed(1)} m off`);
  assert.ok(farthest < 50, `${farthest}`);
});

test('never while driving through the join, in every pairing', () => {
  const ends = [d => CLIMB_LENGTH - d, d => CLIMB_LENGTH + d, d => ROUTE_LENGTH - d];
  for (const a of ends) for (const b of ends) if (a !== b) {
    const tracker = new RouteTracker(a(200)), watch = new StrayWatch();
    for (let d = -200; d <= 200; d += 1) {
      const at = d < 0 ? a(-d) : b(d || 0.01);
      tracker.follow(routeFrame(at).point, STILL, 0, DT);
      assert.ok(!watch.step(tracker.off, DT) && tracker.off < 50, `${at}`);
    }
  }
});

test('never on the turning area at the lower end', () => {
  const { point, tangent, right } = climbFrame(0);
  for (let a = 0; a < Math.PI * 2; a += 0.2)
    assert.equal(wait(new RouteTracker(20), point.clone().addScaledVector(tangent, TURNAROUND * Math.cos(a)).addScaledVector(right, TURNAROUND * Math.sin(a))), Infinity);
});

test('a car that rolled down the hillside comes back after two to three seconds', () => {
  const { point } = climbFrame(0);
  for (const [x, y, z] of [[-47, -43, -203], [10, -27, 5], [-60, -40, 30]]) {
    const seconds = wait(new RouteTracker(5), point.clone().add(new Vector3(x, y, z)));
    assert.ok(seconds >= 2 && seconds <= 3, `${seconds} s`);
  }
});

test('a moment far off is forgiven', () => {
  const watch = new StrayWatch();
  for (let i = 0; i < 100; i++) assert.equal(watch.step(i % 15 ? 90 : 10, DT), false);
});

const HALF = ROAD_WIDTH / 2;
/** Horizontal metres to the nearest pavement of the climb, the loop or the turning area. */
const outside = ({ x, z }) => Math.min(outsideClimb(x, z), nearestLoopPoint(x, z).away - HALF);
const beside = (d, offset, below = 0) => {
  const { point, right } = routeFrame(d);
  return point.addScaledVector(right, offset).setY(point.y - below);
};

test('a car lying still outside the barriers comes back after about four seconds', () => {
  let checked = 0;
  for (const [d, sides] of [[11200, [-1]], [13150, [-1, 1]], [18000, [-1, 1]]]) for (const side of sides) for (const away of [15, 20, 27, 33]) {
    const position = beside(d, side * away, 5);
    // Between two legs the other road may be the closer one.
    if (outside(position) < 4) continue;
    const seconds = wait(new RouteTracker(d), position, 8);
    assert.ok(seconds >= 3.5 && seconds <= 4.6, `${d} ${side * away}: ${seconds} s`);
    checked++;
  }
  assert.ok(checked >= 17, `${checked} places`);
});

test('a car lying on the ground between the two ways comes back too', () => {
  const { point, right } = climbFrame(6440);
  point.addScaledVector(right, -bandAt(6440) / 2);
  assert.ok(wait(new RouteTracker(6440), point) < 4.5);
});

test('a car standing on any pavement or shoulder is left alone', () => {
  for (let d = 0; d < ROUTE_LENGTH; d += 60) for (const offset of [-HALF, 0, HALF]) {
    const position = beside(d, offset, -0.6), watch = new StrayWatch();
    // The planted ground between the two ways is no pavement.
    if (betweenWays(position.x, position.z) > 0) continue;
    // Even when the tracker holds a leg some metres away.
    for (let t = 0; t < 9; t += 0.5) assert.equal(watch.step(40, 0.5, position), false, `${d} ${offset}`);
  }
  const { point, tangent, right } = climbFrame(0);
  for (let a = 0; a < Math.PI * 2; a += 0.2) for (const r of [0.6, 1]) {
    const position = point.clone().addScaledVector(tangent, r * TURNAROUND * Math.cos(a)).addScaledVector(right, r * TURNAROUND * Math.sin(a));
    assert.equal(wait(new RouteTracker(20), position, 12), Infinity);
  }
});

test('a car leaning on the barrier is left alone', () => {
  for (const side of [-1, 1]) assert.equal(wait(new RouteTracker(18000), beside(18000, side * (HALF + 0.5)), 12), Infinity);
});

test('a car lying against the outside of the barrier is brought back', () => {
  // The divided climb is wider than the loop.
  for (const [distance, wider] of [[3200, SPLIT], [18000, 0]]) for (const side of [-7.5, 7.5, -8.2, 8.2]) { const aside = side + Math.sign(side) * (wider && plazaExtra(distance, side)); assert.ok(wait(new RouteTracker(distance), beside(distance, aside)) < 4.6, `${aside} m beside ${distance}`); }
});

/** Whether a car moving beside the road at 18,000 m is ever brought back within 20 s. */
const moving = path => {
  const watch = new StrayWatch();
  for (let t = 0; t < 20; t += DT) if (watch.step(25, DT, path(t))) return t;
  return null;
};

test('never while it is being driven back, however slowly, or while it falls', () => {
  assert.equal(moving(t => beside(18000, -28 + 0.8 * t, 4)), null);
  // On the outer side of the bend; the inner side hardly moves.
  assert.equal(moving(t => beside(18000 + 0.8 * t, 28, 4)), null);
  assert.equal(moving(t => beside(18000, 28, -30 + 4.9 * (t % 4) ** 2)), null, 'in the air');
  // It lies still for three seconds, then drives on.
  assert.equal(moving(t => beside(18000 + 6 * Math.max(0, (t % 5) - 3), 28, 4)), null);
});

test('spinning wheels and rocking on the spot do not count as driving', () => {
  const seconds = moving(t => beside(18000 + 0.4 * Math.sin(t * 5), 25, 4));
  assert.ok(seconds !== null && seconds < 5, `${seconds}`);
});

test('the wait starts again after a recovery', () => {
  const watch = new StrayWatch(), position = beside(18000, 25, 4);
  for (let t = 0; t < 3; t += DT) assert.equal(watch.step(25, DT, position), false);
  watch.clear();
  for (let t = 0; t < 3; t += DT) assert.equal(watch.step(25, DT, position), false);
});
