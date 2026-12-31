import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD } from '../garage/catalog.ts';

const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120;

/** The car on flat road at 90 km/h, leaning on the wheels of one side as after a knock from a wall, and steered so that it would roll further. */
function onTwoWheels(car, setup, assistLevel, side) {
  const vehicle = CARS[car].create({ ...DEFAULT_BUILD, car, setups: { ...DEFAULT_BUILD.setups, [car]: setup } });
  const { mass, inertia, cgHeight, frontTrack, radius } = vehicle.spec, lean = side * 0.35, speed = 25;
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0));
  const height = cgHeight * Math.cos(lean) + (frontTrack / 2) * Math.sin(Math.abs(lean));
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, height, 0).setRotation({ x: 0, y: 0, z: Math.sin(lean / 2), w: Math.cos(lean / 2) })
    .setLinvel(0, 0, speed).setAngularDamping(0.15).setCanSleep(false));
  const { floor, cabin, middle } = CARS[car];
  world.createCollider(R.ColliderDesc.roundCuboid(...floor.half, 0.05).setTranslation(0, floor.y, middle).setFriction(0.2)
    .setMassProperties(mass, { x: 0, y: 0.03 - floor.y, z: -middle }, inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  world.createCollider(R.ColliderDesc.cuboid(...cabin.half).setTranslation(0, cabin.y, cabin.z).setMass(0).setFriction(0.25), body);
  vehicle.wheels.forEach(wheel => { wheel.omega = speed / radius; });
  let lowest = 1;
  for (let i = 0; i < 360; i++) {
    vehicle.step(body, world, R, { steer: side, throttle: 1, direction: 1, braking: 0, handbrake: false, gear: 3, shifting: false, assistLevel }, dt);
    world.step();
    lowest = Math.min(lowest, vehicle.upright);
  }
  const result = { lowest, upright: vehicle.upright, grounded: vehicle.grounded };
  world.free();
  return result;
}

for (const [id, car] of Object.entries(CARS)) for (const { id: setup } of car.setups)
  test(`${id} ${setup}: knocked onto two wheels, the car comes down on all four`, () => {
    for (const assistLevel of ['arcade', 'sport']) for (const side of [1, -1]) {
      const { lowest, upright, grounded } = onTwoWheels(id, setup, assistLevel, side), where = `${assistLevel}, side ${side}, lowest ${lowest.toFixed(2)}`;
      assert.ok(lowest > 0.7, where);
      assert.ok(upright > 0.98 && grounded >= 3, where);
    }
  });
