import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH } from './climb.ts';
import { DRIVE_FROM, outsideYard, yardAt } from './hotelDrive.ts';
import { BAYS, BEDS, GARDENS, GATE_ISLANDS, GATES, ISLANDS, outsideSolids, PAVED_ISLAND, pictureAt, PLAZA, sameSide, SCREEN, segmentsOf, terraceAt, tickerAt, WALLS } from './papanSuhu.ts';
import { YARD_LINES } from './resortLines.ts';
import { BARRIERS, halfAt, resortFrame } from './resortRoads.ts';
import { areaAt, START_POINTS } from './route.ts';
import { outsideSideRoads } from './sideRoads.ts';
import { papanSuhuPlace } from './track.ts';

const { origin, across, front } = papanSuhuPlace();

test('the screen stands where the map has "Big Screen (SUHU)", north of the car park', () => {
  // The pin, turned into the game's metres.
  assert.ok(Math.hypot(origin.x - 889.3, origin.z + 1529.8) < 14, `${origin.x}, ${origin.z}`);
  for (const a of [-SCREEN.width / 2, 0, SCREEN.width / 2]) { const past = outsideYard(origin.x + across.x * a, origin.z + across.z * a); assert.ok(past > 3 && past < 14, `${a}: ${past}`); }
});

test('it looks south over the car park, as in the photo taken there', () => {
  // South is +z.
  assert.ok(front.z > 0.97 && Math.abs(front.x) < 0.22, `${front.toArray()}`);
  assert.ok(Math.abs(across.dot(front)) < 1e-9 && Math.abs(new Vector3(0, 1, 0).cross(front).dot(across) - 1) < 1e-6);
  // From where the photo was taken, known to about ten metres, it stands to the north by west.
  const x = origin.x - 887.3, z = origin.z + 1502, bearing = Math.atan2(x, -z) * 180 / Math.PI;
  assert.ok(bearing > -20 && bearing < 2, `${bearing}`);
});

/** Corners of a parked car's bay. */
const corners = ({ x, z, ax, az }) => [[2.4, 1.2], [2.4, -1.2], [-2.4, 1.2], [-2.4, -1.2]].map(([a, b]) => [x + ax * a - az * b, z + az * a + ax * b]);
const inWorld = line => line.map(([u, v]) => yardAt(u, v));
/** Metres from a line of places. */
const from = (line, x, z) => Math.min(...line.slice(1).map((b, i) => { const a = line[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(a.x + dx * t - x, a.z + dz * t - z); }));
/** Places every half metre along a line. */
const along = line => line.slice(1).flatMap((b, i) => { const a = line[i], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2); return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n })); });

// Middles of the roads round the car park and of its aisles on OpenStreetMap, in metres along the rows and across them.
const ROUND = [
  [[-10.5, 38.5], [-5, 40.5], [35.1, 39.7], [91.3, 39.4], [103, 43.3], [112.4, 50.8], [120.4, 62.8], [133.7, 92.8], [142, 103]],
  [[160.1, -32.4], [171.1, -10.3], [176.1, 0.7], [178.9, 22.1], [177.9, 43.7], [173.8, 57], [171, 66], [165.7, 78.2], [159.2, 88.2], [142, 103]],
  [[133.7, 92.8], [142.1, 89.1], [151.9, 80.9], [157.2, 56.8], [150.4, 30.9], [148.2, 14.3], [148.4, 8.3], [151.4, -4.7], [153.9, -11]],
  // Round the paved island, as the owner drew it: the map's straight line from Genting Grand crosses that.
  [[160.1, -32.4], [154.6, -33.4], [140.8, -27.6], [133.7, -23.6], [130.1, -18.6], [126.8, -11.7], [114.2, -7.9], [91.5, -4.6], [-2, -3.2], [-9.3, 1.5]],
  [[-9.3, 1.5], [-15.5, 7.8], [-18.5, 13.5], [-13.6, 34.6], [-10.5, 38.5]],
  [[173.8, 57], [167.7, 60.8], [162.5, 61], [157.2, 56.8]],
  [[153.9, -11], [159.1, -12.7], [165, -12.9], [171.1, -10.3]],
].map(inWorld);
/** The aisles as the map has them, moved by at most a metre to the middle between the rows. */
const AISLES = [
  [[2, 9.6], [143, 13.15], [148.4, 13.8]], [[3, 28.8], [92, 29.4], [150.4, 30.9]], [[118.6, 49], [145, 48.3], [152, 48.3]], [[96.4, 29.6], [107.3, 38.5], [118.6, 49], [125.9, 62.9], [131.3, 66.4], [149.5, 66.4], [154, 66.4]],
  [[3, 28.8], [-2.4, 26.6], [-5, 18.7], [-1.2, 11], [2, 9.6]],
].map(inWorld);

