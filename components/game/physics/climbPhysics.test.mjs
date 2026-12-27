import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Quaternion, Vector3 } from 'three';
import { readAccessor, readGlb } from '../../../scripts/lib/glb.mjs';
import { climbClearance, CLIMB_LENGTH, climbFrame, climbLegs, TURNAROUND } from '../environment/climb.ts';
import { outsideResort, resortFrame, resortPlaces, ROAD_NAMES, roadLength, TUNNEL, TUNNELS } from '../environment/resortRoads.ts';
import { drivingFrame, routeFrame, START_POINTS } from '../environment/route.ts';
import { bandAt, drivingOffset, MEDIAN, medianAt, plazaExtra, SPLIT, TOLL } from '../environment/toll.ts';
import { DRIVE_LENGTH, driveFrame } from '../environment/hotelDrive.ts';
import { BAYS } from '../environment/papanSuhu.ts';
import { nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadSurfaceHeightAt } from '../environment/track.ts';
import { cellDistance } from '../world/cells.ts';
import { finishOf, RACE_ROUTES } from '../multiplayer/raceRoutes.ts';
import { RaceRun } from '../race/raceRun.ts';
import { soonest } from '../../../realtime/scoreRules.ts';
import { gridPlace } from './placeCar.ts';
import { resolveDrive } from './driveDirection.ts';
import { ParkingBrake } from './parkingBrake.ts';
import { RouteTracker } from './routeTracker.ts';
import { CrashWatch } from './crashWatch.ts';
import { S15, S15Vehicle } from './s15Physics.ts';
import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD } from '../garage/catalog.ts';
import { StrayWatch } from './strayWatch.ts';

// The real vehicle on the shipped collision cells, driven where a car belongs: on its own side of the wall.
const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
const dt = 1 / 120, root = process.env.WORLD_CELLS ?? 'public/maps/genting/world/';
const cars = [];
const { cells } = JSON.parse(fs.readFileSync(`${root}manifest.json`, 'utf8'));

/** Collision of every cell the car can touch between two route distances. */
const course = (from, to, margin = 60) => around(Array.from({ length: Math.ceil((to - from) / 40) + 1 }, (_, i) => routeFrame(Math.min(to, from + i * 40)).point), margin);
/** Collision of every cell within `margin` metres of a line of places. */
async function around(line, margin) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  await Promise.all(cells.filter(cell => line.some(p => cellDistance(cell, p.x, p.z) < margin)).map(async ({ file }) => {
    const { gltf, views } = await readGlb(root + file);
    for (const node of gltf.nodes) if (node.name.startsWith('Col_')) {
      const [p] = gltf.meshes[node.mesh].primitives;
      const shape = R.ColliderDesc.trimesh(readAccessor(gltf, views, p.attributes.POSITION), Uint32Array.from(readAccessor(gltf, views, p.indices)));
      world.createCollider(shape.setFriction(node.name === 'Col_Rail' ? 0.25 : 0.85));
    }
  }));
  world.step();
  return world;
}

/** The car as CarController builds it. `along` is 1 facing away from Sempah, -1 towards it. */
function car(world, distance, along = 1, speed = 0, vehicle = new S15Vehicle()) {
  const { spec } = vehicle;
  const { point, tangent } = drivingFrame(distance, along);
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(tangent.x, tangent.z));
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(point.x, point.y + spec.cgHeight + 0.25, point.z)
    .setRotation(yaw).setLinvel(tangent.x * speed, tangent.y * speed, tangent.z * speed).setAngularDamping(0.15).setCanSleep(false));
  world.createCollider(R.ColliderDesc.roundCuboid(0.78, 0.12, 2.05, 0.05).setTranslation(0, -0.07, 0).setFriction(0.2).setRestitution(0.02)
    .setMassProperties(spec.mass, { x: 0, y: 0.1, z: 0 }, spec.inertia, { x: 0, y: 0, z: 0, w: 1 }), body);
  world.createCollider(R.ColliderDesc.cuboid(0.63, 0.2, 1).setTranslation(0, 0.42, -0.1).setMass(0).setFriction(0.25), body);
  const tracker = new RouteTracker(distance), stray = new StrayWatch();
  vehicle.wheels.forEach(wheel => { wheel.omega = speed / spec.radius; });
  let selector = { direction: 1, stoppedFor: 0 }, gear = vehicle.nextGear(speed, 1, 1), cooldown = 0, time = 0;
  const state = {
    body, vehicle, tracker,
    /** Set to hold the car as after a spawn. */
    parking: null,
    /** Seconds until the game would have brought it back to the road. */
    strayedAt: null,
    remove() { if (world.getRigidBody(body.handle)) world.removeRigidBody(body); },
    get position() { return new Vector3().copy(body.translation()); },
    get forward() { return new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(body.rotation())); },
    get up() { return new Vector3(0, 1, 0).applyQuaternion(new Quaternion().copy(body.rotation())); },
    step({ steer = 0, throttle = 0, brake = 0 }) {
      const drive = resolveDrive(selector, throttle, brake, vehicle.forwardSpeed, vehicle.speed, dt);
      selector = drive;
      cooldown = Math.max(0, cooldown - dt);
      if (drive.direction === -1) gear = -1;
      else if (gear === -1) gear = 1;
      else if (!cooldown && vehicle.grounded >= 3) {
        const next = vehicle.nextGear(vehicle.speed, gear, drive.throttle);
        if (next !== gear) { gear = next; cooldown = vehicle.shift.wait; }
      }
      const own = drive.braking ? drive.brakeAmount || 1 : 0;
      vehicle.step(body, world, R, { steer, throttle: drive.throttle, direction: drive.direction,
        braking: state.parking ? state.parking.step(throttle > 0 || brake > 0 || steer !== 0, own) : own,
        handbrake: false, gear, shifting: cooldown > 0.25, assistLevel: 'sport' }, dt);
      world.step();
      if (Math.round(time / dt) % 12 === 0) {
        tracker.follow(state.position, body.linvel(), vehicle.forwardSpeed, 12 * dt);
        if (stray.step(tracker.off, 12 * dt, state.position)) state.strayedAt ??= time;
      }
      time += dt;
    },
    /** One step towards `aim` at about `target` m/s. */
    towards(aim, target) {
      const { forward, position } = state, to = aim.clone().sub(position);
      const angle = Math.atan2(forward.z * to.x - forward.x * to.z, forward.x * to.x + forward.z * to.z);
      const curve = 2 * Math.sin(angle) / Math.max(4, Math.hypot(to.x, to.z));
      const lock = Math.min(1, S15.wheelbase * 3.2 / (vehicle.speed * 0.65 + 4.5)), error = target - vehicle.forwardSpeed;
      state.step({ steer: Math.max(-1, Math.min(1, Math.atan(curve * S15.wheelbase) * 1.3 / lock)), throttle: Math.max(0, Math.min(1, error * 0.5)), brake: Math.max(0, Math.min(1, -error * 0.3 - 0.2)) });
    },
  };
  cars.push(state);
  return state;
}

