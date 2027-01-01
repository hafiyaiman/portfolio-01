import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD, SETUPS } from '../garage/catalog.ts';
import { gripOf, RoadGrip } from './roadGrip.ts';

const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120;

/** The car on endless flat road, already rolling, with this much grip. */
function run(car, setup, { surface, speed = 0, seconds, assistLevel = 'sport', drive }) {
  const vehicle = CARS[car].create({ ...DEFAULT_BUILD, car, setups: { ...DEFAULT_BUILD.setups, [car]: setup } });
  if (surface !== undefined) vehicle.surface = surface;
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0));
  const { mass, inertia, cgHeight } = vehicle.spec;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, cgHeight + 0.02, 0).setAngularDamping(0.15).setCanSleep(false));
  world.createCollider(R.ColliderDesc.cuboid(0.8, 0.1, 2.1).setMassProperties(mass, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  body.setLinvel({ x: 0, y: 0, z: speed }, true);
  vehicle.wheels.forEach(wheel => { wheel.omega = speed / vehicle.spec.radius; });
  let gear = 1, wait = 0, tail = 0, stopped = null, fastest = 0;
  for (let i = 0; i < 6; i++) gear = vehicle.nextGear(speed, gear, 1);
  for (let t = 0; t < seconds; t += dt) {
    wait = Math.max(0, wait - dt);
    const input = { steer: 0, throttle: 0, braking: 0, handbrake: false, ...drive(t) };
    if (!wait) { const next = vehicle.nextGear(vehicle.speed, gear, input.throttle); if (next !== gear) { gear = next; wait = vehicle.shift.wait; } }
    vehicle.step(body, world, R, { ...input, direction: 1, gear, shifting: wait > vehicle.shift.wait - vehicle.shift.gap, assistLevel }, dt);
    world.step();
    if (vehicle.speed > 5) tail = Math.max(tail, Math.abs(vehicle.wheels[2].slip + vehicle.wheels[3].slip) * 90 / Math.PI);
    if (stopped === null && vehicle.speed < 0.5) stopped = body.translation().z;
    fastest = Math.max(fastest, vehicle.speed * Math.abs(body.angvel().y));
  }
  const { x, z } = body.translation(), result = { x, z, speed: vehicle.speed, tail, stopped, sideways: fastest };
  world.free();
  return result;
}
const all = Object.keys(CARS).flatMap(car => SETUPS[car].map(setup => [car, setup]));
const minute = t => ({ steer: t % 9 < 2 ? 0.7 : t % 9 < 4 ? -0.7 : 0, throttle: t % 9 < 6 ? 0.8 : 0, braking: t % 9 > 7.5 ? 0.8 : 0, handbrake: t % 27 > 24 && t % 27 < 24.4 });
/** Where the cars stood on a dry road after that minute, and how fast they were. Measured again when the brakes got their extra bite. */
const BEFORE = {
  's15 drift': [11.849851608276367, 13.288000106811523, 2.9443690722911944],
  's15 stock': [-11.36920166015625, -59.64741897583008, 14.871109829616005],
  's15 modded': [623.4526977539062, -80.14300537109375, 27.483136941714257],
  's70 modded': [-37.62799072265625, -138.36334228515625, 17.241020966816798],
  's70 stock': [-395.56463623046875, 280.6064147949219, 17.111806642864497],
  'saga modded': [-63.799537658691406, 28.902816772460938, 13.36038799996864],
  'saga stock': [-6.574381351470947, 19.27005386352539, 13.243645314794158],
  'x50 modded': [-30.407161712646484, 32.84483337402344, 16.073868667771457],
  'x50 stock': [-300.3639221191406, -61.316017150878906, 15.965038095095375],
  'axia modded': [-56.42923355102539, 30.18457794189453, 13.013745892265831],
  'axia stock': [-22.792484283447266, 30.80347442626953, 12.9046240746713],
  'myvi modded': [-62.57699203491211, 34.04917907714844, 14.607186356432239],
  'myvi stock': [0.095046266913414, 0.9473020434379578, 14.489398762302935],
  'civic modded': [-155.8874053955078, 516.2009887695312, 22.03431945119978],
  'civic stock': [282.9716796875, 363.9527893066406, 21.15864523140454],
  'satria modded': [245.7288360595703, 388.30926513671875, 21.32819605268056],
  'satria stock': [307.0786437988281, 55.42369079589844, 21.487882607891823],
};

test('on a dry road every car drives exactly as measured', () => {
  for (const [car, setup] of all) for (const surface of [undefined, gripOf(0)]) {
    const { x, z, speed } = run(car, setup, { surface, seconds: 60, drive: minute });
    assert.deepEqual([x, z, speed], BEFORE[`${car} ${setup}`], `${car} ${setup}`);
  }
});

test('grip falls with the water: nine tenths when damp, three quarters when wet', () => {
  assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map(wet => Number(gripOf(wet).toFixed(6))), [1, 0.95, 0.9, 0.825, 0.75]);
  assert.deepEqual([gripOf(-1), gripOf(2)], [1, 0.75]);
});

