import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { drivingFrame } from '../environment/route.ts';
import { decodeState, encodeState } from '../multiplayer/protocol.ts';
import { FINISH_METRES } from '../multiplayer/raceRoutes.ts';
import { newPose, RemoteTrack } from '../multiplayer/remoteTrack.ts';
import { car, dt, open, tidy } from '../physics/climbDriver.mjs';
import { Bumps, boxOf, keepOnRoad, push, touch } from './bump.ts';
import { levelledCar } from './levelled.ts';
import { loopFrame } from './loopPlace.ts';
import { safeSpeed } from './safeSpeed.ts';

tidy(test);

const SHAPE = { floor: { half: [0.78, 0.12, 2.05] }, middle: 0 };
const box = (x, z, { vx = 0, vz = 0, yaw = 0, y = 0, shape = SHAPE } = {}) =>
  boxOf(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), { x: vx, y: 0, z: vz }, shape);
const other = (at, more = {}) => new Map([[1, { box: at, jumps: 0, ...more }]]);
/** The sum of what a car gets while both drive on. */
function pushed(bumps, { ...own }, others, seconds = 0.2) {
  let x = 0, z = 0;
  for (let i = 0; i < seconds / dt; i++) { const got = bumps.step(own, others, dt); x += got?.x ?? 0; z += got?.z ?? 0; own.x += own.vx * dt; own.z += own.vz * dt; }
  return { x, z };
}
/** Two that were apart a moment ago. */
function met(own) { const bumps = new Bumps(); bumps.step(own, other(box(50, 0)), dt); return bumps; }

test('where two cars touch, and which way is out', () => {
  assert.equal(touch(box(0, 0), box(1.8, 0)), null, 'door to door with a hand between');
  assert.equal(touch(box(0, 0), box(0, 4.4)), null);
  const side = touch(box(0, 0), box(1.5, 0.5)), back = touch(box(0, 0), box(0.3, 4.1));
  assert.ok(side.x < -0.99 && Math.abs(side.depth - 0.16) < 1e-6, JSON.stringify(side));
  assert.ok(back.z < -0.99 && Math.abs(back.depth - 0.1) < 1e-6, JSON.stringify(back));
  assert.ok(touch(box(0, 0), box(0, 2.6, { yaw: Math.PI / 2 })), 'one that stands across');
  assert.equal(touch(box(0, 0), box(0, 3, { yaw: Math.PI / 2 })), null);
  assert.equal(touch(box(0, 0), box(0, 1, { y: 6 })), null, 'on the road above');
  const long = { floor: { half: [0.78, 0.12, 2.05] }, middle: -0.33 };
  assert.ok(touch(box(0, 0, { shape: long }), box(0, -4.4)) && !touch(box(0, 0, { shape: long }), box(0, 4.1)), 'the middle of a car is not the middle of its mass');
});

test('both games push the same hit apart by the same amount', () => {
  for (const [a, b] of [[box(0, 0, { vx: 2 }), box(1.6, 1, { vx: -1 })], [box(0, 0, { vz: 25 }), box(0.2, 4.05, { vz: 20 })], [box(0, 0, { vz: 20, yaw: 0.3 }), box(1.9, 1, { vz: 20, yaw: -0.1 })]]) {
    const one = pushed(met(a), a, other({ ...b })), two = pushed(met(b), b, other({ ...a }));
    assert.ok(Math.hypot(one.x, one.z) > 0.5, JSON.stringify(one));
    assert.ok(Math.hypot(one.x + two.x, one.z + two.z) < 1e-9, JSON.stringify([one, two]));
  }
});

test('a hit is soft: harder ones push more, up to a limit', () => {
  const hit = closing => pushed(met(box(0, 0)), box(0, 0, { vz: closing }), other(box(0, 4.15)), 0.1).z;
  assert.ok(hit(6) < hit(2), `${hit(6)} ${hit(2)}`);
  assert.ok(hit(60) > -7.5, String(hit(60)));
});