/** Speed the bend ahead allows, in m/s. */
function paceAt(distance, along, limit) {
  let pace = limit;
  for (let ahead = 0; ahead <= 50; ahead += 10) {
    const [p, q] = [0, 12].map(d => drivingFrame(Math.max(0, distance + along * (ahead + d)), along)), a = p.tangent, b = q.tangent;
    const turn = Math.acos(Math.min(1, (a.x * b.x + a.z * b.z) / (Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z)))) / Math.max(1, p.point.distanceTo(q.point));
    pace = Math.min(pace, Math.sqrt((3.2 / Math.max(turn, 1e-4)) + 2 * 3 * ahead));
  }
  return pace;
}

/** Follows the route and records how rough it was. Heaves and pitch changes are measured over 0.1 s. */
function follow(driver, along, limit, until, seconds) {
  const result = { time: 0, heave: 0, pitch: 0, heaveAt: 0, pitchAt: 0, airborne: 0, off: 0, slowest: Infinity, upright: 1 };
  const window = [], crash = new CrashWatch();
  let air = 0, pace = limit;
  for (let i = 0; i < seconds / dt; i++) {
    const { distance } = driver.tracker;
    if (until(distance, driver)) { result.time = i * dt; return result; }
    if (i % 12 === 0) pace = paceAt(distance, along, limit);
    const reach = 7 + driver.vehicle.speed * 0.45;
    driver.towards(drivingFrame(Math.max(0, distance + along * reach), along).point, pace);
    const { position, up, forward, vehicle } = driver, road = drivingFrame(driver.tracker.distance, along);
    assert.equal(driver.strayedAt, null, 'brought back while on the road');
    assert.equal(crash.step(position, up.y, 1, dt), false, `an accident on a free road, at ${distance.toFixed(0)} m`);
    window.push([driver.body.linvel().y, Math.asin(forward.y)]);
    if (window.length > 12) {
      const [v, p] = window.shift(), heave = Math.abs(window.at(-1)[0] - v), pitch = Math.abs(window.at(-1)[1] - p);
      if (i > 240 && heave > result.heave) { result.heave = heave; result.heaveAt = distance; }
      if (i > 240 && pitch > result.pitch) { result.pitch = pitch; result.pitchAt = distance; }
    }
    air = vehicle.grounded ? 0 : air + dt;
    result.airborne = Math.max(result.airborne, air);
    result.off = Math.max(result.off, Math.hypot(position.x - road.point.x, position.z - road.point.z));
    if (i > 600) result.slowest = Math.min(result.slowest, vehicle.speed);
    result.upright = Math.min(result.upright, up.y);
  }
  assert.fail(`Not there after ${seconds} s, at ${driver.tracker.distance.toFixed(0)} m: ${JSON.stringify(result)}`);
}

const brief = result => JSON.stringify(result, (_, value) => typeof value === 'number' ? Number(value.toFixed(3)) : value);
const worlds = [];
const open = async (from, to) => { const world = await course(from, to); worlds.push(world); return world; };
const climb = await open(0, CLIMB_LENGTH + 400), loop = await open(CLIMB_LENGTH + 8100, CLIMB_LENGTH + 9000);
// The Papan Suhu: its start point, the ramp and the whole yard.
const suhu = await open(START_POINTS.papanSuhu.distance - 30, START_POINTS.papanSuhu.distance + 120, 330), worldAt = distance => distance === START_POINTS.papanSuhu.distance ? suhu : climb;
// The small roads round the resort. Every world is loaded before the first test: a wait between tests would end the run early and free them all.
const resort = await around([...ROAD_NAMES, 'ring'].flatMap(name => Array.from({ length: Math.ceil(roadLength(name) / 40) }, (_, i) => resortFrame(name, i * 40))), 60);
worlds.push(resort);
test.afterEach(() => cars.splice(0).forEach(driver => driver.remove()));
test.after(() => worlds.forEach(world => world.free()));