test('grip changes over some seconds while the car moves, and at once when it stands', () => {
  const road = new RoadGrip();
  assert.equal(road.follow(0, 1 / 120, false, null), 1);
  let seconds = 0, last = 1;
  while (road.follow(1, 1 / 120, false, null) > 0.75) {
    assert.ok(last - road.grip <= 0.05 / 120 + 1e-12);
    last = road.grip;
    seconds += 1 / 120;
  }
  assert.ok(seconds > 4 && seconds < 6, `${seconds} s`);
  assert.equal(road.follow(0, 1 / 120, true, null), 1);
});

test('the first look at the road is right at once, also after an hour away', () => {
  assert.equal(new RoadGrip().follow(1, 1 / 120, false, null), 0.75);
});

test('in a race everybody has exactly the same grip', () => {
  for (const [race, grip] of [['wet', 0.75], ['dry', 1]]) for (const wet of [0, 0.4, 1]) {
    const road = new RoadGrip();
    road.follow(wet, 1 / 120, false, null);
    // It stands at the start line.
    assert.equal(road.follow(wet, 1 / 120, true, race), grip);
    assert.equal(road.follow(wet, 1 / 120, false, race), grip);
  }
});

test('a wet road takes longer to stop on and holds less in a bend', () => {
  for (const [car, setup] of all) {
    const stop = surface => run(car, setup, { surface, speed: 100 / 3.6, seconds: 12, drive: () => ({ braking: 1 }) }).stopped;
    const longer = stop(0.75) / stop(1);
    assert.ok(longer > 1.15 && longer < 1.6, `${car} ${setup}: ${stop(1).toFixed(1)} m dry, ${stop(0.75).toFixed(1)} m wet`);
    if (setup === 'drift') continue;
    const bend = surface => run(car, setup, { surface, speed: 25, seconds: 3, drive: () => ({ steer: 1, throttle: 0.4 }) }).sideways;
    assert.ok(bend(0.75) < 0.92 * bend(1), `${car} ${setup}: ${bend(1).toFixed(1)} dry, ${bend(0.75).toFixed(1)} m/s2 wet`);
  }
});

test('with steady hands and Arcade no car spins on a wet road', () => {
  for (const [car, setup] of all) if (setup !== 'drift') for (const speed of [12, 22, 32]) for (const steer of [0.5, 1]) {
    const { tail } = run(car, setup, { surface: 0.75, speed, seconds: 5, assistLevel: 'arcade', drive: () => ({ steer, throttle: 0.7 }) });
    assert.ok(tail < 15, `${car} ${setup} at ${speed} m/s, steering ${steer}: ${tail.toFixed(1)} degrees`);
  }
});
