import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH } from './climb.ts';
import { DRIVE_FROM, outsideYard, yardLevel } from './hotelDrive.ts';
import { RING } from './resortLines.ts';
import { BARRIERS, halfAt, halfOf, HILL_ROADS, inTunnel, ONE_WAY, outsideOf, outsideResort, outsideRoad, resortFrame, resortPlaces, RESORT_HALF, ROAD_NAMES, roadLength, SQUARE_ENDS, TUNNELS, tunnelAt, WORKSHOP_ROADS } from './resortRoads.ts';
import { outsideRoof, ROOF_ENTRANCES, roofLevel } from './roofDeck.ts';
import { isBesideRoads } from './route.ts';
import { outsideSideRoads } from './sideRoads.ts';
import { loopClearance, nearestLoopPoint, ROAD_WIDTH, roadSurfaceHeightAt } from './track.ts';

const ALL = [...ROAD_NAMES, 'ring'], HALF = ROAD_WIDTH / 2;
// Middles of the real roads between the main road and the car park, from OpenStreetMap: in, out, both ways, up, down, and the service lane across.
// The two ways beside the strip at the main road are measured in Google's picture from the air: the map draws them up to 2.3 m from there.
const HILL_MAP = {
  rampIn: [[764, -1492.4], [760.3, -1503.3], [731, -1534.2], [725.6, -1541.4], [718.2, -1553.8], [717.2, -1559.2], [714.2, -1568], [712.2, -1576.2], [710.9, -1584.2], [710.3, -1591], [710.9, -1597.6], [714.6, -1608.2]],
  rampOut: [[714.6, -1608.2], [719.3, -1587.6], [721.4, -1574.9], [729.7, -1550.3], [728.8, -1544.6], [725.6, -1541.4], [717.5, -1535.4]],
  hill: [[714.6, -1608.2], [717.1, -1627.4], [718.8, -1637.7], [723.9, -1649.8], [734.1, -1661.5], [751.9, -1674.5], [762.9, -1680.3], [772.8, -1683], [780.5, -1682.2], [784.8, -1679.8]],
  up: [[784.8, -1679.8], [785.5, -1676.3], [785.9, -1670.9], [785.3, -1664.9], [784, -1662.3], [780.2, -1658.7], [777.2, -1655.7], [772.6, -1651.3], [768.8, -1647], [766.5, -1640.4], [765, -1634.4], [766.9, -1628.1], [770.7, -1625.7], [774.2, -1626.6], [789.2, -1636.6], [802, -1640.2], [809.2, -1639.8], [814.4, -1636.7], [815.9, -1630.5], [815.5, -1626.6], [813.9, -1617.6], [805, -1600.6]],
  down: [[781.6, -1588.7], [781.9, -1593.2], [782.3, -1598.6], [783.9, -1601.9], [785.9, -1606.1], [793.7, -1615.4], [801.1, -1621.1], [804, -1624.2], [803.4, -1628.9], [801, -1630.8], [796.7, -1631.6], [778.1, -1619.3], [771.6, -1616], [765.9, -1616.5], [760.9, -1618.2], [756.7, -1621.1], [753.1, -1625.3], [750.7, -1634.4], [754.3, -1646.7], [762.6, -1658.3], [770.8, -1666], [771.9, -1669.3], [768.8, -1675.5], [762.9, -1680.3]],
  service: [[752.3, -1569.1], [753.9, -1580.9], [756.4, -1596], [758.3, -1606.6], [760.9, -1618.2], [766.9, -1628.1]],
};
// From OpenStreetMap too: the two ways to the car park on the roof, and the one from the junction before Genting Grand towards the car park under Highlands Hotel.
const WORKSHOP_MAP = {
  roofWest: [[837.9, -1568.9], [872.2, -1586.6]],
  roofEast: [[958.1, -1537.4], [948.9, -1578.2]],
  roofLower: [[784.8, -1679.8], [794.4, -1673], [805.3, -1667.4], [813.5, -1663.7], [823.5, -1662.9], [836, -1666.6], [846.6, -1667.6], [851.4, -1666.8]],
  passage: [[874.5, -1429.4], [877.3, -1415.3], [890.4, -1358.5], [895.4, -1348.3], [914.1, -1334.1], [929.2, -1326.9], [948.7, -1323.6], [975.5, -1325.8], [980.2, -1328.1]],
  resortTunnelIn: [[980.2, -1328.1], [1032.8, -1370.3], [1039.8, -1370.8]],
  resortTunnelOut: [[1035.6, -1367], [982.7, -1323.5]],
  resortTunnelLink: [[982.7, -1323.5], [975.5, -1325.8]],
  resortHotel: [[982.7, -1323.5], [940.3, -1307.5], [928.9, -1291.9], [875.6, -1285.6], [858.6, -1298.3], [822.2, -1306.8]],
  resortDriveway: [[929.2, -1326.9], [908.2, -1329.2], [895.5, -1337], [883.1, -1345.5], [874.9, -1352.7]],
  resortHotelSlip: [[928.9, -1291.9], [929.9, -1286.8], [932.9, -1282.8], [937.9, -1282.4], [943.3, -1283.6]],
};
/** Places every half metre or so along a line. */
const along = line => line.slice(1).flatMap(([bx, bz], i) => { const [ax, az] = line[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2); return Array.from({ length: n + 1 }, (_, k) => ({ x: ax + (bx - ax) * k / n, z: az + (bz - az) * k / n })); });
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