test('the car settles on the road at every start point', () => {
  for (const { label, distance } of Object.values(START_POINTS)) {
    const driver = car(worldAt(distance), distance), from = driver.position;
    for (let i = 0; i < 1.5 / dt; i++) driver.step({});
    assert.equal(driver.vehicle.grounded, 4, label);
    assert.ok(driver.up.y > 0.98 && Math.abs(driver.position.y - from.y + 0.25) < 0.25 && driver.position.distanceTo(from) < 2, label);
    driver.remove();
  }
});

test('an untouched car stays where it was put, on every slope', () => {
  let steepest = 0, at = 0;
  for (let d = 0; d < CLIMB_LENGTH - 60; d += 10) {
    const grade = Math.abs(climbFrame(d + 30).point.y - climbFrame(d).point.y) / 30;
    if (grade > steepest) { steepest = grade; at = d; }
  }
  for (const distance of [...Object.values(START_POINTS).map(start => start.distance), at]) for (const along of [1, -1]) {
    const driver = car(worldAt(distance), distance, along);
    driver.parking = new ParkingBrake();
    for (let i = 0; i < 1 / dt; i++) driver.step({});
    const settled = driver.position;
    for (let i = 0; i < 60 / dt; i++) driver.step({});
    const moved = driver.position.distanceTo(settled);
    console.log(`parked at ${distance.toFixed(0)} m for 60 s: moved ${moved.toFixed(2)} m`);
    assert.ok(moved < 1, `${moved} m`);
    driver.remove();
  }
});

test('the parking brake changes nothing once the driver does something', () => {
  const drive = i => ({ throttle: i < 500 ? Math.min(1, (i + 1) / 40) : 0, steer: i > 200 && i < 420 ? 0.4 : 0, brake: i > 560 ? 0.7 : 0 });
  for (const first of [{ throttle: 0.005 }, { brake: 0.01 }, { steer: -1 }]) for (const { distance } of Object.values(START_POINTS)) {
    const [path, parked] = [null, new ParkingBrake()].map(parking => {
      const driver = car(worldAt(distance), distance), states = [];
      driver.parking = parking;
      for (let i = 0; i < 700; i++) {
        driver.step(i ? drive(i) : first);
        const { x, y, z } = driver.position, q = driver.body.rotation(), v = driver.body.linvel();
        states.push([x, y, z, q.x, q.y, q.z, q.w, v.x, v.y, v.z]);
      }
      driver.remove();
      return states;
    });
    assert.deepEqual(parked, path);
  }
});

test('a car that rolled down the hillside is brought back', async () => {
  const hillside = await course(0, 40, 400), { point, tangent } = climbFrame(0);
  worlds.push(hillside);
  for (const speed of [6, 10, 14, 18]) {
    const driver = car(hillside, 0, -1, speed);
    driver.body.setTranslation(point.clone().addScaledVector(tangent, -TURNAROUND - 5).setY(point.y + 1), true);
    let stood = driver.position.y, drop = 0;
    for (let i = 0; i < 40 / dt && driver.strayedAt === null; i++) {
      driver.step({});
      if (driver.vehicle.grounded >= 2) stood = driver.position.y;
      drop = Math.max(drop, stood - driver.position.y);
    }
    console.log(`over the rail at ${speed} m/s: back after ${driver.strayedAt?.toFixed(1)} s, ${driver.position.distanceTo(point).toFixed(0)} m away, ${(point.y - driver.position.y).toFixed(0)} m below, fell ${drop.toFixed(0)} m from where it last stood, ended at ${driver.vehicle.speed.toFixed(1)} m/s`);
    assert.ok(driver.strayedAt !== null, `${speed} m/s`);
    driver.remove();
  }
});

test('it pulls away from standstill on the steepest stretch', () => {
  let steepest = 0, at = 0;
  for (let d = 0; d < CLIMB_LENGTH - 60; d += 10) {
    const grade = (climbFrame(d + 30).point.y - climbFrame(d).point.y) / 30;
    if (grade > steepest) { steepest = grade; at = d; }
  }
  const driver = car(climb, at);
  // Long enough for the suspension to settle; without brakes it starts to roll back.
  for (let i = 0; i < 0.5 / dt; i++) driver.step({});
  assert.ok(driver.vehicle.forwardSpeed <= 0 && driver.vehicle.speed < 1, 'standing still');
  const result = follow(driver, 1, 25, distance => distance > at + 60, 15);
  console.log(`steepest ${(steepest * 100).toFixed(1)}% at ${at} m: 60 m in ${result.time.toFixed(1)} s, ${(driver.vehicle.speed * 3.6).toFixed(0)} km/h`);
  assert.ok(driver.vehicle.speed > 8);
  driver.remove();
});

