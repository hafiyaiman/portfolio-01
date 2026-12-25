import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH, climbSurfaceAt } from '../environment/climb.ts';
import { ROUTE_LENGTH, routeFrame } from '../environment/route.ts';
import { roadSurfaceHeightAt } from '../environment/track.ts';
import { RouteTracker } from './routeTracker.ts';

// The climb and the end of the lap both run into the start of the loop.
const CLIMB = s => CLIMB_LENGTH + Math.min(-0.01, s), LAP = s => ROUTE_LENGTH + Math.min(-0.01, s), LOOP = s => CLIMB_LENGTH + s;
const at = (arm, s) => (s < 0 ? arm(s) : LOOP(s));

/** The car on the pavement, `offset` metres right of the centreline. */
function onRoad(distance, offset) {
  const { point, right } = routeFrame(distance), p = point.addScaledVector(right, offset);
  p.y = 0.5 + (distance < CLIMB_LENGTH ? climbSurfaceAt(distance, p.x, p.z) : roadSurfaceHeightAt(p.x, p.z));
  return p;
}

const LINES = {
  ...Object.fromEntries([-5, -2.5, 0, 2.5, 5].map(o => [`${o} m`, () => o])),
  'a slide from left to right': s => 5 * Math.sin(s / 9),
  'a slide from right to left': s => -5 * Math.sin(s / 9),
};

/** Drives `from` to `to`, metres after the join, and lists what the tracker read. `backwards` drives in reverse gear. */
function drive(tracker, arm, from, to, line, speed, backwards = false) {
  const dt = 0.1, along = Math.sign(to - from), read = [];
  let last = onRoad(at(arm, from), line(from));
  for (let s = from + along * speed * dt; along * (to - s) > 0; s += along * speed * dt) {
    const position = onRoad(at(arm, s), line(s)), velocity = position.clone().sub(last).divideScalar(dt);
    tracker.follow(position, velocity, backwards ? -speed : speed, dt);
    read.push({ s, distance: tracker.distance, error: tracker.distance - at(arm, s), position });
    last = position;
  }
  return read;
}
const each = visit => { for (const [name, line] of Object.entries(LINES)) for (const speed of [4, 15, 30, 45]) visit(line, speed, `${name} at ${speed} m/s`); };
/** Both arms end at the join, so within a car length of it either name is right. */
const wrong = (read, limit = 5) => read.filter(r => Math.abs(r.error) > limit && !(Math.abs(r.s) < 4 && Math.min(Math.abs(r.distance - CLIMB_LENGTH), ROUTE_LENGTH - r.distance) < 6));
const show = r => r.map(({ s, distance }) => `${s.toFixed(0)}: ${distance.toFixed(0)}`).join(', ');

test('driving up through the join, the reading never leaves the arm the car is on', () => {
  each((line, speed, name) => {
    for (const arm of [CLIMB, LAP]) {
      const read = drive(new RouteTracker(arm(-150)), arm, -150, 150, line, speed);
      assert.equal(show(wrong(read)), '', `${name}, from ${arm(-150).toFixed(0)}`);
    }
  });
});

test('from the climb the reading only grows, by about what was driven', () => {
  each((line, speed, name) => {
    const read = drive(new RouteTracker(CLIMB(-150)), CLIMB, -150, 150, line, speed);
    for (let i = 1; i < read.length; i++) {
      const step = read[i].distance - read[i - 1].distance;
      assert.ok(step > -2 && step < speed * 0.1 * 1.6 + 3, `${name}: ${step.toFixed(1)} m at ${read[i].s.toFixed(0)}`);
    }
  });
});

test('driving down from the loop reads the climb at once', () => {
  each((line, speed, name) => {
    const tracker = new RouteTracker(LOOP(150));
    tracker.place(LOOP(150), -1);
    assert.equal(show(wrong(drive(tracker, CLIMB, 150, -150, line, speed))), '', name);
    assert.equal(tracker.direction, -1);
  });
});

test('driving down onto the end of the lap changes over once, where the arms part', () => {
  let latest = 0;
  each((line, speed, name) => {
    const tracker = new RouteTracker(LOOP(150));
    tracker.place(LOOP(150), -1);
    const read = drive(tracker, LAP, 150, -150, line, speed), late = wrong(read);
    latest = Math.max(latest, ...late.map(r => -r.s));
    assert.ok(late.every(r => r.s < 0 && r.s > -25), `${name}: ${show(late)}`);
    const jumps = read.filter((r, i) => i && Math.abs(r.distance - read[i - 1].distance) > 1000);
    assert.equal(jumps.length, 1, `${name}: ${show(jumps)}`);
  });
  console.log(`the end of the lap is read ${latest.toFixed(0)} m past the join at the latest`);
});