test('the way up to the car park runs on the real lines, to within a metre', () => {
  // The map draws the way out up to 5 m from the picture taken from the air: the next test holds that one to the picture.
  for (const name of HILL_ROADS.filter(name => name !== 'rampOut')) for (const { x, z } of along(HILL_MAP[name])) {
    const { away } = resortPlaces(x, z).find(p => p.name === name);
    assert.ok(away < 1, `${name} at ${x}, ${z}: ${away} m`);
  }
});

test('at the main road two narrow lanes lie side by side, with the strip between them where the picture from the air has it', () => {
  // Measured in Google's picture from the air, corrected for the height of the land: the middle of the strip, and the outer edge of the way up.
  for (const [x, z] of [[719.9, -1558.6], [718.6, -1562.6], [716.5, -1569.2], [714.5, -1577.5], [713.1, -1584.5], [712.6, -1590.6]]) {
    const [a, b] = ['rampIn', 'rampOut'].map(name => outsideRoad(name, x, z));
    assert.ok(a > 0 && b > 0 && a + b > 1.3 && a + b < 2, `${a} and ${b} m at ${x}, ${z}`);
  }
  for (const [x, z] of [[712.7, -1566.7], [710.4, -1574.8], [709, -1583.4], [708.6, -1591.1], [709.1, -1597.8]]) assert.ok(Math.abs(outsideRoad('rampIn', x, z)) < 1.5, `${x}, ${z}: ${outsideRoad('rampIn', x, z)}`);
  // The other edge of the way out lies up to 3 m outside the one in the picture.
  for (const [x, z] of [[721, -1567.2], [719.4, -1574.1], [717.7, -1581.1], [716.5, -1589.9], [716, -1597.5], [730, -1545]]) { const out = outsideRoad('rampOut', x, z); assert.ok(out < 0.5 && out > -3, `${x}, ${z}: ${out}`); }
});

test('its lanes are as wide as the real ones, and two of them lead each way', () => {
  assert.deepEqual([...ONE_WAY].filter(name => HILL_ROADS.includes(name)).sort(), ['down', 'rampIn', 'rampOut', 'up']);
  assert.equal(halfOf('tunnel'), RESORT_HALF);
  // Kerb to kerb in the picture from the air, metres along each: the way down is wide where the yellow bars lie, wider round the bend below them and where the service lane meets it.
  const WIDE = { rampIn: [[60, 6], [105, 5]], rampOut: [[25, 5], [60, 9]], hill: [[60, 9.5]], up: [[40, 5.5], [85, 5.5], [115, 6.5], [138, 5.5]], down: [[15, 8.9], [35, 8.9], [53, 10.2], [74, 7.3], [100, 10.8], [115, 10.8], [145, 5.8]], service: [[5, 8.7], [28, 8.7], [48, 14]] };
  for (const [name, places] of Object.entries(WIDE)) for (const [s, wide] of places) { const is = halfAt(name, s, 1) + halfAt(name, s, -1); assert.ok(Math.abs(is - wide) < 0.7, `${name} at ${s} m: ${is}`); }
  // No kerb jumps aside.
  for (const name of HILL_ROADS) for (const side of [-1, 1]) for (let s = 5; s < roadLength(name) - 6; s++) assert.ok(Math.abs(halfAt(name, s + 1, side) - halfAt(name, s, side)) < (name === 'service' ? 0.8 : 0.45), `${name} ${s} m`);
});

