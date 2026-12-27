import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, ShaderChunk, ShaderLib, Texture } from 'three';
import { createWorldMaterials } from '../world/worldMaterials.ts';
import { PLAIN, isPlain, setPlain } from './plainShading.ts';
import { PRESETS } from './quality.ts';

const expand = source => source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name) => expand(ShaderChunk[name]));
/** What is left of a shader with or without plain shading. Other conditions stay as they are. */
function reduce(source, plain) {
  const open = [], out = [];
  for (const line of source.split('\n')) {
    const start = line.match(/^\s*#(if\w*)\s*(.*)$/);
    if (start) { const ours = start[2].trim() === PLAIN; open.push({ ours, on: !ours || (start[1] === 'ifdef') === plain }); if (ours) continue; }
    else if (/^\s*#else/.test(line) && open.at(-1).ours) { open.at(-1).on = !open.at(-1).on; continue; }
    else if (/^\s*#endif/.test(line) && open.pop().ours) continue;
    if (open.every(block => block.on)) out.push(line);
  }
  assert.equal(open.length, 0);
  return out.join('\n');
}
const library = () => Object.fromEntries(['Terrain', 'Verge', 'Pavement', 'Roadside', 'Resort'].map(name => [name, new MeshStandardMaterial({ name })]));
const compile = material => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(shader);
  return expand(shader.fragmentShader);
};
const taps = source => source.slice(source.indexOf('vec4 roadColor(')).split(/= groundTexel\(/).length - 1;

test('only Potato is plain', () => {
  assert.deepEqual(Object.entries(PRESETS).filter(([, quality]) => isPlain(quality)).map(([name]) => name), ['potato']);
});

test('switching it changes every material of the course, once', () => {
  const materials = createWorldMaterials(library(), new Texture()), versions = () => Object.values(materials).map(one => one.version), before = versions();
  setPlain(materials, false);
  assert.deepEqual(versions(), before, 'nothing to build again');
  setPlain(materials, true);
  for (const one of Object.values(materials)) assert.ok(PLAIN in one.defines);
  assert.deepEqual(versions(), before.map(v => v + 1));
  setPlain(materials, true);
  assert.deepEqual(versions(), before.map(v => v + 1));
  setPlain(materials, false);
  for (const one of Object.values(materials)) assert.ok(!(PLAIN in one.defines));
});

test('plain ground reads one texture where the full one reads two, and no material works out reflections', () => {
  const materials = createWorldMaterials(library(), new Texture());
  const full = reduce(compile(materials.Pavement), false), plain = reduce(compile(materials.Pavement), true);
  assert.equal(taps(full), 2);
  assert.equal(taps(plain), 1);
  assert.match(full, /groundSlope/);
  assert.doesNotMatch(plain, /groundSlope|textureGrad/);
  for (const name of Object.keys(materials)) {
    const source = reduce(compile(materials[name]), true);
    assert.doesNotMatch(source, /radiance \+= getIBLRadiance/, name);
    assert.ok(source.lastIndexOf('#define RE_Direct ') > source.indexOf('#define RE_Direct\t'), name);
    assert.match(reduce(compile(materials[name]), false), /radiance \+= getIBLRadiance/, `${name} in full`);
  }
});
