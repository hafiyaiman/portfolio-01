import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { halfAt, inTunnel, outsideOf, resortFrame, resortPlaces, roadLength, TUNNEL, TUNNELS, tunnelClear } from '../environment/resortRoads.ts';
import { climbFrame } from '../environment/climb.ts';
import { roadSurfaceHeightAt } from '../environment/track.ts';
import { keepInTunnel } from './tunnelView.ts';

test('behind a car in a tunnel, or on its way in or out, the camera stays between walls and roof', () => {
  let pulled = 0, seen = 0;
  for (const [name, [from, to]] of Object.entries(TUNNELS)) for (let s = Math.max(4, from - 8); s < Math.min(roadLength(name), to + 14); s += 1.5) for (const way of [1, -1]) for (const side of [-1, 0, 1]) {
    const o = side * halfAt(name, s, side) * 0.6;
    const f = resortFrame(name, s), x = f.x + f.rx * o, z = f.z + f.rz * o, car = new Vector3(x, roadSurfaceHeightAt(x, z) + 0.7, z), wanted = new Vector3(x - f.tx * way * 9, car.y + 3.4, z - f.tz * way * 9), camera = keepInTunnel(wanted.clone(), car);
    seen++;
    if (camera.distanceTo(wanted) > 0.01) pulled++;
    const places = resortPlaces(camera.x, camera.z);
    const openPavement = places.some(place => outsideOf(place) < -0.15 && !inTunnel(place.name, place.s));
    const inside = places.filter(place => inTunnel(place.name, place.s) && (!openPavement || outsideOf(place) <= 0));
    if (inside.length) {
      const road = inside.reduce((a, b) => outsideOf(a) < outsideOf(b) ? a : b), out = outsideOf(road);
      const above = camera.y - roadSurfaceHeightAt(camera.x, camera.z), clear = tunnelClear(road.name);
      if (out < TUNNEL.wall + 1.4 && above < clear + 1.4) assert.ok(out < TUNNEL.wall - 0.3 && above < clear - 0.3, `${name} ${s} m`);
    }
    const followRoom = tunnelClear(name) < TUNNEL.clear ? 0.45 : 3;
    assert.ok(camera.distanceTo(car) > followRoom, `${name} ${s} m, ${o}: ${camera.distanceTo(car)} m behind`);
  }
  assert.ok(pulled > 0 && pulled < seen, `pulled in at ${pulled} of ${seen} places`);
});

test('elsewhere the camera stays where it was put', () => {
  for (const d of [100, 5000, 12000]) { const { point } = climbFrame(d), camera = point.clone().add(new Vector3(5, 3, 5)), before = camera.clone(); assert.ok(keepInTunnel(camera, point).equals(before)); }
});
