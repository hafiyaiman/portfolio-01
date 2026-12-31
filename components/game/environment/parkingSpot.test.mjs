import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { DRIVE_FROM, outsideYard } from './hotelDrive.ts';
import { BAYS, outsideSolids, PAVED_ISLAND, sameSide } from './papanSuhu.ts';
import { CLIMB_LENGTH, outsideClimb } from './climb.ts';
import { isOffRoute, spotAt, spotFrame } from './parkingSpot.ts';
import { routeFrame, ROUTE_LENGTH } from './route.ts';
import { BARRIERS, halfAt, halfOf, HILL_ROADS, outsideOf, outsideResort, resortFrame, resortPlaces, ROAD_NAMES, roadLength } from './resortRoads.ts';
import { outsideRoof, roofLevel } from './roofDeck.ts';
import { nearestLoopPoint, ROAD_LENGTH, roadFrame, roadSurfaceHeightAt } from './track.ts';
import { RouteTracker } from '../physics/routeTracker.ts';
import { StrayWatch } from '../physics/strayWatch.ts';

const on = (x, z) => new Vector3(x, roadSurfaceHeightAt(x, z) + 0.5, z);

test('a car in a bay is put back in that bay, facing the same way', () => {
  for (const { x, z, ax, az } of BAYS) {
    const spot = spotAt(on(x, z), { x: ax, z: az });
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) <= 1.5, `${x}, ${z}: ${JSON.stringify(spot)}`);
    assert.ok(Math.abs(Math.sin(spot.yaw) - ax) < 1e-3 && Math.abs(Math.cos(spot.yaw) - az) < 1e-3);
  }
});

test('a friend is joined close by, not inside a car', () => {
  const cars = BAYS.slice(3, 9);
  for (const { x, z, ax, az } of cars) {
    const spot = spotAt(on(x, z), { x: ax, z: az }, 7, cars);
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 16);
    for (const car of cars) assert.ok(Math.hypot(spot.x - car.x, spot.z - car.z) >= 4.8);
  }
});

test('a friend in any bay is joined on the same side of the hedge, clear of it', () => {
  for (const { x, z, ax, az } of BAYS) for (const back of [0, 7]) for (const way of [1, -1]) {
    const spot = spotAt(on(x, z), { x: ax * way, z: az * way }, back, [{ x, z }]);
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 16, `${x}, ${z}: ${JSON.stringify(spot)}`);
    assert.ok(outsideSolids(spot.x, spot.z) >= 2.4 && sameSide({ x, z }, spot), `${x}, ${z}: ${JSON.stringify(spot)}`);
  }
});

test('on each road of the hill a car is put back on the lane it left, along it', () => {
  let seen = 0;
  for (const name of HILL_ROADS) for (let s = 0; s < roadLength(name); s += 3) for (const way of [1, -1]) for (const side of [-1, 0, 1]) {
    const f = resortFrame(name, s), out = side * (halfAt(name, s, side) + 1), x = f.x + f.rx * out, z = f.z + f.rz * out;
    // The main road and the car park have places of their own, and where two lanes meet either will do.
    if (nearestLoopPoint(x, z).away < 6 || outsideYard(x, z) < 6) continue;
    if (resortPlaces(x, z).some(p => p.name !== name && outsideOf(p) < 3)) continue;
    // A place beside the mouth of a ramp may be nearer to the main road's kerb than to the ramp.
    if (nearestLoopPoint(x, z).away < 16 && side) continue;
    const spot = spotAt(on(x, z), { x: f.tx * way + f.rx * 0.3, z: f.tz * way + f.rz * 0.3 });
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 8, `${name} ${s} m`);
    const own = resortPlaces(spot.x, spot.z).find(p => p.name === name), { tx, tz } = resortFrame(name, own.s), { point, tangent } = spotFrame(spot);
    assert.ok(own.away <= 1 || outsideOf(own) <= -2.3, `${name} ${s} m: ${own.away} m from its middle`);
    assert.ok((tangent.x * tx + tangent.z * tz) * way > 0.999, `${name} ${s} m turned`);
    assert.ok(Math.abs(point.y - roadSurfaceHeightAt(x, z)) < 2 && Math.abs(tangent.length() - 1) < 1e-6);
    seen++;
  }
  assert.ok(seen > 300, `${seen} places`);
});

test('on the ramps a car stays on its own ramp from the kerb of the main road on, and hardly moves', () => {
  let seen = 0;
  for (const name of ['rampIn', 'rampOut']) for (let s = 0; s < roadLength(name) - 4; s++) for (const side of [-0.6, 0, 0.6]) for (const way of [1, -1]) {
    const f = resortFrame(name, s), out = side * halfAt(name, s, side), x = f.x + f.rx * out, z = f.z + f.rz * out, loop = nearestLoopPoint(x, z).away;
    if (loop < 6 || resortPlaces(x, z).some(p => p.name !== name && outsideOf(p) < 3)) continue;
    const spot = spotAt(on(x, z), { x: f.tx * way, z: f.tz * way });
    assert.ok(spot && resortPlaces(spot.x, spot.z).some(p => p.name === name && (p.away <= 1 || outsideOf(p) <= -2.3)), `${name} ${s} m`);
    assert.ok(Math.hypot(spot.x - x, spot.z - z) < (s < 24 ? 14 : 4), `${name} ${s} m: ${Math.hypot(spot.x - x, spot.z - z)}`);
    assert.ok(nearestLoopPoint(spot.x, spot.z).away >= 7, `${name} ${s} m: on the main road`);
    seen++;
  }
  assert.ok(seen > 300, `${seen} places`);
});

