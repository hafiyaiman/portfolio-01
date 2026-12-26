import assert from 'node:assert/strict';
import test from 'node:test';
import { fromLatLon } from '../../../scripts/climb/sources.mjs';
import { CLIMB_LENGTH, climbFrame, climbLegs, climbSurfaceAt, outsideClimb } from './climb.ts';
import { pavementHeightAt } from '../graphics/lightingSettings.ts';
import { drivingFrame } from './route.ts';
import { ROAD_WIDTH } from './track.ts';
import { bandAt, downAt, dropAt, drivingOffset, ISLAND, ISLANDS, laybyAt, LAYBYS, lowerWallAt, MEDIAN, MEDIAN_HALF, medianAt, opensFor, paidToll, PLAZA, PLAZA_REACH, plazaExtra, SPLIT, splitAt, TOLL, TOLL_ARMS, TOLL_LANES, WALL } from './toll.ts';

const across = (d, offset) => { const { point, right } = climbFrame(d); return [point.x + right.x * offset, point.z + right.z * offset]; };

test('the toll stands where the map has it', () => {
  const [leg] = climbLegs(...fromLatLon([TOLL.lat, TOLL.lon]), 60);
  assert.ok(leg.away < 1, `${leg.away} m from the road`);
  assert.ok(Math.abs(leg.distance - TOLL.distance) < 0.5, `mapped at ${leg.distance} m`);
});

test('nine lanes as at the real plaza, all going up, the road running straight through one of them', () => {
  assert.equal(TOLL_LANES.length, 9);
  assert.deepEqual(TOLL_LANES.map(({ wide }) => wide), [true, true, ...Array(7).fill(false)]);
  assert.ok(TOLL_LANES.some(({ from, to }) => Math.abs(from + to) < 1e-9));
  TOLL_LANES.slice(1).forEach(({ from }, i) => assert.ok(Math.abs(TOLL_LANES[i].to - from - ISLAND) < 1e-9));
  for (const { to } of TOLL_LANES) assert.ok(to > PLAZA.median + 1, 'left of the dividing wall');
});

test('the pavement reaches the outer lanes and is as wide as the divided road elsewhere', () => {
  for (const [offset, side] of [[PLAZA.left, 1], [PLAZA.downEdge, -1]]) {
    assert.ok(Math.abs(6 + plazaExtra(TOLL.distance, side) - Math.abs(offset)) < 1e-9);
    assert.ok(Math.abs(outsideClimb(...across(TOLL.distance, offset + side * 2)) - 2) < 0.1);
    assert.ok(outsideClimb(...across(TOLL.distance, offset - side * 2)) < -1.9);
  }
  for (const d of [PLAZA_REACH.from - 12, PLAZA_REACH.to + 12, 1000]) for (const side of [1, -1]) {
    const wide = SPLIT + (side < 0 ? bandAt(d) : 0);
    assert.ok(Math.abs(plazaExtra(d, side) - wide) < 1e-9);
    assert.ok(Math.abs(outsideClimb(...across(d, side * (8 + wide))) - 2) < 0.1);
  }
});

test('the car stands on the plaza in its outermost lanes and on the way down', () => {
  for (const { from, to } of [...TOLL_LANES, { from: PLAZA.down, to: PLAZA.down }]) assert.ok(Math.abs(pavementHeightAt(...across(TOLL.distance, (from + to) / 2)) - climbFrame(TOLL.distance).point.y) < 0.1);
});

test('barriers open ahead of a car going up in their lane and close behind it', () => {
  const lane = TOLL_LANES.find(({ from, to }) => Math.abs(from + to) < 1e-9);
  assert.equal(opensFor(lane, -40, 0, 5), false);
  assert.equal(opensFor(lane, -40, 0, 40), true, 'earlier for a fast car');
  assert.equal(opensFor(lane, -10, 0, 0), true, 'a car that waits');
  assert.equal(opensFor(lane, 10, 0, -10), false, 'nobody drives down through it');
  assert.equal(opensFor(lane, 7, 0, 10), false);
  assert.equal(opensFor(TOLL_LANES[1], -10, 0, 10), false, 'another lane');
  for (const { lane, hinge, reach, length } of TOLL_ARMS) {
    const { from, to } = TOLL_LANES[lane], tip = hinge + reach * length;
    assert.ok(hinge > from || hinge < to, 'hinged beside the lane');
    assert.ok(tip < from && tip > to, 'and ends inside it');
  }
});

test('the toll is paid once, going up through a lane, and not by jumping past it', () => {
  assert.equal(paidToll(-1, 1, 0), true);
  for (const { from, to } of TOLL_LANES) assert.equal(paidToll(-1, 1, (from + to) / 2), true);
  assert.equal(paidToll(1, -1, 0), false);
  assert.equal(paidToll(1, 3, 0), false);
  assert.equal(paidToll(-60, 80, 0), false);
  assert.equal(paidToll(-1, 1, PLAZA.down), false, 'the way down is free');
  assert.equal(paidToll(Infinity, 1, 0), false, 'the first reading');
});