test('white bays stand in rows on both sides of the aisles, free of hedges, gardens and each other', () => {
  assert.ok(BAYS.length >= 150 && BAYS.length <= 330, `${BAYS.length}`);
  BAYS.forEach((bay, i) => {
    for (const [x, z] of corners(bay)) {
      assert.ok(outsideYard(x, z) < -0.5, `bay ${i} at ${x}, ${z}`);
      assert.ok(outsideSolids(x, z) > 0.29, `bay ${i}: ${outsideSolids(x, z)} m to a hedge`);
      for (const line of AISLES.slice(0, 4)) assert.ok(from(line, x, z) > 2.4, `bay ${i} in an aisle: ${from(line, x, z)}`);
      for (const line of ROUND) assert.ok(from(line, x, z) > 2.45, `bay ${i} on the road round the car park`);
    }
    BAYS.slice(i + 1).forEach(other => assert.ok(corners(bay).every(([x, z]) => Math.hypot(x - other.x, z - other.z) > 1.2), `bay ${i} in another`));
  });
});

test('the roads and aisles of the map are free, and every opening is 6 m wide', () => {
  // Half a car and a hand's breadth beside the map's lines, which run along one edge of some roads.
  for (const line of ROUND) for (const { x, z } of along(line)) assert.ok(outsideSolids(x, z) > 1.2, `${x}, ${z}: ${outsideSolids(x, z)}`);
  for (const line of AISLES) for (const { x, z } of along(line)) assert.ok(outsideSolids(x, z) > 2.35, `${x}, ${z}: ${outsideSolids(x, z)}`);
  for (const [u, v] of [[145.4, 13.3], [146.4, 30.9], [150.8, 48.5], [150.8, 66.4], [37, 19], [67.2, 19.6], [123.5, 21]]) { const { x, z } = yardAt(u, v); assert.ok(outsideSolids(x, z) > (u === 123.5 ? 2.45 : 3), `${u}, ${v}: ${outsideSolids(x, z)}`); }
});

test('the paved island stands free between the lane along the hotel, its link and the roads from Genting Grand', () => {
  const room = { front: 2.4, frontLink: 2.4, hotelFromGarden: 3, hotelFromGrand: 5, grand: 6 }, lines = Object.entries(YARD_LINES).map(([name, line]) => [name, line.map(([x, z]) => ({ x, z }))]);
  for (const { x, z } of along([...PAVED_ISLAND, PAVED_ISLAND[0]])) {
    for (const [name, line] of lines) assert.ok(from(line, x, z) >= (room[name] ?? 6), `${name}: ${from(line, x, z)}`);
    assert.ok(outsideYard(x, z) < -6 && Math.abs(outsideSolids(x, z)) < 0.01);
  }
  const m = PAVED_ISLAND.reduce((s, p) => ({ x: s.x + p.x / PAVED_ISLAND.length, z: s.z + p.z / PAVED_ISLAND.length }), { x: 0, z: 0 });
  assert.ok(outsideSolids(m.x, m.z) < -2.5 && !sameSide(yardAt(148, -16.8), yardAt(147, -30.2)));
  // All the other lines of the yard are free too.
  for (const [name, line] of lines) for (const p of along(line)) assert.ok(outsideSolids(p.x, p.z) > 1.2, `${name} at ${p.x}, ${p.z}: ${outsideSolids(p.x, p.z)}`);
});

test('a hedge runs all round the car park, open only to the road past Genting Grand', () => {
  // From the middle of the bays one gets out nowhere else.
  const round = ROUND.slice(0, 5).flatMap(along);
  for (const { x, z } of round.filter((_, i) => i % 6 === 0)) {
    const p = { x, z }, gates = [[37, 13], [80, 29], [100, 12], [133, 48.5], [136, 66.4], [60, 29], [10, 12]].map(([u, v]) => yardAt(u, v)).filter(q => sameSide(p, q));
    if (gates.length) assert.ok(from(ROUND[2], x, z) < 14 || from(ROUND[1], x, z) < 1, `open at ${x}, ${z}`);
  }
});

