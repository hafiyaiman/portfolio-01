import assert from 'node:assert/strict';
import test from 'node:test';
import { BARRIER, BARRIERS_ON_ROOF, BENDS, CIRCUIT, CIRCUIT_FINISH, CIRCUIT_HALF, CIRCUIT_LENGTH, CIRCUIT_PAINT, circuitAt, CLIPS, CONES, inGate, LANE_HALF, outsideCircuitSolids, outsideTrack, RUN_UP, START_BOXES, TYRE_STACKS, ZONES } from './circuitLayout.ts';
import { barrierGeometry, coneGeometry, paintGeometry, tyreGeometry } from './roofCircuitModels.ts';
import { BACK_AFTER, makeCones, stepCones } from './roofCones.ts';
import { spotAt } from './parkingSpot.ts';
import { outsideRoof, PARKING_RAMP, roofLevel } from './roofDeck.ts';
import { HOUSES, outsideStripSolids, raisedBy, RISE, roofSurface, STRIP, WEST_RAMP } from './roofStrip.ts';
import { stripFloor, stripWalls } from './roofStripModels.ts';

test('the lap is one closed line without a jump or a kink', () => {
  for (let i = 0; i < CIRCUIT.length; i++) {
    const a = CIRCUIT[i], b = CIRCUIT[(i + 1) % CIRCUIT.length];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.3, `gap at ${a.s}`);
    assert.ok(a.tx * b.tx + a.tz * b.tz > 0.998, `kink at ${a.s}`);
  }
  assert.ok(CIRCUIT_LENGTH > 200 && new Set(BENDS.map(b => b.turn)).size === 2, 'bends both ways');
});

test('two cars fit side by side in every bend for drifting, after a run-up that does not make them too fast for it', () => {
  // From standstill 40 to 55 m give the 70 to 80 km/h at which a slide into the first bend holds. After 70 m cars ran wide.
  assert.ok(RUN_UP > 40 && RUN_UP < 55, `${RUN_UP} m`);
  for (const { from, to } of BENDS) for (const p of CIRCUIT) if (p.s >= from && p.s <= to) assert.ok(p.half * 2 >= 12, `${p.half * 2} m at ${p.x}, ${p.z}`);
});

test('the track keeps clear of the edge, the opening, the strip and its own other legs', () => {
  for (const p of CIRCUIT) {
    assert.ok(outsideRoof(p.x, p.z) < -p.half - 0.5 && raisedBy(p.x, p.z) === 0 && outsideStripSolids(p.x, p.z) > p.half, `${p.x}, ${p.z}`);
    for (const q of CIRCUIT) { const along = Math.abs(p.s - q.s); if (Math.min(along, CIRCUIT_LENGTH - along) > 45) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > p.half + q.half + 2); }
  }
  assert.ok(CIRCUIT_HALF > LANE_HALF);
});

test('nothing solid stands on the track, off the deck or in a way in', () => {
  for (const { x, z } of [...BARRIERS_ON_ROOF, ...TYRE_STACKS]) assert.ok(outsideTrack(x, z) > 0.6 && outsideRoof(x, z) < -0.6 && !inGate(x, z) && raisedBy(x, z) === 0, `${x}, ${z}`);
  for (const [x, z] of CONES) assert.ok(outsideTrack(x, z) > 0.2 && outsideRoof(x, z) < -0.5 && !inGate(x, z) && raisedBy(x, z) === 0);
});

test('the bends link: long enough to settle a slide, and a short way between opposite ones', () => {
  assert.deepEqual(BENDS.map(b => b.turn), [-1, 1, -1]);
  for (const [i, b] of BENDS.entries()) {
    assert.ok(b.radius >= 13 && b.radius <= 20 && b.to - b.from > 20, `bend ${i}`);
    if (i) { const way = b.from - BENDS[i - 1].to; assert.ok(way >= 6 && way <= 12, `${way} m before bend ${i}`); }
  }
  assert.ok(CIRCUIT_FINISH > BENDS[2].to && CIRCUIT_FINISH < BENDS[2].to + 3);
});

