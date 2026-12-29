import test from 'node:test';
import assert from 'node:assert/strict';
import { ROAD_LENGTH, roadFrame } from '../environment/track.ts';
import { drivingFrame } from '../environment/route.ts';
import { CAR_IDS } from '../garage/cars.ts';
import { FINISH_METRES, LOOP_METRES } from '../multiplayer/raceRoutes.ts';
import { car, dt, open, R, tidy, worlds } from '../physics/climbDriver.mjs';
import { gripOf } from '../physics/roadGrip.ts';
import { levelledCar } from './levelled.ts';
import { gripUnder } from './packDrive.ts';
import { PACK } from './packRules.ts';
import { safeSpeed } from './safeSpeed.ts';

tidy(test);
const AT = FINISH_METRES + 1040, WET = gripOf(1);

/** A car that goes at this speed over a flat plane, standing quietly on its springs. */
function onPlane(id, speed, surface = 1, assist = 'sport') {
  const world = new R.World({ x: 0, y: -9.81, z: 0 }), { point } = drivingFrame(AT, 1);
  world.timestep = dt;
  worlds.push(world);
  world.createCollider(R.ColliderDesc.cuboid(5000, 0.5, 5000).setTranslation(point.x, point.y - 0.5, point.z).setFriction(0.85));
  world.step();
  const driver = car(world, AT, 1, speed, levelledCar(id));
  Object.assign(driver, { assist });
  driver.vehicle.surface = surface;
  for (let i = 0; i < 3 / dt; i++) driver.step({ throttle: driver.vehicle.forwardSpeed < speed ? 1 : 0.2 });
  return driver;
}
const yaw = driver => driver.body.angvel().y;

test('a key turns the car at once, and costs no speed', () => {
  for (const id of CAR_IDS) for (const surface of [1, WET]) for (const speed of [20, 30, 38]) {
    const driver = onPlane(id, speed, surface), name = `${id}, ${speed} m/s, grip ${surface}`, from = driver.vehicle.speed, turning = [];
    for (let i = 0; i < 2 / dt; i++) { driver.step({ throttle: 1, steer: 1 }); turning.push(yaw(driver)); }
    const nearly = turning.findIndex(rate => rate > 0.9 * turning.at(-1)) * dt;
    assert.ok(nearly < 0.25, `${name}: turns after ${nearly.toFixed(2)} s`);
    assert.ok(Math.max(...turning) < 1.25 * turning.at(-1), `${name}: swings out to ${Math.max(...turning).toFixed(2)} of ${turning.at(-1).toFixed(2)} rad/s`);
    assert.ok(driver.vehicle.speed > from - 1, `${name}: from ${from.toFixed(1)} to ${driver.vehicle.speed.toFixed(1)} m/s`);
    let straight = 0;
    for (; straight < 1 && Math.abs(yaw(driver)) > 0.1 * turning.at(-1); straight += dt) driver.step({ throttle: 1 });
    assert.ok(straight < 0.2, `${name}: straight after ${straight.toFixed(2)} s`);
    for (let i = 0; i < 1 / dt; i++) { driver.step({ throttle: 1 }); assert.ok(yaw(driver) > -0.06, `${name}: swings back`); }
  }
});

test('it holds bends that a road car cannot, and tea takes that away', () => {
  const pull = surface => { const driver = onPlane('x50', 25, surface); for (let i = 0; i < 2 / dt; i++) driver.step({ throttle: 0.6, steer: 1 }); return yaw(driver) * driver.vehicle.speed; };
  const [dry, wet, tea] = [pull(1), pull(WET), pull(gripUnder(1, true))];
  console.log(`dry ${dry.toFixed(1)}, wet ${wet.toFixed(1)}, on tea ${tea.toFixed(1)} m/s2`);
  assert.ok(dry > 17 && dry < 21 && wet > 12.5 && tea < 0.58 * dry, `${dry} ${wet} ${tea}`);
});

