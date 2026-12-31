import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { CLIMB_LENGTH, climbFrame, climbLegs, TURNAROUND } from '../environment/climb.ts';
import { YARD_LINES } from '../environment/resortLines.ts';
import { BARRIERS, halfAt, HILL_ROADS, outsideOf, outsideResort, resortFrame, resortPlaces, ROAD_NAMES, roadLength, TUNNEL, tunnelClear, TUNNELS, WORKSHOP_ROADS } from '../environment/resortRoads.ts';
import { BARRIER, BARRIERS_ON_ROOF, CIRCUIT_HALF, CIRCUIT_LENGTH, CIRCUIT_START, circuitAt, LANE_HALF, outsideCircuitSolids, RUN_UP, TYRE_STACKS, TYRES } from '../environment/circuitLayout.ts';
import { eastRampLevel, FLOOR_NUMBERS, floorLevel, PARKED, PARKED_HALF, wayOn } from '../environment/parkingFloors.ts';
import { parkingFloor } from '../environment/parkingModels.ts';
import { outsideStripSolids, roofSurface } from '../environment/roofStrip.ts';
import { stripFloor, stripWalls } from '../environment/roofStripModels.ts';
import { outsideRoof, PARKING_RAMP, ROOF_ENTRANCES, roofLevel } from '../environment/roofDeck.ts';
import { drivingFrame, routeFrame, START_POINTS } from '../environment/route.ts';
import { bandAt, drivingOffset, MEDIAN, medianAt, plazaExtra, SPLIT, TOLL } from '../environment/toll.ts';
import { yardAt } from '../environment/hotelDrive.ts';
import { BAYS, outsideSolids } from '../environment/papanSuhu.ts';
import { outsideSideRoads } from '../environment/sideRoads.ts';
import { nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadSurfaceHeightAt } from '../environment/track.ts';
import { finishOf, RACE_ROUTES } from '../multiplayer/raceRoutes.ts';
import { RaceRun } from '../race/raceRun.ts';
import { soonest } from '../../../realtime/scoreRules.ts';
import { gridPlace } from './placeCar.ts';
import { ParkingBrake } from './parkingBrake.ts';
import { S15 } from './s15Physics.ts';
import { CARS } from '../garage/cars.ts';
import { DEFAULT_BUILD } from '../garage/catalog.ts';

import { around, brief, car, course, dt, follow, open, R, tidy, worlds } from './climbDriver.mjs';

const climb = await open(0, CLIMB_LENGTH + 400), loop = await open(CLIMB_LENGTH + 8100, CLIMB_LENGTH + 9000);
// The Papan Suhu: its start point on the main road, the hill and the whole car park.
const suhu = await around([-60, 0, 60].map(more => drivingFrame(START_POINTS.papanSuhu.distance + more, 1).point).concat([...HILL_ROADS, ...WORKSHOP_ROADS].flatMap(name => [0, 0.5, 1].map(share => resortFrame(name, roadLength(name) * share))), YARD_LINES.grand.map(([x, z]) => ({ x, z }))), 60), worldAt = distance => distance === START_POINTS.papanSuhu.distance ? suhu : climb;
// The small roads round the resort. Every world is loaded before the first test: a wait between tests would end the run early and free them all.
const resort = await around([...ROAD_NAMES, 'ring'].flatMap(name => Array.from({ length: Math.ceil(roadLength(name) / 40) }, (_, i) => resortFrame(name, i * 40))), 60);
worlds.push(resort, suhu);
tidy(test);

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

test('a car that was stopped stays there when the pedals are let go, on the steepest slope', () => {
  let steepest = 0, at = 0;
  for (let d = 100; d < CLIMB_LENGTH - 200; d += 10) {
    const grade = Math.abs(climbFrame(d + 30).point.y - climbFrame(d).point.y) / 30;
    if (grade > steepest) { steepest = grade; at = d; }
  }
  for (const id of ['s15', 'myvi']) for (const along of [1, -1]) {
    const driver = car(climb, at, along, 6, CARS[id].create({ ...DEFAULT_BUILD, car: id }));
    driver.parking = new ParkingBrake();
    driver.parking.set(false);
    for (let i = 0; i < 60 || (driver.vehicle.speed > 0.7 && i < 6 / dt); i++) driver.step({ brake: 0.8 });
    const stopped = driver.position;
    for (let i = 0; i < 20 / dt; i++) driver.step({ steer: i % 400 < 200 ? 1 : -1 });
    const moved = driver.position.distanceTo(stopped);
    assert.ok(moved < 0.5, `${id} rolled ${moved} m`);
    for (let i = 0; i < 3 / dt; i++) driver.step({ throttle: 1 });
    assert.ok(driver.vehicle.forwardSpeed > 3, `${id} drives off again`);
    driver.remove();
  }
});