/** Where a car gets to from a place, with 2 m of room on every side. */
const reach = (start, stay = () => true) => {
  const STEP = 0.5, near = v => Math.round(v / STEP) * STEP, key = (x, z) => `${x},${z}`, free = (x, z) => outsideYard(x, z) < -2 && outsideSolids(x, z) > 2 && stay(x, z), seen = new Set(), queue = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) queue.push([near(start.x) + dx, near(start.z) + dz]);
  while (queue.length) { const [x, z] = queue.pop(); if (seen.has(key(x, z)) || !free(x, z)) continue; seen.add(key(x, z)); queue.push([x + STEP, z], [x - STEP, z], [x, z + STEP], [x, z - STEP]); }
  return ({ x, z }) => [-1, -0.5, 0, 0.5, 1].some(a => [-1, -0.5, 0, 0.5, 1].some(b => seen.has(key(near(x) + a, near(z) + b))));
};
/** One place in the middle of each aisle, and of each way out of the car park. */
const IN_AISLES = [[20, 10], [55, 11], [100, 12.4], [135, 13], [20, 29], [80, 29.2], [135, 30.5], [-5, 18.7], [135, 48.5], [122, 55], [140, 66.4]].map(([u, v]) => yardAt(u, v));

test('from every opening, from the way up and to the way down every aisle can be reached', () => {
  const doors = [[145.4, 13.3], [146.4, 30.9], [150.8, 48.5], [150.8, 66.4], [-12.5, 39.8], [-18.5, 13.5]];
  for (const [u, v] of doors) { const has = reach(yardAt(u, v)); for (const p of IN_AISLES) assert.ok(has(p), `from ${u}, ${v} to ${p.x}, ${p.z}`); }
});

test('the roads round the car park are open all the way round', () => {
  // Only the roads: not through the car park.
  const has = reach(yardAt(-18.5, 13.5), (x, z) => ROUND.some(line => from(line, x, z) < 5));
  for (const line of ROUND) for (const p of along(line)) if (outsideYard(p.x, p.z) < -3) assert.ok(has(p), `${p.x}, ${p.z}`);
});

test('hedges and gardens part two places, openings do not', () => {
  const at = (u, v) => yardAt(u, v);
  for (const [a, b] of [[[20, 6], [20, -4]], [[20, 15], [20, 22]], [[60, 33], [60, 41]], [[140, 37], [140, 43]], [[150, 14], [177, 14]], [[153, 88], [164, 84]]]) { assert.ok(!sameSide(at(...a), at(...b)), `${a} ${b}`); assert.ok(!sameSide(at(...b), at(...a))); }
  for (const [a, b] of [[[37, 14], [37, 26]], [[135, 48.5], [153, 48.5]], [[20, 12], [90, 13]]]) assert.ok(sameSide(at(...a), at(...b)), `${a} ${b}`);
  for (const { outline } of GARDENS) { const m = outline.reduce((s, p) => ({ x: s.x + p.x / outline.length, z: s.z + p.z / outline.length }), { x: 0, z: 0 }); assert.ok(outsideSolids(m.x, m.z) < 0.5); }
  for (const { line, half } of ISLANDS) assert.ok(Math.abs(outsideSolids(line[0].x, line[0].z) + half) < 1.2);
});

const onRoad = (road, s, aside = 0) => { const { x, z, rx, rz } = resortFrame(road, s); return { x: x + rx * aside, z: z + rz * aside }; };

test('beds and walls beside the hill lanes stand behind the kerbs and leave the lanes free', () => {
  assert.deepEqual(BEDS.map(({ name }) => name), ['lilies', 'conifers', 'bank']);
  for (const { name, outline } of BEDS) for (const { x, z } of outline) assert.ok(outsideSideRoads(x, z) > 0.3 && Math.abs(outsideSolids(x, z)) < 0.01, `${name} at ${x}, ${z}: ${outsideSideRoads(x, z)}`);
  for (const { road, line } of WALLS) for (const { x, z } of line) assert.ok(outsideSideRoads(x, z) > 0.5 && outsideSolids(x, z) < -0.19, `wall beside ${road} at ${x}, ${z}: ${outsideSideRoads(x, z)}`);
  for (const [road, from, to] of [['up', 2, 146], ['down', 6, 172], ['service', 2, 55], ['hill', 4, 112]]) for (let s = from; s < to; s++) { const { x, z } = onRoad(road, s); assert.ok(outsideSolids(x, z) >= 2.9, `${road} ${s}: ${outsideSolids(x, z)}`); }
});

test('walls stand along the lanes where the photos show them', () => {
  // Beside the footway up to the landing pad, round the hill side of the service lane, and white ones up to the roof.
  for (const [road, side, from, to, out] of [['up', 1, 83, 117, 2.95], ['service', -1, 4, 41, 0.62], ['down', 1, 90, 94, 0.62], ['roofEast', 1, 13, 36, 0.62], ['roofEast', -1, 13, 36, 0.62]]) for (let s = from; s <= to; s++) { const { x, z } = onRoad(road, s, side * (halfAt(road, s, side) + out)); assert.ok(outsideSolids(x, z) < 0, `${road} ${s}: ${outsideSolids(x, z)}`); }
});