test('every car climbs away from a standstill at KM 21.7, up the mountain and down', () => {
  const places = [];
  for (let d = 21400; d <= 21900; d += 10) places.push([Math.abs(routeFrame(d + 15).point.y - routeFrame(d - 15).point.y) / 30, d]);
  for (const at of [21700, places.sort((a, b) => b[0] - a[0])[0][1]]) for (const { short: name, create } of Object.values(CARS)) for (const way of [1, -1]) {
    const driver = car(loop, at, way, 0, create(DEFAULT_BUILD));
    for (let i = 0; i < 0.5 / dt; i++) driver.step({ brake: 1 });
    const result = follow(driver, way, 12, distance => way * (distance - at) > 100, 30);
    assert.ok(result.time < 25 && result.off < 5, `${name} ${way > 0 ? 'down' : 'up'} from ${at} m: ${JSON.stringify(result)}`);
    driver.remove();
  }
});

test('the join is smooth, both ways', () => {
  const rough = (world, from, to) => {
    const along = Math.sign(to - from), driver = car(world, from, along);
    const result = follow(driver, along, 17, distance => along * (distance - to) > 0, 120);
    driver.remove();
    return result;
  };
  console.log('loop', brief(rough(loop, CLIMB_LENGTH + 8200, CLIMB_LENGTH + 8900)));
  for (const [from, to] of [[-300, 250], [250, -300]]) {
    const join = rough(climb, CLIMB_LENGTH + from, CLIMB_LENGTH + to);
    console.log(from < to ? 'join uphill' : 'join downhill', brief(join));
    assert.ok(join.heave < 0.3, `vertical speed changes ${join.heave.toFixed(2)} m/s in 0.1 s at ${join.heaveAt} m`);
    assert.ok(join.pitch < 0.04, `pitch changes ${join.pitch.toFixed(3)} rad in 0.1 s at ${join.pitchAt} m`);
    assert.ok(join.off < 4 && join.slowest > 5 && join.upright > 0.9, 'no barrier or edge in the way');
  }
});

/** Drives along points at up to `limit` m/s and records the worst that happened. Nothing on the road may stop, tip or turn the car. */
function along(world, points, limit, seconds = 60) {
  const start = points[0], ahead = points[1].clone().sub(start).setY(0).normalize(), driver = car(world, 0, 1, 0), result = { time: 0, jolt: 0, off: 0, slowest: Infinity, upright: 1, airborne: 0 };
  driver.body.setTranslation(start.clone().setY(start.y + S15.cgHeight + 0.25), true);
  driver.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(ahead.x, ahead.z)), true);
  driver.body.setLinvel(ahead.clone().multiplyScalar(6), true);
  driver.vehicle.wheels.forEach(wheel => { wheel.omega = 6 / S15.radius; });
  let at = 0, air = 0;
  // At the last points v is nothing; adding 0 keeps atan2 from reading a minus zero as a turn by half a circle.
  const speeds = [], turnAt = i => { const [a, b, c] = [i, i + 3, i + 6].map(k => points[Math.min(points.length - 1, k)]), u = b.clone().sub(a), v = c.clone().sub(b); return Math.abs(Math.atan2(u.x * v.z - u.z * v.x, u.x * v.x + u.z * v.z + 0)) / Math.max(1, u.length()); };
  for (let i = 0; i < seconds / dt; i++) {
    const { position } = driver, flat = k => Math.hypot(points[k].x - position.x, points[k].z - position.z);
    while (at < points.length - 1 && flat(at + 1) <= flat(at)) at++;
    if (at >= points.length - 4) { driver.remove(); return { ...result, time: i * dt }; }
    let pace = limit;
    for (let k = 0; k < 40; k += 2) pace = Math.min(pace, Math.sqrt(3.2 / Math.max(1e-3, turnAt(at + k)) + 6 * k));
    // It lifts while the tail is out, as a driver does, or it spins out of the tightest bends.
    const { forward } = driver, going = driver.body.linvel(), slip = Math.abs(Math.atan2(going.x * forward.z - going.z * forward.x, going.x * forward.x + going.z * forward.z));
    driver.towards(points[Math.min(points.length - 1, at + Math.round(4 + driver.vehicle.speed * 0.4))], Math.max(4, slip > 0.12 ? Math.min(pace, driver.vehicle.speed + 0.3) : pace));
    speeds.push(driver.vehicle.speed);
    if (i > 240) {
      // Full braking takes about 1 m/s in 0.1 s.
      const jolt = speeds.at(-13) - speeds.at(-1);
      if (jolt > result.jolt) { result.jolt = jolt; result.joltAt = points[at].toArray().map(Math.round).join(); }
      result.slowest = Math.min(result.slowest, driver.vehicle.speed);
      air = driver.vehicle.grounded ? 0 : air + dt;
      result.airborne = Math.max(result.airborne, air);
    }
    result.off = Math.max(result.off, flat(at));
    result.upright = Math.min(result.upright, driver.up.y);
  }
  driver.remove();
  assert.fail(`stuck at ${points[at].toArray().map(Math.round)}: ${JSON.stringify(result)}`);
}