test('the parking brake changes nothing once the driver does something', () => {
  const drive = i => ({ throttle: i < 500 ? Math.min(1, (i + 1) / 40) : 0, steer: i > 200 && i < 420 ? 0.4 : 0, brake: i > 560 ? 0.7 : 0 });
  for (const first of [{ throttle: 0.005 }, { brake: 0.01 }]) for (const { distance } of Object.values(START_POINTS)) {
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

/** How far the wheel that is highest over the road hangs in the air, in metres. A stiff car lifts one by a few centimetres where a steep bend twists the road. */
function hanging({ vehicle: { wheels, mounts, spec }, position, up, body }) {
  const turn = new Quaternion().copy(body.rotation());
  return Math.max(0, ...wheels.map((wheel, i) => { if (wheel.contact) return 0; const foot = new Vector3(...mounts[i]).applyQuaternion(turn).add(position).addScaledVector(up, -wheel.length - spec.radius); return foot.y - roadSurfaceHeightAt(foot.x, foot.z); }));
}

/** Drives along points at up to `limit` m/s and records the worst that happened. Nothing on the road may stop, tip or turn the car. */
function along(world, points, limit, seconds = 60) {
  const start = points[0], ahead = points[1].clone().sub(start).setY(0).normalize(), driver = car(world, 0, 1, 0), result = { time: 0, jolt: 0, off: 0, slowest: Infinity, upright: 1, airborne: 0, lifted: 0, hung: 0, hang: 0, fastest: 0 };
  driver.body.setTranslation(start.clone().setY(start.y + S15.cgHeight + 0.25), true);
  driver.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(ahead.x, ahead.z)), true);
  driver.body.setLinvel(ahead.clone().multiplyScalar(6), true);
  driver.vehicle.wheels.forEach(wheel => { wheel.omega = 6 / S15.radius; });
  let at = 0, air = 0, lift = 0, hung = 0;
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
      const hang = hanging(driver);
      lift = driver.vehicle.grounded < 4 ? lift + dt : 0;
      hung = hang > 0.05 ? hung + dt : 0;
      result.hung = Math.max(result.hung, hung);
      if (hang > result.hang) { result.hang = hang; result.hangAt = points[at].toArray().map(Math.round).join(); }
      if (lift > result.lifted) { result.lifted = lift; result.liftedAt = points[at].toArray().map(Math.round).join(); }
      result.fastest = Math.max(result.fastest, driver.vehicle.speed);
    }
    assert.equal(driver.strayedAt, null, `brought back while on the road, at ${points[at].toArray().map(Math.round)}`);
    result.off = Math.max(result.off, flat(at));
    result.upright = Math.min(result.upright, driver.up.y);
  }
  driver.remove();
  assert.fail(`stuck at ${points[at].toArray().map(Math.round)}: ${JSON.stringify(result)}`);
}

