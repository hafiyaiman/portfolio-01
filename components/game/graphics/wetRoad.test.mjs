import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, Quaternion, ShaderLib, Texture, Vector3 } from 'three';
import { createWorldMaterials } from '../world/worldMaterials.ts';
import { airAt, createAir } from './lightingSettings.ts';
import { addTail, GLINTS, showGlints, wetAir, wetUniforms } from './wetRoad.ts';

const names = ['Terrain', 'Verge', 'Pavement', 'Flat', 'Tunnel'];
const materials = createWorldMaterials(Object.fromEntries(names.map(name => [name, new MeshStandardMaterial({ name })])), new Texture());
const compiled = material => {
  const { vertexShader, fragmentShader } = ShaderLib[material.type === 'MeshBasicMaterial' ? 'basic' : 'standard'], shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader);
  return shader;
};

test('rain wets all ground outside, and never the inside of a tunnel', () => {
  for (const name of ['Terrain', 'Verge', 'Pavement', 'Flat', 'Ground']) {
    const { uniforms, fragmentShader } = compiled(materials[name]);
    assert.equal(uniforms.uWet, wetUniforms.uWet, name);
    assert.match(fragmentShader, /wetSurface\(/, name);
  }
  const { uniforms, fragmentShader } = compiled(materials.Tunnel);
  assert.ok(!('uWet' in uniforms) && !fragmentShader.includes('uWet'));
});

test('a dry road costs one comparison: everything wet stands behind it', () => {
  const { fragmentShader } = compiled(materials.Pavement), main = fragmentShader.slice(fragmentShader.indexOf('void main()'));
  for (const call of ['wetSurface(', 'wetMirror(']) {
    const at = main.indexOf(call), before = main.slice(0, at);
    assert.ok(at > 0 && /if \(uWet > 0\.0\)[^;}]*$/.test(before), call);
  }
});

test('the nearest rear lights and the big screen shine in the road, the rest are off', () => {
  const eye = new Vector3(), still = new Quaternion();
  for (const z of [5, 50, 12, 30, 200, 20]) addTail(new Vector3(0, 0, z), still, 0, 0, z / 10);
  showGlints(eye, 1);
  const lit = wetUniforms.uGlints.value.slice(0, GLINTS - 1).map(({ z, w }) => [z, w]);
  assert.deepEqual(lit, [[5, 0.5], [12, 1.2], [20, 2], [30, 3]]);
  // They are given anew for every frame.
  showGlints(eye, 1);
  assert.ok(wetUniforms.uGlints.value.slice(0, GLINTS - 1).every(({ w }) => w === 0));
});

test('the road mirrors the sky it lies under, darker at night', () => {
  const shown = (skies, light) => { wetAir(airAt(0, 650, createAir(), { cloud: 1, rain: 0.8, wet: 1, storm: 0, haze: 0, mist: 0.4, ...skies }, light)); return wetUniforms.uWetHorizon.value.g; };
  const day = shown({}, { night: 0, dusk: 0 }), storm = shown({ storm: 1, rain: 1 }, { night: 0, dusk: 0 }), night = shown({}, { night: 1, dusk: 0 });
  assert.ok(day > storm && storm > 3 * night && night > 0, `${day}, ${storm}, ${night}`);
});
