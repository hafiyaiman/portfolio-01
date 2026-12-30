import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH } from './climb.ts';
import { DRIVE_FROM, outsideYard, YARD_EDGE, yardAt, yardGround, yardLevel } from './hotelDrive.ts';
import { YARD_LINES } from './resortLines.ts';
import { isBesideRoads } from './route.ts';
import { loopClearance, papanSuhuPlace, ROAD_WIDTH, roadSurfaceHeightAt } from './track.ts';
import { RouteTracker } from '../physics/routeTracker.ts';
import { StrayWatch } from '../physics/strayWatch.ts';
import { BAYS } from './papanSuhu.ts';

const HALF = ROAD_WIDTH / 2;
const height = ({ x, z }) => roadSurfaceHeightAt(x, z);
/** Places every half metre or so along a line. */
const along = line => line.slice(1).flatMap(([bx, bz], i) => { const [ax, az] = line[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2); return Array.from({ length: n + 1 }, (_, k) => [ax + (bx - ax) * k / n, az + (bz - az) * k / n]); });

// Middles of the real roads round the car park, from OpenStreetMap: past Genting Grand, along the car park there and the links of both, along Highlands Hotel, and round the west end.
const MAPPED = {
  504352705: [[874.5, -1429.4], [898, -1437.1], [909.3, -1441.3], [926.5, -1454.3], [941.2, -1470.2], [947.7, -1482.5], [952.2, -1490.8], [957.1, -1503.2], [959.7, -1514.8], [958.1, -1537.4]],
  176115694: [[945, -1536.2], [948.3, -1527.6], [949.3, -1514.9], [935.9, -1494.1], [912.7, -1480.8], [899.4, -1470.7], [895.3, -1466.3], [888.1, -1455], [885.4, -1448.8]],
  176115685: [[947.7, -1482.5], [946.2, -1489.5], [942.6, -1493.3], [935.9, -1494.1]],
  694036096: [[885.4, -1448.8], [882.3, -1447.9], [877.1, -1448.9], [865.8, -1467.6]],
  694036097: [[885.4, -1448.8], [887.8, -1443.9], [891.9, -1439.6], [898, -1437.1]],
  602900835: [[874.5, -1429.4], [869.7, -1450.4], [865.8, -1467.6], [859.7, -1479.2], [846, -1497.7], [781.3, -1565.2], [779.5, -1573.7]],
  602900834: [[779.5, -1573.7], [779.7, -1582.5], [781.6, -1588.7], [800.1, -1600], [805, -1600.6]],
};

test('the yard holds the real car park and all the roads round it', () => {
  for (const [x, z] of [[904, -1480], [890, -1464], [785, -1566], [797, -1590], [811, -1592], [877, -1523], [904, -1518], [934, -1527], [944, -1513], [838, -1569], [877, -1529], [945, -1536], [936, -1494]]) assert.ok(outsideYard(x, z) < -1, `${x}, ${z}: ${outsideYard(x, z)}`);
  for (const [way, line] of Object.entries(MAPPED)) for (const [x, z] of along(line)) assert.ok(outsideYard(x, z) < -2.4, `${way} at ${x}, ${z}: ${outsideYard(x, z)}`);
});

test('its lines are those of the map, and the lane along the front of Highlands Hotel has room', () => {
  // The lane and its link are not on the map; the link is, as 1213633499.
  const middle = (line, x, z) => Math.min(...along(line).map(([a, b]) => Math.hypot(a - x, b - z))), all = Object.values(YARD_LINES);
  for (const [way, line] of Object.entries(MAPPED)) for (const [x, z] of along(line).filter(([, z]) => way !== '602900835' || z < -1467.6)) assert.ok(Math.min(...all.map(l => middle(l, x, z))) < 1, `${way} at ${x}, ${z}`);
  for (const [x, z] of along([[877.1, -1448.9], [869.7, -1450.4], [860.6, -1452.2]])) assert.ok(middle(YARD_LINES.frontLink, x, z) < 1);
  for (const [x, z] of [...along(YARD_LINES.front), ...along(YARD_LINES.frontLink)]) assert.ok(outsideYard(x, z) < -2, `${x}, ${z}: ${outsideYard(x, z)}`);
  for (const [a, b] of [['front', 'hotel'], ['hotelFromGarden', 'hotel'], ['west', 'screen'], ['screen', 'grand']]) assert.ok(Math.min(...[YARD_LINES[a][0], YARD_LINES[a].at(-1)].map(([x, z]) => middle(YARD_LINES[b], x, z))) < 1, `${a} and ${b}`);
});

