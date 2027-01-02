import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { sweptContact, touch } from "../packs/contactBox.ts";
import { ChaseBodies } from "./chaseBodies.ts";
import { MAJOR_IMPACT, pursuitImpact, recordPursuitImpact } from "./chaseImpact.ts";

const R = createRequire(import.meta.resolve("@react-three/rapier"))("@dimforge/rapier3d-compat");
await R.init();
const dt = 1 / 120;
const shape = { half: [0.82, 0.32, 2.08], y: -0.08, middle: 0, mass: 1200, inertia: { x: 1500, y: 2100, z: 600 } };
const driverShape = { middle: 0, floor: shape };
const identity = { x: 0, y: 0, z: 0, w: 1 };
const vector = (z, x = 0) => ({ x, y: 0, z });

function worldWithCar(start, speed, carShape = shape) {
  const world = new R.World({ x: 0, y: 0, z: 0 });
  world.timestep = dt;
  const car = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, 0, start).setLinvel(0, 0, speed)
    .setAdditionalMassProperties(carShape.mass, vector(0), carShape.inertia, identity));
  const [x, y, z] = carShape.half;
  world.createCollider(R.ColliderDesc.roundCuboid(x, y, z, 0.04).setTranslation(0, carShape.y, 0).setMass(0), car);
  return { world, car, contacts: new ChaseBodies(world, R) };
}

const target = (z, velocity = 0, jumps = 0, x = 0) => ({
  slot: 1, position: vector(z, x), velocity: vector(velocity), spin: vector(0), rotation: identity, jumps, shape,
});

const events = new R.EventQueue(true);
test.after(() => events.free());
const step = (world, contacts) => world.step(events, { filterContactPair: contacts.filterContactPair, filterIntersectionPair: () => true });

test("AI uses the tracked pose outside contact range and blends towards its collider at the bumper", () => {
  const { world, car, contacts } = worldWithCar(0, 0);
  try {
    contacts.sync(car, driverShape, [target(0)], dt, 0);
    assert.equal(contacts.trafficPoseWeight(vector(5)), 1);
    assert.ok(contacts.trafficPoseWeight(vector(7)) > 0 && contacts.trafficPoseWeight(vector(7)) < 1);
    assert.equal(contacts.trafficPoseWeight(vector(10)), 0);
  } finally { world.free(); }
});

test("a fast player car pushes a standing car without crossing its bumper", () => {
  const { world, car, contacts } = worldWithCar(-14, 65);
  try {
    let hit = false;
    for (let i = 0; i < 38 && !hit; i++) {
      const now = i * dt * 1000;
      contacts.sync(car, driverShape, [target(0)], dt, now);
      step(world, contacts);
      contacts.record(now);
      hit = contacts.touched(1, now) && contacts.bodyOf(1).linvel().z > 3;
    }
    assert.ok(hit);
    const gap = contacts.bodyOf(1).translation().z - car.translation().z;
    assert.ok(gap > 3.9, `bumper separation ${gap.toFixed(3)} m`);
    assert.ok(car.linvel().z < 60, "contact removes closing speed");
    assert.equal(car.isCcdEnabled(), true);
    contacts.clear();
    assert.equal(car.isCcdEnabled(), false);
    assert.equal(world.bodies.len(), 1);
  } finally { world.free(); }
});

test("oncoming cars meet before their bumpers can cross", () => {
  const { world, car, contacts } = worldWithCar(-12, 42);
  try {
    let remote = 12, hit = false, crash = null;
    for (let i = 0; i < 35 && !hit; i++) {
      remote -= 35 * dt;
      const now = i * dt * 1000;
      contacts.sync(car, driverShape, [target(remote, -35)], dt, now);
      const before = car.linvel();
      step(world, contacts);
      crash ??= pursuitImpact(world, car, before, now);
      contacts.record(now);
      hit = contacts.touched(1, now) && contacts.bodyOf(1).linvel().z > -25;
      const gap = contacts.bodyOf(1).translation().z - car.translation().z;
      assert.ok(gap >= 3.9, `oncoming separation ${gap.toFixed(3)} m at step ${i}`);
    }
    assert.ok(hit);
    assert.ok(car.linvel().z < 10, "both cars lose their closing speed");
    assert.ok(crash?.strength >= MAJOR_IMPACT, "a head-on impact qualifies for replay");
    assert.ok(crash.normal.z < -0.95, "sparks fan out from the struck bumper");
  } finally { world.free(); }
});