const isPaved = (x, z) => outsideSideRoads(x, z) < 0 || nearestLoopPoint(x, z).away < ROAD_WIDTH / 2, WANTED = 1.7;
/** Metres from a car's middle to the nearest edge of the asphalt, hedge, wall or barrier at the Papan Suhu, as far as that matters. */
function roomAt(x, z) {
  let room = Math.min(WANTED, outsideSolids(x, z));
  // Where two roads run into each other the edge of neither counts.
  if (-outsideSideRoads(x, z) < room) for (let k = 0; k < 16; k++) for (let r = 0; r < room; r += 0.1) if (!isPaved(x + Math.cos(k * Math.PI / 8) * r, z + Math.sin(k * Math.PI / 8) * r)) { room = r; break; }
  return room;
}
const metres = line => line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
/** Places a metre apart on a line, `from` and `to` in metres along it, `aside` metres to its left. */
function onLine(line, from = 0, to = metres(line), aside = 0) {
  const count = Math.max(1, Math.round(Math.abs(to - from)));
  return Array.from({ length: count + 1 }, (_, k) => {
    let left = from + (to - from) * k / count, i = 0, long;
    while (left > (long = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1])) && i < line.length - 2) { left -= long; i++; }
    const [[ax, az], [bx, bz]] = [line[i], line[i + 1]], dx = (bx - ax) / long, dz = (bz - az) / long;
    return new Vector3(ax + dx * left + dz * aside, 0, az + dz * left - dx * aside);
  });
}
/** The same on a small road: in the middle of its asphalt, or `aside` metres from its line. */
function onRoad(name, from, to, aside) {
  const count = Math.max(1, Math.round(Math.abs(to - from)));
  return Array.from({ length: count + 1 }, (_, k) => { const s = from + (to - from) * k / count, f = resortFrame(name, s), a = aside ?? (halfAt(name, s, 1) - halfAt(name, s, -1)) / 2; return new Vector3(f.x + f.rx * a, 0, f.z + f.rz * a); });
}
/** A driver's way along lines one after the other: curves between them, and everywhere with room beside the kerbs. */
function driven(lines) {
  const [first, ...rest] = lines.map(line => line.map(p => p.clone().setY(0)));
  let points = first;
  for (const next of rest) {
    const a = points.at(-1), b = next[0], gap = a.distanceTo(b), n = Math.max(2, Math.round(gap)), out = a.clone().sub(points.at(-3) ?? points[0]).normalize(), into = (next[2] ?? next.at(-1)).clone().sub(b).normalize();
    const c = a.clone().addScaledVector(out, gap * 0.45), d = b.clone().addScaledVector(into, -gap * 0.45);
    points.push(...Array.from({ length: n - 1 }, (_, i) => { const u = (i + 1) / n, v = 1 - u; return a.clone().multiplyScalar(v ** 3).addScaledVector(c, 3 * v * v * u).addScaledVector(d, 3 * v * u * u).addScaledVector(b, u ** 3); }), ...next);
  }
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (const p of points.slice(1, -1)) if (roomAt(p.x, p.z) < WANTED) {
      const [x, z] = [roomAt(p.x + 0.2, p.z) - roomAt(p.x - 0.2, p.z), roomAt(p.x, p.z + 0.2) - roomAt(p.x, p.z - 0.2)], long = Math.hypot(x, z);
      if (long) { p.x += x / long * 0.12; p.z += z / long * 0.12; moved = true; }
    }
    if (!moved) break;
    points = points.map((p, i) => i && i < points.length - 1 ? p.clone().multiplyScalar(2).add(points[i - 1]).add(points[i + 1]).multiplyScalar(0.25) : p);
  }
  return points.map(p => p.setY(roadSurfaceHeightAt(p.x, p.z)));
}
/** Drives a way at the Papan Suhu and checks that nothing on it holds, lifts or strikes the car. A wheel may hang more than 5 cm over the road for at most 0.3 seconds: over less the stiff S15 lifts one in every steep bend, on the other roads up here too. */
function drives(name, lines, limit = 12) {
  const points = driven(lines), room = Math.min(...points.map(p => roomAt(p.x, p.z))), tight = points.find(p => roomAt(p.x, p.z) === room);
  const result = along(suhu, points, limit, 200);
  console.log(name, `${points.length} m, ${room.toFixed(2)} m of room at ${tight.x.toFixed(0)}, ${tight.z.toFixed(0)}`, brief(result));
  assert.ok(room > 1.1, `${name}: a car on this line is ${room} m from the edge at ${tight.toArray().map(Math.round)}`);
  assert.ok(result.jolt < 1.6 && result.off < 3 && result.slowest > 2 && result.upright > 0.9 && result.airborne < 0.1 && result.hung < 0.3 && result.hang < 0.12, `${name}: ${JSON.stringify(result)}`);
  return result;
}
const back = lines => lines.toReversed().map(line => line.toReversed());
const MAIN = START_POINTS.papanSuhu.distance, L = Object.fromEntries(Object.keys(HILL_ROADS).map(i => [HILL_ROADS[i], roadLength(HILL_ROADS[i])]));
const mainRoad = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => drivingFrame(MAIN + from + Math.sign(to - from) * i, Math.sign(to - from)).point.clone().setY(0));
const uvLine = (...places) => places.map(([u, v]) => { const { x, z } = yardAt(u, v); return [x, z]; });