test('a car that reverses through the join goes back to the arm it came from', () => {
  each((line, speed, name) => {
    for (const arm of [CLIMB, LAP]) for (const turn of [2, 12, 40]) {
      const tracker = new RouteTracker(arm(-100));
      drive(tracker, arm, -100, turn, line, speed);
      const read = drive(tracker, arm, turn, -100, line, 4, true);
      assert.equal(show(wrong(read)), '', `${name}, ${turn} m past, from ${arm(-100).toFixed(0)}`);
      assert.equal(tracker.direction, 1);
    }
  });
});

test('a car that turns round between the arms is found on the other one', () => {
  for (const [arm, other] of [[CLIMB, LAP], [LAP, CLIMB]]) {
    const tracker = new RouteTracker(arm(-100));
    drive(tracker, arm, -100, -6, () => 0, 10);
    const read = drive(tracker, other, -6, -120, () => 0, 10);
    assert.equal(show(wrong(read).filter(r => r.s < -25)), '');
    assert.equal(tracker.direction, -1);
  }
});

test('recovery at the join keeps the arm the car was on, and its direction', () => {
  each((line, speed, name) => {
    for (const arm of [CLIMB, LAP]) for (const stop of [-60, -30, -20, -15, -10, -6, 3, 15]) {
      const tracker = new RouteTracker(arm(-120)), last = drive(tracker, arm, -120, stop, line, speed).at(-1);
      const back = tracker.recover(last.position), here = routeFrame(at(arm, last.s));
      assert.ok(Math.abs(back.distance - at(arm, last.s)) < 5 || Math.abs(last.s) < 4, `${name}, stopped at ${stop}: ${back.distance.toFixed(0)}`);
      assert.ok(back.tangent.dot(here.tangent) > 0.8, `${name}, stopped at ${stop}: faces elsewhere`);
    }
    const down = new RouteTracker(LOOP(150));
    down.place(LOOP(150), -1);
    const last = drive(down, CLIMB, 150, -15, line, speed).at(-1), back = down.recover(last.position);
    assert.ok(Math.abs(back.distance - at(CLIMB, last.s)) < 5, `${name}, down: ${back.distance.toFixed(0)}`);
    assert.ok(back.tangent.dot(routeFrame(back.distance).tangent) < -0.99, name);
  });
});

test('recovery beside the pavement at the join keeps the arm too', () => {
  for (const [arm, side] of [[CLIMB, -9], [CLIMB, 9], [LAP, -9], [LAP, 9]]) for (const stop of [-30, -15, -8]) {
    const tracker = new RouteTracker(arm(-120));
    drive(tracker, arm, -120, stop, s => side * Math.max(0, 1 - Math.abs(s - stop) / 25), 15);
    const position = new Vector3().copy(onRoad(arm(stop), side));
    assert.ok(Math.abs(tracker.recover(position).distance - arm(stop)) < 12, `${stop} m, ${side} m aside: ${tracker.distance.toFixed(0)}`);
  }
});

test('a car lying between the arms goes back to the one it left', () => {
  let checked = 0;
  for (const arm of [CLIMB, LAP]) for (const stop of [-45, -36, -27, -22]) for (const side of [-1, 1]) for (const away of [12, 16, 20, 24, 28]) {
    const tracker = new RouteTracker(arm(-120)), { point, right } = routeFrame(arm(stop));
    drive(tracker, arm, -120, stop, () => 0, 15);
    // It slides off sideways, then lies there. On the pavement of the other arm it would belong to that one.
    for (let off = 2; off <= away; off += 2) tracker.follow(point.clone().addScaledVector(right, side * off), right.clone().multiplyScalar(side * 20), 5, 0.1);
    const position = point.clone().addScaledVector(right, side * away), other = arm === CLIMB ? LAP : CLIMB;
    if ([...Array(80).keys()].some(s => { const p = routeFrame(at(other, -s)).point; return Math.hypot(p.x - position.x, p.z - position.z) < 9; })) continue;
    for (let i = 0; i < 40; i++) tracker.follow(position, { x: 0, z: 0 }, 0, 0.1);
    const { distance } = tracker.recover(position);
    // Deep inside the bend the nearest place moves along the arm, but not to another one.
    assert.ok(Math.abs(distance - arm(stop)) < 60, `${arm(stop).toFixed(0)}, ${side * away} m aside: ${distance.toFixed(0)}`);
    checked++;
  }
  assert.ok(checked > 40, `${checked} places`);
});
