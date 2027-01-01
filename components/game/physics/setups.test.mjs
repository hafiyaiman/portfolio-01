import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD, SETUPS, validateBuild } from '../garage/catalog.ts';

const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120;

/** The car on endless flat road, already rolling. `drive` gets the controls for a time. */
function run(car, setup, { speed = 0, seconds, assistLevel = 'sport', drive }) {
  const vehicle = CARS[car].create({ ...DEFAULT_BUILD, car, setups: { ...DEFAULT_BUILD.setups, [car]: setup } });
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0));
  const { mass, inertia, cgHeight } = vehicle.spec;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, cgHeight + 0.02, 0).setAngularDamping(0.15).setCanSleep(false));
  world.createCollider(R.ColliderDesc.cuboid(0.8, 0.1, 2.1).setMassProperties(mass, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  body.setLinvel({ x: 0, y: 0, z: speed }, true);
  vehicle.wheels.forEach(wheel => { wheel.omega = speed / vehicle.spec.radius; });
  let gear = 1, wait = 0, tail = 0, up = 1, path = 0;
  for (let i = 0; i < 6; i++) gear = vehicle.nextGear(speed, gear, 1);
  for (let t = 0; t < seconds; t += dt) {
    wait = Math.max(0, wait - dt);
    const input = { steer: 0, throttle: 0, braking: 0, handbrake: false, ...drive(t) };
    if (!wait) { const next = vehicle.nextGear(vehicle.speed, gear, input.throttle); if (next !== gear) { gear = next; wait = vehicle.shift.wait; } }
    vehicle.step(body, world, R, { ...input, direction: 1, gear, shifting: wait > vehicle.shift.wait - vehicle.shift.gap, assistLevel }, dt);
    world.step();
    if (vehicle.speed > 5) tail = Math.max(tail, Math.abs(vehicle.wheels[2].slip + vehicle.wheels[3].slip) * 90 / Math.PI);
    up = Math.min(up, new Vector3(0, 1, 0).applyQuaternion(new Quaternion().copy(body.rotation())).y);
    path = vehicle.speed / Math.max(0.01, Math.abs(body.angvel().y));
  }
  const result = { speed: vehicle.speed, tail, up, radius: path, z: body.translation().z };
  world.free();
  return result;
}
const grip = Object.keys(CARS).flatMap(car => SETUPS[car].filter(setup => setup !== 'drift').map(setup => [car, setup]));

test('every car offers Stock and Modded, and only cars that drive the rear wheels alone offer Drift', () => {
  for (const [id, car] of Object.entries(CARS)) {
    assert.deepEqual(car.setups.map(setup => setup.id).sort(), [...SETUPS[id]].sort());
    assert.ok(SETUPS[id].includes('stock') && SETUPS[id].includes('modded'));
    const { driven, spec } = car.create({ ...DEFAULT_BUILD, car: id });
    assert.equal(SETUPS[id].includes('drift'), driven.every(wheel => wheel >= 2), id);
    // Friends' cars and the collision shape are drawn with these.
    for (const setup of SETUPS[id]) {
      const other = car.create({ ...DEFAULT_BUILD, setups: { ...DEFAULT_BUILD.setups, [id]: setup } }).spec;
      for (const size of ['wheelbase', 'frontTrack', 'rearTrack', 'radius', 'cgHeight', 'frontWeight', 'mountY']) assert.equal(other[size], car.spec[size], `${id} ${setup} ${size}`);
    }
    assert.ok(spec.mass > 0);
  }
});

test('each car remembers its own setup; one that it cannot have, or an older save, gets the usual one', () => {
  const build = { ...DEFAULT_BUILD, setups: { s15: 'modded', s70: 'stock', saga: 'stock', x50: 'modded', axia: 'stock', myvi: 'modded', civic: 'modded', satria: 'stock' } };
  assert.deepEqual(validateBuild(JSON.parse(JSON.stringify(build))), build);
  assert.deepEqual(validateBuild({ car: 's70', setups: { s15: 'toString', s70: 'drift' } }).setups, DEFAULT_BUILD.setups);
  const old = { ...build, setups: undefined };
  assert.deepEqual(validateBuild(old).setups, DEFAULT_BUILD.setups);
});

test('Stock and Modded keep the tail in line and the car on its wheels, whatever the keys do', () => {
  const keys = {
    'full lock and full power': () => ({ steer: 1, throttle: 1 }),
    'left and right': t => ({ steer: t % 1.6 < 0.8 ? 1 : -1, throttle: 1 }),
    'braking into a bend': t => ({ steer: t > 0.4 ? 1 : 0, braking: t < 1.6 ? 1 : 0, throttle: t < 1.6 ? 0 : 1 }),
    'steering, then only braking': t => ({ steer: t < 0.8 ? 1 : 0, braking: 1 }),
    'braking while changing direction': t => ({ steer: t < 1 ? 1 : -1, braking: t > 0.6 ? 1 : 0 }),
  };
  for (const [car, setup] of grip) for (const [name, drive] of Object.entries(keys)) for (const speed of [12, 22, 32, 39]) for (const assistLevel of ['arcade', 'sport']) {
    const { tail, up } = run(car, setup, { speed, seconds: 5, assistLevel, drive });
    assert.ok(tail < 15, `${car} ${setup}, ${name} at ${speed} m/s, ${assistLevel}: ${tail.toFixed(1)} degrees`);
    assert.ok(up > 0.97, `${car} ${setup}, ${name} at ${speed} m/s, ${assistLevel}: leans to ${up.toFixed(2)}`);
  }
});

test('Drift slides where the other setups of the same car hold', () => {
  const { tail } = run('s15', 'drift', { speed: 20, seconds: 5, drive: t => ({ steer: 1, throttle: 1, handbrake: t < 0.6 }) });
  assert.ok(tail > 30, `${tail} degrees`);
});

test('Modded corners tighter and stops shorter than Stock', () => {
  for (const car of Object.keys(CARS)) {
    const bend = setup => run(car, setup, { speed: 22, seconds: 1.5, drive: () => ({ steer: 1, throttle: 0.3 }) }).radius;
    assert.ok(bend('modded') < bend('stock') * 0.95, `${car}: ${bend('modded').toFixed(1)} and ${bend('stock').toFixed(1)} m`);
    const stop = setup => run(car, setup, { speed: 27, seconds: 6, drive: () => ({ braking: 1 }) }).z;
    assert.ok(stop('modded') < stop('stock') - 2, `${car}: ${stop('modded').toFixed(1)} and ${stop('stock').toFixed(1)} m`);
  }
});
