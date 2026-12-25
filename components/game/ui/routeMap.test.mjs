import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH } from '../environment/climb.ts';
import { ROUTE_LENGTH, routeFrame } from '../environment/route.ts';
import { nearbyPath, OVERVIEW, overviewPath, overviewPoint } from './routeMap.ts';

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
  const [x, y] = overviewPoint(0, 0), [east] = overviewPoint(100, 0), [, north] = overviewPoint(0, 100);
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
