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
/** Where the cars of the game before wet roads stood after that minute, and how fast they were. */
const BEFORE = {
  's15 drift': [11.848593711853027, 13.289273262023926, 2.944440043842365],
  's15 stock': [-407.95855712890625, 51.55256652832031, 16.498879693591277],
  's15 modded': [697.04150390625, -40.99940872192383, 27.74578092266346],
  's70 modded': [-304.7358703613281, -182.05091857910156, 17.414530335870953],
  's70 stock': [-113.50053405761719, 522.563720703125, 17.58155723596522],
  'saga modded': [-64.62367248535156, 28.969436645507812, 13.363601673866759],
  'saga stock': [-4.631648540496826, 15.43680477142334, 13.243867277925801],
  'x50 modded': [0.24428358674049377, -73.42756652832031, 16.150317731201213],
  'x50 stock': [-396.6102294921875, 223.2707977294922, 16.17538617631765],
  'axia modded': [-57.19232177734375, 30.26972007751465, 13.001499501587514],
  'axia stock': [-18.599363327026367, 28.108646392822266, 12.907877382354584],
  'myvi modded': [-51.78252029418945, 37.06315994262695, 14.607753856174984],
  'myvi stock': [-24.756139755249023, -80.13886260986328, 14.497416752175443],
};

test('on a dry road every car drives exactly as before wet roads', () => {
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
