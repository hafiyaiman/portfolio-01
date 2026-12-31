import test from 'node:test';
import assert from 'node:assert/strict';
import { underRoof } from '../environment/roofs.ts';
import { ROAD_LENGTH, roadFrame, thirdLaneAt } from '../environment/track.ts';
import { LOOP_LINE, LOOP_METRES } from '../multiplayer/raceRoutes.ts';
import { PACK_ROW_COUNT } from './packMessages.ts';
import { PACK_ROWS } from './packRows.ts';

const frame = loop => roadFrame((((loop % ROAD_LENGTH) + ROAD_LENGTH) % ROAD_LENGTH) / ROAD_LENGTH);
/** Degrees that the road turns between two places of the loop. */
function turnOver(from, to) {
  let turned = 0;
  for (let at = from; at < to; at += 3) {
    const a = frame(at).tangent, b = frame(Math.min(to, at + 3)).tangent;
    turned += Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)) * 180 / Math.PI;
  }
  return turned;
}

test('25 rows, on straighter road, under no roof, with a pack for each lane', () => {
  assert.equal(PACK_ROWS.length, 25);
  assert.equal(PACK_ROW_COUNT, 25);
  for (const { metres, across } of PACK_ROWS) {
    const loop = (LOOP_LINE + metres) % LOOP_METRES, { point } = frame(loop);
    assert.ok(metres >= 300 && metres <= LOOP_METRES - 200);
    assert.equal(across.length, thirdLaneAt(loop) > 0.99 ? 4 : 3, `${metres} m has ${across.length}`);
    assert.ok(turnOver(loop - 30, loop + 15) < 25, `${metres} m lies in a bend`);
    assert.ok(!underRoof(point.x, point.y + 1, point.z), `${metres} m has a roof`);
  }
});

test('the rows are in order, 200 to 700 m apart', () => {
  for (let i = 1; i < PACK_ROWS.length; i++) {
    const apart = PACK_ROWS[i].metres - PACK_ROWS[i - 1].metres;
    assert.ok(apart > 200 && apart < 700, `${apart} m`);
  }
});