test('the drive to the Papan Suhu goes up and down without a snag, and a car may park there', () => {
  // Up on the left, round the yard to the hotel's porch, and down again on the other side.
  const level = (x, z) => new Vector3(x, roadSurfaceHeightAt(x, z), z), begin = START_POINTS.papanSuhu.distance;
  const onDrive = (s, side) => { const f = driveFrame(s); return level(f.x + f.rx * side * 2.2, f.z + f.rz * side * 2.2); };
  const start = Array.from({ length: 36 }, (_, i) => drivingFrame(begin + i, 1).point), turn = onDrive(26, 1), last = start.at(-1), gap = Math.round(last.distanceTo(turn));
  const up = [...start, ...Array.from({ length: gap - 1 }, (_, i) => last.clone().lerp(turn, (i + 1) / gap)), ...Array.from({ length: Math.floor(DRIVE_LENGTH) - 26 }, (_, i) => onDrive(26 + i, 1))];
  const down = Array.from({ length: Math.floor(DRIVE_LENGTH) - 14 }, (_, i) => onDrive(DRIVE_LENGTH - 2 - i, -1));
  for (const [name, points] of Object.entries({ up, down })) {
    const result = along(suhu, points, 12, 90);
    console.log(`drive ${name}`, brief(result));
    assert.ok(result.jolt < 1.6 && result.off < 3 && result.slowest > 2 && result.upright > 0.9 && result.airborne < 0.1, `${name}: ${JSON.stringify(result)}`);
  }
  for (const { x, z } of BAYS.filter((_, i) => i % 19 === 0)) {
    const driver = car(suhu, begin);
    driver.parking = new ParkingBrake();
    driver.body.setTranslation(level(x, z).setY(roadSurfaceHeightAt(x, z) + S15.cgHeight + 0.25), true);
    for (let i = 0; i < 1 / dt; i++) driver.step({});
    const settled = driver.position;
    for (let i = 0; i < 30 / dt; i++) driver.step({});
    assert.equal(driver.strayedAt, null, 'taken out of the car park');
    assert.ok(driver.position.distanceTo(settled) < 1 && driver.vehicle.grounded === 4, `${x}, ${z}: ${driver.position.distanceTo(settled)}`);
    driver.remove();
  }
});

/** The driver's line along small roads, on the left. `parts` are [road, from, to] in metres; a curve joins each to the next. */
function onRoads(parts) {
  const at = (name, s, way) => { const f = resortFrame(name, s); return { p: new Vector3(f.x + f.rx * 2.2 * way, 0, f.z + f.rz * 2.2 * way), t: new Vector3(f.tx * way, 0, f.tz * way) }; }, points = [];
  let last;
  for (const [name, from, to] of parts) {
    const long = Math.abs(to - from), way = Math.sign(to - from), first = at(name, from, way);
    if (last) {
      const gap = last.p.distanceTo(first.p), n = Math.max(2, Math.round(gap)), curve = pull => { const a = last.p.clone().addScaledVector(last.t, gap * pull), b = first.p.clone().addScaledVector(first.t, -gap * pull); return Array.from({ length: n - 1 }, (_, i) => { const u = (i + 1) / n, v = 1 - u; return last.p.clone().multiplyScalar(v ** 3).addScaledVector(a, 3 * v * v * u).addScaledVector(b, 3 * v * u * u).addScaledVector(first.p, u ** 3); }); }, room = line => Math.min(...line.map(p => -outsideResort(p.x, p.z)));
      // Of a few curves, the one that keeps farthest from the kerbs, as a driver would take it.
      points.push(...[0.4, 0.5, 0.6, 0.7, 0.8].map(curve).sort((a, b) => room(b) - room(a))[0]);
    }
    for (let i = 0; i <= long; i++) points.push((last = at(name, from + i * way, way)).p);
  }
  return points.map(p => p.setY(roadSurfaceHeightAt(p.x, p.z)));
}

test('every small road round the resort drives both ways, round the roundabout and through the tunnels, without a snag', () => {
  const ends = Object.fromEntries(ROAD_NAMES.map(name => [name, roadLength(name)])), where = (road, name, s) => { const { x, z } = resortFrame(name, s); return resortPlaces(x, z).find(p => p.name === road).s; };
  const mouth = Object.fromEntries([['park', ends.park], ['link', 0], ['sky', ends.sky], ['tunnel', ends.tunnel]].map(([name, s]) => [name, where('ring', name, s)])), around = ends.ring = roadLength('ring');
  // Clockwise from one road to another, as traffic that keeps left goes; a full lap more if they are close.
  const ring = (a, b) => { const from = mouth[a] + 9, to = mouth[b] - 9; return ['ring', from, from + ((to - from) % around + around) % around]; }, on = parts => onRoads(parts.map(([name, from, to]) => [name, from, to]));
  const branch = where('tunnel', 'arcade', 0), foot = where('park', 'arcade', ends.arcade), CUT = 14;
  const routes = {
    'theme park road, roundabout, link': [['park', 12, ends.park - CUT], ring('park', 'link'), ['link', CUT, ends.link - 14]],
    'link, roundabout, theme park road': [['link', ends.link - 14, CUT], ring('link', 'park'), ['park', ends.park - CUT, 12]],
    'SkyAvenue road, roundabout, First World tunnel': [['sky', 14, ends.sky - CUT], ring('sky', 'tunnel'), ['tunnel', ends.tunnel - CUT, 6]],
    'First World tunnel, roundabout, SkyAvenue road': [['tunnel', 6, ends.tunnel - CUT], ring('tunnel', 'sky'), ['sky', ends.sky - CUT, 14]],
    'First World tunnel, underpass, down the theme park road': [['tunnel', 200, branch - CUT], ['arcade', CUT, ends.arcade - CUT], ['park', foot + CUT, foot + 120]],
    'up the theme park road, underpass, First World tunnel': [['park', foot + 120, foot + CUT], ['arcade', ends.arcade - CUT, CUT], ['tunnel', branch - CUT, 200]],
  };
  for (const [name, parts] of Object.entries(routes)) {
    const points = on(parts), room = Math.min(...points.map(p => -outsideResort(p.x, p.z)));
    assert.ok(room > 1.2, `${name}: a car on this line is ${room} m from the edge`);
    const result = along(resort, points, 14, 200);
    console.log(name, `${points.length} m`, brief(result));
    assert.ok(result.jolt < 1.6 && result.off < 3 && result.slowest > 2 && result.upright > 0.9 && result.airborne < 0.1, `${name}: ${JSON.stringify(result)}`);
  }
});