test('the way to the Papan Suhu drives up and down, with the arrows and against them, without a snag', () => {
  const { screen, garden, hotelFromGarden, hotel, grand, hotelFromGrand } = YARD_LINES;
  const up = [onRoad('rampIn', 26, L.rampIn - 6), onRoad('hill', 8, L.hill - 8, 2.2), onRoad('up', 6, L.up)], down = [onRoad('down', 0, L.down - 8), onRoad('hill', L.hill - 38, 10, -2.2), onRoad('rampOut', 8, L.rampOut - 10)];
  // With the arrows past the screen, down before the garden and along the hotel; then the outer way, past Genting Grand.
  const inner = [onLine(screen, 6, metres(screen) - 22), onLine(garden, 6, metres(garden) - 4), onLine(hotelFromGarden, 4), onLine(hotel, 4, metres(hotel) - 6)];
  const outer = [onLine(screen, 6, metres(screen) - 8), onLine(grand, metres(grand) - 10, 30), onLine(hotelFromGrand, 5), onLine(hotelFromGarden, 4), onLine(hotel, 4, metres(hotel) - 6)];
  for (const [name, yard] of Object.entries({ inner, outer })) {
    const way = [mainRoad(-20, 6), ...up, ...yard, ...down, mainRoad(48, 15)];
    drives(`${name} way`, way);
    drives(`${name} way, against the arrows`, back(way));
  }
});
test('from the main road into the way up at 30 and at 60 km/h', () => {
  for (const speed of [30 / 3.6, 60 / 3.6]) {
    const result = drives(`turning in at ${Math.round(speed * 3.6)} km/h`, [mainRoad(-60, 6), onRoad('rampIn', 26, L.rampIn - 6), onRoad('hill', 8, 50, 2.2)], speed);
    assert.ok(result.fastest > speed * 0.95, `${result.fastest} m/s`);
  }
});

test('the car park drives through each of its openings and round every aisle, both ways', () => {
  const { garden, gardenLink, grand, hotelFromGarden, hotelFromGrand, hotel, west, screen } = YARD_LINES;
  const north = uvLine([144, 13.2], [6, 9.7]), middle = uvLine([5, 28.9], [92, 29.4], [144, 30.7]), end = uvLine([-2.4, 26.6], [-5, 18.7], [-1.2, 11]), third = uvLine([144, 48.3], [123, 49]), slant = uvLine([118.6, 49], [125.9, 62.9], [131.3, 66.4], [144, 66.4]);
  // Metres along the road beside the garden at which each opening lies.
  const all = onLine(garden), at = Object.fromEntries([[13.3, 1], [30.9, 2], [48.5, 3], [66.4, 4]].map(([v, n]) => { const { x, z } = yardAt(156, v); return [n, all.reduce((best, p, i) => Math.hypot(p.x - x, p.z - z) < Math.hypot(all[best].x - x, all[best].z - z) ? i : best, 0)]; }));
  const ways = {
    'in at the first opening, out at the second': [onLine(garden, 6, at[1] - 7), onLine(north, 2), onLine(end.toReversed(), 2), onLine(middle), onLine(garden, at[2] + 7, metres(garden) - 4), onLine(hotelFromGarden, 4)],
    'in at the third opening, out at the fourth': [onLine(garden, 4, at[3] - 7), onLine(third), onLine(slant, 5), onLine(garden, at[4] - 7, 4)],
    'round the garden and over the link': [onLine(garden, 6, metres(garden) - 4), onLine(hotelFromGrand, metres(hotelFromGrand) - 4, 2), onLine(grand, 34, 80), onLine(gardenLink, 3), onLine(garden, at[3], at[2])],
    'round the west end': [onLine(hotel, 60, metres(hotel) - 6), onLine(west, 5, metres(west) - 6), onLine(screen, 12, 60)],
  };
  for (const [name, lines] of Object.entries(ways)) {
    drives(name, lines, 10);
    drives(`${name}, the other way`, back(lines), 10);
  }
});