test('a car put back on the road stands clear of the wall and the islands, on its own side', () => {
  const HALF_CAR = 0.95;
  for (let d = PLAZA_REACH.from - 50; d < PLAZA_REACH.to + 50; d++) {
    const along = d - TOLL.distance, up = drivingOffset(d, 1), down = drivingOffset(d, -1), wall = along > MEDIAN.from - 3 && along < MEDIAN.to + 3;
    if (wall) {
      assert.ok(up - HALF_CAR > medianAt(d) + MEDIAN_HALF + 0.2, `up at ${along}: ${up}`);
      assert.ok(down + HALF_CAR < medianAt(d) - MEDIAN_HALF - 0.2, `down at ${along}: ${down}`);
    }
    assert.ok(-down + HALF_CAR < 6 + plazaExtra(d, -1), 'on the pavement');
    if (along > ISLANDS.from - 3 && along < ISLANDS.to + 3) assert.ok(TOLL_LANES.some(({ from, to }) => up + HALF_CAR < from && up - HALF_CAR > to), 'between two islands');
    for (const direction of [1, -1]) {
      const a = drivingFrame(d, direction), b = drivingFrame(d + direction * 0.5, direction), step = b.point.clone().sub(a.point).setY(0).normalize();
      assert.ok(step.dot(a.tangent.clone().setY(0).normalize()) > 0.995, `faces along its path at ${along}, ${direction}`);
    }
  }
});

test('along the whole wall a car keeps to the left of it, on the pavement; both ends share one road', () => {
  for (let d = WALL.from; d <= WALL.to; d += 5) for (const direction of [1, -1]) {
    const offset = drivingOffset(d, direction), room = (offset - (direction > 0 ? medianAt(d) : lowerWallAt(d))) * direction;
    assert.ok(room > MEDIAN_HALF + 1.2 || d > WALL.to - 40, `${room} m from the wall at ${d}`);
    assert.ok(direction * offset < 6 + plazaExtra(d, direction) - 1.2, `${offset} m aside at ${d}`);
  }
  for (const d of [0, 20, CLIMB_LENGTH - 200, CLIMB_LENGTH, CLIMB_LENGTH + 5000]) for (const direction of [1, -1]) assert.equal(Math.abs(drivingOffset(d, direction)), 0);
  for (const at of WALL.gaps) assert.ok(at < PLAZA_REACH.from - 20 || at > PLAZA_REACH.to + 20, 'no gap at the toll');
});

test('lay-bys open beside the outer lane, clear of the toll, the towns\' crossings and each other, and leave the lanes alone', () => {
  assert.ok(LAYBYS.length >= 8);
  for (const { side, from, to, depth, ends } of LAYBYS) {
    assert.ok(to - from > 2 * ends && to < CLIMB_LENGTH - 200, `${from}: no level middle`);
    assert.ok(to < PLAZA_REACH.from || from > PLAZA_REACH.to, `${from} runs into the toll`);
    for (const other of LAYBYS) assert.ok(other.from === from || other.side !== side || other.to < from || other.from > to);
    const middle = (from + to) / 2;
    assert.ok(Math.abs(laybyAt(middle, side) - depth) < 0.01 && laybyAt(middle, -side) === 0 && laybyAt(from, side) === 0 && laybyAt(to, side) === 0);
    for (let d = from; d <= to; d += 2) {
      const { point, right } = climbFrame(d), reach = side * (ROAD_WIDTH / 2 + plazaExtra(d, side) - 0.3), x = point.x + right.x * reach, z = point.z + right.z * reach;
      assert.ok(outsideClimb(x, z) < 0, `${d}: its outer edge is no road`);
      assert.ok(Math.abs(climbSurfaceAt(d, x, z) - climbSurfaceAt(d, point.x + right.x * side * 5, point.z + right.z * side * 5)) < 0.01, `${d}: not level with its lane`);
      assert.ok(Math.abs(Math.abs(laybyAt(d + 1, side) - laybyAt(d, side))) < 0.8, `${d}: opens too suddenly to drive in`);
    }
  }
});

test('the way down lies where the map has it, at its own height, on slopes and bends a car can drive', () => {
  const place = d => { const [x, z] = across(d, downAt(d)); return { x, z, y: climbFrame(d).point.y - dropAt(d) }; };
  let apart = 0, lower = 0, steepest = 0, tightest = Infinity;
  for (let d = WALL.from; d < WALL.to; d += 2) {
    const [a, b, c] = [-6, 0, 6].map(o => place(d + o)), ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z), ca = Math.hypot(c.x - a.x, c.z - a.z);
    steepest = Math.max(steepest, Math.abs(c.y - a.y) / (ab + bc));
    tightest = Math.min(tightest, ab * bc * ca / (2 * Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) || 1e-9));
    if (bandAt(d) > 2) apart += 2;
    if (dropAt(d) > 1) lower += 2;
    assert.ok(Math.abs(dropAt(d)) <= Math.max(0, 0.75 * (bandAt(d) - 1)) + 0.15, `${dropAt(d)} m down over ${bandAt(d)} m at ${d}`);
  }
  assert.ok(apart > 5000 && lower > 3000, `${apart} m apart, ${lower} m lower`);
  // On the inside of a hairpin it gains the same height as the climb over half the length.
  assert.ok(steepest < 0.195, `${(steepest * 100).toFixed(1)}%`);
  assert.ok(tightest > 9, `${tightest.toFixed(1)} m`);
});

test('the way down bends no tighter at the toll than beside the wall below it', () => {
  const tightest = offset => Math.min(...Array.from({ length: 140 }, (_, i) => {
    const d = PLAZA_REACH.from - 40 + i * 2, [a, b, c] = [-4, 0, 4].map(o => { const [x, z] = across(d + o, offset(d + o)); return { x, z }; });
    const ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z), ca = Math.hypot(c.x - a.x, c.z - a.z), area = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
    return ab * bc * ca / (4 * area || 1e-9);
  }));
  const beside = tightest(d => -SPLIT * splitAt(d));
  assert.ok(tightest(downAt) > beside - 0.1, `${tightest(downAt).toFixed(1)} m, beside the wall ${beside.toFixed(1)} m`);
});
