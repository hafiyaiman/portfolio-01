import test from 'node:test';
import assert from 'node:assert/strict';
import { Material } from 'three';
import { WARM_FRAMES, WarmMaterials } from './warmMaterials.ts';

const names = ['Road', 'Verge', 'Resort'], library = Object.fromEntries(names.map(name => [name, new Material()]));

test('every material is drawn from the start, wherever the camera looks', () => {
  const { group } = new WarmMaterials(library);
  assert.ok(group.visible);
  assert.deepEqual(group.children.map(mesh => mesh.material), names.map(name => library[name]));
  // The same shader as the course: it receives shadows.
  for (const mesh of group.children) assert.ok(!mesh.frustumCulled && mesh.receiveShadow);
});

test('they are gone soon after the ground is ready, and return when the graphics change', () => {
  const warm = new WarmMaterials(library);
  for (let i = 0; i < 500; i++) warm.frame(false);
  assert.ok(warm.group.visible, 'still loading');
  for (let i = 0; i < WARM_FRAMES; i++) warm.frame(true);
  assert.ok(!warm.group.visible);
  warm.restart();
  assert.ok(warm.group.visible);
});