test('the lane in front of the hotel drives round the paved island both ways', () => {
  const { front, frontLink, hotelFromGrand, hotel, grand } = YARD_LINES, long = metres(front);
  const ways = {
    'past the hotel to Genting Grand': [onLine(hotel, 40, 6), onLine(front, 5, long - 9), onLine(grand, 14, 60)],
    'all round the island': [onLine(front, 21, long - 12), onLine(hotelFromGrand, 9), onLine(frontLink, metres(frontLink) - 3, 7), onLine(front, 23, long - 13)],
  };
  for (const [name, lines] of Object.entries(ways)) {
    drives(name, lines, 7);
    drives(`${name}, the other way`, back(lines), 7);
  }
});

test('the service lane drives from the hotel to both hill roads and back', () => {
  const service = roadLength('service'), crossing = resortPlaces(760.9, -1618.2).find(p => p.name === 'down').s;
  const ways = {
    'service lane to the way up': [onRoad('service', 5, service - 9, 2), onRoad('up', resortPlaces(766.9, -1628.1).find(p => p.name === 'up').s + 9, 90)],
    'service lane to the way down': [onRoad('service', 5, 38, 2), onRoad('down', crossing + 12, L.down - 12)],
    'service lane to the straight above': [onRoad('service', 5, 38, 2), onRoad('down', crossing - 14, 50)],
  };
  for (const [name, lines] of Object.entries(ways)) {
    drives(name, lines, 8);
    drives(`${name}, the other way`, back(lines), 8);
  }
});

test('the hotel passage can be driven through and back', () => {
  const line = [onRoad('passage', 2, roadLength('passage') - 4, 0)];
  drives('hotel passage', line, 8);
  drives('hotel passage back', back(line), 8);
});

test('the roads beyond the hotel passage are drivable in both directions', () => {
  for (const name of WORKSHOP_ROADS.filter(name => name.startsWith('resort'))) {
    const endRoom = name === 'resortDriveway' || name === 'resortHotelSlip' ? 4 : 0.5;
    const points = onRoad(name, 0.5, roadLength(name) - endRoom, 0).map(p => p.setY(roadSurfaceHeightAt(p.x, p.z)));
    for (const line of [points, points.toReversed()]) {
      const result = along(suhu, line, 5);
      assert.ok(result.off < 2 && result.upright > 0.9 && result.airborne < 0.1, `${name}: ${JSON.stringify(result)}`);
    }
  }
});

test('both ways from the road can be driven onto the roof deck and back', () => {
  for (const name of ROOF_ENTRANCES) {
    const length = roadLength(name), { x, z, tx, tz, rx, rz } = resortFrame(name, length);
    const aside = name === 'roofWest' ? 1.6 : 3;
    const points = onRoad(name, 8, length, aside).map(p => p.setY(roadSurfaceHeightAt(p.x, p.z)));
    for (let i = 1; i <= 8; i++) {
      const px = x + tx * i + rx * aside, pz = z + tz * i + rz * aside;
      assert.ok(outsideRoof(px, pz) < 0.25, `${name}: pavement at the end`);
      points.push(new Vector3(px, roofLevel(px, pz), pz));
    }
    for (const line of [points, points.toReversed()]) {
      const result = along(suhu, line, 6);
      assert.ok(result.jolt < 1.6 && result.off < 2 && result.upright > 0.9 && result.airborne < 0.1, `${name}: ${JSON.stringify(result)}`);
    }
  }
});

/** Throws a car from a place at a speed in m/s and calls `check` with where it is, every step for `seconds`. */
function thrown(from, dir, speed, seconds, check) {
  const driver = car(suhu, MAIN);
  driver.body.setTranslation(from.clone().setY(roadSurfaceHeightAt(from.x, from.z) + S15.cgHeight + 0.25), true);
  driver.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(dir.x, dir.z)), true);
  driver.body.setLinvel(dir.clone().multiplyScalar(speed), true);
  for (let i = 0; i < seconds / dt; i++) { driver.step({}); check(driver.position, i * dt); }
  driver.remove();
}

