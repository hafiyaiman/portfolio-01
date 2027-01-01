import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { S15Vehicle } from './s15Physics.ts';
import { engineTorque, FrontDriveVehicle } from './frontDrive.ts';
import { AXIA, MYVI, SAGA, X50 } from './malaysianCars.ts';
import { CIVIC } from './civicPhysics.ts';
import { S70 } from './s70Physics.ts';
import { SATRIA } from './satriaPhysics.ts';
import { Transmission } from './transmission.ts';

const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120;

/** A car on endless flat road, or on a slope in degrees that climbs ahead. */
function rig(vehicle, slope = 0) {
  const world = new R.World({ x: 0, y: -9.81 * Math.cos(slope * Math.PI / 180), z: -9.81 * Math.sin(slope * Math.PI / 180) });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(6000, 1, 6000).setTranslation(0, -1, 0));
  const { mass, inertia, cgHeight } = vehicle.spec;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, cgHeight + 0.05, 0).setAngularDamping(0.15).setCanSleep(false));
  world.createCollider(R.ColliderDesc.cuboid(0.8, 0.1, 2.1).setMassProperties(mass, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  const state = { gear: 1, wait: 0, worst: 0, stability: 0, abs: 0 };
  const step = ({ steer = 0, throttle = 0, braking = 0, handbrake = false, direction = 1, assistLevel = 'sport', gear, shifting, engineBraking } = {}) => {
    if (gear === undefined) {
      state.wait = Math.max(0, state.wait - dt);
      if (direction === -1) state.gear = -1;
      else if (!state.wait) {
        const next = vehicle.nextGear(vehicle.speed, Math.max(1, state.gear), throttle);
        if (next !== state.gear) { state.gear = next; state.wait = vehicle.shift.wait; }
      }
    }
    vehicle.step(body, world, R, { steer, throttle, braking, handbrake, direction, gear: gear ?? state.gear, shifting: shifting ?? (state.wait > vehicle.shift.wait - vehicle.shift.gap), engineBraking, assistLevel }, dt);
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
/** What the makers publish: PS at an engine speed, and Nm. The times to 100 km/h of the S70 and the X50 are published too; the others are what cars of their weight and power do. */
const CARS = {
  S70: { car: S70, power: [181, 5500], torque: 290, sprint: 7.5, top: 210 },
  Saga: { car: SAGA, power: [95, 5750], torque: 120, sprint: 12, top: 175 },
  X50: { car: X50, power: [177, 5500], torque: 255, sprint: 7.9, top: 205 },
  Axia: { car: AXIA, power: [68, 6000], torque: 91, sprint: 14.5, top: 155 },
  Myvi: { car: MYVI, power: [103, 6000], torque: 137, sprint: 10, top: 180 },
  Civic: { car: CIVIC, power: [320, 6500], torque: 400, sprint: 5.8, top: 272 },
  Satria: { car: SATRIA, power: [270, 8000], torque: 250, sprint: 5.2, top: 205 },
};

const manualCars = {
  Silvia: [6, () => new S15Vehicle()],
  ...Object.fromEntries(Object.entries(CARS).map(([name, { car }]) => [name, [car.engine.ratios.length, () => new FrontDriveVehicle(car, 'stock')]])),
};
for (const [name, [top, create]] of Object.entries(manualCars)) test(`${name} can hold a gear, shift, coast in neutral, and drive in reverse`, () => {
  const r = rig(create()), transmission = new Transmission(), { vehicle } = r;
  const step = (request = 0, throttle = 0, brake = 0, manual = true) => {
    const drive = transmission.step(vehicle, { throttle, brake }, manual, request, false, dt);
    r.step({ ...drive, braking: drive.brakeAmount, gear: transmission.gear, shifting: transmission.isShifting(vehicle.shift) });
  };
  try {
    // Start fast enough that Automatic would change up from first.
    r.roll(21);
    assert.equal(vehicle.nextGear(21, 1, 1), 2);
    step(0, 1);
    assert.equal(transmission.gear, 1);
    step(1, 1);
    assert.equal(transmission.gear, 2);
    for (let i = 0; i < top; i++) step(1);
    assert.equal(transmission.gear, top);
    for (let i = 0; i < top; i++) step(-1);
    assert.equal(transmission.gear, 0);
    step(-1);
    assert.equal(transmission.gear, 0, 'reverse is locked out while moving');
    r.roll(0);
    for (let i = 0; i < 120; i++) step(0, 1);
    assert.ok(vehicle.speed < 0.2, `neutral moved at ${vehicle.speed} m/s`);
    assert.ok(vehicle.rpm > 4500, `neutral only reached ${vehicle.rpm} RPM`);
    step(-1);
    for (let i = 0; i < 120; i++) step(0, 1);
    assert.equal(transmission.gear, -1);
    assert.ok(vehicle.forwardSpeed < -0.8, `reverse moved at ${vehicle.forwardSpeed} m/s`);
    step(1, 0, 1);
    assert.equal(transmission.gear, 0);
    for (let i = 0; i < 120; i++) step(0, 0, 1);
    step(0, 1, 0, false);
    assert.equal(transmission.gear, 1);
  } finally {
    r.world.free();
  }
});

for (const [name, [top, create]] of Object.entries(manualCars)) test(`${name} slows more in lower gears and coasts in neutral`, () => {
  const speedAfterLift = (gear, engineBraking) => {
    const r = rig(create());
    try {
      r.roll(15);
      r.run(3, { gear, engineBraking });
      return r.vehicle.forwardSpeed;
    } finally {
      r.world.free();
    }
  };
  const neutral = speedAfterLift(0, true);
  const highGear = speedAfterLift(top, true);
  const lowGear = speedAfterLift(2, true);
  assert.ok(lowGear < highGear - 0.45, `second: ${lowGear} m/s, top: ${highGear} m/s`);
  assert.ok(highGear <= neutral, `top: ${highGear} m/s, neutral: ${neutral} m/s`);
  assert.ok(Math.abs(speedAfterLift(2, false) - neutral) < 0.01, 'in Neutral the engine does not slow the wheels');
});
const drive = (work, slope, car, setup) => { const r = rig(new FrontDriveVehicle(car, setup), slope); try { return work(r); } finally { r.world.free(); } };
/** Seconds to reach 100 km/h from rest. */
const sprint = r => { let t = 0; while (r.vehicle.speed < 100 / 3.6 && t < 30) { r.step({ throttle: 1 }); t += dt; } return t; };

for (const [name, { car: { engine }, power: [ps, at], torque }] of Object.entries(CARS)) test(`the engine of the ${name} gives the published power and torque`, () => {
  const powerAt = rpm => engineTorque(engine, rpm) * rpm * Math.PI / 30 / 735.5;
  assert.ok(Math.abs(powerAt(at) - ps) < 1, `${powerAt(at)} PS`);
  let most = 0, power = 0;
  for (let rpm = 800; rpm < engine.redline; rpm += 20) { most = Math.max(most, engineTorque(engine, rpm)); power = Math.max(power, powerAt(rpm)); }
  assert.ok(Math.abs(most - torque) < 0.5, `${most} Nm`);
  assert.ok(power < ps * 1.012, `${power} PS`);
});

/** Runs a test with each car in each setup. */
const both = (name, work) => Object.entries(CARS).forEach(([id, facts]) => Object.keys(facts.car.setups).forEach(setup =>
  test(`${id} ${setup}: ${name}`, () => work((job, slope) => drive(job, slope, facts.car, setup), setup, facts))));

both('it stands level on four wheels at its own height', drive => {
  drive(r => {
    assert.ok(Math.abs(r.body.translation().y - r.vehicle.spec.cgHeight) < 0.02, `${r.body.translation().y}`);
    assert.equal(r.vehicle.grounded, 4);
    assert.ok(r.up() > 0.999);
  });
});

both('it reaches 100 km/h and its top speed as it should', (drive, setup, { sprint: seconds, top }) => {
  const time = drive(sprint);
  assert.ok(Math.abs(time - seconds) < seconds * 0.055, `${time.toFixed(2)} s`);
  drive(r => { r.roll(top / 3.6 - 6); r.run(50, { throttle: 1 }); assert.ok(Math.abs(r.vehicle.speed * 3.6 - top) < 5, `${r.vehicle.speed * 3.6} km/h`); });
});

both('only the front wheels drive, or all four in the Satria', (drive, setup, { car }) => drive(r => {
  r.run(0.5, { throttle: 1, assistLevel: 'pro' });
  const [a, b, c, d] = r.vehicle.wheels.map(wheel => wheel.omega * r.vehicle.spec.radius - r.vehicle.forwardSpeed);
  if (car.rear) { assert.deepEqual(r.vehicle.driven, [0, 1, 2, 3]); assert.ok(Math.min(a, b, c, d) > 0.05, `front ${a} ${b}, rear ${c} ${d}`); return; }
  assert.ok(Math.min(a, b) > 0.05 && Math.min(a, b) > 3 * Math.max(Math.abs(c), Math.abs(d)), `front ${a} ${b}, rear ${c} ${d}`);
  assert.ok(Math.max(Math.abs(c), Math.abs(d)) < 0.2, `rear ${c} ${d}`);
}));

both('full brakes from 100 km/h lock no wheel, stop within 45 m and leave the steering alive', drive => {
  for (const assistLevel of ['arcade', 'sport', 'pro']) drive(r => {
    r.roll(100 / 3.6);
    const from = r.body.translation().z;
    let locked = 0;
    while (r.vehicle.speed > 0.2) {
      r.step({ braking: 1, assistLevel });
      if (r.vehicle.speed > 4) locked += r.vehicle.wheels.filter(wheel => wheel.omega * r.vehicle.spec.radius < r.vehicle.speed * 0.5).length;
    }
    const far = r.body.translation().z - from;
    assert.equal(locked, 0);
    assert.ok(far > 33 && far < 45, `${far} m`);
    assert.ok(r.state.abs > 20, 'the brakes worked at the limit');
  });
  drive(r => {
    r.roll(80 / 3.6);
    r.run(1.6, { braking: 1, steer: 1 });
    assert.ok(Math.abs(r.body.translation().x) > 2, `turned ${r.body.translation().x} m aside while braking`);
  });
});

both('it does not drift: whatever the driver tries, the tail stays behind', drive => {
  const tricks = {
    'power in a bend': () => ({ steer: 1, throttle: 1 }),
    handbrake: t => ({ steer: 1, throttle: 1, handbrake: t % 2 < 1 }),
    flick: t => ({ steer: t % 2 < 1 ? 1 : -1, throttle: t % 1 < 0.5 ? 1 : 0 }),
    'brake and turn': t => ({ steer: 1, braking: t % 3 < 1 ? 1 : 0, throttle: t % 3 < 1 ? 0 : 1 }),
  };
  for (const [name, trick] of Object.entries(tricks)) for (const speed of [12, 20, 30]) for (const [assistLevel, most] of [['arcade', 14], ['sport', 14], ['pro', 25]]) drive(r => {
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

both('too fast into a bend it runs wide: the front tires slip more than the rear', drive => drive(r => {
  r.roll(22);
  r.run(1.5, { steer: 1, throttle: 0.6 });
  const slip = r.vehicle.wheels.map(wheel => Math.abs(wheel.slip));
  assert.ok(slip[0] + slip[1] > 1.3 * (slip[2] + slip[3]), slip.join(' '));
}));

both('Sport and Arcade take a hairpin with the accelerator held down; Pro does not', (drive, setup) => {
  // The radius of its path after two seconds of full steering from 60 km/h.
  const radius = assistLevel => drive(r => {
    r.roll(60 / 3.6);
    r.run(2, { steer: 1, throttle: 1, assistLevel });
    return r.vehicle.speed / Math.abs(r.body.angvel().y);
  });
  const [arcade, sport, pro] = ['arcade', 'sport', 'pro'].map(radius);
  // The better tires carry more speed through it, on almost the same line.
  const room = setup === 'modded' ? 1 : 0;
  assert.ok(arcade < 20 + room && sport < 22 + room && pro > sport + 2, `${arcade.toFixed(1)}, ${sport.toFixed(1)}, ${pro.toFixed(1)} m`);
});

both('short steering taps at speed cost no more of it than in Pro, which never eases off', drive => {
  const after = assistLevel => drive(r => {
    r.roll(22);
    for (let t = 0; t < 4; t += dt) r.step({ throttle: 1, assistLevel, steer: t % 0.8 < 0.12 ? 1 : t % 0.8 > 0.4 && t % 0.8 < 0.52 ? -1 : 0 });
    return r.vehicle.speed;
  });
  const sport = after('sport'), pro = after('pro');
  assert.ok(sport > pro * 0.97, `${sport.toFixed(1)} of ${pro.toFixed(1)} m/s`);
});

both('stability control catches the tail after a knock, and Pro leaves it off', (drive, setup) => {
  // The better tires catch a small knock by themselves.
  const hit = setup === 'modded' ? 3 : 1.4;
  const knocked = assistLevel => drive(r => {
    r.roll(28);
    r.run(0.2, { throttle: 0.3, assistLevel });
    r.body.setAngvel({ x: 0, y: hit, z: 0 }, true);
    r.run(3, { throttle: 0.3, assistLevel });
    return { braked: r.state.stability, turning: Math.abs(r.body.angvel().y) };
  });
  for (const level of ['arcade', 'sport']) {
    const { braked, turning } = knocked(level);
    assert.ok(braked > 5 && turning < 0.1, `${level}: ${braked} steps, still turning ${turning.toFixed(2)} rad/s`);
  }
  assert.equal(knocked('pro').braked, 0);
});

both('full steering stays on while it reverses', drive => {
  for (const assistLevel of ['arcade', 'sport']) drive(r => {
    r.run(1.5, { throttle: 1, direction: -1, assistLevel });
    for (let t = 0; t < 6; t += dt) {
      r.step({ throttle: 1, direction: -1, steer: 1, assistLevel });
      if (t > 1) assert.ok(r.vehicle.steer > 0.4, `${assistLevel}: ${r.vehicle.steer.toFixed(2)} rad after ${t.toFixed(1)} s`);
    }
  });
});

both('it waits on a hill for two seconds after the brakes, then starts without rolling back', drive => drive(r => {
  const from = r.body.translation().z;
  r.run(1.8);
  assert.ok(Math.abs(r.body.translation().z - from) < 0.1, `rolled ${r.body.translation().z - from} m`);
  r.run(2, { throttle: 0.6 });
  assert.ok(r.body.translation().z > from + 1);
}, 7));

both('the hill also holds after the parking brake and after the brake key', drive => {
  for (const [name, stop] of Object.entries({ 'parking brake': [{ handbrake: true }], 'brake key': [{ braking: 1 }, { throttle: 0.6, direction: -1 }] })) drive(r => {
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

both('traction control does not take steering for wheelspin', (drive, setup, { car }) => {
  for (const slope of [0, 3]) {
    const after = assistLevel => drive(r => {
      r.run(8, { throttle: 1, steer: 1, assistLevel });
      // With four driven wheels it can hold a small circle at full power, so its pull to the side counts.
      return car.rear ? r.vehicle.speed * Math.abs(r.body.angvel().y) : r.vehicle.speed;
    }, slope);
    const free = after('pro');
    for (const level of ['sport', 'arcade']) assert.ok(after(level) > free * 0.55, `${level}, ${slope} degrees: ${after(level)} of ${free} m/s`);
  }
});

both('steering left and right on a climb, it keeps pulling: a light front wheel that spins does not stop the other', drive => {
  for (const assistLevel of ['arcade', 'sport']) drive(r => {
    r.roll(20 / 3.6);
    for (let t = 0; t < 8; t += dt) r.step({ throttle: 1, assistLevel, steer: t % 1.2 < 0.35 ? 1 : t % 1.2 > 0.6 && t % 1.2 < 0.95 ? -1 : 0 });
    assert.ok(r.vehicle.speed * 3.6 > 45, `${assistLevel}: ${(r.vehicle.speed * 3.6).toFixed(0)} km/h`);
  }, 5);
});

both('the front wheels stop turning where their tires hold best, and a short tap is a small correction', drive => {
  for (const assistLevel of ['arcade', 'sport']) for (const kmh of [40, 70, 110]) drive(r => {
    r.roll(kmh / 3.6);
    r.run(0.1, { throttle: 0.5, steer: 1, assistLevel });
    const tap = r.body.angvel().y;
    let most = 0;
    for (let t = 0; t < 2; t += dt) { r.step({ throttle: 0.5, steer: 1, assistLevel }); most = Math.max(most, Math.abs(r.vehicle.wheels[0].slip)); }
    assert.ok(most < 0.27, `${assistLevel} at ${kmh} km/h: ${most.toFixed(2)} rad`);
    assert.ok(tap < 0.3 * r.body.angvel().y, `${assistLevel} at ${kmh} km/h: ${tap.toFixed(2)} of ${r.body.angvel().y.toFixed(2)} rad/s after 0.1 s`);
  });
});

both('it changes up well before the red zone, even with the accelerator held down on a climb', (drive, setup, { car: { engine } }) => {
  for (const slope of [0, 5]) drive(r => {
    let most = 0, high = 0, n = 0;
    for (let t = 0; t < 14; t += dt) { r.step({ throttle: 1, steer: t % 3 > 2.2 ? 1 : 0 }); most = Math.max(most, r.vehicle.rpm); high += r.vehicle.rpm > engine.shiftAt - 300; n++; }
    assert.ok(most < engine.redline - 100, `${most.toFixed(0)} rpm`);
    assert.ok(high / n < 0.25, `${(high / n * 100).toFixed(0)}% of the time near the change`);
  }, slope);
});

both('it reverses slowly and straight', drive => drive(r => {
  r.run(6, { throttle: 1, direction: -1 });
  assert.ok(r.vehicle.forwardSpeed < -3 && r.vehicle.forwardSpeed > -9, `${r.vehicle.forwardSpeed}`);
  assert.ok(Math.abs(r.body.translation().x) < 0.5);
}));

both('lifting off keeps the gear', (work, setup, { car: { engine } }) => {
  const lift = (speed, release) => work(r => {
    r.roll(speed);
    r.run(1, { throttle: 1 });
    const { gear } = r.state, seen = new Set(), rpm = () => r.vehicle.speed / r.vehicle.spec.radius * engine.ratios[gear - 1] * 30 / Math.PI;
    let most = rpm();
    for (let t = 0; t < 4; t += dt) { r.step({ throttle: Math.max(0, 1 - t / Math.max(release, dt)) }); seen.add(r.state.gear); if (r.state.gear === gear) most = Math.max(most, rpm()); }
    // Already changing up as the driver lets go, or not. The car still gains speed while the pedal is eased off.
    return [Math.max(...seen), most > engine.shiftAt - 150 ? gear + 1 : gear, gear];
  });
  // Let go at once, as on a keyboard, and eased off, as with a trigger.
  for (const release of [0, 0.4]) for (const speed of [10, 16, 24]) {
    const [highest, most, before] = lift(speed, release);
    assert.ok(highest >= before && highest <= most, `${speed} m/s, ${release} s`);
  }
});

both('it still changes up when driven lightly, and before the engine turns too fast downhill', (work, setup, { car: { engine } }) => {
  const light = work(r => { r.roll(15); r.state.gear = 2; r.run(6, { throttle: 0.2 }); return r.vehicle.rpm; });
  // An engine that turns faster also changes up later.
  assert.ok(light < Math.max(3300, engine.shiftAt * 0.45), `${light} rpm`);
  const [low, rpm] = work(r => { r.roll(16); r.state.gear = 2; let most = 0; for (let t = 0; t < 12; t += dt) { r.step(); most = Math.max(most, r.vehicle.rpm); } return [r.state.gear, most]; }, -10);
  assert.ok(rpm < engine.shiftAt + 300, `${rpm} rpm in gear ${low}`);
});
