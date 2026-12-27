import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshBasicMaterial, MeshStandardMaterial, ShaderChunk, ShaderLib, Texture } from 'three';
import { createWorldMaterials } from '../world/worldMaterials.ts';
import { weather } from './weathering.ts';

const expand = source => source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name) => expand(ShaderChunk[name]));
function compile(material, { vertexShader, fragmentShader } = ShaderLib.standard) {
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader);
  return { ...shader, vertex: expand(shader.vertexShader), fragment: expand(shader.fragmentShader) };
}
const open = (text, [a, b]) => text.split(a).length - text.split(b).length;
/** Whether no bracket was left open. three's own shader has one more in a branch that is not used. */
const balanced = (text, original) => ['{}', '()'].every(pair => open(text, pair) === open(expand(original), pair));
const ground = new Texture();
const NAMES = ['Terrain', 'Verge', 'Pavement', 'Flat', 'Tunnel', 'Galvanized steel', 'Roadside', 'Toll', 'Resort'];
const world = createWorldMaterials(Object.fromEntries(NAMES.map(name => [name, new MeshStandardMaterial({ name })])), ground);

test('every surface of the world reads the ground texture, so none is a plain colour', () => {
  for (const [name, material] of Object.entries(world)) {
    const original = name === 'Tunnel' ? ShaderLib.basic : ShaderLib.standard, { uniforms, fragment } = compile(material, original);
    assert.equal(uniforms.groundMap?.value, ground, name);
    assert.ok(balanced(fragment, original.fragmentShader), name);
    assert.doesNotMatch(fragment, /undefined|NaN|\[object/, name);
    assert.equal(fragment.split('uniform sampler2D groundMap;').length, 2, name);
  }
  assert.ok(world.Tunnel instanceof MeshBasicMaterial);
});

test('painted parts read their vertex colour only after it is declared', () => {
  for (const name of ['Flat', 'Ground']) {
    assert.equal(world[name].vertexColors, true);
    const { fragment } = compile(world[name]);
    assert.ok(fragment.indexOf('varying vec3 vColor;') < fragment.indexOf('weatheredPaint(vColor.rgb'), name);
  }
});

test('each kind of wear has a shader of its own and keeps what the material had', () => {
  const keys = ['paint', 'steel', 'panel', 'sheet', 'facade'].map(wear => {
    let kept = false;
    const material = weather(new MeshStandardMaterial(), ground, wear, { compile: () => { kept = true; }, key: 'lamps' }), { vertex, fragment } = compile(material);
    assert.ok(kept && balanced(fragment, ShaderLib.standard.fragmentShader) && balanced(vertex, ShaderLib.standard.vertexShader));
    assert.match(vertex, /vWearPlace = transformed;/);
    return material.customProgramCacheKey();
  });
  assert.equal(new Set(keys).size, 5);
});

test('fails loudly when three.js changes its shader', () => {
  assert.throws(() => weather(new MeshStandardMaterial(), ground, 'paint').onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' }), /marker/);
});
