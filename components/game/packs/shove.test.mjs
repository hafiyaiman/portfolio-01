import test from 'node:test';
import assert from 'node:assert/strict';
import { ROAD_WIDTH } from '../environment/track.ts';
import { drivingFrame } from '../environment/route.ts';
import { FINISH_METRES, LOOP_METRES } from '../multiplayer/raceRoutes.ts';
import { car, dt, open, tidy } from '../physics/climbDriver.mjs';
import { gripOf } from '../physics/roadGrip.ts';
import { Bumps, boxOf, keepOnRoad, push } from './bump.ts';
import { levelledCar } from './levelled.ts';
import { loopFrame } from './loopPlace.ts';
import { safeSpeed } from './safeSpeed.ts';

tidy(test);

const SHAPE = { floor: { half: [0.78, 0.12, 2.05] }, middle: 0 };
/** An equal car comes from the side at 6 m/s and steers in with all its grip for 1.5 s. */
function shovedAt(world, metres, side, surface) {
  const vehicle = levelledCar('s15'), driver = car(world, FINISH_METRES + metres, 1, safeSpeed(metres, surface), vehicle), bumps = new Bumps(), seen = { off: 0, upright: 1, hits: 0 };
  let time = 0, foe = null;
  driver.assist = 'arcade';
  vehicle.surface = surface;
  driver.push = () => {
    if (time < 1 || time > 2.5) return;
    const { body } = driver, own = boxOf(body.translation(), body.rotation(), body.linvel(), SHAPE), wx = own.az * side, wz = -own.ax * side;
    foe ??= { ...own, x: own.x + wx * 1.75, z: own.z + wz * 1.75, vx: own.vx - wx * 6, vz: own.vz - wz * 6 };
    const along = (own.vx - foe.vx) * own.ax + (own.vz - foe.vz) * own.az;
    Object.assign(foe, { ax: own.ax, az: own.az, y: own.y, vx: foe.vx + own.ax * along - wx * 18 * dt, vz: foe.vz + own.az * along - wz * 18 * dt });
    const got = bumps.step(own, new Map([[1, { box: foe, jumps: 0 }]]), dt);
    if (!got) return;
    foe.vx -= got.x; foe.vz -= got.z;
    seen.hits += Math.hypot(got.x, got.z);
    push(body, keepOnRoad(got, body.linvel(), loopFrame(body.translation().x, body.translation().z)));
  };
  for (; time < 4; time += dt) {
    const { distance } = driver.tracker;
    driver.towards(drivingFrame(distance + 7 + vehicle.speed * 0.45, 1).point, safeSpeed(distance - FINISH_METRES, surface));
    seen.off = Math.max(seen.off, Math.abs(driver.tracker.off));
    seen.upright = Math.min(seen.upright, driver.up.y);
  }
  assert.equal(driver.strayedAt, null, `${metres} m: brought back`);
  driver.remove();
  return seen;
}
for (const side of [1, -1]) for (const [name, surface] of [['dry', 1], ['wet', gripOf(1)]]) test(`shoved from the ${side > 0 ? 'left' : 'right'} on the ${name} loop a car stays on the road, at 50 places`, async () => {
  const world = await open(FINISH_METRES, FINISH_METRES + LOOP_METRES);
  for (let i = 0; i < 50; i++) {
    const metres = (i + 0.5) * LOOP_METRES / 50, seen = shovedAt(world, metres, side, surface);
    assert.ok(seen.hits > 3 && seen.upright > 0.9 && seen.off < ROAD_WIDTH / 2 + 0.5, `${metres.toFixed(0)} m: ${JSON.stringify(seen)}`);
  }
});
