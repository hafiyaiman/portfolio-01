import test from 'node:test';
import assert from 'node:assert/strict';
import { ROAD_WIDTH } from '../environment/track.ts';
import { drivingFrame } from '../environment/route.ts';
import { FINISH_METRES, LOOP_METRES } from '../multiplayer/raceRoutes.ts';
import { car, dt, open, tidy } from '../physics/climbDriver.mjs';
import { gripOf } from '../physics/roadGrip.ts';
import { levelledCar } from './levelled.ts';
import { gripUnder } from './packDrive.ts';
import { PACK } from './packRules.ts';
import { safeSpeed } from './safeSpeed.ts';

tidy(test);

/** Seconds until the car, set down on the road, stands quietly on its springs. */
const SETTLES = 1;
/** Slides once, while the driver only steers, without gas or brakes. */
function slideAt(world, metres, surface) {
  const driver = car(world, FINISH_METRES + metres, 1, safeSpeed(metres, surface), levelledCar('s15')), { vehicle } = driver;
  driver.assist = 'arcade';
  const seen = { off: 0, upright: 1 };
  for (let i = 0; i < 4 / dt; i++) {
    const time = i * dt;
    vehicle.surface = gripUnder(surface, time >= SETTLES && time < SETTLES + PACK.slide / 1000);
    const { distance } = driver.tracker, reach = 7 + vehicle.speed * 0.45;
    driver.towards(drivingFrame(distance + reach, 1).point, Math.min(vehicle.forwardSpeed, safeSpeed(distance - FINISH_METRES, surface)) - (time < SETTLES ? 0 : 0.4));
    seen.off = Math.max(seen.off, Math.abs(driver.tracker.off));
    seen.upright = Math.min(seen.upright, driver.up.y);
  }
  assert.equal(driver.strayedAt, null, `${metres} m: brought back`);
  driver.remove();
  return seen;
}

for (const [name, surface] of [['dry', 1], ['wet', gripOf(1)]]) test(`a car that slides on the ${name} loop stays on the road, at 200 places`, async () => {
  const world = await open(FINISH_METRES, FINISH_METRES + LOOP_METRES);
  let worst = { off: 0 };
  for (let i = 0; i < 200; i++) {
    const metres = i * LOOP_METRES / 200, seen = slideAt(world, metres, surface);
    if (seen.off > worst.off) worst = { ...seen, metres };
    assert.ok(seen.upright > 0.8, `${metres.toFixed(0)} m: ${JSON.stringify(seen)}`);
  }
  console.log(`${name}: off at most ${worst.off.toFixed(2)} m, at ${worst.metres.toFixed(0)} m`);
  // Its middle never gets past the edge, where the walls stand.
  assert.ok(worst.off < ROAD_WIDTH / 2 + 0.05, JSON.stringify(worst));
});
