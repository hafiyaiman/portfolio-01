import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { halfAt, resortFrame, resortPlaces, roadLength, inTunnel, TUNNEL, TUNNELS } from '../environment/resortRoads.ts';
import { climbFrame } from '../environment/climb.ts';
import { roadSurfaceHeightAt } from '../environment/track.ts';
import { keepInTunnel } from './tunnelView.ts';

test('behind a car in a tunnel, or on its way in or out, the camera stays between walls and roof', () => {
  let pulled = 0, seen = 0;
  for (const [name, [from, to]] of Object.entries(TUNNELS)) for (let s = Math.max(4, from - 8); s < Math.min(roadLength(name), to + 14); s += 1.5) for (const way of [1, -1]) for (const o of [-3, 0, 3]) {
    const f = resortFrame(name, s), x = f.x + f.rx * o, z = f.z + f.rz * o, car = new Vector3(x, roadSurfaceHeightAt(x, z) + 0.7, z), wanted = new Vector3(x - f.tx * way * 9, car.y + 3.4, z - f.tz * way * 9), camera = keepInTunnel(wanted.clone(), car);
    seen++;
    if (camera.distanceTo(wanted) > 0.01) pulled++;
    const inside = resortPlaces(camera.x, camera.z).filter(p => inTunnel(p.name, p.s));
    if (inside.length) { const out = Math.min(...inside.map(p => p.away - halfAt(p.name, p.s))); if (out < TUNNEL.wall + 1.4) assert.ok(out < TUNNEL.wall - 0.3 && camera.y < roadSurfaceHeightAt(camera.x, camera.z) + TUNNEL.clear - 0.3, `${name} ${s} m`); }
    assert.ok(camera.distanceTo(car) > 3, `${name} ${s} m, ${o}: ${camera.distanceTo(car)} m behind`);
  }
  assert.ok(pulled < seen * 0.35, `pulled in at ${pulled} of ${seen} places`);
});

test('elsewhere the camera stays where it was put', () => {
  for (const d of [100, 5000, 12000]) { const { point } = climbFrame(d), camera = point.clone().add(new Vector3(5, 3, 5)), before = camera.clone(); assert.ok(keepInTunnel(camera, point).equals(before)); }
});
