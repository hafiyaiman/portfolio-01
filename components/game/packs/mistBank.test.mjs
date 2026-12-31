import test from 'node:test';
import assert from 'node:assert/strict';
import { Texture, Vector3 } from 'three';
import { MistBank } from './mistBank.ts';

const picture = (share, seconds, still) => {
  const bank = new MistBank(new Texture()), { puff, look } = bank.mesh.geometry.attributes;
  bank.begin();
  bank.wrap(new Vector3(5, 1, 5), 0, share, seconds, still);
  return { places: [...puff.array], turns: look.array.filter((_, i) => i % 3 === 1), thick: look.array[0] };
};

test('with less motion the mist only fades, and otherwise it swirls', () => {
  const thin = picture(0.2, 1, true), full = picture(1, 9, true);
  assert.deepEqual(thin.places, full.places);
  assert.deepEqual(thin.turns, full.turns);
  assert.ok(thin.thick < full.thick);
  assert.notDeepEqual(picture(1, 1, false).places, picture(1, 9, false).places);
});
