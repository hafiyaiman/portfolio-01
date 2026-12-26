import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { CABIN_GAP, CABIN_REACH, CABIN_SPEED, cableLoop, GAUGE } from './cableCar.ts';
import { cabinGeometry, STATION, stationGeometry, towerGeometry } from './cableCarModels.ts';
import { CABLE_LINES } from './cableCarLines.mjs';

const loops = CABLE_LINES.map(line => ({ ...line, loop: cableLoop(line) }));
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('both cable cars run, as long as the real ones', () => {
  assert.deepEqual(loops.map(l => l.name), ['Awana Skyway', 'Genting Skyway']);
  // 2.6 km without the part inside the shopping centre, and 3.4 km.
  for (const [i, metres] of [2570, 3330].entries()) assert.ok(Math.abs(loops[i].loop.length - metres) < 90, `${loops[i].name}: ${loops[i].loop.length} m`);
  assert.ok(Math.abs(loops[0].loop.cabins - 99) < 6, `${loops[0].loop.cabins} cabins, 99 in reality`);
});

test('cabins never jump, keep their speed and face the way they go', () => {
  for (const { name, loop } of loops) for (const start of [0, 1e6 + 0.3]) {
    let last = loop.cabinAt(3, start);
    const round = 2 * (loop.length + Math.PI * GAUGE / 2) / CABIN_SPEED;
    for (let t = 0.1; t < round; t += 0.1) {
      const now = loop.cabinAt(3, start + t), dx = now.x - last.x, dz = now.z - last.z, flat = Math.hypot(dx, dz);
      assert.ok(flat > 0.5 && flat < 0.7 && Math.abs(now.y - last.y) < 0.75, `${name} at ${t}: ${flat} m aside, ${now.y - last.y} m up`);
      assert.ok((dx * now.dx + dz * now.dz) / flat > 0.98, `${name} looks away at ${t}`);
      assert.ok(Math.abs(Math.hypot(now.dx, now.dz) - 1) < 1e-6);
      last = now;
    }
  }
});

test('cabins keep their distance and use both ropes', () => {
  for (const { name, loop } of loops) {
    const all = Array.from({ length: loop.cabins }, (_, i) => loop.cabinAt(i, 12345.6));
    all.forEach((p, i) => all.slice(i + 1).forEach(q => assert.ok(apart(p, q) > GAUGE * 0.8, `${name}: ${apart(p, q)} m`)));
    all.forEach((p, i) => { const gap = apart(p, all[(i + 1) % all.length]); assert.ok(gap > 5 && gap < CABIN_GAP * 1.4, `${name}: ${gap} m to the next`); });
    const [up, down] = [1, -1].map(way => all.filter(({ dx, dz }) => (dx * loop.spans[0].dx + dz * loop.spans[0].dz) * way > 0).length);
    assert.ok(Math.abs(up - down) < 4, `${up} up, ${down} down`);
  }
});

test('towers have believable heights', () => {
  for (const { name, stops } of CABLE_LINES) stops.forEach(({ foot, rope, station }, i) => {
    assert.ok(rope - foot > (station ? STATION.floor + 1 : 12) && rope - foot < 62, `${name} ${i}: ${rope - foot} m`);
    assert.ok([foot, rope].every(Number.isFinite));
  });
});

test('models are light, and closed parts face outwards', () => {
  const cabin = cabinGeometry(), models = [[cabin, 420], [towerGeometry(20), 900], [towerGeometry(50), 1000], [stationGeometry(22, [-1], '#fff'), 900]];
  for (const [geometry, most] of models) {
    const { position, normal, color } = geometry.attributes, triangles = geometry.index.count / 3;
    assert.ok(triangles < most, `${triangles} triangles`);
    assert.ok(position.count === normal.count && position.count === color.count);
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    let volume = 0;
    for (let i = 0; i < geometry.index.count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, geometry.index.getX(i + k)));
      assert.ok(Number.isFinite(a.x + b.y + c.z));
      volume += a.dot(b.cross(c)) / 6;
    }
    assert.ok(volume > 0, `${volume} m3`);
  }
  cabin.computeBoundingBox();
  assert.ok(-cabin.boundingBox.min.y <= CABIN_REACH && -cabin.boundingBox.min.y > CABIN_REACH - 0.3, 'its floor is where the towers were planned for');
});