test('the walls of the tunnels hold a car thrown at them at up to 200 km/h', () => {
  for (const [name, [from, to]] of Object.entries(TUNNELS)) for (const share of [0.15, 0.5, 0.85]) for (const side of [-1, 1]) for (const speed of [15, 35, 55]) {
    const s = from + (to - from) * share, f = resortFrame(name, s), driver = car(resort, 0), angle = side * 0.6, dir = new Vector3(f.tx * Math.cos(angle) + f.rx * Math.sin(angle), 0, f.tz * Math.cos(angle) + f.rz * Math.sin(angle));
    driver.body.setTranslation(new Vector3(f.x, roadSurfaceHeightAt(f.x, f.z) + S15.cgHeight + 0.25, f.z), true);
    driver.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(dir.x, dir.z)), true);
    driver.body.setLinvel(dir.multiplyScalar(speed), true);
    for (let i = 0; i < 1.5 / dt; i++) {
      driver.step({});
      const { x, y, z } = driver.position, level = roadSurfaceHeightAt(x, z);
      assert.ok(outsideResort(x, z) < TUNNEL.wall && y > level - 0.5 && y < level + TUNNEL.clear, `${name} ${s} m at ${speed} m/s: out after ${(i * dt).toFixed(2)} s`);
    }
    driver.remove();
  }
});

test('the join can be driven from each of its three roads into each other one', () => {
  const E = CLIMB_LENGTH, line = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => routeFrame(from + Math.sign(to - from) * i));
  // Places run towards the join; the last metres are left to the turn itself.
  const roads = { climb: line(E - 110, E - 12), loopEnd: line(E + ROAD_LENGTH - 110, E + ROAD_LENGTH - 8), loopStart: line(E + 110, E + 8) };
  for (const [a, from] of Object.entries(roads)) for (const [b, into] of Object.entries(roads)) for (const third of [-1, 0, 1]) {
    if (a === b) continue;
    const sharp = [a, b].includes('climb') && [a, b].includes('loopEnd'), lane = third * (sharp ? 2 : 3);
    const beside = (frame, side) => frame.point.clone().addScaledVector(frame.right, side), leading = a === 'loopStart' ? -1 : 1, leaving = b === 'loopStart' ? 1 : -1;
    const one = from.map(frame => beside(frame, leading * lane)), two = into.toReversed().map(frame => beside(frame, leaving * lane));
    const trimmed = sharp ? [one.slice(0, -6), two.slice(6)] : [one, two], [p, q] = [trimmed[0].at(-1), trimmed[1][0]];
    // A curve from one lane into the other, in the directions of both roads.
    const u = p.clone().sub(trimmed[0].at(-4)).normalize(), v = trimmed[1][3].clone().sub(q).normalize(), reach = Math.max(p.distanceTo(q) * 0.38, 1), [c, e] = [p.clone().addScaledVector(u, reach), q.clone().addScaledVector(v, -reach)];
    const steps = Math.max(2, Math.round(p.distanceTo(q) * 1.1)), curve = Array.from({ length: steps - 1 }, (_, i) => { const t = (i + 1) / steps, w = 1 - t; return p.clone().multiplyScalar(w ** 3).addScaledVector(c, 3 * w * w * t).addScaledVector(e, 3 * w * t * t).addScaledVector(q, t ** 3); });
    const result = along(climb, [...trimmed[0], ...curve, ...trimmed[1]], 20);
    console.log(`${a} to ${b}, lane ${lane}`, brief(result));
    assert.ok(result.jolt < 1.6 && result.slowest > (sharp ? 2 : 5) && result.upright > 0.88 && result.off < 2.5, `${a} to ${b}, lane ${lane}: ${brief(result)}`);
  }
});

test('the whole climb drives up, and its upper legs down, without a snag', () => {
  for (const [from, to] of [[60, CLIMB_LENGTH - 60], [CLIMB_LENGTH - 60, CLIMB_LENGTH - 3500]]) {
    const along = Math.sign(to - from), driver = car(climb, from, along);
    const result = follow(driver, along, 25, distance => along * (distance - to) > 0, 1000);
    console.log(along === 1 ? 'up' : 'down', brief(result));
    assert.ok(result.off < 4 && result.slowest > 5 && result.upright > 0.95 && result.heave < 0.5 && result.pitch < 0.04, brief(result));
    driver.remove();
  }
});