test('the barriers hold a car at up to 100 km/h, over their whole width', () => {
  for (const [name, at] of Object.entries(BARRIERS)) for (const aside of [-2.4, 0, 2.4]) for (const speed of [4, 14, 28]) {
    const f = resortFrame(name, at - (name === 'passage' ? 6 : 9)), g = resortFrame(name, at), dir = new Vector3(g.tx, 0, g.tz), share = aside * (name === 'roofEast' ? 1.4 : 0.8);
    thrown(new Vector3(f.x + f.rx * share, 0, f.z + f.rz * share), dir, speed, 3, ({ x, y, z }, t) => {
      const past = (x - g.x) * g.tx + (z - g.z) * g.tz;
      assert.ok(past < 0.3 && y > roadSurfaceHeightAt(g.x, g.z) - 1.5, `${name}, ${share} m aside at ${speed} m/s: ${past.toFixed(1)} m past the barrier after ${t.toFixed(2)} s`);
    });
  }
});

test('a car that slides over the kerb stays on its lane of the hill and does not drop onto the other', () => {
  /** Where a car thrown at the kerb from there leaves its lane, or nothing. */
  const strays = (name, side, s, to, [speed, along, aside]) => {
    let gone = false, out;
    const f = resortFrame(name, s), dir = new Vector3(f.tx * along + f.rx * side * aside, 0, f.tz * along + f.rz * side * aside);
    thrown(new Vector3(f.x, 0, f.z), dir, speed, 2.5, ({ x, y, z }, t) => {
      const other = name === 'up' ? 'down' : 'up', places = resortPlaces(x, z), [own, beside] = [name, other].map(road => places.find(p => p.name === road)), level = roadSurfaceHeightAt(x, z);
      // Past the end of the bed the roads meet.
      gone ||= own.s > to + 3;
      if (!gone && !(outsideOf(own) < 1.3 && outsideOf(own) < outsideOf(beside) + 0.5 && y > level - 1)) out ??= `${name} ${s} m at ${speed} m/s, ${aside}: out at ${x.toFixed(0)}, ${z.toFixed(0)} after ${t.toFixed(2)} s`;
    });
    return out;
  };
  // The hands on which the two lanes lie side by side, in metres along each.
  for (const [name, side, from, to] of [['up', -1, 72, 140], ['down', -1, 18, 88], ['up', -1, 8, 56], ['down', -1, 112, 160]]) for (let s = from; s <= to; s += 8) for (const way of [[8, 0.87, 0.5], [16, 0.87, 0.5], [16, 0.64, 0.77], [25, 0.87, 0.5]]) {
    const out = strays(name, side, s, to, way);
    // A tumbling car that digs its nose into the road may vault over anything. Where the kerb has a gap, cars from right beside there get out too.
    if (out) for (const near of [-0.1, 0.1]) assert.equal(strays(name, side, s + near, to, way), undefined, `and ${out}`);
  }
});

