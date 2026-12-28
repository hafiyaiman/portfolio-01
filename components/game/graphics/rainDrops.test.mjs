import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { EFFECTS } from './lightingSettings.ts';
import { BOX, rainGeometry, streak } from './rainDrops.ts';
import { wetCar } from './wetCar.ts';
import { wetUniforms } from './wetRoad.ts';

test('every quality has its number of drops, spread over the whole box and the same each time', () => {
  assert.deepEqual(Object.values(EFFECTS).map(({ rainDrops }) => rainDrops), [600, 1800, 3600]);
  assert.deepEqual(Object.values(BOX), [30, 18, 30]);
  for (const { rainDrops } of Object.values(EFFECTS)) {
    const geometry = rainGeometry(rainDrops), { array } = geometry.attributes.drop;
    assert.equal(geometry.instanceCount, rainDrops);
    assert.equal(array.length, rainDrops * 4);
    assert.deepEqual(array, rainGeometry(rainDrops).attributes.drop.array);
    for (let axis = 0; axis < 3; axis++) {
      const eighths = new Array(8).fill(0);
      // Fewer drops fall in less rain, so already the first of them must fill the box.
      for (let i = 0; i < rainDrops / 3; i++) { const at = array[i * 4 + axis]; assert.ok(at >= 0 && at < 1); eighths[Math.floor(at * 8)]++; }
      assert.ok(Math.min(...eighths) > rainDrops / 24 / 2, `${eighths}`);
    }
  }
});

test('drops are longer the faster the car, but never needles or poles', () => {
  let before = 0;
  for (const speed of [0, 5, 15, 30, 50, 80]) {
    const long = streak(9, speed);
    assert.ok(long >= before && long >= 0.25 && long <= 2.5, `${speed} m/s: ${long}`);
    before = long;
  }
  assert.ok(streak(9, 30) > 2 * streak(9, 0));
  assert.equal(streak(0, 0), 0.25);
});

test('rain wets the paint of a car, and a dry one stays as it was', () => {
  const material = wetCar(new MeshStandardMaterial()), { vertexShader, fragmentShader } = ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uWet, wetUniforms.uWet);
  assert.ok(shader.uniforms.uLamps && /-wet$/.test(material.customProgramCacheKey()));
  const main = shader.fragmentShader.slice(shader.fragmentShader.indexOf('void main()'));
  assert.equal(main.split('if (uWet > 0.0)').length - 1, 3);
});
