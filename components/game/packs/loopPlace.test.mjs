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

test('a place on the road is where the road is, also over the end of the lap', () => {
  let worst = 0, turned = 0;
  for (let metres = 0.37; metres < LOOP_METRES + 20; metres += 1.7) {
    const { point, tangent, right } = routeFrame(FINISH_METRES + metres % LOOP_METRES), spot = spotOf({ metres, across: 5 });
    worst = Math.max(worst, spot.point.distanceTo(point.addScaledVector(right, 5)));
    turned = Math.max(turned, spot.tangent.angleTo(tangent));
  }
  assert.ok(worst < 0.2, `${worst} m`);
  assert.ok(turned < 0.05, `${turned} rad`);
});

test('places near each other are found quickly, because the mark of a durian needs many in each frame', () => {
  const time = find => { const from = performance.now(); for (let i = 0; i < 3000; i++) find(4000 + i % 240 / 10); return performance.now() - from; };
  time(metres => spotOf({ metres, across: 1 }));
  const road = time(metres => routeFrame(FINISH_METRES + metres)), own = time(metres => spotOf({ metres, across: 1 }));
  assert.ok(own < road / 5, `${own} ms against ${road} ms`);
});
