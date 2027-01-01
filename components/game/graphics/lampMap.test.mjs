import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { LampMap, lampsOf, PER_SQUARE, REACH, SQUARE, TEXELS } from './lampMap.ts';
import { LAMPS, LAMPS_AT, lightByLamps } from './nightLights.ts';

const { heads } = JSON.parse(fs.readFileSync(new URL(`../../../public${LAMPS.split('?')[0]}`, import.meta.url)));
const all = new Float32Array(heads), size = ({ texture }) => texture.image;

/** The lamps of a place as the shader reads them, and their light on the ground there. */
function read(map, x, z) {
  const { data, width } = size(map), [west, north, wide, long] = map.area, column = Math.floor((x - west) / SQUARE), row = Math.floor((z - north) / SQUARE), lamps = [];
  if (column < 0 || row < 0 || column >= wide || row >= long) return lamps;
  for (let i = 0; i < PER_SQUARE; i++) {
    const id = data[((map.rows + row) * width + column * TEXELS) * 4 + i];
    if (id < 0.5) break;
    lamps.push([...data.subarray((id - 1) * 4, id * 4)]);
  }
  return lamps;
}
const light = (lamps, x, y, z) => lamps.reduce((sum, [lx, ly, lz, w]) => {
  const squared = (lx - x) ** 2 + (ly - y) ** 2 + (lz - z) ** 2;
  return squared > REACH * REACH ? sum : sum + w * (1 - squared / REACH ** 2) ** 2 / (squared + 14);
}, 0);

test('every place has the light of all lamps near it, and no camera is asked', () => {
  const map = new LampMap(all), lamps = lampsOf(all).map(({ x, y, z, share, heads }) => [x, y, z, share * heads.length]);
  let most = 0, cut = 0, places = 0;
  for (let i = 0; i < all.length; i += 3) for (const [dx, dz] of [[0, 0], [9, 4], [-14, 11], [3, -22]]) {
    const [x, y, z] = [all[i] + dx, all[i + 1] - 9, all[i + 2] + dz], whole = light(lamps, x, y, z), shown = light(read(map, x, z), x, y, z);
    const lost = whole > 0 ? 1 - shown / whole : 0;
    places++; if (lost > 0.02) cut++;
    most = Math.max(most, lost);
  }
  assert.ok(most < 0.2 && cut < places * 0.05, `${(most * 100).toFixed(1)}% lost at the worst, some at ${cut} of ${places}`);
  assert.ok(size(map).width <= 2048 && size(map).height <= 2048);
});

test('a lamp of its own keeps its place and strength, and a crowd shares its light', () => {
  assert.deepEqual(lampsOf(new Float32Array([0, 9, 0, 50, 9, 0])).map(({ x, share }) => [x, share]), [[0, 1], [50, 1]]);
  const crowd = lampsOf(new Float32Array(Array.from({ length: 24 }, (_, i) => [i % 6, 9, Math.floor(i / 6)]).flat()));
  assert.ok(crowd.length < 4 && Math.abs(crowd.reduce((sum, { share, heads }) => sum + share * heads.length, 0) - 6) < 0.01);
  assert.equal(new LampMap(new Float32Array()).texture.image.data.some(v => v), false);
});

test('a hunt puts lamps out and they come back, with only their own numbers sent', () => {
  const own = all.slice(), map = new LampMap(own), at = lampsOf(all).findIndex(({ heads }) => heads.length === 1), index = lampsOf(all)[at].heads[0], before = map.texture.version;
  const strength = () => size(map).data[at * 4 + 3];
  map.follow(own);
  assert.equal(map.texture.version, before);
  own[index * 3 + 1] = -1e6; map.follow(own);
  assert.equal(strength(), 0);
  assert.deepEqual(map.texture.updateRanges, [{ start: at * 4, count: 4 }]);
  map.follow(own);
  assert.equal(map.texture.version, before + 1);
  own[index * 3 + 1] = all[index * 3 + 1]; map.follow(own);
  assert.ok(strength() > 0);
  assert.equal(size(map).data[at * 4 + 1], all[index * 3 + 1]);
});

test('what lamps light does not hang on the few that the camera chose', () => {
  const material = new MeshStandardMaterial(), shader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader };
  lightByLamps(material); material.onBeforeCompile(shader);
  const main = shader.fragmentShader.slice(shader.fragmentShader.indexOf('void main()'));
  assert.ok(main.includes('lampSquare(lampPlace)') && !main.includes('uLamps['));
  assert.ok(!LAMPS_AT.slice(LAMPS_AT.indexOf('float lampsAt')).includes('uLamps['));
  assert.ok(shader.uniforms.uLampMap && shader.uniforms.uShadeFrom);
  assert.doesNotMatch(shader.fragmentShader, /NaN|undefined|\[object/);
});
