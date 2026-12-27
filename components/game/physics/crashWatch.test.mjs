import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { CrashWatch } from './crashWatch.ts';
import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD } from '../garage/catalog.ts';

const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120;

/** A car on a road that climbs `slope` degrees ahead, perhaps with a wall `wall` metres ahead of its middle. */
function rig(create, { slope = 0, wall, speed = 0 } = {}) {
  const vehicle = create(DEFAULT_BUILD), lean = slope * Math.PI / 180, watch = new CrashWatch();
  const world = new R.World({ x: 0, y: -9.81 * Math.cos(lean), z: -9.81 * Math.sin(lean) });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0));
  if (wall) world.createCollider(R.ColliderDesc.cuboid(20, 2, 0.5).setTranslation(0, 1, wall + 0.5));
  const { mass, inertia, cgHeight, radius } = vehicle.spec;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, cgHeight + 0.05, 0).setAngularDamping(0.15).setCanSleep(false));
  world.createCollider(R.ColliderDesc.cuboid(0.8, 0.1, 2.1).setMassProperties(mass, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  /** True when it could not drive on at any moment. */
  const run = (seconds, input = {}) => {
    let crashed = false;
    for (let i = 0; i < seconds / dt; i++) {
      const all = { steer: 0, throttle: 0, braking: 0, handbrake: false, direction: 1, gear: input.direction === -1 ? -1 : 1, shifting: false, assistLevel: 'sport', ...input };
      vehicle.step(body, world, R, all, dt);
      crashed = watch.step(body.translation(), vehicle.upright, all.handbrake ? 0 : all.throttle, dt) || crashed;
      world.step();
    }
    return crashed;
  };
  run(1, { braking: 1 });
  body.setLinvel({ x: 0, y: 0, z: speed }, true);
  vehicle.wheels.forEach(wheel => { wheel.omega = speed / radius; });
  return { run, watch, free: () => world.free() };
}
const using = (create, options, work) => { const r = rig(create, options); try { return work(r); } finally { r.free(); } };

for (const { short: name, create: Car } of Object.values(CARS)) {
  test(`${name}: a knock it can drive away from is no accident`, () => {
    for (const speed of [10, 20, 35]) using(Car, { wall: 8, speed }, ({ run }) => {
      assert.equal(run(2), false, `${speed} m/s`);
      assert.equal(run(5), false, 'standing there with no pedal pressed');
      assert.equal(run(3, { throttle: 1, direction: -1 }), false, 'backing away');
    });
  });

  test(`${name}: held by a wall with the gas down, it cannot drive on`, () => {
    using(Car, { wall: 4 }, ({ run }) => assert.equal(run(6, { throttle: 1 }), true));
  });

  test(`${name}: starting on a steep road, or a burnout, is no accident`, () => {
    for (const slope of [0, 8, 12]) using(Car, { slope }, ({ run }) => assert.equal(run(6, { throttle: 0.8 }), false, `${slope} degrees`));
    using(Car, {}, ({ run }) => assert.equal(run(6, { throttle: 1, handbrake: true }), false));
  });
}

const at = z => ({ x: 0, y: 0, z });
const steps = (watch, seconds, { up = 1, gas = 0, z = 0, speed = 0 } = {}) => { for (let i = 0; i < seconds / dt; i++) watch.step(at(z + speed * i * dt), up, gas, dt); return watch.crashed; };

test('a car on its side or roof cannot drive on, one that leans for a moment can', () => {
  const watch = new CrashWatch();
  assert.equal(steps(watch, 0.5, { up: 0.1 }), false);
  assert.equal(steps(watch, 0.5), false);
  assert.equal(steps(watch, 1.2, { up: -1 }), true);
});

test('rocking to and fro without getting away counts as well', () => {
  const watch = new CrashWatch();
  for (let i = 0; i < 6; i++) { steps(watch, 0.6, { gas: 1, z: i % 2 * 0.5 }); steps(watch, 0.3, { z: i % 2 * 0.5 }); }
  assert.equal(watch.crashed, true);
});

test('it lasts until the car gets away on its wheels, or is put back', () => {
  const watch = new CrashWatch();
  assert.equal(steps(watch, 4, { gas: 1 }), true);
  assert.equal(steps(watch, 60), true);
  assert.equal(steps(watch, 1, { up: -1, speed: 10 }), true, 'sliding on its roof');
  assert.equal(steps(watch, 1, { z: 10, speed: 6 }), false);
  assert.equal(steps(watch, 4, { gas: 1, z: 16 }), true);
  watch.clear();
  assert.equal(steps(watch, 1, { gas: 1, z: 16 }), false);
});