test('it keeps clear of every building', () => {
  const at = (u, v) => { const { x, z } = yardAt(u, v); return [x, z]; };
  for (const line of [
    // The hotel's front, set back for the road along it.
    [at(0, -11.5), at(96, -11.5), at(108, -13.2), at(119, -16.6), at(126, -22), at(130.5, -29.5), at(146, -36.8), at(156, -41.3), at(162, -43.6), at(166, -43.6)], [[760, -1576], [752, -1569], [731, -1549]],
    [[1003, -1521], [996, -1528], [985, -1516], [975, -1504], [967, -1496], [968, -1487], [949, -1444], [935, -1430], [886, -1423]],
    [[864, -1595], [846, -1585], [853, -1571], [872, -1579], [874, -1576], [915, -1565], [942, -1566], [947, -1548]],
  ]) for (const [x, z] of along(line)) assert.ok(outsideYard(x, z) > 1.5, `${x}, ${z}: ${outsideYard(x, z)}`);
  for (let a = 0; a < 6.3; a += 0.1) assert.ok(outsideYard(829 + 21 * Math.cos(a), -1624 + 21 * Math.sin(a)) > 2, 'the landing pad');
});

test('the edge of the yard is round enough for kerbs and rails on either side', () => {
  YARD_EDGE.forEach((p, i) => {
    const q = YARD_EDGE[(i + 1) % YARD_EDGE.length], turn = Math.atan2(p.ox * q.oz - p.oz * q.ox, p.ox * q.ox + p.oz * q.oz), radius = Math.hypot(q.x - p.x, q.z - p.z) / Math.max(1e-6, Math.abs(turn));
    assert.ok(radius > 4, `${p.x}, ${p.z}: ${radius}`);
    assert.ok(outsideYard(p.x + p.ox * 2, p.z + p.oz * 2) > 1.8 && outsideYard(p.x - p.ox * 2, p.z - p.oz * 2) < -1.8, `${p.x}, ${p.z}`);
  });
});

test('the yard is one gentle slope, up from the hotel to the screen', () => {
  for (let u = 10; u < 140; u += 10) for (const v of [-2, 10, 30, 40]) { const p = yardAt(u, v); assert.ok(Math.abs(height(p) - yardLevel(p.x, p.z)) < 1e-6, `${u}, ${v}`); }
  assert.equal(yardGround(884.5, -1540.5), yardLevel(884.5, -1540.5));
  const rise = (height(yardAt(80, 40)) - height(yardAt(80, 0))) / 40;
  assert.ok(rise > 0.03 && rise < 0.08, `${rise}`);
});

test('its asphalt counts as road, and only that', () => {
  YARD_EDGE.forEach(({ x, z, ox, oz }) => assert.ok(loopClearance(x - ox * 0.2, z - oz * 0.2) < HALF && !isBesideRoads(x - ox * 0.2, z - oz * 0.2, 0.1), `${x}, ${z}`));
  const { x, z } = yardAt(60, -13.5);
  assert.ok(isBesideRoads(x, z, 3) && !isBesideRoads(x, z, 5));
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

test('the yard keeps clear of the screen', () => {
  const { origin, across } = papanSuhuPlace();
  for (const a of [-9, 0, 9]) assert.ok(outsideYard(origin.x + across.x * a, origin.z + across.z * a) > 3, `${a}`);
});
