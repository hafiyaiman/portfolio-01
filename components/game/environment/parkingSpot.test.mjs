import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { DRIVE_LENGTH, driveFrame, outsideDrive } from './hotelDrive.ts';
import { BAYS } from './papanSuhu.ts';
import { isAtSuhu, spotAt, spotFrame } from './parkingSpot.ts';
import { routeFrame, ROUTE_LENGTH } from './route.ts';
import { roadSurfaceHeightAt } from './track.ts';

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

test('nowhere on the route itself, and not from the valley below', () => {
  for (let d = 0; d < ROUTE_LENGTH; d += 5) assert.equal(isAtSuhu(routeFrame(d).point), false, `${d} m`);
  const { x, z } = BAYS[0];
  assert.equal(spotAt(on(x, z).setY(400), { x: 1, z: 0 }), null);
});
