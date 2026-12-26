import test from 'node:test';
import assert from 'node:assert/strict';
import { climbSurfaceAt, clearLegs, outsideClimb } from '../../components/game/environment/climb.ts';
import { planTowns } from '../scenery/towns.mjs';
import { readGround } from './ground.mjs';
import { buildUnderpass, PORTALS, UNDERPASS, UNDERPASS_LENGTH, underpassAt, underpassFrame } from './underpass.mjs';

const ground = await readGround(), { floorAt } = ground.underpass;
const across = (s, o) => { const f = underpassFrame(s); return [f.x + f.rx * o, f.z + f.rz * o]; };

test('the side road passes under both ways with room for a lorry, on slopes it can climb', () => {
  assert.ok(PORTALS[0] > 80 && PORTALS[1] < UNDERPASS_LENGTH - 50 && PORTALS[1] - PORTALS[0] > 25, `${PORTALS}`);
  for (let s = PORTALS[0]; s <= PORTALS[1]; s++) for (const o of [-4, 0, 4]) {
    const [x, z] = across(s, o), [leg] = clearLegs(x, z, 20);
    assert.ok(climbSurfaceAt(leg.distance, x, z) - floorAt(s) > UNDERPASS.clear + 0.6, `${climbSurfaceAt(leg.distance, x, z) - floorAt(s)} m at ${s}`);
  }
  for (let s = 0; s < UNDERPASS_LENGTH - 4; s++) assert.ok(Math.abs(floorAt(s + 4) - floorAt(s)) / 4 < 0.13, `${((floorAt(s + 4) - floorAt(s)) * 25).toFixed(1)}% at ${s}`);
});

test('no ground shows on its pavement, and it floats nowhere', () => {
  for (let s = 9; s < UNDERPASS_LENGTH - 9; s += 0.5) for (const o of [-4, -2, 0, 2, 4]) {
    const over = ground.heightAt(...across(s, o)) - floorAt(s);
    assert.ok(over < 0 && over > -0.8, `${over.toFixed(2)} m at ${s}, ${o}`);
  }
});

test('nothing is built in its cutting, and the walls never stand on the climb', async () => {
  const { buildings, forecourts } = await planTowns(ground);
  for (const loop of [...buildings.map(({ prism }) => prism.loop), ...forecourts.map(({ outline }) => outline)]) for (const [x, z] of loop) assert.ok(underpassAt(x, z).away > UNDERPASS.wall + 0.3, `${x}, ${z}`);
  const { built, turf } = buildUnderpass(ground);
  for (const { positions } of [built, turf]) for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.subarray(i, i + 3);
    if (outsideClimb(x, z) > 0.8) continue;
    const [leg] = clearLegs(x, z, 20);
    assert.ok(y < climbSurfaceAt(leg.distance, x, z) - 0.3, `${x}, ${y}, ${z}`);
  }
});