test('braking takes nothing from a bend', () => {
  for (const id of CAR_IDS) {
    const driver = onPlane(id, 30);
    for (let i = 0; i < 0.5 / dt; i++) driver.step({ throttle: 1, steer: 1 });
    let pull = 0;
    for (let i = 0; i < 1 / dt; i++) { driver.step({ brake: 1, steer: 1 }); pull += yaw(driver) * driver.vehicle.speed * dt; }
    assert.ok(pull > 17 && driver.vehicle.speed < 22, `${id}: ${pull.toFixed(1)} m/s2, down to ${driver.vehicle.speed.toFixed(1)} m/s`);
  }
});

test('it stops as softly as the road is slippery, to the last metre', () => {
  for (const id of CAR_IDS) for (const surface of [1, WET, gripUnder(WET, true)]) {
    const driver = onPlane(id, 8, surface), slowing = { rolling: 0, last: 0 };
    for (let i = 0, before = driver.vehicle.speed; i < 5 / dt; i++) {
      driver.step({ brake: 1 });
      const speed = driver.body.linvel(), now = Math.hypot(speed.x, speed.z), part = before > 1.5 ? 'rolling' : 'last';
      if (i > 0.3 / dt) slowing[part] = Math.max(slowing[part], (before - now) / dt);
      before = now;
    }
    assert.ok(slowing.last < 1.15 * slowing.rolling, `${id}, grip ${surface}: ${slowing.rolling.toFixed(1)}, then ${slowing.last.toFixed(1)} m/s2`);
  }
});

test('the setting for driving aids changes nothing', () => {
  const [arcade, sport, pro] = ['arcade', 'sport', 'pro'].map(assist => {
    const driver = onPlane('s70', 25, 1, assist);
    for (let i = 0; i < 3 / dt; i++) driver.step({ throttle: 1, steer: i % 120 < 60 ? 1 : -1 });
    return [driver.position.toArray(), driver.vehicle.speed];
  });
  assert.deepEqual(sport, arcade);
  assert.deepEqual(pro, arcade);
});

test('no key makes it slide away or fall over', () => {
  const keys = {
    'left and right': t => ({ throttle: 1, steer: t % 1 < 0.5 ? 1 : -1 }), 'quick taps': t => ({ throttle: 1, steer: t % 0.3 < 0.15 ? 1 : -1 }),
    'braking in a bend': t => (t < 1 ? { throttle: 1, steer: 1 } : { brake: 1, steer: 1 }), 'off the gas': t => ({ throttle: t < 1 ? 1 : 0, steer: 1 }),
  };
  for (const id of CAR_IDS) for (const surface of [1, WET]) for (const [name, key] of Object.entries(keys)) for (const speed of [12, 25, 38]) {
    const driver = onPlane(id, speed, surface);
    let up = 1, tail = 0;
    for (let i = 0; i < 4 / dt; i++) {
      driver.step(key(i * dt));
      up = Math.min(up, driver.up.y);
      if (driver.vehicle.forwardSpeed > 12) tail = Math.max(tail, Math.abs(driver.vehicle.beta) * 180 / Math.PI);
    }
    assert.ok(up > 0.985 && tail < 10, `${id}, ${name} at ${speed} m/s, grip ${surface}: leans to ${up.toFixed(3)}, slides ${tail.toFixed(1)} degrees`);
  }
});

test('backwards it steers like any car', () => {
  const driver = onPlane('x50', 0);
  for (let i = 0; i < 3 / dt; i++) driver.step({ brake: 1, steer: 1 });
  assert.ok(driver.vehicle.forwardSpeed < -3 && yaw(driver) < -0.3 && yaw(driver) > -2, `${driver.vehicle.forwardSpeed} m/s, ${yaw(driver)} rad/s`);
});