test('zones lie outside in the bends and clips inside', () => {
  for (const { from, to, side } of ZONES) assert.ok(BENDS.some(b => b.from < from && b.to > to && b.turn === -side));
  for (const { s, side } of CLIPS) assert.ok(BENDS.some(b => b.from < s && b.to > s && b.turn === side));
});

test('both cars of a run stand free, apart and on level ground, and the way in to every box is open', () => {
  const { lead, chase } = START_BOXES;
  assert.ok(Math.hypot(lead.x - chase.x, lead.z - chase.z) > 9);
  for (const { x, z, tx, tz } of [lead, chase]) for (const along of [-2.6, 0, 2.6]) for (const aside of [-1.2, 1.2]) {
    const px = x + tx * along - tz * aside, pz = z + tz * along + tx * aside;
    assert.ok(outsideRoof(px, pz) < -1 && outsideCircuitSolids(px, pz) > 1 && outsideStripSolids(px, pz) > 1 && raisedBy(px, pz) === 0 && CONES.every(([a, b]) => Math.hypot(a - px, b - pz) > 0.5), `${px}, ${pz}`);
    assert.ok(Math.abs(roofLevel(px, pz) - roofLevel(x, z)) < 0.05);
  }
});

test('a car gets from the west entrance to the other ways in, the start and the middle without passing a barrier', () => {
  const step = 0.5, free = (x, z) => outsideRoof(x, z) < -1.4 && outsideCircuitSolids(x, z) > 1.4 && outsideStripSolids(x, z) > 1.4;
  const seen = new Set(['874.5,-1590']), open = [[874.5, -1590]];
  while (open.length) {
    const [x, z] = open.pop();
    for (const [a, b] of [[step, 0], [-step, 0], [0, step], [0, -step]]) { const next = [x + a, z + b], key = String(next); if (seen.has(key) || !free(...next)) continue; seen.add(key); open.push(next); }
  }
  for (const [name, x, z] of [['east entrance', 948, -1583], ['ramp from below', 961, -1638], ['foot of the strip ramp', 876.5, -1628], ['start', 957, -1621.5], ['middle of the bowl', 909, -1602], ['waiting place', 990, -1625]]) assert.ok(seen.has(`${x},${z}`), name);
  const { x, z } = circuitAt(CIRCUIT_FINISH + 5);
  assert.ok(free(x, z));
});

test('the strip lies above the deck, with a ramp at its west end that starts and ends level', () => {
  const west = (WEST_RAMP.from + WEST_RAMP.to) / 2, back = STRIP.front - 6;
  assert.ok(raisedBy(west, WEST_RAMP.foot - 0.01) < 0.01 && Math.abs(raisedBy(west, WEST_RAMP.top + 0.01) - RISE) < 0.01);
  assert.ok(raisedBy(910, back) === RISE && raisedBy(910, STRIP.front + 1) === 0 && raisedBy(STRIP.east + 0.1, back) === 0);
  // Its floor is where the cars are put. Slivers along the border of two levels say nothing.
  const { array } = stripFloor().attributes.position;
  for (let i = 0; i < array.length; i += 9) {
    const [x, y, z] = [0, 1, 2].map(k => (array[i + k] + array[i + 3 + k] + array[i + 6 + k]) / 3);
    const area = Math.abs((array[i + 3] - array[i]) * (array[i + 8] - array[i + 2]) - (array[i + 5] - array[i + 2]) * (array[i + 6] - array[i])) / 2;
    if (area > 0.05) assert.ok(Math.abs(y - roofSurface(x, z)) < 0.02, `${x}, ${z}: ${y - roofSurface(x, z)}`);
  }
  for (const { x, z, long, deep } of HOUSES) for (const i of [-1, 1]) for (const j of [-1, 1]) assert.ok(outsideRoof(x + i * long / 2, z + j * deep / 2) < -0.5, `house at ${x}, ${z}`);
});

