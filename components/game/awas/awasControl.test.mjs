import test from 'node:test';
import assert from 'node:assert/strict';
import { activeRun } from '../race/raceRun.ts';
import { AWAS_CAMERAS } from './awasRule.ts';
import { flashes, hangPicture, mayCatch, useAwasStore, writeSaman } from './awasControl.ts';

test('the cameras sleep while a race is driven', () => {
  assert.equal(mayCatch(), true);
  activeRun.current = {};
  try { assert.equal(mayCatch(), false); } finally { activeRun.current = null; }
  assert.equal(mayCatch(), true);
});

test('a new summons takes the place of the old one, and a late picture of the old one is thrown away', () => {
  const before = flashes.count, first = writeSaman({ kmh: 80, camera: AWAS_CAMERAS[0] }, { x: 1, z: 2 }), second = writeSaman({ kmh: 95.5, camera: AWAS_CAMERAS[1] }, { x: 3, z: 4 });
  assert.equal(flashes.count, before + 2);
  hangPicture(first, new Blob(['old']));
  assert.equal(useAwasStore.getState().picture, null);
  hangPicture(second, new Blob(['new']));
  assert.match(useAwasStore.getState().picture.url, /^blob:/);
  assert.deepEqual([useAwasStore.getState().saman.kmh, useAwasStore.getState().saman.metres], [95.5, AWAS_CAMERAS[1].shoot]);
  hangPicture(second, null);
  assert.equal(useAwasStore.getState().picture, 'failed');
});