test('a road knows on which hand of it a place lies', () => {
  for (const name of ALL) for (let s = 5; s < roadLength(name) - 5; s += 7) for (const side of [-1, 1]) {
    const { x, z } = beside(name, s, side * 1.5), place = resortPlaces(x, z).find(p => p.name === name);
    assert.ok(place.side === side && Math.abs(outsideOf(place) - 1.5 + halfAt(name, s, side)) < 0.3, `${name} ${s} m`);
    assert.ok(Math.abs(halfAt(name, s) - (halfAt(name, s, 1) + halfAt(name, s, -1)) / 2) < 1e-9);
  }
});

test('the bends of the hill are round on the inside too', () => {
  for (const name of HILL_ROADS) for (const side of [-1, 1]) for (let s = 4; s < roadLength(name) - 4; s += 0.5) {
    const [a, b, c] = [-1.5, 0, 1.5].map(d => beside(name, s + d, side * halfAt(name, s + d, side))), way = (p, q) => Math.atan2(q.z - p.z, q.x - p.x), long = Math.hypot(c.x - a.x, c.z - a.z), turn = Math.atan2(Math.sin(way(b, c) - way(a, b)), Math.cos(way(b, c) - way(a, b)));
    // The edge of one road ends where it meets another.
    if (resortPlaces(b.x, b.z).some(p => p.name !== name && outsideOf(p) < 1) || outsideYard(b.x, b.z) < 1) continue;
    const { tx, tz } = resortFrame(name, s);
    assert.ok((c.x - a.x) * tx + (c.z - a.z) * tz > 0 && long / 2 / Math.max(1e-6, Math.abs(turn)) > 1.5, `${name} ${s} m, ${side}: ${long / 2 / Math.abs(turn)}`);
  }
});

test('where a camera drove the way down, there is asphalt', () => {
  // Places of three pictures all round, on the sheet below the service lane, in the bend and at the foot.
  for (const [x, z] of [[755.7, -1631.9], [757.4, -1621.9], [804.9, -1621.9], [785.6, -1673.3]]) assert.ok(outsideResort(x, z) < 0, `${x}, ${z}: ${outsideResort(x, z)}`);
});

test('it leaves the main road at KM 17.7, and every other end lies on another of its roads or in the car park', () => {
  const [enter] = ends('rampIn'), [, leave] = ends('rampOut'), place = nearestLoopPoint(enter.x, enter.z), back = nearestLoopPoint(leave.x, leave.z);
  assert.ok(place.away < 1.5 && Math.abs(place.distance - DRIVE_FROM) < 45, `${place.distance}`);
  assert.ok(back.away < 1.5 && back.distance > place.distance + 40 && back.distance < place.distance + 90, `${back.distance}`);
  for (const [name, end, other] of [['rampIn', 1, 'hill'], ['rampOut', 0, 'hill'], ['down', 1, 'hill'], ['up', 0, 'hill'], ['service', 1, 'up']]) { const p = ends(name)[end]; assert.ok(outsideRoad(other, p.x, p.z) < -halfOf(other) + 1, `${name} and ${other}`); }
  assert.ok(along(HILL_MAP.service).some(({ x, z }) => outsideRoad('down', x, z) < -2.5), 'the service lane crosses the way down');
  for (const p of [ends('up')[1], ends('down')[0]]) assert.ok(outsideYard(p.x, p.z) < -4, `${outsideYard(p.x, p.z)}`);
});

