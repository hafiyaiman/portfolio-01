import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DoubleSide, Raycaster, Vector3 } from 'three';
import { loadGeometryGLB } from '../../../scripts/load-gltf-geometry.mjs';
import { CARS } from '../garage/cars.ts';
import { onboardLens, onboardSpot, onboardTilt } from './onboardShots.ts';

/** The car with every part that can be chosen, in metres from the ground under the middle of its mass. */
async function bodyOf(car) {
  const scenes = [];
  for (const [i, file] of car.files.full.entries()) {
    const { scene } = await loadGeometryGLB(await fs.readFile(new URL(`../../../public${file.split('?')[0]}`, import.meta.url)));
    const part = i ? scene : scene.getObjectByName('Body');
    part.removeFromParent();
    part.position.multiply(new Vector3(...car.bodyScale));
    part.scale.multiply(new Vector3(...car.bodyScale));
    part.updateMatrixWorld(true);
    part.traverse(node => { if (node.isMesh) node.material.side = DoubleSide; });
    scenes.push(part);
  }
  return (from, x, y, z) => new Raycaster(from, new Vector3(x, y, z).normalize()).intersectObjects(scenes, true)[0]?.distance ?? Infinity;
}

for (const car of Object.values(CARS)) test(`${car.name}: the bonnet shows below the road, and nothing stands before the bumper`, async () => {
  const hits = await bodyOf(car), bonnet = new Vector3(...onboardSpot('bonnet', car.id)), bumper = new Vector3(...onboardSpot('bumper', car.id));
  assert.ok(bonnet.x === 0 && bumper.x === 0);
  // As wide and high as the picture is, the whole of it is free for longer than the picture needs to begin.
  for (const x of [-1.2, -0.6, 0, 0.6, 1.2]) for (const y of [-0.6, -0.3, 0, 0.3, 0.6]) {
    assert.ok(hits(bonnet, x, y, 1) > 0.2, `bonnet ${x} ${y}: ${hits(bonnet, x, y, 1)}`);
    assert.equal(hits(bumper, x, y, 1), Infinity, `bumper ${x} ${y}`);
  }
  assert.ok(Math.atan(0.68) + 0.08 < onboardLens('bonnet', 0, true) / 2 * Math.PI / 180 + onboardTilt('bonnet', car.id), 'so far down the picture goes');
  assert.ok(hits(bonnet, 0, -0.68, 1) < 1.5, 'the bonnet is in it');
  assert.equal(hits(bonnet, 0, -0.15, 1), Infinity, 'it does not hide the road ahead');
  // A wall before the nose pushes it back. It rises over the nose, or it would look into the car.
  for (const back of [0.1, 0.2, 0.3, 0.4, 0.5]) {
    const pushed = new Vector3(...onboardSpot('bumper', car.id, back));
    assert.ok(Math.abs(bumper.z - back - pushed.z) < 1e-9);
    for (const side of [-0.15, 0, 0.15]) assert.equal(hits(pushed, side, 1, 0), Infinity, `under the bonnet, ${back} back`);
    assert.ok(hits(pushed, 0, -1, 0) > 0.1 && hits(pushed, 0, 0, 1) === Infinity, `${back} back`);
  }
  assert.ok(bumper.y > 0.35 && bumper.y < 0.8);
});

test('the lens opens a little with speed, unless motion is reduced', () => {
  for (const mode of ['bonnet', 'bumper']) {
    assert.ok(onboardLens(mode, 160, false) > onboardLens(mode, 0, false) + 3 && onboardLens(mode, 400, false) <= 76);
    assert.equal(onboardLens(mode, 160, true), onboardLens(mode, 0, true));
  }
});
