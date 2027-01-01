import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { COCKPITS } from './cockpits.ts';
import { useCockpitFiles } from './useCockpitFiles.ts';

test('no cockpit is downloaded before the player asks, and then only that of the car', () => {
  assert.deepEqual(useCockpitFiles.getState().wanted, []);
  const { download } = useCockpitFiles.getState();
  download('s15');
  download('s15');
  download('beetle');
  assert.deepEqual(useCockpitFiles.getState().wanted, ['s15']);
});

test('the size on the button is that of the files', async () => {
  const folder = new URL('../../../public/models/cockpit/', import.meta.url), size = async name => (await fs.stat(new URL(name, folder))).size;
  const shared = (await Promise.all((await fs.readdir(folder)).filter(name => name.endsWith('.webp')).map(size))).reduce((a, b) => a + b, 0);
  for (const [id, { megabytes }] of Object.entries(COCKPITS)) assert.ok(Math.abs((await size(`${id}.glb`) + shared) / 1e6 - megabytes) <= 0.06, `${id} ${(await size(`${id}.glb`) + shared) / 1e6}`);
});