test('its lanes lie apart wherever they are not joined, and up and down side by side at nearly one height', () => {
  // Where two of them meet.
  const JOINED = { 'rampIn rampOut': [[714.6, -1608.2], [725.6, -1541.4]], 'hill rampIn': [[714.6, -1608.2]], 'hill rampOut': [[714.6, -1608.2]], 'down hill': [[762.9, -1680.3]], 'hill up': [[784.8, -1679.8]], 'down service': [[760.9, -1618.2]], 'service up': [[766.9, -1628.1]] };
  for (const name of HILL_ROADS) for (let s = 0; s < roadLength(name); s += 0.5) {
    const p = resortFrame(name, s);
    for (const other of resortPlaces(p.x, p.z)) {
      if (other.name === name || !HILL_ROADS.includes(other.name)) continue;
      const gap = Math.min(...[-1, 1].map(side => { const edge = beside(name, s, side * halfAt(name, s, side)); return outsideRoad(other.name, edge.x, edge.z); })), pair = [name, other.name].sort().join(' ');
      if ((JOINED[pair] ?? []).some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 32)) continue;
      // At the main road only a hedge parts them.
      if (pair === 'rampIn rampOut') { assert.ok(gap > 1.2, `${pair} at ${p.x}, ${p.z}: ${gap} m`); continue; }
      // A kerb, a strip of grass and a kerb: less than 2 m between the way up and the way down in the picture from the air.
      assert.ok(gap >= (pair === 'down up' ? 1.5 : 2.8), `${pair} at ${p.x}, ${p.z}: ${gap} m`);
      if (pair === 'down up' && other.away < 9.5) { const apart = Math.abs(height(p) - height(resortFrame(other.name, other.s))); assert.ok(apart <= 1.5, `${p.x}, ${p.z}: ${apart} m higher or lower`); }
    }
  }
});

test('it climbs all the way from the main road to the car park', () => {
  for (const name of ['rampIn', 'hill', 'up']) assert.ok(height(ends(name)[1]) > height(ends(name)[0]), name);
  for (const name of ['rampOut', 'down']) assert.ok(height(ends(name)[1]) < height(ends(name)[0]), name);
  for (const p of [ends('up')[1], ends('down')[0]]) assert.ok(Math.abs(height(p) - yardLevel(p.x, p.z)) < 1e-6);
  assert.ok(height(ends('up')[1]) - height(ends('rampIn')[1]) > 35);
});

test('no step and no slope a car cannot take', () => {
  // Along the kerbs on the outside of these bends and widened places the hill is a little steeper, and in some more twisted: [road, side, from, to].
  const STEEPER = [['up', -1, 2, 7], ['up', -1, 107, 122], ['service', -1, 56, 58], ['down', -1, 18, 23], ['down', -1, 87, 91], ['down', -1, 108, 123], ['down', 1, 60, 60], ['down', 1, 161, 176]], TWISTED = [['rampOut', -1, 66, 66], ['rampIn', 1, 75, 79], ['down', -1, 17, 21], ['down', -1, 48, 50]];
  const isIn = (list, name, side, s) => list.some(([road, hand, from, to]) => road === name && hand === side && s >= from && s <= to);
  const edge = (name, s, side) => [side * (halfAt(name, s, side) - 0.75), isIn(STEEPER, name, side, s) ? 0.25 : 0.2, isIn(TWISTED, name, side, s) ? 0.2 : 0.16];
  for (const name of ALL) for (let s = 0; s < roadLength(name) - 1; s++) for (const [o, along, aside] of [[0.75 - halfOf(name), 0.2, 0.16], [0, 0.16, 0.16], [halfOf(name) - 0.75, 0.2, 0.16], edge(name, s, -1), edge(name, s, 1)]) {
    const a = beside(name, s, o), b = beside(name, s + 1, o), long = Math.hypot(b.x - a.x, b.z - a.z), rise = Math.abs(height(b) - height(a));
    const atForkKerb = name === 'roofLower' && s < 8 && o !== 0;
    assert.ok(rise < (atForkKerb ? 0.25 : along) * Math.max(0.7, long), `${name} ${s} m, ${o}: ${(rise / long * 100).toFixed(1)}%`);
    const across = Math.abs(height(beside(name, s, o + 0.5)) - height(beside(name, s, o - 0.5)));
    assert.ok(across < (atForkKerb ? 0.2 : aside), `${name} ${s} m, ${o}: ${across} across`);
  }
});

test('square road ends stop at the pavement edge', () => {
  for (const [name, end] of Object.entries(SQUARE_ENDS)) {
    const s = end ? roadLength(name) : 0, { x, z, tx, tz } = resortFrame(name, s), way = end ? -1 : 1;
    for (const o of [0.1 - halfAt(name, s, -1), 0, halfAt(name, s, 1) - 0.1]) for (const [past, wanted] of [[0.5, 0.5], [2, 2], [-1, 0]]) {
      const out = outsideRoad(name, x - way * tx * past + tz * o, z - way * tz * past - tx * o);
      assert.ok(wanted ? Math.abs(out - wanted) < 0.01 : out < 0, `${name} ${o}, ${past}: ${out}`);
    }
  }
});

