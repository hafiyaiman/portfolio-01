import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { EFFECTS } from './lightingSettings.ts';
import { BOX, LOOP, rainGeometry, STREAK } from './rainDrops.ts';
import { BEADS, RUNS, wetCar } from './wetCar.ts';
import { wetUniforms } from './wetRoad.ts';

test('every quality has its number of drops, spread over the whole box and the same each time', () => {
  assert.deepEqual(Object.values(EFFECTS).map(({ rainDrops }) => rainDrops), [1600, 3200, 8000]);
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

test('no drop stands in a row with others', () => {
  const { array } = rainGeometry(3600).attributes.drop, wrapped = v => v - Math.round(v);
  // In a lattice, drops that are a number of places apart in the list lie the same way apart in the air.
  for (let lag = 1; lag <= 400; lag++) {
    let x = 0, y = 0;
    for (let i = 0; i + lag < 1200; i++) { const step = 2 * Math.PI * wrapped(array[(i + lag) * 4] - array[i * 4]); x += Math.cos(step); y += Math.sin(step); }
    assert.ok(Math.hypot(x, y) / (1200 - lag) < 0.2, `every drop has another one the same way beside it, ${lag} places on`);
  }
});

test('each drop falls in its own way, big ones faster, and the rain goes on without a jump', () => {
  const { drop, falls } = rainGeometry(1800).attributes, speeds = new Set();
  let small = 0, big = 0;
  for (let i = 0; i < 1800; i++) {
    const [turns, x, z] = falls.array.subarray(i * 3, i * 3 + 3), size = drop.array[i * 4 + 3], speed = turns * BOX.y / LOOP;
    // Whole boxes in each loop, so its end is its beginning.
    assert.ok([turns, x, z].every(Number.isInteger));
    assert.ok(speed >= 5 && speed <= 11, `${speed} m/s`);
    assert.ok(Math.hypot(x * BOX.x, z * BOX.z) / LOOP < 2.5, 'a light wind');
    speeds.add(falls.array.subarray(i * 3, i * 3 + 3).join());
    if (size < 0.2) small = Math.max(small, speed); else if (size > 0.8) big = big ? Math.min(big, speed) : speed;
  }
  assert.ok(speeds.size > 60, `${speeds.size} ways to fall`);
  assert.ok(big > small, `${big} and ${small} m/s`);
});

test('there are many more fine drops than big ones', () => {
  const { array } = rainGeometry(3600).attributes.drop, sizes = Array.from({ length: 3600 }, (_, i) => array[i * 4 + 3]);
  assert.ok(sizes.filter(s => s < 0.3).length > 3 * sizes.filter(s => s > 0.7).length);
  assert.ok(sizes.some(s => s > 0.9));
});

test('drops never look like needles or poles', () => {
  assert.ok(STREAK.shortest >= 0.15 && STREAK.longest <= 2.5);
  assert.ok(Math.hypot(9, 30) * STREAK.exposure > 2 * 9 * STREAK.exposure);
});

test('rain wets the paint of a car, and a dry one stays as it was', () => {
  const material = wetCar(new MeshStandardMaterial()), { vertexShader, fragmentShader } = ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uWet, wetUniforms.uWet);
  assert.ok(shader.uniforms.uLamps && /-wet$/.test(material.customProgramCacheKey()));
  const main = shader.fragmentShader.slice(shader.fragmentShader.indexOf('void main()'));
  assert.equal(main.split('if (uWet > 0.0)').length - 1, 2);
  assert.ok(shader.fragmentShader.includes('if (uWet <= 0.0 || uRings <= 0.0'), 'a dry car draws no water');
  assert.ok(main.indexOf('carWater(') < main.indexOf('if (carDrop.w > 0.0)'));
});

test('drops run down a car and only sit on its wheels, and stay in their places', () => {
  const compiled = turns => { const { vertexShader, fragmentShader } = ShaderLib.physical, shader = { uniforms: {}, vertexShader, fragmentShader }; wetCar(new MeshStandardMaterial(), turns).onBeforeCompile(shader); return shader.uniforms; };
  assert.equal(compiled(false).uDropsRun.value, 1);
  assert.equal(compiled(true).uDropsRun.value, 0);
  assert.equal(compiled(false).uDropTime, wetUniforms.uDropTime);
  // A bead wider than its square, or a run wider than its way, would be cut off.
  for (const { square, radius } of Object.values(BEADS)) assert.ok(2 * radius * 1.15 < square);
  assert.ok(RUNS.radius * 1.2 * 2 + 2 * (0.17 * RUNS.apart + 0.0051) < RUNS.apart);
  assert.ok(RUNS.trail < RUNS.after / 2);
});
