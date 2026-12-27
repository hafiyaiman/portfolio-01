import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH, climbClearance, climbFrame, climbSurfaceAt, nearestClimb } from './climb.ts';
import { drivingFrame, ROUTE_LENGTH, START_POINTS, areaAt, nearestRoute, routeFrame, startFrame } from './route.ts';
import { ROAD_LENGTH, roadFrame, roadSurfaceHeightAt } from './track.ts';
import { readMap } from '../../../scripts/climb/sources.mjs';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const STEP = 6, stops = Array.from({ length: Math.floor(CLIMB_LENGTH / STEP) }, (_, i) => climbFrame(i * STEP));

test('climb follows the mapped road for its whole length', async () => {
  assert.ok(CLIMB_LENGTH > 13000 && CLIMB_LENGTH < 13400, `${CLIMB_LENGTH} m`);
  const { road } = await readMap();
  let worst = 0;
  // The last metres leave the mapped line to meet the loop's first point.
  for (const { point } of stops.slice(0, -2)) {
    let away = Infinity;
    for (let i = 1; i < road.length; i++) {
      const [ax, az] = road[i - 1], dx = road[i][0] - ax, dz = road[i][1] - az;
      const t = Math.max(0, Math.min(1, ((point.x - ax) * dx + (point.z - az) * dz) / (dx * dx + dz * dz)));
      away = Math.min(away, Math.hypot(point.x - ax - t * dx, point.z - az - t * dz));
    }
    worst = Math.max(worst, away);
  }
  assert.ok(worst < 5, `${worst.toFixed(2)} m off the map`);
});

test('climb starts near Sempah and ends on the loop', () => {
  const start = climbFrame(0).point, end = climbFrame(CLIMB_LENGTH), loop = roadFrame(0);
  assert.ok(start.y > -720 && start.y < -590, `${start.y}`);
  assert.ok(flat(end.point, loop.point) < 12, `${flat(end.point, loop.point)} m`);
  assert.ok(Math.abs(end.point.y - roadSurfaceHeightAt(end.point.x, end.point.z)) < 0.05);
  assert.ok(end.tangent.dot(loop.tangent) > 0.5, 'joins in the loop direction');
});

test('grades are drivable and change gently', () => {
  let steepest = 0, bend = 0;
  const grade = i => (stops[i + 1].point.y - stops[i].point.y) / STEP;
  // The last 30 m lie on the loop's own, steeper pavement.
  for (let i = 0; i + 7 < stops.length; i++) {
    steepest = Math.max(steepest, Math.abs(grade(i)));
    bend = Math.max(bend, Math.abs(grade(i + 1) - grade(i)));
  }
  assert.ok(steepest <= 0.12, `${(steepest * 100).toFixed(1)}%`);
  assert.ok(bend <= 0.015, `${(bend * 100).toFixed(2)}% per ${STEP} m`);
});

test('the resort loop is no steeper than a real mountain road, KM 21.7 included', () => {
  let steepest = 0, at = 0;
  for (let d = CLIMB_LENGTH - 60; d < ROUTE_LENGTH - 10; d += 5) {
    const [a, b] = [routeFrame(d - 5).point, routeFrame(d + 5).point], grade = Math.abs(b.y - a.y) / flat(a, b);
    if (grade > steepest) { steepest = grade; at = d; }
  }
  assert.ok(steepest < 0.15, `${(steepest * 100).toFixed(1)}% at ${at} m`);
});

test('bends stay wide enough for the 12 m road', () => {
  let tightest = Infinity;
  for (let d = 9; d < CLIMB_LENGTH - 9; d += 3) {
    const [a, b, c] = [-9, 0, 9].map(o => climbFrame(d + o).point);
    const area = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2;
    tightest = Math.min(tightest, flat(a, b) * flat(b, c) * flat(a, c) / (4 * area + 1e-9));
  }
  assert.ok(tightest >= 12, `${tightest.toFixed(1)} m`);
});

test('distance, position and clearance agree', () => {
  for (let d = 0; d <= CLIMB_LENGTH; d += 37) {
    const { point, right } = climbFrame(d), found = nearestClimb(point.x, point.y, point.z);
    assert.ok(Math.abs(found.distance - d) < 0.5, `${d} became ${found.distance}`);
    const side = point.clone().addScaledVector(right, 6);
    assert.ok(climbClearance(side.x, side.z) <= 6.01);
    assert.ok(Math.abs(climbSurfaceAt(d, point.x, point.z) - point.y) < 0.02);
  }
  assert.equal(climbClearance(5000, 5000), Infinity);
});

test('stacked legs are told apart by height', () => {
  let checked = 0;
  for (let i = 0; i < stops.length; i += 2) for (let j = i + 30; j < stops.length; j += 2) {
    const low = stops[i].point, high = stops[j].point;
    if (flat(low, high) > 34 || Math.abs(low.y - high.y) < 5) continue;
    const between = low.clone().lerp(high, 0.5);
    assert.ok(Math.abs(nearestClimb(between.x, low.y, between.z).distance - i * STEP) < 60);
    assert.ok(Math.abs(nearestClimb(between.x, high.y, between.z).distance - j * STEP) < 60);
    checked++;
  }
  console.log(`${checked} stacked pairs`);
  assert.ok(checked > 10);
});

test('one distance runs from Sempah through the join and round the loop', () => {
  assert.ok(Math.abs(ROUTE_LENGTH - CLIMB_LENGTH - ROAD_LENGTH) < 1e-6);
  let before = routeFrame(CLIMB_LENGTH - 60).point;
  for (let d = CLIMB_LENGTH - 58; d < CLIMB_LENGTH + 60; d += 2) {
    const { point } = routeFrame(d);
    assert.ok(flat(point, before) < 14 && Math.abs(point.y - before.y) < 1, `jump at ${d}`);
    before = point;
  }
  assert.ok(routeFrame(ROUTE_LENGTH + 100).point.distanceTo(routeFrame(CLIMB_LENGTH + 100).point) < 0.01, 'keeps lapping');
  for (const d of [0, 5000, CLIMB_LENGTH - 200, CLIMB_LENGTH + 250, CLIMB_LENGTH + 5000]) {
    const { point } = routeFrame(d), found = nearestRoute(point);
    assert.ok(found.point.distanceTo(point) < 6, `${d}: ${found.point.distanceTo(point)} m`);
  }
  assert.ok(nearestRoute(new Vector3(0, -5000, 6400)).distance < CLIMB_LENGTH);
});

test('start points stand on the right parts of the road', () => {
  assert.deepEqual(Object.keys(START_POINTS), ['sempah', 'gohtong', 'resort', 'papanSuhu']);
  assert.equal(areaAt(START_POINTS.sempah.distance), 'Genting Sempah');
  assert.equal(areaAt(START_POINTS.gohtong.distance), 'Gohtong Jaya');
  assert.ok(START_POINTS.resort.distance > CLIMB_LENGTH);
  for (const start of Object.keys(START_POINTS)) {
    const { spawn, yaw } = startFrame(start), { point, tangent } = drivingFrame(START_POINTS[start].distance, 1);
    assert.ok(spawn.distanceTo(point) < 0.01);
    assert.ok(Math.abs(Math.sin(yaw) - tangent.x) < 0.02);
  }
});