test('the workshop roads follow their mapped approaches and open onto the deck or the existing roads', () => {
  for (const [name, line] of Object.entries(WORKSHOP_MAP)) {
    const surveyed = name === 'resortHotel' ? line.map(([x, z]) => ({ x, z })) : along(line);
    for (const { x, z } of surveyed) {
      const { away } = resortPlaces(x, z).find(p => p.name === name);
      assert.ok(away < 1, `${name} at ${x}, ${z}: ${away} m`);
    }
    assert.equal(BARRIERS[name], undefined, name);
  }
  for (const name of ROOF_ENTRANCES) {
    const [start, end] = ends(name);
    assert.ok(height(end) > height(start) && outsideRoof(end.x, end.z) < 0.15, name);
    assert.ok(Math.abs(height(end) - roofLevel(end.x, end.z)) < 0.05, name);
  }
  assert.ok(outsideRoad('arcade', 1058.1, -1370.9) < -2);
  assert.ok(outsideRoad('arcade', 1059.8, -1365.8) < -2);
  assert.ok(nearestLoopPoint(822.2, -1306.8).away < 1);
});

test('the loop keeps its own surface where they leave it', () => {
  for (const [name, near] of [['park', s => s], ['sky', s => s], ['link', s => roadLength('link') - s], ['rampIn', s => s], ['rampIn', s => s + 40], ['rampOut', s => roadLength('rampOut') - s]]) for (let s = 0; s < 40; s++) for (const o of [-8, -4, 0, 4, 8]) {
    const a = beside(name, near(s), o), b = beside(name, near(s + 0.5), o);
    if (nearestLoopPoint(a.x, a.z).away < HALF + 1) assert.ok(Math.abs(height(a) - height(b)) < 0.12, `${name} ${s} m, ${o}`);
  }
});

test('they do not touch each other between junctions', () => {
  for (const name of ROAD_NAMES) for (let s = 45; s < roadLength(name) - 45; s++) {
    const { x, z } = resortFrame(name, s), hill = HILL_ROADS.includes(name);
    if (name === 'tunnel' && Math.hypot(x - 1187, z + 1593) < 40) continue;
    if (name === 'park' && Math.hypot(x - 1070, z + 1288) < 40) continue;
    for (const place of resortPlaces(x, z)) {
      const connecting = (a, b) => WORKSHOP_ROADS.includes(a) && (WORKSHOP_ROADS.includes(b) || b === 'arcade' || HILL_ROADS.includes(b));
      if (place.name !== name && !(hill && HILL_ROADS.includes(place.name)) && !connecting(name, place.name) && !connecting(place.name, name)) assert.ok(outsideOf(place) > halfOf(name) + 4, `${name} ${s} m and ${place.name}`);
    }
    // The ways in and out share the main road's asphalt before they leave it.
    if (name !== 'rampIn' && name !== 'rampOut') assert.ok(nearestLoopPoint(x, z).away > HALF + halfOf(name) + 4, `${name} ${s} m and the loop`);
  }
});

test('their asphalt counts as road, and only that', () => {
  for (const name of ALL) for (let s = 0; s < roadLength(name); s += 3) {
    for (const o of [0.2 - halfAt(name, s, -1), 0, halfAt(name, s, 1) - 0.2]) { const { x, z } = beside(name, s, o); assert.ok(loopClearance(x, z) < HALF && !isBesideRoads(x, z, 0.1), `${name} ${s} m`); }
  }
  for (let s = 380; s < 560; s += 10) for (const o of [-1, 1]) { const { x, z } = beside('tunnel', s, o * (RESORT_HALF + 4)); assert.ok(outsideSideRoads(x, z) > 3.5 && outsideSideRoads(x, z) < 4.5); }
  // Between the way up and the way down lies land.
  assert.ok(outsideResort(782.4, -1628) > 0.7 && isBesideRoads(782.4, -1628, 0.7));
});

test('the tunnels are known by place', () => {
  for (const [name, [from, to]] of Object.entries(TUNNELS)) for (let s = 0; s < roadLength(name); s += 2) {
    const { x, z } = resortFrame(name, s), found = tunnelAt(x, z);
    assert.equal(!!found, s >= from && s <= to || Object.keys(TUNNELS).some(other => other !== name && inTunnel(other, resortPlaces(x, z).find(p => p.name === other)?.s ?? -1) && outsideRoad(other, x, z) < 0.65), `${name} ${s} m`);
  }
  assert.equal(tunnelAt(1000, -1537), null);
});
