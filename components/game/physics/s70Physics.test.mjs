import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { S15Vehicle } from './s15Physics.ts';
import { engineTorque, S70_ENGINES, S70Vehicle } from './s70Physics.ts';

const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120;

/** A car on endless flat road, or on a slope in degrees that climbs ahead. */
function rig(vehicle, slope = 0) {
  const world = new R.World({ x: 0, y: -9.81 * Math.cos(slope * Math.PI / 180), z: -9.81 * Math.sin(slope * Math.PI / 180) });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0));
  const { mass, inertia, cgHeight } = vehicle.spec;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, cgHeight + 0.05, 0).setAngularDamping(0.15).setCanSleep(false));
  world.createCollider(R.ColliderDesc.cuboid(0.8, 0.1, 2.1).setMassProperties(mass, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  const state = { gear: 1, wait: 0, worst: 0, stability: 0, abs: 0 };
  const step = ({ steer = 0, throttle = 0, braking = 0, handbrake = false, direction = 1, assistLevel = 'sport' } = {}) => {
    state.wait = Math.max(0, state.wait - dt);
    if (direction === -1) state.gear = -1;
    else if (!state.wait) {
      const next = vehicle.nextGear(vehicle.speed, Math.max(1, state.gear), throttle);
      if (next !== state.gear) { state.gear = next; state.wait = vehicle.shift.wait; }
    }
    vehicle.step(body, world, R, { steer, throttle, braking, handbrake, direction, gear: state.gear, shifting: state.wait > vehicle.shift.wait - vehicle.shift.gap, assistLevel }, dt);
    world.step();
    // How far the rear tires slide. The angle of the whole car also grows in any tight, slow turn.
    if (vehicle.forwardSpeed > 5) state.worst = Math.max(state.worst, Math.abs(vehicle.wheels[2].slip + vehicle.wheels[3].slip) * 90 / Math.PI);
    state.stability += vehicle.aids.stability; state.abs += vehicle.aids.abs;
  };
  const run = (seconds, input) => { for (let i = 0; i < seconds / dt; i++) step(input); };
  const roll = speed => {
    body.setLinvel({ x: 0, y: 0, z: speed }, true);
    vehicle.wheels.forEach(wheel => { wheel.omega = speed / vehicle.spec.radius; });
    vehicle.speed = speed;
    for (let i = 0; i < 10; i++) state.gear = vehicle.nextGear(speed, state.gear, 1);
  };
  run(2, { braking: 1 });
  return { world, body, vehicle, state, step, run, roll, up: () => new Vector3(0, 1, 0).applyQuaternion(new Quaternion().copy(body.rotation())).y };
}
const drive = (engine, work, slope) => { const r = rig(new S70Vehicle(engine), slope); try { return work(r); } finally { r.world.free(); } };
/** Seconds to reach 100 km/h from rest. */
const sprint = r => { let t = 0; while (r.vehicle.speed < 100 / 3.6 && t < 30) { r.step({ throttle: 1 }); t += dt; } return t; };

test('both engines give Proton\'s power and torque', () => {
  for (const [engine, ps, at, nm] of [[S70_ENGINES[0], 181, 5500, 290], [S70_ENGINES[1], 120, 6100, 150]]) {
    assert.ok(Math.abs(engineTorque(engine, at) * at * Math.PI / 30 / 735.5 - ps) < 1, engine.name);
    let most = 0, power = 0;
    for (let rpm = 800; rpm < 6900; rpm += 20) { most = Math.max(most, engineTorque(engine, rpm)); power = Math.max(power, engineTorque(engine, rpm) * rpm * Math.PI / 30 / 735.5); }
    assert.equal(most, nm);
    assert.ok(power < ps + 2, `${engine.name}: ${power} PS`);
  }
});

test('it stands level on four wheels at its own height', () => {
  for (const engine of [0, 1]) drive(engine, r => {
    assert.ok(Math.abs(r.body.translation().y - r.vehicle.spec.cgHeight) < 0.02, `${r.body.translation().y}`);
    assert.equal(r.vehicle.grounded, 4);
    assert.ok(r.up() > 0.999);
  });
});

test('the turbo reaches 100 km/h in about 7.5 s and stops at 210 km/h; the other engine is slower', () => {
  const turbo = drive(0, sprint), plain = drive(1, sprint);
  assert.ok(Math.abs(turbo - 7.5) < 0.4, `turbo ${turbo.toFixed(2)} s`);
  assert.ok(plain > turbo + 2.5 && plain < 13, `non-turbo ${plain.toFixed(2)} s`);
  drive(0, r => { r.roll(52); r.run(40, { throttle: 1 }); assert.ok(Math.abs(r.vehicle.speed * 3.6 - 210) < 5, `${r.vehicle.speed * 3.6} km/h`); });
});

test('only the front wheels drive', () => drive(0, r => {
  r.run(0.5, { throttle: 1, assistLevel: 'pro' });
  const [a, b, c, d] = r.vehicle.wheels.map(wheel => wheel.omega * r.vehicle.spec.radius - r.vehicle.forwardSpeed);
  assert.ok(Math.min(a, b) > 0.3, `front ${a} ${b}`);
  assert.ok(Math.max(Math.abs(c), Math.abs(d)) < 0.2, `rear ${c} ${d}`);
}));

test('full brakes from 100 km/h lock no wheel, stop within 45 m and leave the steering alive', () => {
  for (const assistLevel of ['arcade', 'sport', 'pro']) drive(0, r => {
    r.roll(100 / 3.6);
    const from = r.body.translation().z;
    let locked = 0;
    while (r.vehicle.speed > 0.2) {
      r.step({ braking: 1, assistLevel });
      if (r.vehicle.speed > 4) locked += r.vehicle.wheels.filter(wheel => wheel.omega * r.vehicle.spec.radius < r.vehicle.speed * 0.5).length;
    }
    const far = r.body.translation().z - from;
    assert.equal(locked, 0);
    assert.ok(far > 34 && far < 45, `${far} m`);
    assert.ok(r.state.abs > 20, 'the brakes worked at the limit');
  });
  drive(0, r => {
    r.roll(80 / 3.6);
    r.run(1.6, { braking: 1, steer: 1 });
    assert.ok(Math.abs(r.body.translation().x) > 2, `turned ${r.body.translation().x} m aside while braking`);
  });
});

test('it does not drift: whatever the driver tries, the tail stays behind', () => {
  const tricks = {
    'power in a bend': () => ({ steer: 1, throttle: 1 }),
    handbrake: t => ({ steer: 1, throttle: 1, handbrake: t % 2 < 1 }),
    flick: t => ({ steer: t % 2 < 1 ? 1 : -1, throttle: t % 1 < 0.5 ? 1 : 0 }),
    'brake and turn': t => ({ steer: 1, braking: t % 3 < 1 ? 1 : 0, throttle: t % 3 < 1 ? 0 : 1 }),
  };
  for (const engine of [0, 1]) for (const [name, trick] of Object.entries(tricks)) for (const speed of [12, 20, 30]) for (const [assistLevel, most] of [['arcade', 14], ['sport', 14], ['pro', 25]]) drive(engine, r => {
    r.roll(speed);
    for (let t = 0; t < 8; t += dt) r.step({ ...trick(t), assistLevel });
    assert.ok(r.state.worst < most, `${name} at ${speed} m/s, ${assistLevel}: ${r.state.worst.toFixed(1)} degrees`);
    assert.ok(r.up() > 0.9, 'on its wheels');
  });
  // The Silvia does slide on the same handbrake turn.
  const silvia = rig(new S15Vehicle());
  try {
    silvia.roll(20);
    for (let t = 0; t < 8; t += dt) silvia.step(tricks.handbrake(t));
    assert.ok(silvia.state.worst > 30, `${silvia.state.worst} degrees`);
  } finally { silvia.world.free(); }
});

test('too fast into a bend it runs wide: the front tires slip more than the rear', () => drive(0, r => {
  r.roll(22);
  r.run(1.5, { steer: 1, throttle: 0.6 });
  const slip = r.vehicle.wheels.map(wheel => Math.abs(wheel.slip));
  assert.ok(slip[0] + slip[1] > 1.3 * (slip[2] + slip[3]), slip.join(' '));
}));

test('Sport and Arcade take a hairpin with the accelerator held down; Pro does not', () => {
  // The radius of its path after two seconds of full steering from 60 km/h.
  const radius = assistLevel => drive(0, r => {
    r.roll(60 / 3.6);
    r.run(2, { steer: 1, throttle: 1, assistLevel });
    return r.vehicle.speed / Math.abs(r.body.angvel().y);
  });
  const [arcade, sport, pro] = ['arcade', 'sport', 'pro'].map(radius);
  assert.ok(arcade < 20 && sport < 22 && pro > 24, `${arcade.toFixed(1)}, ${sport.toFixed(1)}, ${pro.toFixed(1)} m`);
});

test('short steering taps at speed cost no more of it than in Pro, which never eases off', () => {
  const after = assistLevel => drive(0, r => {
    r.roll(22);
    for (let t = 0; t < 4; t += dt) r.step({ throttle: 1, assistLevel, steer: t % 0.8 < 0.12 ? 1 : t % 0.8 > 0.4 && t % 0.8 < 0.52 ? -1 : 0 });
    return r.vehicle.speed;
  });
  const sport = after('sport'), pro = after('pro');
  assert.ok(sport > pro * 0.97, `${sport.toFixed(1)} of ${pro.toFixed(1)} m/s`);
});

test('stability control works in a swerve, and Pro leaves it off', () => {
  const swerve = assistLevel => drive(0, r => {
    r.roll(32);
    for (let t = 0; t < 4; t += dt) r.step({ steer: t < 0.6 ? 1 : t < 1.4 ? -1 : 0, assistLevel });
    return r.state.stability;
  });
  assert.ok(swerve('sport') > 5);
  assert.equal(swerve('pro'), 0);
});

test('it waits on a hill for two seconds after the brakes, then starts without rolling back', () => drive(0, r => {
  const from = r.body.translation().z;
  r.run(1.8);
  assert.ok(Math.abs(r.body.translation().z - from) < 0.1, `rolled ${r.body.translation().z - from} m`);
  r.run(2, { throttle: 0.6 });
  assert.ok(r.body.translation().z > from + 1);
}, 7));

test('the hill also holds after the parking brake and after the brake key', () => {
  for (const [name, stop] of Object.entries({ 'parking brake': [{ handbrake: true }], 'brake key': [{ braking: 1 }, { throttle: 0.6, direction: -1 }] })) for (const engine of [0, 1]) drive(engine, r => {
    r.run(1, { braking: 1 });
    stop.forEach((input, i) => r.run(i ? 0.15 : 1, input));
    r.state.gear = 1;
    const from = r.body.translation().z;
    r.run(1.7);
    assert.ok(Math.abs(r.body.translation().z - from) < 0.35, `${name}: rolled ${r.body.translation().z - from} m`);
    r.run(2, { throttle: 0.7 });
    assert.ok(r.vehicle.forwardSpeed > 1, name);
  }, 5.7);
});

test('traction control does not take steering for wheelspin', () => {
  for (const engine of [0, 1]) for (const slope of [0, 3]) {
    const after = assistLevel => drive(engine, r => {
      r.run(8, { throttle: 1, steer: 1, assistLevel });
      return r.vehicle.speed;
    }, slope);
    const free = after('pro');
    for (const level of ['sport', 'arcade']) assert.ok(after(level) > free * 0.6, `${level}, engine ${engine}, ${slope} degrees: ${after(level)} of ${free} m/s`);
  }
});

test('it reverses slowly and straight', () => drive(1, r => {
  r.run(6, { throttle: 1, direction: -1 });
  assert.ok(r.vehicle.forwardSpeed < -3 && r.vehicle.forwardSpeed > -9, `${r.vehicle.forwardSpeed}`);
  assert.ok(Math.abs(r.body.translation().x) < 0.5);
}));