test('the full downhill race counts all the way from the resort, and a fast car can stop after its finish', () => {
  const { end } = RACE_ROUTES.descent, start = gridPlace('descent', 0).distance;
  const driver = car(climb, start, -1), run = new RaceRun('time', 'descent');
  let clock = 0;
  const result = follow(driver, -1, 25, distance => {
    run.follow(distance, driver.vehicle.forwardSpeed, clock += dt * 1000);
    assert.equal(run.missed, false, `a missed part at ${distance.toFixed(0)} m`);
    return run.time !== null;
  }, 1000);
  console.log('descent', brief({ ...result, race: run.time / 1000 }));
  assert.equal(run.farthest, finishOf('descent'));
  assert.ok(run.time > soonest(finishOf('descent'), 'descent'));
  // On the inside of the bend at KM 9.66 the way down falls by 19% for a few metres.
  assert.ok(result.off < 4 && result.slowest > 5 && result.upright > 0.95 && result.heave < 0.7 && result.pitch < 0.04, brief(result));
  driver.remove();

  const fast = car(climb, end + 1000, -1, 20);
  follow(fast, -1, 70, distance => distance < end, 200);
  const speed = fast.vehicle.speed;
  for (let i = 0; i < 12 / dt && fast.vehicle.speed > 0.5; i++) {
    // Half a second to notice the finish.
    if (fast.vehicle.speed < 4) fast.step({ brake: 1 });
    else fast.towards(drivingFrame(Math.max(0, fast.tracker.distance - 7 - fast.vehicle.speed * 0.45), -1).point, i * dt < 0.5 ? speed : 0);
  }
  console.log('finish at', speed.toFixed(1), 'm/s, stopped at', fast.tracker.distance.toFixed(0), 'm');
  assert.ok(speed > 15 && fast.vehicle.speed <= 0.5 && fast.tracker.distance > 5, `${speed} m/s, ${fast.tracker.distance} m`);
  fast.remove();
});

// Several minutes: FULL_ROUTE=-4,0,4 drives those lines of the loop, both ways, and lines a quarter as far beside the driving lane on the climb.
const lines = process.env.FULL_ROUTE?.split(',').map(Number) ?? [];
test('the whole route drives both ways on every line without a snag', { skip: !lines.length }, async () => {
  const whole = await open(0, CLIMB_LENGTH + ROAD_LENGTH);
  for (const [name, start, end] of [['climb', 60, CLIMB_LENGTH - 60], ['loop', CLIMB_LENGTH + 60, CLIMB_LENGTH + ROAD_LENGTH - 60]].filter(([name]) => (process.env.ROADS ?? 'climb,loop').includes(name))) for (const side of lines) for (const way of [1, -1]) {
    const points = [];
    for (let d = start; d <= end; d++) {
      const offset = name === 'loop' ? side : drivingOffset(d, way) + side / 4;
      const { point, right } = routeFrame(d), p = point.clone().addScaledVector(right, offset);
      // Inside a kink tighter than the line's offset, the line cuts the corner instead of folding back.
      const near = name === 'loop' ? nearestLoopPoint(p.x, p.z).away : climbClearance(p.x, p.z);
      if (near > Math.abs(offset) - 0.05 && !(points.length && p.distanceTo(points.at(-1)) < 0.4)) points.push(p);
    }
    // The loop has kinks of 2.5 m radius, sharper than any car can turn. There the line is rounded as a driver would, on the pavement.
    if (name === 'loop') for (let pass = 0; pass < 600; pass++) {
      const sharp = new Set();
      for (let i = 4; i < points.length - 4; i++) {
        const [a, b, c] = [points[i - 4], points[i], points[i + 4]], u = b.clone().sub(a), v = c.clone().sub(b);
        if (Math.abs(Math.atan2(u.x * v.z - u.z * v.x, u.x * v.x + u.z * v.z)) * 8 > u.length() + v.length()) for (let k = -4; k <= 4; k++) sharp.add(i + k);
      }
      if (!sharp.size) break;
      const moved = [...sharp].filter(i => i > 0 && i < points.length - 1).map(i => [i, points[i - 1].clone().add(points[i + 1]).multiplyScalar(0.5)]);
      for (const [i, p] of moved) if (nearestLoopPoint(p.x, p.z).away < ROAD_WIDTH / 2 - 1) points[i] = p;
    }
    const result = along(whole, way === 1 ? points : points.toReversed(), 25, 1500);
    console.log(`${name}, line ${side}, ${way === 1 ? 'up' : 'down'}`, brief(result));
    assert.ok(result.jolt < 1.6 && result.slowest > 2 && result.upright > 0.85 && result.off < (name === 'loop' ? 3.5 : 2.5), `${name} ${side} ${way}: ${brief(result)}`);
  }
});

test('the barrier at the lower end holds at 60 km/h', () => {
  const { point, tangent, right } = climbFrame(0);
  let farthest = 0;
  const middle = climbFrame(50).point;
  for (const offset of [-4, 0, 4]) for (const aside of [-10, 0, 10]) {
    const driver = car(climb, 50, -1, 60 / 3.6), start = middle.clone().setY(driver.position.y).addScaledVector(climbFrame(50).right, offset);
    driver.body.setTranslation(start, true);
    const aim = point.clone().addScaledVector(tangent, -60).addScaledVector(right, aside * 3);
    let hit = 0;
    for (let i = 0; i < 7 / dt; i++) {
      driver.towards(aim, 60 / 3.6);
      const { position } = driver;
      if (position.clone().sub(point).dot(tangent) < 0) {
        hit = Math.max(hit, driver.vehicle.speed);
        farthest = Math.max(farthest, Math.hypot(position.x - point.x, position.z - point.z));
      }
      assert.ok(position.y > point.y, 'fell off');
    }
    assert.ok(hit > 14, `reached the barrier at ${(hit * 3.6).toFixed(0)} km/h`);
    driver.remove();
  }
  console.log(`rail ${(TURNAROUND + 0.65).toFixed(2)} m from the middle, car's middle reached ${farthest.toFixed(2)} m`);
  assert.ok(farthest < TURNAROUND + 0.65);
});

