import test from 'node:test';
import assert from 'node:assert/strict';
import { nearestLoopPoint, ROAD_WIDTH } from '../environment/track.ts';
import { WALL } from '../environment/toll.ts';
import { drivingFrame } from '../environment/route.ts';
import { raceBarriers } from './barrierLayout.ts';

test('loop barriers cover the resort exits and leave both legs of hairpins clear', () => {
  const panels = raceBarriers('loop');
  const places = [];
  for (const { center, yaw, length } of panels) {
    for (const t of [-0.5, 0, 0.5]) {
      const { away, distance } = nearestLoopPoint(center.x + Math.cos(yaw) * length * t, center.z - Math.sin(yaw) * length * t);
      assert.ok(away > ROAD_WIDTH / 2 + 0.275, 'panel on road at ' + distance);
      places.push(distance);
    }
  }
  for (const exit of [4150, 4308, 4550, 5590, 6340]) {
    assert.ok(places.some(d => Math.abs(d - exit) < 5), 'missing barrier at ' + exit);
  }
});

test('divider gaps close without blocking the assigned carriageway', () => {
  for (const [route, direction] of [['full', 1], ['descent', -1]]) {
    const panels = raceBarriers(route);
    for (const d of [...WALL.gaps, direction === 1 ? WALL.from : WALL.to]) {
      const { point } = drivingFrame(d, direction);
      const nearest = Math.min(...panels.map(p => p.center.distanceTo(point)));
      assert.ok(nearest > 3 && nearest < 9, route + ' at ' + d);
    }
  }
});
