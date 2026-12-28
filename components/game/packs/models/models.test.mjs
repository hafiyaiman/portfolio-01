import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { CAR_IDS } from '../../garage/cars.ts';
import { TIFFIN_HEIGHT, tiffinGeometry } from './tiffin.ts';
import { ROOFS, UMBRELLA_WIDE, umbrellaGeometry } from './umbrella.ts';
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