test('no car on the asphalt of the main road is sent off it, not even where the ramps begin', () => {
  for (let d = 4440; d <= 4700; d += 2) for (let o = -5.7; o <= 5.8; o += 0.5) {
    const { point, right } = roadFrame(d / ROAD_LENGTH), x = point.x + right.x * o, z = point.z + right.z * o;
    if (nearestLoopPoint(x, z).away < 5.9) assert.equal(isOffRoute(on(x, z)), false, `${d} m, ${o}`);
  }
});

test('nobody is put at or behind the barriers of the closed roads, whichever way they come', () => {
  for (const [name, at] of Object.entries(BARRIERS)) for (let s = 6; s <= roadLength(name); s += 1) for (const o of [-3, 0, 3]) for (const [way, back] of [[1, 0], [-1, 0], [1, 7], [-1, 7]]) {
    const f = resortFrame(name, s), x = f.x + f.rx * o, z = f.z + f.rz * o, spot = spotAt(on(x, z), { x: f.tx * way, z: f.tz * way }, back);
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 24, `${name} ${s} m`);
    const own = resortPlaces(spot.x, spot.z).find(p => p.name === name);
    assert.ok(outsideOf(own) > 0 || own.s <= at - 2.9, `${name}: ${own.s} m, the barrier stands at ${at} m`);
  }
});

test('nobody is put on the paved island in front of Highlands Hotel', () => {
  for (const { x, z } of PAVED_ISLAND) for (const [fx, fz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const spot = spotAt(on(x, z), { x: fx, z: fz }); assert.ok(spot && outsideSolids(spot.x, spot.z) >= 2.4 && Math.hypot(spot.x - x, spot.z - z) < 8, `${x}, ${z}`); }
});

test('a place on the ramp that was here before leads to a road of today', () => {
  for (const [x, z] of [[735, -1664], [750, -1678], [766, -1689], [782, -1694.5], [797, -1691]]) {
    const spot = spotAt(on(x, z), { x: 1, z: 0 });
    if (spot) assert.ok(outsideResort(spot.x, spot.z) < -1.4, `${x}, ${z}`);
    // The hill lies where the ramp lay. A car on grass is brought back.
    if (outsideResort(x, z) < 1.2) continue;
    const tracker = new RouteTracker(CLIMB_LENGTH + DRIVE_FROM), watch = new StrayWatch(), position = on(x, z);
    let t = 0;
    for (; t <= 15; t += 0.1) { tracker.follow(position, { x: 0, z: 0 }, 0, 0.1); if (watch.step(tracker.off, 0.1, position)) break; }
    assert.ok(t < 15, `${x}, ${z} stays`);
  }
});

test('on the small roads of the resort, tunnels included, it stands on asphalt along the lane', () => {
  for (const name of [...ROAD_NAMES, 'ring']) for (let s = 0; s < roadLength(name); s += 9) for (const way of [1, -1]) {
    const f = resortFrame(name, s), x = f.x + f.rx * 5, z = f.z + f.rz * 5;
    if (nearestLoopPoint(x, z).away < (name.startsWith('ramp') ? 15 : 30)) continue;
    const spot = spotAt(on(x, z), { x: f.tx * way + 0.2, z: f.tz * way });
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 12, `${name} ${s} m`);
    // On a lane too narrow for that room it stands in the middle, and from the first metres beside the car park it may stand there.
    if (spot.roof) {
      assert.ok(outsideRoof(spot.x, spot.z) <= -2.3);
      assert.equal(spotFrame(spot).point.y, roofLevel(spot.x, spot.z));
    } else {
      assert.ok(resortPlaces(spot.x, spot.z).some(p => p.away <= 1 || outsideOf(p) <= -2.3) || outsideYard(spot.x, spot.z) <= -2.3 && outsideYard(x, z) < 12, `${name} ${s} m`);
    }
  }
});

test('nowhere on the route itself, and not from the valley below', () => {
  for (let d = 0; d < ROUTE_LENGTH; d += 5) assert.equal(isOffRoute(routeFrame(d).point), false, `${d} m`);
  const { x, z } = BAYS[0];
  assert.equal(spotAt(on(x, z).setY(400), { x: 1, z: 0 }), null);
});

test('a car that rolled down beside a small road goes back to that road, not to the loop', () => {
  let seen = 0;
  for (const name of ROAD_NAMES) for (let s = 0; s < roadLength(name); s += 9) for (const side of [-1, 1]) for (const out of [11, 15, 20]) {
    const f = resortFrame(name, s), x = f.x + f.rx * side * (halfOf(name) + out), z = f.z + f.rz * side * (halfOf(name) + out), beside = outsideResort(x, z);
    // At a junction the main road is the right one.
    if (nearestLoopPoint(f.x, f.z).away < 30) continue;
    if (beside < 10 || beside > Math.min(nearestLoopPoint(x, z).away - 6, outsideClimb(x, z)) - 0.01) continue;
    const spot = spotAt(on(x, z).setY(on(x, z).y - 7), { x: f.tx, z: f.tz });
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 30, `${name} ${s} m, ${side * out} m out`);
    seen++;
  }
  assert.ok(seen > 100, `${seen} places`);
});
