import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH } from '../environment/climb.ts';
import { YARD_LINES } from '../environment/resortLines.ts';
import { BARRIERS, HILL_ROADS, resortFrame, roadLength } from '../environment/resortRoads.ts';
import { drivingFrame, ROUTE_LENGTH, routeFrame } from '../environment/route.ts';
import { FINISH_METRES, LOOP_METRES, RACE_ROUTES, ROUTE_IDS } from '../multiplayer/raceRoutes.ts';
import { FRIEND_DOT, nearbyPath, OVERVIEW, overviewAt, overviewPath, overviewPoint, roundMapPoint, routePart } from './routeMap.ts';

const lines = path => path.split('M').slice(1).map(line => line.split('L').map(p => p.split(',').map(Number)));
const away = (path, x, y) => Math.min(...lines(path).flatMap(line => line.slice(1).map(([bx, by], i) => {
  const [ax, ay] = line[i], dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
})));

test('the overview shows the climb and the loop inside its frame, with the car on the line', () => {
  for (let d = 0; d < ROUTE_LENGTH; d += 50) {
    const { x, z } = routeFrame(d).point, [px, py] = overviewPoint(x, z);
    assert.ok(px > 4 && px < OVERVIEW.width - 4 && py > 4 && py < OVERVIEW.height - 4, `${d} m is outside`);
    assert.ok(away(overviewPath, px, py) < 0.6, `${d} m is off the line`);
  }
});

test('north is up and east is right', () => {
  const [x, y] = overviewPoint(0, 0), [east] = overviewPoint(100, 0), [, north] = overviewPoint(0, -100);
  assert.ok(east > x && north < y);
});

test('the close map has every road around the car, across the join too', () => {
  for (const d of [0, 3000, 8400, CLIMB_LENGTH - 50, CLIMB_LENGTH + 50, CLIMB_LENGTH + 6000, ROUTE_LENGTH - 50]) {
    const { x, z } = routeFrame(d).point, path = nearbyPath(x, z, 450);
    for (let at = 0; at < ROUTE_LENGTH; at += 20) {
      const { point } = routeFrame(at);
      if (Math.hypot(point.x - x, point.z - z) < 420) assert.ok(away(path, point.x, point.z) < 2, `${at} m is missing at ${d} m`);
    }
    assert.ok(path.length < overviewPath.length * 8);
  }
});

test('the close map shows the way down where it lies apart from the climb', () => {
  for (const d of [780, 1940, 2924, 3040, 6440, 8420]) {
    const { x, z } = drivingFrame(d, -1).point;
    assert.ok(away(nearbyPath(x, z, 330), x, z) < 7, `${d}: ${away(nearbyPath(x, z, 330), x, z)} m`);
  }
});

test('the close map shows every lane up to the car park of the Papan Suhu', () => {
  const path = nearbyPath(770, -1620, 330);
  for (const name of HILL_ROADS) for (let s = 0; s < roadLength(name); s += 5) { const { x, z } = resortFrame(name, s); assert.ok(away(path, x, z) < 0.6, `${name} ${s} m`); }
});

test('the close map shows the roads round the car park, and those up to the closed car parks', () => {
  const path = nearbyPath(870, -1510, 330);
  for (const name of Object.keys(BARRIERS)) for (let s = 0; s < roadLength(name); s += 4) { const { x, z } = resortFrame(name, s); assert.ok(away(path, x, z) < 0.6, `${name} ${s} m`); }
  for (const [name, line] of Object.entries(YARD_LINES)) line.slice(1).forEach(([x, z], i) => assert.ok(away(path, (x + line[i][0]) / 2, (z + line[i][1]) / 2) < 0.1, name));
});

test('a friend nearby is where the road under them is drawn, north up and east right', () => {
  assert.deepEqual(roundMapPoint(0, 0), [100, 100]);
  assert.deepEqual(roundMapPoint(100, 0), [128, 100]);
  assert.deepEqual(roundMapPoint(0, -100), [100, 72]);
});

test('a friend far away stays on the rim, in their direction', () => {
  for (const [dx, dz] of [[5000, 0], [-3000, 4000], [0, -400], [300, 300]]) {
    const [x, y] = roundMapPoint(dx, dz), far = Math.hypot(x - 100, y - 100);
    assert.ok(far + FRIEND_DOT <= 89.001, `${far} is cut off`);
    assert.ok(far > 70);
    assert.ok(Math.abs(Math.atan2(y - 100, x - 100) - Math.atan2(dz, dx)) < 1e-9);
  }
});

test('each race route lies on the road, from its start to its finish', () => {
  const far = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);
  for (const id of ROUTE_IDS) {
    const { begin, end } = RACE_ROUTES[id];
    const [points] = lines(routePart(begin, end));
    assert.ok(points.length > 10, id);
    assert.ok(far(points[0], overviewAt(begin)) < 0.1 && far(points.at(-1), overviewAt(end)) < 0.1, id);
    for (const [x, y] of points) assert.ok(away(overviewPath, x, y) < 0.6, id);
  }
  assert.ok(far(overviewAt(RACE_ROUTES.descent.begin), overviewAt(RACE_ROUTES.full.end)) < 1.5);
  const { x, z } = routeFrame(5000).point;
  assert.ok(far(overviewAt(5000), overviewPoint(x, z)) < 0.2, 'metres from Sempah');
});

test('the lap of a pack race is closed, and no part of the climb', () => {
  const { begin, end } = RACE_ROUTES.loop, far = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by), [points] = lines(routePart(begin, end));
  assert.ok(far(points[0], points.at(-1)) < 0.5, 'it ends where it began');
  const longest = Math.max(...points.map((p, i) => (i ? far(p, points[i - 1]) : 0)));
  assert.ok(longest < 0.7, `a jump of ${longest}`);
  for (let at = 0; at < LOOP_METRES; at += 100) {
    const { x, z } = routeFrame(CLIMB_LENGTH + at).point;
    assert.ok(far(overviewAt(FINISH_METRES + at), overviewPoint(x, z)) < 0.4, `${at} m along the loop`);
    assert.ok(away(routePart(begin, end), ...overviewPoint(x, z)) < 0.4, `${at} m is on the lap`);
  }
  const { x, z } = routeFrame(7000).point;
  assert.ok(away(routePart(begin, end), ...overviewPoint(x, z)) > 5, 'the climb is not');
});
