import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH } from './climb.ts';
import { outsideYard } from './hotelDrive.ts';
import { RING } from './resortLines.ts';
import { halfAt, inTunnel, outsideRoad, resortFrame, resortPlaces, RESORT_HALF, ROAD_NAMES, roadLength, TUNNELS, tunnelAt } from './resortRoads.ts';
import { isBesideRoads } from './route.ts';
import { outsideSideRoads } from './sideRoads.ts';
import { loopClearance, nearestLoopPoint, ROAD_WIDTH, roadSurfaceHeightAt } from './track.ts';

const ALL = [...ROAD_NAMES, 'ring'], HALF = ROAD_WIDTH / 2;
const height = ({ x, z }) => roadSurfaceHeightAt(x, z);
const beside = (name, s, o) => { const { x, z, rx, rz } = resortFrame(name, s); return { x: x + rx * o, z: z + rz * o }; };
const ends = name => [resortFrame(name, 0), resortFrame(name, roadLength(name))];

test('the roads leave the loop where the real ones do', () => {
  for (const [name, end, km] of [['park', 0, 17.33], ['sky', 0, 18.76], ['link', 1, 19.51]]) {
    const p = ends(name)[end], place = nearestLoopPoint(p.x, p.z);
    assert.ok(place.away < 2 && Math.abs((CLIMB_LENGTH + place.distance) / 1000 - km) < 0.02, `${name}: ${place.away} m from KM ${(CLIMB_LENGTH + place.distance) / 1000}`);
  }
});

test('the others begin and end on each other, on the roundabout or in the car park', () => {
  for (const [name, end] of [['park', 1], ['link', 0], ['sky', 1], ['tunnel', 1]]) { const p = ends(name)[end]; assert.ok(Math.abs(Math.hypot(p.x - RING.x, p.z - RING.z) - RING.radius) < 1, name); }
  const [start] = ends('tunnel'), [branch, foot] = ends('arcade');
  assert.ok(outsideYard(start.x, start.z) < -4);
  assert.ok(outsideRoad('tunnel', branch.x, branch.z) < -RESORT_HALF + 0.5 && outsideRoad('park', foot.x, foot.z) < -RESORT_HALF + 0.5);
});

test('they follow the mapped ones', () => {
  // Corners of the real roads, from OpenStreetMap.
  const MAPPED = { park: [[1007, -1277], [1047, -1284], [1098, -1275], [1143, -1179], [1192, -1168], [1255, -1132], [1281, -1095], [1337, -1134], [1371, -1226]], link: [[1443, -1226], [1437, -1137], [1450, -1069], [1484, -1023]],
    sky: [[1481, -1685], [1490, -1611], [1481, -1490], [1477, -1409], [1471, -1320]], tunnel: [[968, -1538], [1033, -1528], [1102, -1556], [1156, -1580], [1195, -1595], [1278, -1581], [1389, -1561], [1460, -1548]], arcade: [[1184, -1580], [1163, -1541], [1112, -1521], [1094, -1481], [1075, -1433], [1059, -1387], [1078, -1335]] };
  for (const [name, places] of Object.entries(MAPPED)) for (const [x, z] of places) assert.ok(outsideRoad(name, x, z) < 2, `${name} at ${x}, ${z}: ${outsideRoad(name, x, z)}`);
});

test('no step and no slope a car cannot take', () => {
  for (const name of ALL) for (let s = 0; s < roadLength(name) - 1; s++) for (const o of [-4, 0, 4]) {
    const a = beside(name, s, o), b = beside(name, s + 1, o), long = Math.hypot(b.x - a.x, b.z - a.z), rise = Math.abs(height(b) - height(a));
    assert.ok(rise < (o ? 0.2 : 0.16) * Math.max(0.7, long), `${name} ${s} m, ${o}: ${(rise / long * 100).toFixed(1)}%`);
    const across = Math.abs(height(beside(name, s, o + 0.5)) - height(beside(name, s, o - 0.5)));
    assert.ok(across < 0.16, `${name} ${s} m, ${o}: ${across} across`);
  }
});

test('the loop keeps its own surface where they leave it', () => {
  for (const [name, near] of [['park', s => s], ['sky', s => s], ['link', s => roadLength('link') - s]]) for (let s = 0; s < 40; s++) for (const o of [-8, -4, 0, 4, 8]) {
    const a = beside(name, near(s), o), b = beside(name, near(s + 0.5), o);
    if (nearestLoopPoint(a.x, a.z).away < HALF + 1) assert.ok(Math.abs(height(a) - height(b)) < 0.12, `${name} ${s} m, ${o}`);
  }
});

test('they do not touch each other between junctions', () => {
  for (const name of ROAD_NAMES) for (let s = 45; s < roadLength(name) - 45; s++) {
    const { x, z } = resortFrame(name, s);
    if (name === 'tunnel' && Math.hypot(x - 1187, z + 1593) < 40) continue;
    if (name === 'park' && Math.hypot(x - 1070, z + 1288) < 40) continue;
    for (const place of resortPlaces(x, z)) if (place.name !== name) assert.ok(place.away - halfAt(place.name, place.s) > RESORT_HALF + 4, `${name} ${s} m and ${place.name}`);
    assert.ok(nearestLoopPoint(x, z).away > HALF + RESORT_HALF + 4, `${name} ${s} m and the loop`);
  }
});

test('their asphalt counts as road, and only that', () => {
  for (const name of ALL) for (let s = 0; s < roadLength(name); s += 3) {
    const half = halfAt(name, s);
    for (const o of [-half + 0.2, 0, half - 0.2]) { const { x, z } = beside(name, s, o); assert.ok(loopClearance(x, z) < HALF && !isBesideRoads(x, z, 0.1), `${name} ${s} m`); }
  }
  for (let s = 380; s < 560; s += 10) for (const o of [-1, 1]) { const { x, z } = beside('tunnel', s, o * (RESORT_HALF + 4)); assert.ok(outsideSideRoads(x, z) > 3.5 && outsideSideRoads(x, z) < 4.5); }
});

test('the tunnels are known by place', () => {
  for (const [name, [from, to]] of Object.entries(TUNNELS)) for (let s = 0; s < roadLength(name); s += 2) {
    const { x, z } = resortFrame(name, s), found = tunnelAt(x, z);
    assert.equal(!!found, s >= from && s <= to || Object.keys(TUNNELS).some(other => other !== name && inTunnel(other, resortPlaces(x, z).find(p => p.name === other)?.s ?? -1) && outsideRoad(other, x, z) < 0.65), `${name} ${s} m`);
  }
  assert.equal(tunnelAt(1000, -1537), null);
});
