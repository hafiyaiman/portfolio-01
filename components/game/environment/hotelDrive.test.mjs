import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH } from './climb.ts';
import { DRIVE_FROM, DRIVE_HALF, DRIVE_LENGTH, driveFrame, outsideDrive, outsideYard, YARD_EDGE, yardAt, yardLevel } from './hotelDrive.ts';
import { isBesideRoads } from './route.ts';
import { loopClearance, nearestLoopPoint, papanSuhuPlace, ROAD_WIDTH, roadSurfaceHeightAt } from './track.ts';
import { RouteTracker } from '../physics/routeTracker.ts';
import { StrayWatch } from '../physics/strayWatch.ts';
import { BAYS } from './papanSuhu.ts';

const HALF = ROAD_WIDTH / 2, MOUTH = Array.from({ length: Math.floor(DRIVE_LENGTH) }, (_, s) => s).find(s => { const { x, z } = driveFrame(s); return outsideYard(x, z) < 0; });
const height = ({ x, z }) => roadSurfaceHeightAt(x, z);
const beside = (s, o) => { const { x, z, rx, rz } = driveFrame(s); return { x: x + rx * o, z: z + rz * o }; };

test('it leaves the loop at KM 17.7, where the real ramp to Genting Grand does', () => {
  const { x, z, tx, tz } = driveFrame(0), place = nearestLoopPoint(x, z);
  assert.ok(place.away < 1.5 && Math.abs(place.distance - DRIVE_FROM) < 8 && Math.abs(CLIMB_LENGTH + place.distance - 17730) < 30, `${place.distance}, ${place.away}`);
  // North by west, as mapped.
  assert.ok(tz < -0.6 && tx < 0);
});

test('it follows the mapped ramp and its hairpins up to the car park', () => {
  // Middle of the real ramp, from OpenStreetMap.
  for (const [x, z] of [[718, -1554], [715, -1608], [719, -1638], [734, -1661], [752, -1674]]) assert.ok(outsideDrive(x, z) < 3, `${x}, ${z}: ${outsideDrive(x, z)}`);
  let turned = 0;
  for (let s = 1; s < MOUTH; s++) { const a = driveFrame(s - 1), b = driveFrame(s); turned += Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz)); }
  assert.ok(turned > 2 * Math.PI, `${turned}`);
  assert.ok(MOUTH > 330 && MOUTH < 420, `${MOUTH}`);
});

test('the yard holds the real car park and the roads round it, clear of every building', () => {
  // The car park's outline and the roads along it, from OpenStreetMap.
  for (const [x, z] of [[904, -1480], [890, -1464], [785, -1566], [797, -1590], [811, -1592], [877, -1523], [904, -1518], [934, -1527], [944, -1513], [838, -1569], [877, -1529], [945, -1536], [936, -1494]]) assert.ok(outsideYard(x, z) < -1, `${x}, ${z}: ${outsideYard(x, z)}`);
  const outlines = [
    // The hotel's front as it stands in the game's scenery.
    [[780.5, -1561.6], [831.5, -1509.8], [844.8, -1496.4], [861.1, -1469.8]], [[760, -1576], [752, -1569], [731, -1549]],
    [[1003, -1521], [996, -1528], [985, -1516], [975, -1504], [967, -1496], [968, -1487], [949, -1444], [935, -1430], [886, -1423]],
    [[864, -1595], [846, -1585], [853, -1571], [872, -1579], [874, -1576], [915, -1565], [942, -1566], [947, -1548]],
  ];
  for (const line of outlines) line.slice(1).forEach(([bx, bz], i) => { const [ax, az] = line[i]; for (let t = 0; t <= 1; t += 0.05) { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; assert.ok(outsideDrive(x, z) > 1.5, `${x}, ${z}: ${outsideDrive(x, z)}`); } });
  for (let a = 0; a < 6.3; a += 0.1) assert.ok(outsideDrive(829 + 21 * Math.cos(a), -1624 + 21 * Math.sin(a)) > 2, 'the landing pad');
});