test('a fast hit gives all of its push, though the cars are deep in each other by then', () => {
  for (const [closing, least] of [[12, 6.5], [30, 6.5]]) {
    const own = box(0, 0, { vz: closing }), bumps = met(own), given = pushed(bumps, own, other(box(0, 4.25)), 0.5);
    assert.ok(-given.z > least && Math.abs(given.x) < 1e-9, `${closing}: ${JSON.stringify(given)}`);
  }
});

test('one that stands is moved, and one at 11 m/s does not drive through it', async () => {
  const log = await together(1000, { seconds: 2.5, plans: [
    { ahead: 14, speed: 0, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle)), target: 0 }) },
    { ahead: 0, speed: 11, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle)), target: t < 1.5 ? 11 : 4 }) },
  ] });
  const [a, b] = log.sides;
  assert.ok(a.hits > 4 && log.deepest < 1, `${a.hits} ${log.deepest}`);
  assert.ok(a.driver.tracker.distance > b.driver.tracker.distance);
});

test('late news lets cars get deep for a moment, and they still push each other back out', () => {
  const own = box(0, 0, { vz: 3 }), bumps = met(own);
  bumps.step(own, other(box(0.2, 4.1)), dt);
  for (const z of [3.4, 2.7, 2.2]) {
    const got = pushed(bumps, own, other(box(0.2, z)), 0.02);
    assert.ok(got.z < 0 && Math.abs(got.x) < 1e-9, `${z}: ${JSON.stringify(got)}`);
  }
  assert.equal(bumps.solid(1), true);
  pushed(bumps, own, other(box(0.2, -0.5)), 0.02);
  assert.equal(bumps.solid(1), false, 'past its middle there is no way back');
});

test('who comes much too fast is not stopped, but passes through', () => {
  const own = box(0, 0, { vz: 35 }), bumps = met(own), others = other(box(0, 4.25));
  let slower = 0;
  for (let i = 0; i < 0.3 / dt; i++) { const got = bumps.step(own, others, dt); own.vz += got?.z ?? 0; slower -= got?.z ?? 0; own.z += own.vz * dt; }
  assert.ok(slower > 6 && slower < 12 && own.z > 6, `${slower} ${own.z}`);
});

/** Drives into a car that is held in its place, with the throttle down, and tells the time until the own car is past it. */
function through(from, pull) {
  const own = box(0, 0, { vz: from }), bumps = met(own);
  for (let t = 0; t < 6; t += dt) {
    own.vz += pull * dt + (bumps.step(own, other(box(0, 4.3)), dt)?.z ?? 0);
    own.z += own.vz * dt;
    if (own.z > 8.6) return t;
  }
  return Infinity;
}

test('nobody is trapped behind a car that stands: after a moment they pass through', () => {
  for (const pull of [2, 5]) { const t = through(1, pull); assert.ok(t > 1 && t < 5, `${pull}: ${t}`); }
});

test('cars that rub along each other at speed stay solid', () => {
  const own = box(0, 0, { vz: 20 }), bumps = met(own), others = other(box(1.62, 0, { vz: 20 }));
  for (let t = 0; t < 4; t += dt) {
    own.vx += 2 * dt + (bumps.step(own, others, dt)?.x ?? 0);
    own.x += own.vx * dt;
    own.z += own.vz * dt;
  }
  assert.equal(bumps.solid(1), true);
  assert.ok(own.x < 0.6, `${own.x}`);
});

test('cars that already go apart are not thrown', () => {
  const own = box(0, 0, { vx: -4 });
  assert.equal(met(own).step(own, other(box(1.4, 0)), dt), null);
});

test('no push without having been apart: a car that appears, was put back, or could not be hit', () => {
  const own = box(0, 0), inside = other(box(1.2, 0));
  assert.deepEqual(pushed(new Bumps(), own, inside), { x: 0, z: 0 });
  const bumps = met(own);
  assert.notEqual(bumps.step(own, inside, dt), null);
  assert.equal(bumps.solid(1), true);
  assert.equal(bumps.step(own, other(box(1.2, 0), { jumps: 1 }), dt), null, 'put back on the road');
  assert.equal(bumps.solid(1), false);
  bumps.step(own, other(box(9, 0), { jumps: 1 }), dt);
  assert.notEqual(bumps.step(own, other(box(1.2, 0), { jumps: 1 }), dt), null, 'apart once is enough');
  bumps.step(own, new Map(), dt);
  assert.equal(bumps.step(own, other(box(1.2, 0), { jumps: 1 }), dt), null, 'it was gone, as in a spin');
  bumps.step(own, other(box(9, 0)), dt);
  bumps.clear();
  assert.equal(bumps.step(own, inside, dt), null, 'my own car was put somewhere');
});