test('a car in the car park at the Papan Suhu stays where it was put', () => {
  for (const { x, z } of BAYS.filter((_, i) => i % 23 === 0)) {
    const driver = car(suhu, MAIN);
    driver.parking = new ParkingBrake();
    driver.body.setTranslation(new Vector3(x, roadSurfaceHeightAt(x, z) + S15.cgHeight + 0.25, z), true);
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
    const s = from + (to - from) * share, f = resortFrame(name, s), driver = car(resort, 0);
    // In the shorter workshop tunnels, hit across the road so the car reaches the wall before a portal.
    const angle = side * (WORKSHOP_ROADS.includes(name) ? 1.42 : 0.6);
    const dir = new Vector3(f.tx * Math.cos(angle) + f.rx * Math.sin(angle), 0, f.tz * Math.cos(angle) + f.rz * Math.sin(angle));
    driver.body.setTranslation(new Vector3(f.x, roadSurfaceHeightAt(f.x, f.z) + S15.cgHeight + 0.25, f.z), true);
    driver.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(dir.x, dir.z)), true);
    driver.body.setLinvel(dir.multiplyScalar(speed), true);
    try {
      for (let i = 0; i < 1.5 / dt; i++) {
        driver.step({});
        const { x, y, z } = driver.position, level = roadSurfaceHeightAt(x, z);
        const place = resortPlaces(x, z).find(p => p.name === name);
        if (place?.s >= to && outsideOf(place) < TUNNEL.wall) break;
        assert.ok(outsideResort(x, z) < TUNNEL.wall && y > level - 0.5 && y < level + tunnelClear(name), `${name} ${s} m at ${speed} m/s: out after ${(i * dt).toFixed(2)} s`);
      }
    } finally {
      driver.remove();
    }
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
      // A lane of the toll plaza leaves the car 0.7 m at each side: there it drives in the middle.
      const beside = Math.min(1, Math.max(0, (Math.abs(d - TOLL.distance) - 15) / 60)), offset = name === 'loop' ? side : drivingOffset(d, way) + side / 4 * beside;
      const { point, right } = routeFrame(d), p = point.clone().addScaledVector(right, offset);
      // Inside a kink tighter than the line's offset, the line cuts the corner instead of folding back.
      const near = name === 'loop' ? nearestLoopPoint(p.x, p.z).away : climbLegs(p.x, p.z, 64)[0].away;
      if (near > Math.abs(offset) - 0.05 && !(points.length && p.distanceTo(points.at(-1)) < 0.4)) points.push(p);
    }
    assert.ok(points.length > (end - start) * 0.9, `${name} ${side} ${way}: drives only ${points.length} of ${(end - start).toFixed(0)} m`);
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

/** Barriers, tyres, the raised strip and the floors below, as RoofCircuit, RaisedStrip and CarParkLevels put them into the world. They stand until the last test. */
const roofSolids = [];
function buildRoof() {
  if (roofSolids.length) return;
  for (const [items, shape, high] of [[BARRIERS_ON_ROOF, () => R.ColliderDesc.cuboid(BARRIER.long / 2 + 0.03, BARRIER.high / 2 + 0.05, BARRIER.wide / 2), BARRIER.high], [TYRE_STACKS, () => R.ColliderDesc.cylinder(TYRES.high / 2, TYRES.radius), TYRES.high]]) for (const { x, z, tx, tz } of items) {
    roofSolids.push(suhu.createCollider(shape().setTranslation(x, roofLevel(x, z) + high / 2, z).setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-tz, tx)))));
  }
  for (const { x, z, floor, ox, oz } of PARKED) roofSolids.push(suhu.createCollider(R.ColliderDesc.cuboid(PARKED_HALF.x, PARKED_HALF.y, PARKED_HALF.z).setTranslation(x, floorLevel(floor, x, z) + PARKED_HALF.y + 0.08, z).setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(ox, oz)))));
  for (const [made, friction] of [[stripFloor(), 0.85], [stripWalls(), 0.25], ...FLOOR_NUMBERS.flatMap(floor => { const { drive, solid } = parkingFloor(floor); return [[drive, 0.85], [solid, 0.25]]; })]) {
    const { array, count } = made.attributes.position;
    roofSolids.push(suhu.createCollider(R.ColliderDesc.trimesh(array, Uint32Array.from({ length: count }, (_, i) => i)).setFriction(friction)));
  }
  suhu.step();
}
function putOnRoof(x, z, tx, tz) {
  const driver = car(suhu, MAIN);
  driver.body.setTranslation({ x, y: roofSurface(x, z) + S15.cgHeight + 0.25, z }, true);
  driver.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(tx, tz)), true);
  driver.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  return driver;
}