test('the ramp from the levels below comes up beside the end of the strip, and the middle of the deck is closed', () => {
  assert.ok(PARKING_RAMP.foot === STRIP.east && PARKING_RAMP.z + PARKING_RAMP.half < STRIP.front);
  for (let x = PARKING_RAMP.foot + 3; x < PARKING_RAMP.top - 3; x += 3) assert.ok(outsideRoof(x, PARKING_RAMP.z) > 2.5);
  for (let x = 942; x < 985; x += 3) for (let z = -1626; z < -1604; z += 3) assert.ok(outsideRoof(x, z) < 0, `${x}, ${z}`);
});

test('a car on the strip is put back on the strip, clear of its walls', () => {
  for (let x = 860; x < 936; x += 7) for (const z of [-1633, -1638, -1645]) {
    if (outsideRoof(x, z) > -1) continue;
    const spot = spotAt({ x, y: roofSurface(x, z) + 0.5, z }, { x: 1, z: 0 });
    assert.ok(spot?.roof && outsideStripSolids(spot.x, spot.z) >= 2.4 && raisedBy(spot.x, spot.z) > 0, `${x}, ${z}: ${JSON.stringify(spot)}`);
  }
});

test('a car put back on the deck stands clear of the barriers', () => {
  for (const { x, z, tx, tz } of [...BARRIERS_ON_ROOF, ...TYRE_STACKS]) {
    const spot = spotAt({ x, y: roofLevel(x, z) + 0.5, z }, { x: tx, z: tz });
    assert.ok(spot?.roof && outsideCircuitSolids(spot.x, spot.z) >= 2.4 && Math.hypot(spot.x - x, spot.z - z) < 8);
  }
});

test('a cone flies off when hit, comes to rest on the deck and is put back', () => {
  const cones = makeCones(), hit = cones.find(({ home: { x, z } }) => x > 890 && x < 935 && outsideRoof(x, z) < -4 && outsideCircuitSolids(x, z) > 1.5), { x, y, z } = hit.home, car = { position: [x, y + 0.5, z - 1], rotation: [0, 0, 0, 1], velocity: [0, 0, 12] };
  assert.equal(stepCones(cones, [{ ...car, position: [x, y - 6, z] }], 1 / 60), false, 'a car on the ramp below touches nothing');
  assert.ok(stepCones(cones, [car], 1 / 60) && hit.down !== null);
  for (let t = 0; t < 10; t += 1 / 60) stepCones(cones, [], 1 / 60);
  assert.ok(hit.position.distanceTo(hit.home) > 1 && hit.velocity.length() < 0.2 && Math.abs(hit.position.y - roofLevel(hit.position.x, hit.position.z)) < 0.25);
  for (let t = 0; t < BACK_AFTER; t += 1 / 60) stepCones(cones, [], 1 / 60);
  assert.ok(hit.down === null && hit.position.equals(hit.home));
});

test('every face looks outwards', () => {
  for (const [name, made] of Object.entries({ barrier: barrierGeometry(), cone: coneGeometry(), paint: paintGeometry(), floor: stripFloor(), walls: stripWalls() })) {
    const p = made.attributes.position.array, n = made.attributes.normal.array;
    for (let i = 0; i < p.length; i += 9) {
      const u = [0, 1, 2].map(k => p[i + 3 + k] - p[i + k]), v = [0, 1, 2].map(k => p[i + 6 + k] - p[i + k]);
      const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (Math.hypot(...c) > 1e-6) assert.ok(c[0] * n[i] + c[1] * n[i + 1] + c[2] * n[i + 2] > 0, `${name} ${i / 9}`);
    }
  }
  assert.ok(tyreGeometry().attributes.position.count > 100 && CIRCUIT_PAINT.length && BARRIER.high < 1.2);
});
