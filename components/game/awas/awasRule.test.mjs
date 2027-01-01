import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS, CAR_IDS } from '../garage/cars.ts';
import { ROAD_WIDTH } from '../environment/track.ts';
import { outsideClimb } from '../environment/climb.ts';
import { routeFrame } from '../environment/route.ts';
import { CIVIC } from '../physics/civicPhysics.ts';
import * as malaysian from '../physics/malaysianCars.ts';
import { S70 } from '../physics/s70Physics.ts';
import { SATRIA } from '../physics/satriaPhysics.ts';
import { awasPlaces } from './awasPlaces.ts';
import { AWAS_CAMERAS, AwasWatch, believable, MOST_KMH, SPEED_LIMIT } from './awasRule.ts';

/** Drives from one place to another in steps, and returns what was caught. `speed` is of the place. */
function drive(watch, from, to, speed, { free = true, step = 1.5, car = 0 } = {}) {
  const way = Math.sign(to - from), all = [];
  for (let d = from; (to - d) * way >= 0; d += way * step) { const caught = watch.step(d, speed(d), free, car); if (caught) all.push({ way: caught.camera.way, kmh: caught.kmh }); }
  return all;
}

test('a fast car is caught once, with its top speed on the straight and not that at the camera', () => {
  assert.deepEqual(drive(new AwasWatch(), 7300, 7900, d => (d > 7490 && d < 7510 ? 142.26 : 90)), [{ way: 1, kmh: 142.3 }]);
  assert.deepEqual(drive(new AwasWatch(), 7900, 7300, () => 121), [{ way: -1, kmh: 121 }], 'the way down has a camera of its own');
  assert.deepEqual(drive(new AwasWatch(), 7300, 7900, d => (d < 7390 ? 200 : 80)), [{ way: 1, kmh: 80 }], 'speed before the straight does not count');
  const watch = new AwasWatch();
  assert.equal(drive(watch, 7300, 7900, () => 100).length + drive(watch, 7900, 7300, () => 100).length + drive(watch, 7300, 7900, () => 100).length, 3, 'every pass counts');
});

test('nobody is caught at the limit, in a race, off the road or after being put there', () => {
  assert.deepEqual(drive(new AwasWatch(), 7300, 7900, () => SPEED_LIMIT), []);
  assert.deepEqual(drive(new AwasWatch(), 7300, 7900, () => 150, { free: false }), []);
  const watch = new AwasWatch();
  drive(watch, 7300, 7600, () => 200, { free: false });
  assert.deepEqual(drive(watch, 7600, 7900, () => 90), [{ way: 1, kmh: 90 }], 'a race that ended there leaves no speed behind');
  watch.step(null, 100, true);
  assert.equal(watch.step(7680, 100, true), null);
  watch.step(7500, 100, true);
  assert.equal(watch.step(7675, 100, true), null, 'a jump over the line');
});

test('another car put in the place of the first does not take over its top speed', () => {
  for (const [from, middle, to, way] of [[7300, 7560, 7900, 1], [7900, 7560, 7300, -1]]) {
    const slow = new AwasWatch(), fast = new AwasWatch();
    drive(slow, from, middle, () => 216, { car: 1 });
    assert.deepEqual(drive(slow, middle, to, () => 40, { car: 2 }), [], 'slow in the second car');
    drive(fast, from, middle, () => 216, { car: 1 });
    assert.deepEqual(drive(fast, middle, to, () => 90, { car: 2 }), [{ way, kmh: 90 }], 'too fast in the second car as well');
  }
  const watch = new AwasWatch();
  watch.step(7671, 216, true, 1);
  assert.equal(watch.step(7673, 216, true, 2), null, 'swapped on the line');
});

test('whoever turns round before the camera is not caught, and begins again', () => {
  const watch = new AwasWatch();
  assert.deepEqual(drive(watch, 7300, 7650, d => (d < 7500 ? 180 : 40)), []);
  assert.deepEqual(drive(watch, 7648, 7600, () => 30), []);
  assert.deepEqual(drive(watch, 7601, 7700, () => 70), [{ way: 1, kmh: 70 }]);
});

test('the straight is straight, and pole and sign stand behind the rail within reach of the picture', () => {
  for (const { way, from, shoot, pole } of AWAS_CAMERAS) {
    const a = routeFrame(from).tangent;
    for (let d = Math.min(from, pole); d <= Math.max(from, pole); d += 10) assert.ok(a.angleTo(routeFrame(d).tangent) < 0.23, `a bend at ${d}`);
    assert.ok((pole - shoot) * way > 10 && (pole - shoot) * way < 25);
  }
  for (const { pole, sign } of awasPlaces()) for (const { x, z } of [pole, sign]) { const away = outsideClimb(x, z); assert.ok(away > 0.95 && away < 1.6, `${away} m from the asphalt of ${ROAD_WIDTH} m`); }
});

test('the server believes every speed that a car can reach, and none far above it', () => {
  const facts = { s70: S70, civic: CIVIC, saga: malaysian.SAGA, x50: malaysian.X50, axia: malaysian.AXIA, myvi: malaysian.MYVI, satria: SATRIA };
  assert.deepEqual(Object.keys(MOST_KMH).sort(), [...CAR_IDS].sort());
  for (const [car, { engine }] of Object.entries(facts)) { const top = engine.topSpeed * 3.6; assert.ok(MOST_KMH[car] >= top * 1.1 && MOST_KMH[car] <= top * 1.2, `${CARS[car].name}: ${top}`); }
  assert.ok(believable('s15', 210) && !believable('axia', 210) && !believable('civic', 900) && !believable('civic', SPEED_LIMIT));
});