test('the edge of the yard is round enough for kerbs and rails on either side', () => {
  YARD_EDGE.forEach((p, i) => {
    const q = YARD_EDGE[(i + 1) % YARD_EDGE.length], turn = Math.atan2(p.ox * q.oz - p.oz * q.ox, p.ox * q.ox + p.oz * q.oz), radius = Math.hypot(q.x - p.x, q.z - p.z) / Math.max(1e-6, Math.abs(turn));
    assert.ok(radius > 3.6, `${p.x}, ${p.z}: ${radius}`);
    assert.ok(outsideYard(p.x + p.ox * 2, p.z + p.oz * 2) > 1.8 && outsideYard(p.x - p.ox * 2, p.z - p.oz * 2) < -1.8, `${p.x}, ${p.z}`);
  });
});

test('it climbs without a step and no steeper than 16%', () => {
  for (let s = 0; s < MOUTH + 10; s += 1) for (const o of [-4, 0, 4]) {
    const a = beside(s, o), b = beside(s + 1, o), rise = (height(b) - height(a)) / Math.max(0.6, Math.hypot(b.x - a.x, b.z - a.z));
    assert.ok(rise > -0.1 && rise < (o ? 0.25 : 0.16), `${rise} at ${s}, ${o}`);
    const across = Math.abs(height(beside(s, o + 0.5)) - height(beside(s, o - 0.5)));
    assert.ok(across < 0.1, `${across} across at ${s}, ${o}`);
  }
  assert.ok(height(yardAt(75, 17)) - height(driveFrame(0)) > 40);
});

test('the yard is one gentle slope, up from the hotel to the screen', () => {
  for (let u = 10; u < 140; u += 10) for (const v of [-2, 10, 30, 40]) { const p = yardAt(u, v); assert.ok(Math.abs(height(p) - yardLevel(p.x, p.z)) < 1e-6, `${u}, ${v}`); }
  const rise = (height(yardAt(80, 40)) - height(yardAt(80, 0))) / 40;
  assert.ok(rise > 0.03 && rise < 0.08, `${rise}`);
});

test('the loop keeps its own surface where the drive leaves it', () => {
  for (let s = 0; s < 60; s++) for (const o of [-10, -5, 0, 5, 10]) {
    const a = beside(s, o), b = beside(s + 0.5, o);
    if (loopClearance(a.x, a.z) > HALF + 1) continue;
    assert.ok(Math.abs(height(a) - height(b)) < 0.12, `step at ${s}, ${o}`);
  }
});

test('its asphalt counts as road, and only that', () => {
  for (let s = 0; s < MOUTH; s += 2) {
    for (const o of [-DRIVE_HALF + 0.2, 0, DRIVE_HALF - 0.2]) { const { x, z } = beside(s, o); assert.ok(loopClearance(x, z) < HALF && !isBesideRoads(x, z, 0.1)); }
    if (s > 70 && s < MOUTH - 25) for (const o of [-1, 1]) { const { x, z } = beside(s, o * (DRIVE_HALF + 4)); assert.ok(isBesideRoads(x, z, 3) && !isBesideRoads(x, z, 5), `${s}`); }
  }
});

test('cars may stay in the car park, and one that falls off it is brought back', () => {
  const wait = position => {
    const tracker = new RouteTracker(CLIMB_LENGTH + DRIVE_FROM), watch = new StrayWatch();
    for (let t = 0.1; t <= 15; t += 0.1) { tracker.follow(position, { x: 0, z: 0 }, 0, 0.1); if (watch.step(tracker.off, 0.1, position)) return t; }
    return Infinity;
  };
  for (const { x, z } of BAYS.filter((_, i) => i % 12 === 0)) {
    assert.equal(wait(new Vector3(x, height({ x, z }) + 0.5, z)), Infinity, `${x}, ${z}`);
    assert.ok(wait(new Vector3(x, height({ x, z }) - 25, z)) < 5);
  }
});

test('the drive keeps clear of the screen', () => {
  const { origin, across } = papanSuhuPlace();
  for (const a of [-9, 0, 9]) assert.ok(outsideDrive(origin.x + across.x * a, origin.z + across.z * a) > 3, `${a}`);
});
