import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { CAR_IDS } from '../../garage/cars.ts';
import { TIFFIN_HEIGHT, tiffinGeometry } from './tiffin.ts';
import { ROOFS, UMBRELLA_WIDE, umbrellaGeometry } from './umbrella.ts';
import { MONKEY_LONG, monkeyGeometry } from './monkey.ts';
import { DURIAN_LONG, durianGeometry } from './durian.ts';
import { BOARD_AREA, DUMMY_HIGH, dummyGeometry, HAT_AREA, PLATE_AREA, SACK_AREA, SHIRT_AREA, STRAW_AREA, TROUSERS_AREA, WHEEL, wheelGeometry, WHEELS } from './dummy.ts';
import { glassGeometry, spillGeometry } from './spill.ts';
import { bob, popSize } from './../packPop.ts';
import { PACK } from '../packRules.ts';
import { PACK_ROWS } from './../packRows.ts';
import { boxPhase } from './../boxPhase.ts';

/** Its size in its first shape. */
const closed = geometry => new Box3().setFromBufferAttribute(geometry.attributes.position);
const triangles = geometry => geometry.index.count / 3;
const outward = geometry => {
  const { position, normal } = geometry.attributes;
  let sum = 0;
  for (let i = 0; i < position.count; i++) sum += Math.sign(position.getX(i) * normal.getX(i) + position.getZ(i) * normal.getZ(i));
  return sum / position.count;
};

test('the tiffin is 0.8 m tall, has at most 1500 triangles, a picture on every part, and can open', () => {
  const geometry = tiffinGeometry(), { min, max } = closed(geometry);
  assert.ok(triangles(geometry) <= 1500, `${triangles(geometry)}`);
  assert.equal(TIFFIN_HEIGHT, 0.8);
  assert.ok(Math.abs(min.y) < 0.02 && Math.abs(max.y - 0.8) < 0.03, `${max.y}`);
  assert.ok(geometry.attributes.uv && geometry.morphAttributes.position[0].count === geometry.attributes.position.count);
  assert.ok(outward(geometry) > 0.3, 'its faces look outwards');
});

test('a tin stands out: as tall as a car when near, and seldom smaller on the screen when far', () => {
  assert.ok(TIFFIN_HEIGHT * popSize(8) >= 1.4 && TIFFIN_HEIGHT * popSize(8) <= 1.7);
  // Seen from 100 m it looks at least as tall as a tin of 0.8 m does from 30 m.
  assert.ok(popSize(100) / 100 >= 1 / 30, `${popSize(100)}`);
  for (let d = 1; d < 420; d++) assert.ok(popSize(d) >= popSize(d - 1));
  {
    const { min, max } = closed(tiffinGeometry()), wide = Math.max(max.x - min.x, max.z - min.z) * popSize(1000);
    for (const { across } of PACK_ROWS) for (let i = 1; i < across.length; i++) assert.ok(wide < across[i] - across[i - 1], 'those side by side stay apart');
  }
});

test('it floats up and down, never down to the road, and those of a row take turns', () => {
  const heights = box => Array.from({ length: 200 }, (_, i) => bob(i / 20, box));
  for (const box of [0, 1, 2, 3]) assert.ok(Math.min(...heights(box)) > -0.2 && Math.max(...heights(box)) > 0.1);
  assert.notEqual(bob(1, 0), bob(1, 1));
});

test('the umbrella is 2.4 m wide and stands on the roof of every car', () => {
  const geometry = umbrellaGeometry(), { min } = closed(geometry), { position } = geometry.attributes;
  const reach = Math.max(...Array.from({ length: position.count }, (_, i) => Math.hypot(position.getX(i), position.getZ(i))));
  assert.ok(Math.abs(2 * reach - UMBRELLA_WIDE) < 0.05, `${2 * reach}`);
  assert.equal(UMBRELLA_WIDE, 2.4);
  assert.equal(geometry.groups.length, 2, 'cloth, and what holds it');
  assert.ok(Math.abs(min.y) < 0.02);
  for (const id of CAR_IDS) assert.ok(ROOFS[id] > 1.2 && ROOFS[id] < 1.7, id);
});

test('a pack opens on touch, is gone after 0.3 s and comes back', () => {
  const taken = { row: 1, box: 2, back: 5000 };
  assert.equal(boxPhase(null, null, 1000), 0);
  assert.equal(boxPhase(null, 1000, 1150), 0.5, 'touched here, not confirmed yet');
  assert.equal(boxPhase(null, 1000, 1400), 1);
  assert.equal(boxPhase(null, 1000, 2100), 0, 'the server said no');
  assert.equal(boxPhase(taken, null, 1150), 0.5, 'taken by another at 1000');
  assert.equal(boxPhase(taken, 900, 1150), 250 / 300, 'the touch counts, not the answer');
  assert.equal(boxPhase(taken, 900, 4999), 1);
  assert.equal(boxPhase(taken, 900, 5000), 0, 'back by the clock');
  assert.equal(boxPhase({ ...taken, back: 100 }, null, 2 ** 32 - 3000), 1, 'while the clock begins again at 0');
});

