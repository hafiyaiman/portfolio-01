import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { DRIVE_LENGTH, driveFrame, outsideDrive } from './hotelDrive.ts';
import { BAYS } from './papanSuhu.ts';
import { outsideClimb } from './climb.ts';
import { isOffRoute, spotAt, spotFrame } from './parkingSpot.ts';
import { routeFrame, ROUTE_LENGTH } from './route.ts';
import { outsideResort, resortFrame, ROAD_NAMES, roadLength } from './resortRoads.ts';
import { nearestLoopPoint, roadSurfaceHeightAt } from './track.ts';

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

test('on the ramp the car stands on asphalt along the lane', () => {
  for (let s = 66; s < DRIVE_LENGTH; s += 9) for (const way of [1, -1]) {
    const f = driveFrame(s), spot = spotAt(on(f.x + f.rx * 6, f.z + f.rz * 6), { x: f.tx * way + 0.3, z: f.tz * way });
    assert.ok(spot && outsideDrive(spot.x, spot.z) <= -2.3, `${s} m`);
    const { point, tangent } = spotFrame(spot);
    assert.ok(point.y > 400 && Math.abs(tangent.length() - 1) < 1e-6);
    if (s < DRIVE_LENGTH - 60) assert.ok((tangent.x * f.tx + tangent.z * f.tz) * way > 0.7, `${s} m turned`);
  }
});

test('on the small roads of the resort, tunnels included, it stands on asphalt along the lane', () => {
  for (const name of [...ROAD_NAMES, 'ring']) for (let s = 0; s < roadLength(name); s += 9) for (const way of [1, -1]) {
    const f = resortFrame(name, s), x = f.x + f.rx * 5, z = f.z + f.rz * 5;
    if (nearestLoopPoint(x, z).away < 30) continue;
    const spot = spotAt(on(x, z), { x: f.tx * way + 0.2, z: f.tz * way });
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 12, `${name} ${s} m`);
    assert.ok(outsideResort(spot.x, spot.z) <= -2.3 || name === 'tunnel' && s < 40, `${name} ${s} m`);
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
    const f = resortFrame(name, s), x = f.x + f.rx * side * (4.75 + out), z = f.z + f.rz * side * (4.75 + out), beside = outsideResort(x, z);
    // At a junction the main road is the right one.
    if (nearestLoopPoint(f.x, f.z).away < 30) continue;
    if (beside < 10 || beside > Math.min(nearestLoopPoint(x, z).away - 6, outsideClimb(x, z)) - 0.01) continue;
    const spot = spotAt(on(x, z).setY(on(x, z).y - 7), { x: f.tx, z: f.tz });
    assert.ok(spot && Math.hypot(spot.x - x, spot.z - z) < 30, `${name} ${s} m, ${side * out} m out`);
    seen++;
  }
  assert.ok(seen > 100, `${seen} places`);
});