test('it turns round at the lower end without reversing', () => {
  const { point, tangent, right } = climbFrame(0), driver = car(climb, 45, -1);
  const ahead = () => driver.position.sub(point).dot(tangent);
  const beside = (ahead, side) => point.clone().addScaledVector(tangent, ahead).addScaledVector(right, side);
  const path = [beside(14, 5), beside(0, 8), beside(-8, 5), beside(-10, 0), beside(-6, -6), beside(6, -7), beside(20, -4), beside(45, 0)];
  let farthest = 0, time = 0;
  for (const aim of path) while (Math.hypot(driver.position.x - aim.x, driver.position.z - aim.z) > 3) {
    driver.towards(aim, 5);
    if (ahead() < 0) farthest = Math.max(farthest, driver.position.distanceTo(point));
    assert.ok((time += dt) < 60, 'stuck');
  }
  console.log(`turned round in ${time.toFixed(0)} s, ${farthest.toFixed(1)} m from the middle`);
  assert.ok(driver.forward.dot(tangent) > 0.9 && farthest < TURNAROUND - 2);
  assert.equal(driver.tracker.direction, 1);
  driver.remove();
});

test('the rails and the wall hold a car thrown at them at up to 250 km/h, without continuous collision', async () => {
  for (const at of [3200, 9000]) {
    const world = await course(at - 60, at + 60);
    for (const kmh of [80, 140, 200, 250]) for (const angle of [0.3, 0.8, Math.PI / 2]) for (const way of [1, -1]) for (const direction of [1, -1]) {
      const it = car(world, at, direction), { tangent, right } = routeFrame(at), v = kmh / 3.6;
      it.body.setLinvel(new Vector3().addScaledVector(tangent, direction * Math.cos(angle) * v).addScaledVector(right, way * Math.sin(angle) * v), true);
      let far = 0, near = Infinity;
      for (let i = 0; i < 60; i++) {
        it.step({});
        const [{ distance: d }] = climbLegs(it.position.x, it.position.z, 64), here = climbFrame(d), across = direction * it.position.sub(here.point).dot(here.right);
        far = Math.max(far, across);
        near = Math.min(near, across);
      }
      it.remove();
      assert.ok(far < 9 + SPLIT + (direction < 0 ? bandAt(at) + 1 : 0) && near > 0, `${kmh} km/h at ${angle.toFixed(1)}: from ${near.toFixed(1)} to ${far.toFixed(1)} m on its side of the wall`);
    }
  }
});

test('at the toll the wall, the islands and the outer rails hold a car, and both ways are free to drive', async () => {
  const world = await course(TOLL.distance - 170, TOLL.distance + 220);
  const throwAt = (distance, direction, kmh, angle, way) => {
    const it = car(world, distance), { point, tangent } = drivingFrame(distance, direction), v = kmh / 3.6, aside = new Vector3(tangent.z, 0, -tangent.x).normalize();
    it.body.setTranslation(point.clone().setY(point.y + S15.cgHeight + 0.25), true);
    it.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(tangent.x, tangent.z)), true);
    it.body.setLinvel(tangent.clone().multiplyScalar(Math.cos(angle) * v).addScaledVector(aside, way * Math.sin(angle) * v), true);
    for (let i = 0; i < 90; i++) {
      it.step({});
      const [{ distance: d }] = climbLegs(it.position.x, it.position.z, 64), { point: middle, right } = climbFrame(d), across = (it.position.x - middle.x) * right.x + (it.position.z - middle.z) * right.z, along = d - TOLL.distance;
      const label = `${direction > 0 ? 'up' : 'down'} from ${(distance - TOLL.distance).toFixed(0)}, ${kmh} km/h at ${(way * angle).toFixed(1)}: ${across.toFixed(1)} m across at ${along.toFixed(0)}`;
      if (along > MEDIAN.from + 2 && along < MEDIAN.to - 2) assert.ok(direction > 0 ? across > medianAt(d) : across < medianAt(d), label);
      assert.ok(across < 9 + plazaExtra(d, 1) && across > -9 - plazaExtra(d, -1), label);
    }
    it.remove();
  };
  for (const from of [-45, -30, 0, 30, 60]) for (const direction of [1, -1]) for (const kmh of [60, 140, 200]) for (const angle of [0.3, 0.8, Math.PI / 2]) for (const way of [1, -1]) throwAt(TOLL.distance + from, direction, kmh, angle, way);
  // Along the lines a car is put back on, up through its lane and down past the plaza.
  const path = (from, to, direction) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => drivingFrame(TOLL.distance + from + Math.sign(to - from) * i, direction).point);
  for (const [from, to, direction] of [[-150, 200, 1], [200, -150, -1]]) {
    const result = along(world, path(from, to, direction), 20);
    console.log(direction > 0 ? 'up' : 'down', brief(result));
    assert.ok(result.jolt < 1.6 && result.slowest > 5 && result.upright > 0.9 && result.off < 1.5, brief(result));
  }
});
