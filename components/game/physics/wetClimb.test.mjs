import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH } from '../environment/climb.ts';
import { routeFrame } from '../environment/route.ts';
import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD } from '../garage/catalog.ts';
import { brief, car, dt, follow, open, tidy } from './climbDriver.mjs';
import { gripOf } from './roadGrip.ts';

const wet = Number(process.env.WET ?? 1), climb = await open(0, CLIMB_LENGTH + 400), loop = await open(CLIMB_LENGTH + 8100, CLIMB_LENGTH + 9000);
tidy(test);

// WET_CARS=s15,saga and so on drives those both ways, and WET=0.5 on a damp road. Each way takes about 15 seconds.
const chosen = process.env.WET_CARS?.split(',').flatMap(id => [[id, 1], [id, -1]]) ?? [['s15', 1], ['myvi', -1]];
for (const [id, way] of chosen) test(`a careful player keeps the ${id} on a wet road all the way ${way === 1 ? 'up' : 'down'}, with Arcade`, () => {
  const from = way === 1 ? 60 : CLIMB_LENGTH - 60, to = CLIMB_LENGTH - from;
  const driver = car(climb, from, way, 0, CARS[id].create({ ...DEFAULT_BUILD, car: id }));
  driver.assist = 'arcade';
  driver.vehicle.surface = gripOf(wet);
  const result = follow(driver, way, 25 * Math.sqrt(gripOf(wet)), distance => way * (distance - to) > 0, 1200);
  console.log(id, way === 1 ? 'up' : 'down', brief(result));
  // As in the dry, the car stays nearer to its line than any barrier is.
  assert.ok(result.off < 4 && result.slowest > 5 * Math.sqrt(gripOf(wet)) && result.upright > 0.95 && result.heave < 0.7, brief(result));
});

test('every car pulls away uphill on a wet road, on the steepest places of both roads', () => {
  const steepest = (from, to) => Array.from({ length: Math.floor((to - from) / 10) }, (_, i) => from + i * 10).map(d => ({ d, rise: (routeFrame(d + 15).point.y - routeFrame(d - 15).point.y) / 30 })).sort((a, b) => Math.abs(b.rise) - Math.abs(a.rise))[0];
  for (const [world, { d, rise }] of [[climb, steepest(60, CLIMB_LENGTH - 200)], [loop, steepest(21400, 21900)]]) {
    const way = Math.sign(rise), slow = {};
    for (const [id, { create }] of Object.entries(CARS)) for (const assist of ['arcade', 'pro']) {
      const driver = car(world, d, way, 0, create({ ...DEFAULT_BUILD, car: id }));
      driver.assist = assist;
      driver.vehicle.surface = gripOf(wet);
      for (let i = 0; i < 0.5 / dt; i++) driver.step({ brake: 1 });
      const result = follow(driver, way, 12, distance => way * (distance - d) > 60, 30);
      slow[`${id} ${assist}`] = Number(result.time.toFixed(1));
      assert.ok(result.time < 20 && result.off < 5, `${id} ${assist}, ${(Math.abs(rise) * 100).toFixed(0)}% at ${d} m: ${brief(result)}`);
      driver.remove();
    }
    console.log(`${(Math.abs(rise) * 100).toFixed(0)}% at ${d} m`, JSON.stringify(slow));
  }
});
