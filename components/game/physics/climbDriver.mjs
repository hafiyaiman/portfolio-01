import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Quaternion, Vector3 } from 'three';
import { readAccessor, readGlb } from '../../../scripts/lib/glb.mjs';
import { drivingFrame, routeFrame } from '../environment/route.ts';
import { cellDistance } from '../world/cells.ts';
import { resolveDrive } from './driveDirection.ts';
import { RouteTracker } from './routeTracker.ts';
import { CrashWatch } from './crashWatch.ts';
import { S15, S15Vehicle } from './s15Physics.ts';
import { StrayWatch } from './strayWatch.ts';

/** For tests: a driver on the real road. */
// The real vehicle on the shipped collision cells, driven where a car belongs: on its own side of the wall.
export const R = createRequire(import.meta.resolve('@react-three/rapier'))('@dimforge/rapier3d-compat');
await R.init();
export const dt = 1 / 120, root = process.env.WORLD_CELLS ?? 'public/maps/genting/world/';
const cars = [];
const { cells } = JSON.parse(fs.readFileSync(`${root}manifest.json`, 'utf8'));

/** Collision of every cell the car can touch between two route distances. */
export const course = (from, to, margin = 60) => around(Array.from({ length: Math.ceil((to - from) / 40) + 1 }, (_, i) => routeFrame(Math.min(to, from + i * 40)).point), margin);
/** Collision of every cell within `margin` metres of a line of places. */
export async function around(line, margin) {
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
export function car(world, distance, along = 1, speed = 0, vehicle = new S15Vehicle()) {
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
    body, vehicle, tracker, assist: 'sport',
    /** Set to hold the car as after a spawn. */
    parking: null,
    /** How many metres ahead the driver looks for bends. */
    sight: 50,
    /** Called in every step after the car, for what else pushes it. */
    push: null,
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
        braking: state.parking ? state.parking.step(throttle > 0 || brake > 0, own, vehicle.speed) : own,
        handbrake: false, gear, shifting: cooldown > 0.25, assistLevel: state.assist }, dt);
      state.push?.({ brake });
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

/** Speed the bend ahead allows on a road with this share of its dry grip, in m/s. */
export function paceAt(distance, along, limit, grip = 1, sight = 50) {
  let pace = limit;
  for (let ahead = 0; ahead <= sight; ahead += 10) {
    const [p, q] = [0, 12].map(d => drivingFrame(Math.max(0, distance + along * (ahead + d)), along)), a = p.tangent, b = q.tangent;
    const turn = Math.acos(Math.min(1, (a.x * b.x + a.z * b.z) / (Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z)))) / Math.max(1, p.point.distanceTo(q.point));
    pace = Math.min(pace, Math.sqrt(grip * ((3.2 / Math.max(turn, 1e-4)) + 2 * 3 * ahead)));
  }
  return pace;
}

/** Follows the route and records how rough it was. Heaves and pitch changes are measured over 0.1 s. */
export function follow(driver, along, limit, until, seconds) {
  const result = { time: 0, heave: 0, pitch: 0, heaveAt: 0, pitchAt: 0, airborne: 0, off: 0, slowest: Infinity, upright: 1 };
  const window = [], crash = new CrashWatch();
  let air = 0, pace = limit;
  for (let i = 0; i < seconds / dt; i++) {
    const { distance } = driver.tracker;
    if (until(distance, driver)) { result.time = i * dt; return result; }
    if (i % 12 === 0) pace = paceAt(distance, along, limit, driver.vehicle.surface, driver.sight);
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

export const brief = result => JSON.stringify(result, (_, value) => typeof value === 'number' ? Number(value.toFixed(3)) : value);
export const worlds = [];
export const open = async (from, to) => { const world = await course(from, to); worlds.push(world); return world; };
/** Every car and world goes when it is no longer needed. Call it once in each test file. */
export function tidy(test) {
  test.afterEach(() => cars.splice(0).forEach(driver => driver.remove()));
  test.after(() => worlds.forEach(world => world.free()));
}