test('one deep inside another passes through', () => {
  const own = box(0, 0), bumps = met(own);
  assert.equal(bumps.step(own, other(box(0.1, 0)), dt), null);
  assert.equal(bumps.solid(1), false);
});

test('between two pictures the other car drives on', () => {
  const own = box(0, 0, { vz: 30 }), others = other(box(0, 4.3, { vz: 30 })), bumps = met(own);
  let place = 0; // Their bumpers are 10 cm apart, and each step drives 25 cm.
  for (let i = 0; i < 12; i++) { assert.equal(bumps.step(own, others, dt), null); own.z = place += 30 * dt; }
});

/** Two games with a line between them. Each has its own road and its own car, and hears of the other 15 times a second. */
async function together(metres, { seconds, late = 80, surface = 1, plans }) {
  const from = FINISH_METRES + metres, worlds = [await open(from, from + seconds * 45 + 40), await open(from, from + seconds * 45 + 40)];
  const sides = plans.map(({ ahead, across = 0, speed }, i) => {
    const vehicle = levelledCar(['s15', 'x50'][i]), driver = car(worlds[i], from + 20 + ahead, 1, speed ?? safeSpeed(metres, surface), vehicle);
    driver.assist = 'arcade';
    const { x, y, z } = driver.body.translation(), way = drivingFrame(from + 20 + ahead, 1).tangent, long = Math.hypot(way.x, way.z);
    driver.body.setTranslation({ x: x + way.z / long * across, y, z: z - way.x / long * across }, true);
    vehicle.surface = surface;
    return { driver, vehicle, track: new RemoteTrack(), pose: newPose(), bumps: new Bumps(), others: new Map(), upright: 1, off: 0, hits: 0, most: 0, turned: 0 };
  });
  const mail = [], log = { deepest: 0, thrown: 0, sides };
  for (let k = 0; k < seconds / dt; k++) {
    const now = 1000 + k * dt * 1000;
    if (k % 8 === 0) sides.forEach((side, i) => {
      const { body, tracker } = side.driver, p = body.translation(), r = body.rotation(), v = body.linvel(), w = body.angvel();
      mail.push({ to: 1 - i, at: now + late, data: encodeState({ slot: i, status: 'driving', teleport: 0, time: now, position: [p.x, p.y, p.z], rotation: [r.x, r.y, r.z, r.w], velocity: [v.x, v.y, v.z], spin: [w.x, w.y, w.z], steer: 0, contacts: 15, rpm: 0, throttle: 0, rearOmega: 0, routeDistance: tracker.distance }) });
    });
    while (mail[0]?.at <= now) { const { to, data } = mail.shift(); sides[to].track.push(decodeState(data)); }
    sides.forEach((side, i) => {
      const { driver } = side, at = driver.tracker.distance;
      if (k % 2 === 0 && side.track.sample(now, 0, 2 * dt, side.pose, true)) side.others.set(1 - i, { box: boxOf(side.pose.position, side.pose.rotation, side.pose.velocity, SHAPE), jumps: 0 });
      const { aim, target } = plans[i].drive(k * dt, side, { at, road: (reach, across = 0) => { const f = drivingFrame(at + reach, 1); return f.point.clone().add(new Vector3(f.tangent.z, 0, -f.tangent.x).normalize().multiplyScalar(across)); } });
      driver.push = () => {
        const { body } = driver, got = side.bumps.step(boxOf(body.translation(), body.rotation(), body.linvel(), SHAPE), side.others, dt);
        if (!got) return;
        side.hits += Math.hypot(got.x, got.z);
        side.most = Math.max(side.most, Math.hypot(got.x, got.z) / dt);
        push(body, keepOnRoad(got, body.linvel(), loopFrame(body.translation().x, body.translation().z)));
      };
      driver.towards(aim, target);
      side.upright = Math.min(side.upright, driver.up.y);
      side.off = Math.max(side.off, Math.abs(driver.tracker.off));
    });
    const [a, b] = sides.map(({ driver: { body } }) => boxOf(body.translation(), body.rotation(), body.linvel(), SHAPE));
    log.deepest = Math.max(log.deepest, touch(a, b)?.depth ?? 0);
    const gap = Math.hypot(a.x - b.x, a.z - b.z);
    if (sides[0].hits || sides[1].hits) log.thrown = Math.max(log.thrown, ((a.x - b.x) * (a.vx - b.vx) + (a.z - b.z) * (a.vz - b.vz)) / gap);
  }
  return log;
}

