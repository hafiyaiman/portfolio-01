import test from 'node:test';
import assert from 'node:assert/strict';
import { routeFrame } from '../environment/route.ts';
import { FINISH_METRES, LAP_START, LOOP_METRES, placeOf } from '../multiplayer/raceRoutes.ts';
import { bySide, onLoop, spotOf } from './loopPlace.ts';

test('a place on the loop and back again', () => {
  for (const metres of [0, 640, 5000, LOOP_METRES - 3]) for (const across of [-4, 0, 3]) {
    const { point } = spotOf({ metres, across }), back = onLoop(point.x, point.z);
    assert.ok(Math.abs(bySide(metres, back).metres - metres) < 2 && Math.abs(back.across - across) < 0.4, JSON.stringify(back));
  }
  assert.ok(spotOf({ metres: LOOP_METRES + 5, across: 0 }).point.distanceTo(spotOf({ metres: 5, across: 0 }).point) < 0.01, 'round and round');
  assert.ok(spotOf({ metres: -5, across: 0 }).point.distanceTo(spotOf({ metres: LOOP_METRES - 5, across: 0 }).point) < 0.01);
});

test('the shorter way to another driver, also over the line', () => {
  assert.equal(bySide(LOOP_METRES - 10, { metres: 20, across: 1 }).metres, LOOP_METRES + 20);
  assert.equal(bySide(20, { metres: LOOP_METRES - 10, across: 1 }).metres, -10);
  assert.equal(bySide(1000, { metres: 3000, across: 1 }).metres, 3000);
});

test('rows and drivers are measured from the same line', () => {
  const { point } = routeFrame(placeOf('loop', LAP_START + 390));
  assert.ok(Math.abs(onLoop(point.x, point.z).metres - (placeOf('loop', LAP_START + 390) - FINISH_METRES)) < 1);
});