const STEP = 10, COUNT = Math.round(ROAD_LENGTH / STEP);
/** The speed for each 10 m of the loop at which a bend pulls with `hold` m/s2, with time to brake for it. */
function paces(hold) {
  const ways = Array.from({ length: COUNT }, (_, i) => roadFrame(i / COUNT).tangent);
  const bends = ways.map((a, i) => { const b = ways[(i + 1) % COUNT]; return hold * STEP / Math.max(1e-3, Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z))); });
  return bends.map((_, i) => Math.sqrt(Math.min(60 ** 2, ...Array.from({ length: 31 }, (_, ahead) => bends[(i + ahead) % COUNT] + 2 * 5 * ahead * STEP))));
}
/** Drives a part of the loop as a player with a keyboard: left, right or nothing, seen and pressed `late` seconds later. */
function byKeys(world, id, from, metres, { surface, hold, late = 0.2 }) {
  const driver = car(world, FINISH_METRES + from, 1, 0, levelledCar(id)), pace = paces(hold * surface), plan = [[0, 0, 5]], seen = { time: 0, wide: 0, stands: 0 };
  driver.vehicle.surface = surface;
  for (let i = 0; driver.tracker.distance < FINISH_METRES + from + metres; i++) {
    const { distance } = driver.tracker, { speed, forwardSpeed } = driver.vehicle, time = i * dt;
    if (i % 6 === 0) {
      const { forward: f, position: p } = driver, aim = drivingFrame(distance + 6 + speed * 0.5, 1).point.sub(p);
      const wanted = 2 * Math.sin(Math.atan2(f.z * aim.x - f.x * aim.z, f.x * aim.x + f.z * aim.z)) * speed / Math.max(4, Math.hypot(aim.x, aim.z)), way = Math.sign(wanted);
      const key = Math.abs(wanted) > 0.06 && (wanted - yaw(driver) / 2) * way > Math.max(0.04, Math.abs(wanted) / 8) ? way : 0;
      const ahead = distance - FINISH_METRES + speed * (late + 0.1);
      plan.push([time + late, key, pace[Math.floor(ahead / STEP) % COUNT]]);
    }
    while (plan.length > 1 && plan[1][0] <= time) plan.shift();
    const [, steer, target] = plan[0], over = forwardSpeed - target;
    driver.step({ steer, throttle: over < 0 ? 1 : 0, brake: over > 0.5 ? Math.min(1, over * 0.5) : 0 });
    const lane = drivingFrame(driver.tracker.distance, 1).point, { position } = driver;
    if (Math.hypot(position.x - lane.x, position.z - lane.z) > 4) seen.wide += dt;
    seen.stands = driver.vehicle.speed < 1 && time > 3 ? seen.stands + dt : 0;
    seen.time = time;
    assert.ok(seen.stands < 3 && time < 400, `${id}, grip ${surface}: stuck at ${(distance - FINISH_METRES).toFixed(0)} m after ${time.toFixed(0)} s`);
  }
  driver.remove();
  return seen;
}

test('a player who only presses left and right gets round the tightest bends, dry and wet', async () => {
  const world = await open(FINISH_METRES + 2200, FINISH_METRES + 5500);
  for (const surface of [1, WET]) {
    const { time, wide } = byKeys(world, 'x50', 2300, 3000, { surface, hold: 13 });
    console.log(`grip ${surface}: ${time.toFixed(0)} s, ${wide.toFixed(1)} s far from the lane`);
    assert.ok(wide < 3, `${wide} s far from the lane`);
    assert.ok(time < (surface === 1 ? 155 : 170), `${time} s`);
  }
});

test('tea at the pace of a player can throw a car against the barrier, but not over', async () => {
  const world = await open(FINISH_METRES, FINISH_METRES + LOOP_METRES), worst = { up: 1 };
  for (const [id, hold] of [['x50', 13], ['s15', 15]]) for (let i = 1; i < 98; i++) {
    const metres = i * LOOP_METRES / 100, pace = place => Math.min(42, safeSpeed(place) * Math.sqrt(hold / 9)), driver = car(world, FINISH_METRES + metres, 1, pace(metres), levelledCar(id));
    for (let j = 0; j < 5 / dt; j++) {
      const time = j * dt, { distance } = driver.tracker, { vehicle } = driver;
      vehicle.surface = gripUnder(1, time >= 1 && time < 1 + PACK.slide / 1000);
      driver.towards(drivingFrame(distance + 7 + vehicle.speed * 0.45, 1).point, Math.min(vehicle.forwardSpeed, pace(distance - FINISH_METRES)) - (time < 1 ? 0 : 0.4));
      if (driver.up.y < worst.up) Object.assign(worst, { up: driver.up.y, id, metres });
    }
    driver.remove();
  }
  console.log(`leans to ${worst.up.toFixed(2)}, ${worst.id} at ${worst.metres.toFixed(0)} m`);
  assert.ok(worst.up > 0.75, JSON.stringify(worst));
});
