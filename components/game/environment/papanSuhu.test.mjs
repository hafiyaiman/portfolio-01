import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CLIMB_LENGTH } from './climb.ts';
import { DRIVE_FROM, outsideYard, yardAt } from './hotelDrive.ts';
import { BAYS, ISLANDS, pictureAt, SCREEN, TENTS } from './papanSuhu.ts';
import { areaAt, START_POINTS } from './route.ts';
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
/** Metres from a line of places. */
const from = (line, x, z) => Math.min(...line.slice(1).map((b, i) => { const a = line[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(a.x + dx * t - x, a.z + dz * t - z); }));

test('white bays stand in rows on both sides of the aisles, free of hedges, tents and each other', () => {
  assert.ok(BAYS.length > 100 && BAYS.length < 260, `${BAYS.length}`);
  BAYS.forEach((bay, i) => {
    for (const [x, z] of corners(bay)) {
      assert.ok(outsideYard(x, z) < -0.5, `bay ${i} at ${x}, ${z}`);
      for (const { line, half } of ISLANDS) assert.ok(from(line, x, z) > half + 0.05, `bay ${i} in a hedge`);
      for (const { u, v, long, deep } of TENTS) { const p = yardAt(u, v), q = yardAt(u + 1, v), ux = q.x - p.x, uz = q.z - p.z, a = (x - p.x) * ux + (z - p.z) * uz, b = (x - p.x) * uz - (z - p.z) * ux; assert.ok(Math.abs(a) > long / 2 || Math.abs(b) > deep / 2, `bay ${i} under a tent`); }
    }
    BAYS.slice(i + 1).forEach(other => assert.ok(corners(bay).every(([x, z]) => Math.hypot(x - other.x, z - other.z) > 1.2), `bay ${i} in another`));
  });
});

test('a car can drive from the ramp round the car park, along the aisles and past the hotel', () => {
  // A walk over a grid of places at least 2 m from hedges, tents and the edge.
  const free = (x, z) => outsideYard(x, z) < -2 && ISLANDS.every(({ line, half }) => from(line, x, z) > half + 2);
  const seen = new Set(), queue = [[799, -1598]];
  while (queue.length) { const [x, z] = queue.pop(), key = `${x},${z}`; if (seen.has(key) || !free(x, z)) continue; seen.add(key); queue.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]); }
  for (const [u, v] of [[60, 40], [60, 9], [60, 26], [60, -0.7], [148, 20], [6, 15]]) { const p = yardAt(u, v); assert.ok(seen.has(`${Math.round(p.x)},${Math.round(p.z)}`), `${u}, ${v}`); }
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