test('a bed parts the way up from the way down', () => {
  for (const [up, down] of [[140, 22], [130, 44], [120, 50], [100, 60], [80, 72], [45, 122], [30, 142], [15, 158]]) assert.ok(!sameSide(onRoad('up', up), onRoad('down', down)), `${up}, ${down}`);
  for (const [a, b] of [[24, 80], [30, 74]]) assert.ok(!sameSide(onRoad('down', a), onRoad('down', b)));
});

test('barriers close three roads from kerb to kerb, and islands part the lanes to the roof', () => {
  assert.deepEqual(GATES.map(({ road }) => road).sort(), Object.keys(BARRIERS).sort());
  for (const [road, s] of Object.entries(BARRIERS)) {
    for (let a = -halfAt(road, s, -1); a <= halfAt(road, s, 1); a += 0.2) { const { x, z } = onRoad(road, s, a); assert.ok(outsideSolids(x, z) < -0.05, `${road} is open ${a} m from its middle`); }
  }
  for (const { road, from, to, aside, half } of GATE_ISLANDS) for (let s = from + 1; s < to - 1; s++) {
    assert.ok(outsideSolids(...Object.values(onRoad(road, s, aside))) < -half + 0.1);
    // Room for a car on either hand.
    for (const side of [1, -1]) assert.ok(halfAt(road, s, side) - side * aside - half > 2.9, `${road} ${s}`);
  }
});

test('walls along the outer side of a road and barriers part no lanes: a car beyond them still belongs to its road', () => {
  for (const [road, s, side] of [['hill', 27, 1], ['hill', 12, -1], ['up', 18, 1], ['down', 130, 1], ['service', 20, 1]]) assert.ok(sameSide(onRoad(road, s, side * (halfAt(road, s, side) + 6)), onRoad(road, s)), `${road} ${s}`);
  for (const [road, s] of Object.entries(BARRIERS)) assert.ok(sameSide(onRoad(road, s + 1.5, 2), onRoad(road, s - 4, 2)), road);
});

test('the start point is on the loop before the ramp', () => {
  const { distance, label } = START_POINTS.papanSuhu, before = CLIMB_LENGTH + DRIVE_FROM - distance;
  assert.equal(label, 'Papan Suhu');
  assert.ok(before > 15 && before < 80, `${before}`);
  assert.equal(areaAt(distance), 'Genting Highlands');
});

test('the screen changes its picture every 8 seconds, or never for who wants less motion', () => {
  assert.deepEqual([0, 7.9, 8, 16, 24].map(s => pictureAt(s * 1000, false)), [0, 0, 1, 2, 0]);
  assert.equal(pictureAt(17_000, true), 0);
});

test('the board has the proportions of the real one: a 16 m box over people, twice as wide as high inside', () => {
  const { width, bottom, top, frame, board } = SCREEN;
  assert.ok(Math.abs(frame.width - 16.1) < 0.5, 'width from the air');
  assert.ok(frame.bottom - PLAZA.level > 2.3 && frame.bottom - PLAZA.level < 2.8, 'people walk below it');
  assert.ok(frame.top - frame.bottom > 9 && frame.top - frame.bottom < 10.2);
  assert.ok(width / (top - bottom) > 1.9 && width / (top - bottom) < 2.15);
  assert.ok(bottom - frame.bottom > 1.4 && top < frame.top && width < frame.width, 'a deep strip below, a thin rim round the rest');
  assert.ok(board.bottom === frame.top && board.width / frame.width > 0.15 && board.width / frame.width < 0.2);
});

test('the land is level under the plaza and untouched away from it', () => {
  const at = (a, b) => terraceAt(origin.x + across.x * a + front.x * b, origin.z + across.z * a + front.z * b);
  for (const a of [-PLAZA.side, 0, PLAZA.side]) for (const b of [PLAZA.back, 0, PLAZA.front]) { assert.equal(at(a, b).share, 1, `${a}, ${b}`); assert.ok(at(a, b).level < origin.y + PLAZA.level); }
  assert.equal(at(30, 0).share, 0);
  assert.equal(at(0, -20).share, 0);
});

test('numbers burn as seven bars, and the running text stands still for who wants less motion', () => {
  assert.deepEqual(segmentsOf('1'), [false, true, true, false, false, false, false]);
  assert.ok(segmentsOf('8').every(Boolean) && !segmentsOf(' ').some(Boolean));
  assert.equal(new Set(Array.from('0123456789C', s => segmentsOf(s).join())).size, 11);
  assert.equal(tickerAt(123_456, 32, true), 0);
  for (const now of [0, 5000, 1_798_366_160_019]) { const share = tickerAt(now, 32, false); assert.ok(share >= 0 && share < 1); }
  assert.ok(tickerAt(6000, 32, false) > tickerAt(5000, 32, false));
});