const reach = v => 7 + v.speed * 0.45;
for (const late of [20, 80, 200]) test(`side by side, one leans on the other: both move, neither passes through (${late} ms)`, async () => {
  const log = await together(1000, { seconds: 4, late, plans: [
    { ahead: 0, across: 1.6, speed: 18, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle), 1.6), target: 18 }) },
    { ahead: 0.3, across: -1.6, speed: 18, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle), t < 1 ? -1.6 : 3), target: 18 }) },
  ] });
  const [a, b] = log.sides;
  assert.ok(a.hits > 1 && b.hits > 1, `${a.hits} ${b.hits}`);
  assert.ok(log.deepest < 0.6, `${log.deepest.toFixed(2)} m in each other`);
  assert.ok(a.upright > 0.9 && b.upright > 0.9);
});

test('a push to the edge fades, one back to the middle does not', () => {
  const right = { x: 0, z: 1 }, still = { x: 0, z: 0 }, given = (z, across, speed = still) => keepOnRoad({ x: 1, z }, speed, { across, right });
  assert.deepEqual(given(1, 0), { x: 1, z: 1 });
  assert.deepEqual(given(1, 5.5), { x: 1, z: 0 });
  assert.deepEqual(given(-1, 5.5), { x: 1, z: -1 });
  assert.deepEqual(given(-1, -5.5), { x: 1, z: 0 });
  assert.ok(given(1, 4).z > 0 && given(1, 4).z < 1);
  assert.ok(given(1, 2, { x: 0, z: 9 }).z < 0.2, 'it already goes there fast');
});

for (const [what, front, back, ahead] of [['one that is a bit slower', 18, 26, 8], ['one that nearly stands', 2, 30, 26]]) test(`from behind into ${what}: a nudge for the one, a little time for the other`, async () => {
  const log = await together(1000, { seconds: 3, plans: [
    { ahead, speed: front, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle)), target: front }) },
    { ahead: 0, speed: back, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle)), target: back }) },
  ] });
  for (const side of log.sides) assert.ok(side.hits > 1 && side.hits < 25 && side.upright > 0.9 && side.driver.strayedAt === null, `${side.hits} ${side.upright}`);
  const [a, b] = log.sides.map(({ driver }) => driver.vehicle.speed);
  assert.ok(a < front + 8 && b > front * 0.7, `${a} ${b}`);
});

for (const late of [80, 200]) test(`a hit never throws the cars apart faster than they came together (${late} ms)`, async () => {
  for (const closing of [3, 6, 10]) {
    const log = await together(1000, { seconds: 2, late, plans: [
      { ahead: 6.5, speed: 16, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle)), target: 16 }) },
      { ahead: 0, speed: 16 + closing, drive: (t, { vehicle }, { road }) => ({ aim: road(reach(vehicle)), target: 16 + closing }) },
    ] });
    assert.ok(log.sides[0].hits > 1 && log.thrown < closing + 0.5 && log.deepest < 1.5, `${closing}: thrown ${log.thrown.toFixed(1)}, deep ${log.deepest.toFixed(2)}, hits ${log.sides[0].hits.toFixed(1)}`);
  }
});
