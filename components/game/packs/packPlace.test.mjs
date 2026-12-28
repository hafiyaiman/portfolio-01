import test from 'node:test';
import assert from 'node:assert/strict';
import { routeFrame } from '../environment/route.ts';
import { LAP_START, placeOf } from '../multiplayer/raceRoutes.ts';
import { PACK_ROWS } from './packRows.ts';
import { packPlace } from './packPlace.ts';

test('the place of a car between the packs, from a distance that is some metres old', () => {
  for (const { metres, across: [side] } of PACK_ROWS) {
    const distance = placeOf('loop', LAP_START + metres), { point, right } = routeFrame(distance);
    const found = packPlace(distance - 6, point.addScaledVector(right, side), LAP_START + metres);
    assert.ok(Math.abs(found.metres - metres) < 0.1, `${found.metres} for ${metres}`);
    assert.ok(Math.abs(found.across - side) < 0.05, `${found.across} for ${side}`);
  }
});

test('there is none on the climb', () => {
  assert.equal(packPlace(5000, routeFrame(5000).point, LAP_START), null);
});