test('two lines side by side can be driven round the roof circuit, clear of all barriers', () => {
  buildRoof();
  for (const side of [-2.8, 2.8]) {
    const lineAt = s => { const p = circuitAt(s), o = side * (p.half - LANE_HALF) / (CIRCUIT_HALF - LANE_HALF); return new Vector3(p.x + p.rx * o, roofLevel(p.x, p.z), p.z + p.rz * o); };
    const from = circuitAt(CIRCUIT_START), start = lineAt(CIRCUIT_START), driver = putOnRoof(start.x, start.z, from.tx, from.tz);
    let s = CIRCUIT_START, room = Infinity, time = 0, upright = 1;
    while (s < CIRCUIT_START + CIRCUIT_LENGTH && time < 90) {
      const at = driver.position, gap = d => { const p = lineAt(d); return Math.hypot(p.x - at.x, p.z - at.z); };
      while (gap(s + 0.3) < gap(s)) s += 0.3;
      driver.towards(lineAt(s + 4.5), 6);
      room = Math.min(room, outsideCircuitSolids(at.x, at.z), outsideStripSolids(at.x, at.z)); upright = Math.min(upright, driver.up.y); time += dt;
    }
    console.log(`a lap of the roof ${side} m beside the middle: ${time.toFixed(1)} s, ${room.toFixed(2)} m from the nearest barrier`);
    assert.ok(s >= CIRCUIT_START + CIRCUIT_LENGTH && room > 1.4 && upright > 0.95 && driver.strayedAt === null, JSON.stringify({ s, room, upright, x: driver.position.x, z: driver.position.z }));
    driver.remove();
  }
});

test('the run-up of the roof circuit gives enough speed to throw a car into the first bend', () => {
  buildRoof();
  const p = circuitAt(CIRCUIT_START), driver = putOnRoof(p.x, p.z, p.tx, p.tz);
  let time = 0, s = CIRCUIT_START;
  while (s < CIRCUIT_START + RUN_UP && time < 20) { const at = driver.position; s = CIRCUIT_START + (at.x - p.x) * p.tx + (at.z - p.z) * p.tz; const aim = circuitAt(CIRCUIT_START).s + (s - CIRCUIT_START) + 14; driver.towards(new Vector3(p.x + p.tx * (aim - CIRCUIT_START), at.y, p.z + p.tz * (aim - CIRCUIT_START)), 60); time += dt; }
  console.log(`run-up: ${(driver.vehicle.speed * 3.6).toFixed(0)} km/h after ${time.toFixed(1)} s`);
  assert.ok(driver.vehicle.speed * 3.6 > 65, `${driver.vehicle.speed * 3.6} km/h`);
  driver.remove();
});

test('the ramp of the raised strip can be driven up and down', () => {
  buildRoof();
  const up = (x, z) => new Vector3(x, roofSurface(x, z), z), line = (...points) => points.slice(1).flatMap(([x, z], i) => { const [a, b] = points[i], n = Math.ceil(Math.hypot(x - a, z - b)); return Array.from({ length: n }, (_, k) => up(a + (x - a) * k / n, b + (z - b) * k / n)); });
  const west = line([875.7, -1612], [876.5, -1628], [876.5, -1646]);
  for (const [name, points] of Object.entries({ west })) for (const way of [points, points.toReversed()]) {
    const result = along(suhu, way, 6);
    console.log(`${name} ramp: ${brief(result)}`);
    assert.ok(result.off < 1.5 && result.upright > 0.95 && result.airborne < 0.1, `${name}: ${JSON.stringify(result)}`);
  }
});

test('the car park can be driven from the entrance below over every floor to the roof, and back', () => {
  buildRoof();
  const line = points => points.slice(1).flatMap(([x, z], i) => { const [a, b] = points[i], n = Math.ceil(Math.hypot(x - a, z - b)); return Array.from({ length: n }, (_, k) => [a + (x - a) * k / n, b + (z - b) * k / n]); });
  const { foot, top, z: mid } = PARKING_RAMP, ramp = floor => line([[foot, mid], [top, mid]]).map(([x, z]) => new Vector3(x, eastRampLevel(floor, x, z), z));
  const points = onRoad('roofLower', 20, roadLength('roofLower') - 3).map(p => p.setY(roadSurfaceHeightAt(p.x, p.z)));
  for (const floor of [...FLOOR_NUMBERS].reverse()) points.push(...line(wayOn(floor)).map(([x, z]) => new Vector3(x, floorLevel(floor, x, z), z)), ...ramp(floor));
  points.push(...line([[top, mid], [975, mid]]).map(([x, z]) => new Vector3(x, roofLevel(x, z), z)));
  for (const way of [points, points.toReversed()]) {
    const result = along(suhu, way, 7, 400);
    console.log(`car park ${way === points ? 'up' : 'down'}: ${brief(result)}`);
    assert.ok(result.jolt < 1.6 && result.off < 1.5 && result.upright > 0.95 && result.airborne < 0.1, JSON.stringify(result));
  }
});
