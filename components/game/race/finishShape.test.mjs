import test from 'node:test';
import assert from 'node:assert/strict';
import { climbSurfaceAt } from '../environment/climb.ts';
import { hasWall } from '../environment/toll.ts';
import { nearestLoopPoint, ROAD_WIDTH, roadSurfaceHeightAt } from '../environment/track.ts';
import { LOOP_LINE, RACE_ROUTES, ROUTE_IDS } from '../multiplayer/raceRoutes.ts';
import { bannerGeometry, lineGeometry, lineOf } from './finishShape.ts';

test('the finish line of every route lies on the road, whole', () => {
  for (const id of ROUTE_IDS) {
    const line = lineOf(id), { end } = RACE_ROUTES[id];
    for (const geometry of [lineGeometry(line), bannerGeometry(line)]) assert.ok(geometry.attributes.position.array.every(Number.isFinite), id);
    assert.ok(line.to - line.from > 8 && line.to - line.from < 22, `${id}: ${line.to - line.from} m wide`);
    for (let across = line.from; across <= line.to; across += 0.5) {
      const { x, y, z } = line.at(across, -0.5), above = y - climbSurfaceAt(end, x, z);
      assert.ok(above > 0 && above < 0.15, `${id}: ${above} m above the road at ${across}`);
    }
    if (hasWall(end)) assert.ok(line.from > -1.5, `${id} crosses the wall`);
  }
});

test('the line of the loop lies at its own metre, over the whole road', () => {
  const line = lineOf('loop'), near = nearestLoopPoint(line.point.x, line.point.z);
  assert.ok(Math.abs(near.distance - LOOP_LINE) < 0.5 && near.away < 0.1, `${near.distance} m, ${near.away} m off`);
  assert.ok(Math.abs(line.to - line.from - ROAD_WIDTH) < 1e-6);
  for (const geometry of [lineGeometry(line), bannerGeometry(line)]) assert.ok(geometry.attributes.position.array.every(Number.isFinite));
  for (let across = line.from; across <= line.to; across += 0.5) {
    const { x, y, z } = line.at(across, -0.5), above = y - roadSurfaceHeightAt(x, z);
    assert.ok(above > 0 && above < 0.15, `${above} m above the road at ${across}`);
  }
});
