import test from 'node:test';
import assert from 'node:assert/strict';
import { BackSide, DoubleSide, MeshBasicMaterial, Mesh, MeshLambertMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, Texture } from 'three';
import { PRESETS } from './quality.ts';
import { depthOf, Rehearsal } from './rehearsal.ts';

/** A renderer whose shaders are ready when the test says so. */
function renderer() {
  const programs = [], asked = [];
  let target = null;
  return {
    programs, asked, info: { programs }, getRenderTarget: () => target, setRenderTarget: next => { target = next; },
    compile(objects) {
      const materials = [];
      objects.traverse(({ material }) => { if (material) materials.push(material); });
      asked.push({ materials, toTexture: target !== null });
    },
  };
}
const program = () => ({ ready: false, uses: 0, isReady() { return this.ready; }, getUniforms() { this.uses++; } });
const scene = () => new Scene().add(new Mesh(undefined, new MeshStandardMaterial({ name: 'Road' })), new Mesh(undefined, new MeshLambertMaterial({ name: 'Tree' })), new Mesh(undefined, new MeshBasicMaterial({ name: 'Smoke' })));

test('another level waits for its shaders, which are asked for once and each used before the change', () => {
  const gl = renderer(), camera = new PerspectiveCamera(), road = scene(), rehearsal = new Rehearsal(PRESETS.low);
  assert.equal(rehearsal.step(gl, road, camera), false);
  const asked = gl.asked.length;
  gl.programs.push(program(), program());
  assert.equal(rehearsal.step(gl, road, camera), false, 'not ready');
  assert.deepEqual(gl.programs.map(({ uses }) => uses), [0, 0], 'using it now would stop the picture');
  gl.programs.forEach(one => { one.ready = true; });
  let steps = 0;
  while (!rehearsal.step(gl, road, camera)) assert.ok(++steps < 10);
  assert.deepEqual(gl.programs.map(({ uses }) => uses), [1, 1]);
  assert.equal(gl.asked.length, asked);
});

test('the present look is asked for last, and the screen is the target again', () => {
  for (const quality of Object.values(PRESETS)) {
    const gl = renderer();
    new Rehearsal(quality).step(gl, scene(), new PerspectiveCamera());
    assert.equal(gl.getRenderTarget(), null);
    assert.equal(gl.asked.at(-1).toTexture, false);
  }
});

test('shadow maps are rehearsed only for levels with a shadow of the sun', () => {
  const depths = quality => {
    const gl = renderer();
    new Rehearsal(quality).step(gl, scene(), new PerspectiveCamera());
    return gl.asked.flatMap(({ materials }) => materials).filter(({ isMeshDepthMaterial }) => isMeshDepthMaterial).length;
  };
  assert.deepEqual(Object.values(PRESETS).map(depths), [0, 0, 2, 2, 2]);
});

test('a shadow is drawn as three.js draws it: the back of what has one side, with the holes of its picture', () => {
  const map = new Texture(), leaf = depthOf(new MeshStandardMaterial({ map, alphaTest: 0.4, side: DoubleSide }));
  assert.equal(leaf.map, map);
  assert.equal(leaf.alphaTest, 0.4);
  assert.equal(leaf.side, DoubleSide);
  assert.equal(depthOf(new MeshStandardMaterial()).side, BackSide);
});