test('the monkey is about 0.6 m from nose to rump, stands on the road, looks ahead and gallops', () => {
  const geometry = monkeyGeometry(), { min, max } = closed(geometry), { position } = geometry.attributes, [second] = geometry.morphAttributes.position;
  assert.ok(MONKEY_LONG > 0.55 && MONKEY_LONG < 0.7);
  assert.ok(triangles(geometry) <= 3000, `${triangles(geometry)}`);
  assert.ok(Math.abs(min.y) < 0.03 && max.y > 0.35 && max.y < 0.75, `${min.y} to ${max.y}`);
  // Its tail is as long as itself.
  assert.ok(max.z > 0.3 && min.z < -0.6, `${min.z} to ${max.z}`);
  assert.ok(geometry.attributes.uv && geometry.attributes.color);
  let lowest = Infinity, moved = 0;
  for (let i = 0; i < position.count; i++) { lowest = Math.min(lowest, second.getY(i)); moved = Math.max(moved, Math.abs(second.getZ(i) - position.getZ(i))); }
  assert.ok(Math.abs(lowest) < 0.05 && moved > 0.2, 'its legs reach out and gather');
});

test('the tea lies flat, 3 m wide, with a glass on its side', () => {
  const { min, max } = closed(spillGeometry());
  assert.ok(max.x - min.x >= PACK.spillWide && max.x - min.x < PACK.spillWide + 0.8 && max.y - min.y < 0.03);
  assert.ok(spillGeometry().attributes.normal.getY(0) > 0.9);
  const glass = closed(glassGeometry());
  assert.ok(Math.abs(glass.min.y) < 0.01 && glass.max.x - glass.min.x > glass.max.y, 'it lies');
  // Drawn in one shape only.
  for (const geometry of [spillGeometry(), glassGeometry()]) assert.deepEqual(geometry.morphAttributes, {});
});

test('the durian is 0.9 m long, lies across the road, and has real spikes and a stem', () => {
  const geometry = durianGeometry(), { min, max } = closed(geometry), { position } = geometry.attributes;
  assert.equal(DURIAN_LONG, 0.9);
  assert.ok(triangles(geometry) <= 4000, `${triangles(geometry)}`);
  assert.ok(max.x - min.x > 0.85 && max.x - min.x < 1.1, `${max.x - min.x}`);
  // It rolls about x, so it is round there.
  assert.ok(Math.abs((max.y - min.y) - (max.z - min.z)) < 0.06 && max.y - min.y > 0.6 && max.y - min.y < 0.85, `${max.y - min.y}`);
  // Tips stand well out of the husk between them.
  const away = Array.from({ length: position.count }, (_, i) => [Math.abs(position.getX(i)), Math.hypot(position.getY(i), position.getZ(i))]).filter(([x]) => x < 0.1).map(([, r]) => r);
  assert.ok(Math.max(...away) - Math.min(...away) > 0.05, `${Math.max(...away) - Math.min(...away)}`);
  assert.ok(geometry.attributes.uv && geometry.attributes.color);
  assert.deepEqual(geometry.morphAttributes, {});
  assert.ok(outward(geometry) > 0.3);
});

test('the dummy sits on a cart as large as a small car, on four wheels, with a picture on every part', () => {
  const geometry = dummyGeometry(), { min, max } = closed(geometry), wheel = wheelGeometry(), round = closed(wheel), { uv } = geometry.attributes;
  assert.ok(triangles(geometry) + 4 * triangles(wheel) <= 7000, `${triangles(geometry)} and ${triangles(wheel)}`);
  assert.ok(Math.abs(max.y - DUMMY_HIGH) < 0.06 && min.y > 0.15 && min.y < WHEEL, `${min.y} to ${max.y}`);
  assert.ok(max.x - min.x > 1.6 && max.x - min.x < 2.4 && max.z - min.z > 2.2 && max.z - min.z < 2.7, `${max.x - min.x} by ${max.z - min.z}`);
  assert.ok(Math.abs(round.max.y - WHEEL) < 0.01 && Math.abs(round.min.y + WHEEL) < 0.01, 'its wheels touch the road');
  assert.equal(WHEELS.length, 4);
  const areas = [BOARD_AREA, STRAW_AREA, SACK_AREA, SHIRT_AREA, TROUSERS_AREA, HAT_AREA, PLATE_AREA], used = new Set();
  for (let i = 0; i < uv.count; i++) {
    const at = areas.findIndex(([u0, u1, v0, v1]) => uv.getX(i) >= u0 - 1e-5 && uv.getX(i) <= u1 + 1e-5 && uv.getY(i) >= v0 - 1e-5 && uv.getY(i) <= v1 + 1e-5);
    assert.ok(at >= 0, `${uv.getX(i)}, ${uv.getY(i)} is no part of the picture`);
    used.add(at);
  }
  assert.equal(used.size, areas.length);
  assert.deepEqual([geometry.morphAttributes, wheel.morphAttributes], [{}, {}]);
});