test("wall scrapes emit sparks without triggering a replay and ground contacts emit neither", () => {
  const { world, car } = worldWithCar(-1, 12);
  try {
    world.gravity = { x: 0, y: -9.81, z: 0 };
    world.createCollider(R.ColliderDesc.cuboid(20, 1, 20).setTranslation(0, -1.39, 0));
    for (let i = 0; i < 8; i++) {
      const before = car.linvel();
      world.step();
      assert.equal(pursuitImpact(world, car, before, i * dt * 1000), null);
    }
    world.createCollider(R.ColliderDesc.cuboid(1, 1, 20).setTranslation(1.86, 0, 0));
    car.setLinvel({ x: 2, y: 0, z: 12 }, true);
    let scrape;
    for (let i = 0; i < 12 && !scrape; i++) {
      const before = car.linvel();
      world.step();
      scrape = pursuitImpact(world, car, before, (i + 8) * dt * 1000);
    }
    assert.ok(scrape && scrape.strength < MAJOR_IMPACT);
    assert.ok(scrape.normal.x < -0.95);
    const effects = { last: null, major: null };
    recordPursuitImpact(effects, scrape);
    assert.equal(effects.last, scrape);
    assert.equal(effects.major, null);
    const hard = { ...scrape, at: scrape.at + 250, strength: 12 };
    recordPursuitImpact(effects, hard);
    assert.equal(effects.major, hard);
    recordPursuitImpact(effects, { ...hard, at: hard.at + 250 });
    assert.equal(effects.major, hard);
  } finally { world.free(); }
});

for (const latency of [0, 80]) test(`two player simulations exchange momentum with ${latency} ms packet delay`, t => {
  const heavy = { ...shape, mass: 1445 }, light = { ...shape, mass: 925 };
  const a = worldWithCar(-10, 12, heavy), b = worldWithCar(0, 0, light);
  const published = (client, spec) => ({ slot: 1, position: client.car.translation(), velocity: client.car.linvel(),
    rotation: client.car.rotation(), spin: client.car.angvel(), jumps: 0, shape: spec });
  const sentA = [], sentB = [], steps = Math.round(latency / (dt * 1000));
  const forecast = (packets, tick) => {
    const previous = Math.max(0, tick - steps), sample = packets[previous], ahead = (tick - previous) * dt;
    return { ...sample, position: vector(sample.position.z + sample.velocity.z * ahead) };
  };
  try {
    let result;
    for (let i = 0; i < 160; i++) {
      const now = i * dt * 1000;
      sentA.push(published(a, heavy));
      sentB.push(published(b, light));
      a.contacts.sync(a.car, driverShape, [forecast(sentB, i)], dt, now);
      b.contacts.sync(b.car, driverShape, [forecast(sentA, i)], dt, now);
      step(a.world, a.contacts);
      step(b.world, b.contacts);
      a.contacts.record(now);
      b.contacts.record(now);
      const lost = 12 - a.car.linvel().z, gained = b.car.linvel().z;
      if (lost > 1 && gained > 1) {
        result = { lost, gained };
        assert.ok(b.car.translation().z - a.car.translation().z > 3.9);
        break;
      }
    }
    assert.ok(result, "both local player bodies were pushed");
    assert.ok(result.gained > result.lost);
    assert.ok(Math.abs(result.gained / result.lost - heavy.mass / light.mass) < 0.1);
    t.diagnostic(`Axia +${(result.gained * 3.6).toFixed(1)} km/h and X50 −${(result.lost * 3.6).toFixed(1)} km/h at ${(12 * 3.6).toFixed(1)} km/h closing speed`);
  } finally {
    a.world.free();
    b.world.free();
  }
});

test("the predicted car only collides with the local driver", () => {
  const { world, car, contacts } = worldWithCar(12, 0);
  try {
    world.createCollider(R.ColliderDesc.cuboid(2, 2, 0.2));
    for (let i = 0; i < 70; i++) {
      contacts.sync(car, driverShape, [target(-3 + i * dt * 10, 10)], dt, i * dt * 1000);
      step(world, contacts);
      contacts.record(i * dt * 1000);
    }
    assert.ok(contacts.bodyOf(1).translation().z > 2);
    assert.equal(car.translation().z, 12);
  } finally { world.free(); }
});

test("a remote respawn does not shove a car along the path of the jump", () => {
  const { world, car, contacts } = worldWithCar(0, 0);
  try {
    contacts.sync(car, driverShape, [target(-12)], dt, 0);
    step(world, contacts);
    contacts.sync(car, driverShape, [target(12, 0, 1)], dt, 16);
    step(world, contacts);
    contacts.record(16);
    assert.equal(contacts.touched(1, 16), false);
    assert.equal(car.translation().z, 0);
  } finally { world.free(); }
});

test("the referee catches a crossing between samples and ignores an overpass", () => {
  const base = { x: 0, y: 0, z: 0, ax: 0, az: 1, vx: 0, vz: 0, wide: 0.8, long: 2 };
  const crossing = { ...base, z: 7, vz: 80 };
  assert.equal(touch(crossing, base), null);
  assert.equal(touch({ ...crossing, z: -9 }, base), null);
  assert.deepEqual(sweptContact(crossing, base, 0.2), { x: -0, z: -1 });
  assert.equal(sweptContact({ ...crossing, y: 3 }, base, 0.2), null);
});
