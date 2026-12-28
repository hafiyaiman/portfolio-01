import test from 'node:test';
import assert from 'node:assert/strict';
import { ROAD_LENGTH } from '../environment/track.ts';
import { drivingFrame } from '../environment/route.ts';
import { FINISH_METRES, LAP_START, LOOP_METRES, placeOf } from '../multiplayer/raceRoutes.ts';
import { brief, car, dt, follow, open, R, tidy, worlds } from '../physics/climbDriver.mjs';
import { gripOf } from '../physics/roadGrip.ts';
import { levelledCar } from './levelled.ts';
import { gripUnder, pushCar, strengthOf } from './packDrive.ts';
import { PACK } from './packRules.ts';
import { PACK_ROWS } from './packRows.ts';
import { safeSpeed } from './safeSpeed.ts';

tidy(test);

test('the safe speed falls before a bend, and is what a good driver could still brake from', () => {
  const all = Array.from({ length: Math.floor(ROAD_LENGTH / 5) }, (_, i) => safeSpeed(i * 5));
  assert.ok(Math.min(...all) > 8 && Math.max(...all) > 50, `${Math.min(...all)} to ${Math.max(...all)} m/s`);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1] ** 2 - all[i] ** 2 < 2 * 6 * 10.5, `${i * 5} m: from ${all[i - 1]} to ${all[i]}`);
  assert.equal(safeSpeed(0), safeSpeed(ROAD_LENGTH), 'round and round');
  assert.ok(safeSpeed(100, 0.75) < safeSpeed(100));
});

test('Turbo never makes a bend impossible', async () => {
  const world = await open(FINISH_METRES, FINISH_METRES + LOOP_METRES), longest = { off: 0, upright: 1 };
  let faster = 0;
  for (const surface of [1, gripOf(1)]) for (const { metres } of PACK_ROWS) {
    const from = placeOf('loop', LAP_START + metres), times = [];
    for (const turbo of [false, true]) {
      const driver = car(world, from, 1, Math.min(25, safeSpeed(from - FINISH_METRES, surface) * 0.8), levelledCar('s15'));
      driver.assist = 'arcade';
      driver.vehicle.surface = surface;
      // Faster than on the calm laps, so this driver looks as far ahead as it takes to brake.
      driver.sight = 150;
      let left = PACK.turboLast / 1000, gone = 0, last = from;
      driver.push = ({ brake }) => {
        left -= dt;
        const { vehicle } = driver;
        if (turbo && left > 0 && !brake) pushCar(driver.body, driver.forward, { turbo: 1, speed: vehicle.forwardSpeed, limit: safeSpeed(driver.tracker.distance - FINISH_METRES, surface), dt });
      };
      const result = follow(driver, 1, 45, distance => {
        gone += ((distance - last + LOOP_METRES * 1.5) % LOOP_METRES) - LOOP_METRES / 2;
        last = distance;
        return gone > 300;
      }, 60);
      times.push(result.time);
      if (turbo) {
        longest.off = Math.max(longest.off, result.off);
        longest.upright = Math.min(longest.upright, result.upright);
        assert.ok(result.off < 4 && result.upright > 0.95, `row at ${metres} m, grip ${surface}: ${brief(result)}`);
      }
      driver.remove();
    }
    faster += times[0] - times[1];
  }
  console.log(`off at most ${longest.off.toFixed(2)} m, a Turbo saves ${(faster / PACK_ROWS.length / 2).toFixed(2)} s`);
  assert.ok(faster > 0, 'it helps');
});

/** Speed after a minute flat out on a flat plane. */
function topSpeed(tailwind) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 }), { point } = drivingFrame(FINISH_METRES + 1040, 1);
  world.timestep = dt;
  worlds.push(world);
  world.createCollider(R.ColliderDesc.cuboid(5000, 0.5, 5000).setTranslation(point.x, point.y - 0.5, point.z).setFriction(0.85));
  world.step();
  const driver = car(world, FINISH_METRES + 1040, 1, 0, levelledCar('s15'));
  driver.assist = 'arcade';
  driver.vehicle.strength = strengthOf(tailwind);
  for (let i = 0; i < 60 / dt; i++) driver.step({ throttle: 1 });
  return driver.vehicle.speed;
}
test('4 percent more speed is 4 percent', () => {
  const plain = topSpeed(0), more = topSpeed(0.04);
  console.log(`${(plain * 3.6).toFixed(1)} km/h, with a full tailwind ${(more * 3.6).toFixed(1)} km/h`);
  assert.ok(more / plain > 1.03 && more / plain < 1.05, `${more / plain}`);
});

test('spilled tea takes half of the grip, and only while the car slides', () => {
  assert.deepEqual([gripUnder(1, true), gripUnder(0.75, true), gripUnder(1, false), gripUnder(0.75, false)], [0.5, 0.375, 1, 0.75]);
});
