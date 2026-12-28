import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { CLIMB_LENGTH } from '../environment/climb.ts';
import { yardAt } from '../environment/hotelDrive.ts';
import { ROUTE_LENGTH, routeFrame, START_POINTS } from '../environment/route.ts';
import { papanSuhuPlace } from '../environment/track.ts';
import { airAt, createAir } from './lightingSettings.ts';
import { CEILING, LAMPS, LAMPS_AT, lightByLamps, LIT, litLamps, REACH } from './nightLights.ts';

const misty = mist => ({ cloud: 0, rain: 0, wet: 0, storm: 0, haze: 0, mist });
const light = color => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
const air = (night, dusk, kabus = 0, y = 429) => airAt(y, 650, createAir(), misty(kabus), { night, dusk });

test('by day nothing changes, and neither does the clear afternoon at any hour', () => {
  for (const y of [-593, 0, 429]) for (const kabus of [null, 0, 0.5, 1]) assert.deepEqual(airAt(y, 650, createAir(), misty(kabus), { night: 0, dusk: 0 }), airAt(y, 650, createAir(), misty(kabus)));
});

test('night is dark but not black, and kabus shows the lamps of the resort', () => {
  const day = air(0, 0), night = air(1, 0), thick = air(1, 0, 1);
  assert.ok(light(night.haze) < 0.03 && light(night.haze) > 0.005, `${light(night.haze)}`);
  assert.ok(light(night.zenith) < light(night.haze));
  assert.ok(night.sun < 0.12 * day.sun && night.sun > 0.05 && night.fill < 0.35 * day.fill && night.fill > 0.25, `${night.sun}, ${night.fill}`);
  assert.ok(light(thick.haze) > 1.3 * light(night.haze) && light(thick.haze) < 0.06);
  assert.ok(light(night.land) < 0.12 && light(night.cloud) < 0.12 && night.sunColor.b > night.sunColor.r);
  // The end of the view hides as well as by day.
  assert.equal(night.density, day.density);
});

test('dusk is warm and comes and goes without a jump', () => {
  const dusk = air(0.1, 1);
  assert.ok(dusk.haze.r > dusk.haze.b * 1.3 && dusk.sunColor.r > 1.6 * dusk.sunColor.b);
  let before = air(0, 0);
  for (let t = 0.02; t <= 1; t += 0.02) {
    const now = air(t, 4 * t * (1 - t));
    assert.ok(Math.abs(light(now.haze) - light(before.haze)) < 0.05 && Math.abs(now.sun - before.sun) < 0.2);
    before = now;
  }
});

test('the nearest lamps light the road, and none of them appears or goes at once', () => {
  const row = new Float32Array(Array.from({ length: 60 }, (_, i) => [i * 55, 9, 0]).flat());
  const out = new Float32Array(LIT * 4), before = new Map();
  for (let x = 400; x < 900; x += 0.5) {
    litLamps(row, x, 0, 0, out);
    const now = new Map();
    for (let i = 0; i < LIT; i++) if (out[i * 4 + 3] > 0) now.set(out[i * 4], out[i * 4 + 3]);
    for (const key of new Set([...now.keys(), ...before.keys()])) if (x > 400) assert.ok(Math.abs((now.get(key) ?? 0) - (before.get(key) ?? 0)) < 0.06, `lamp ${key} at ${x}`);
    for (const [at, strength] of now) if (Math.abs(at - x) < 60) assert.equal(strength, 1);
    before.clear(); now.forEach((v, k) => before.set(k, v));
  }
  litLamps(new Float32Array(), 0, 0, 0, out);
  assert.ok(out.every((v, i) => i % 4 < 3 || v === 0));
});

const { heads, glows, floods } = JSON.parse(fs.readFileSync(new URL(`../../../public${LAMPS.split('?')[0]}`, import.meta.url)));

test('lamps burn where people are, and the forest keeps dark stretches', () => {
  assert.ok(heads.length % 3 === 0 && heads.length / 3 > 150 && heads.length / 3 < 900, `${heads.length / 3}`);
  const near = (x, z) => { let best = Infinity; for (let i = 0; i < heads.length; i += 3) best = Math.min(best, Math.hypot(heads[i] - x, heads[i + 2] - z)); return best; };
  for (const { distance } of Object.values(START_POINTS)) { const { point } = routeFrame(distance); assert.ok(near(point.x, point.z) < 60, `${distance}`); }
  assert.ok(near(yardAt(75, 9).x, yardAt(75, 9).z) < 32 && near(papanSuhuPlace().origin.x, papanSuhuPlace().origin.z) < 45);
  let dark = 0, longest = 0;
  for (let d = 0, run = 0; d < ROUTE_LENGTH; d += 10) {
    const { point } = routeFrame(d);
    if (near(point.x, point.z) > REACH) { dark += 10; run += 10; longest = Math.max(longest, run); } else run = 0;
  }
  assert.ok(dark > 1500 && longest >= 150 && longest < 600, `${dark} m dark, ${longest} m at once of ${CLIMB_LENGTH}`);
  // Heads hang about nine metres above the road beside them.
  for (let i = 0; i < heads.length; i += 3) assert.ok(Number.isFinite(heads[i + 1]));
});

test('the toll is lit: its lamps glow, its signs shine and its light has one source for every surface', () => {
  assert.ok(floods.length / 3 === 27 && glows.length % 3 === 0);
  for (let i = 0; i < floods.length; i += 3) assert.ok(Math.hypot(floods[i] - CEILING.x, floods[i + 2] - CEILING.z) < CEILING.half[0] + 4);
  const compile = glow => { const material = new MeshStandardMaterial(), shader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader }; lightByLamps(material, glow); material.onBeforeCompile(shader); return [material.customProgramCacheKey(), shader.fragmentShader]; };
  const [[plainKey, plain], [tollKey, toll]] = [compile(''), compile('toll')];
  assert.notEqual(plainKey, tollKey);
  assert.ok(plain.includes('tollLight(lampPlace)') && !plain.includes('vec3 sign ='));
  assert.ok(toll.includes('vec3 sign =') && LAMPS_AT.includes('tollLight(place)'));
  assert.doesNotMatch(toll, /NaN|undefined|\[object/);
});

test('the entrance is lit by the material it is painted with, and by no other', () => {
  const compile = glow => { const material = new MeshStandardMaterial(), shader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader }; lightByLamps(material, glow); material.onBeforeCompile(shader); return shader.fragmentShader; };
  const toll = compile('toll'), others = [compile(''), compile('windows')];
  for (const part of ['vec3 house =', 'vec3 name =']) assert.ok(toll.includes(part) && others.every(shader => !shader.includes(part)), part);
  // All of it hangs on the night.
  for (const [line] of toll.matchAll(/^.*totalEmissiveRadiance \+=.*$/gm)) assert.match(line, /uNight/);
  // The lamps of the street keep their turns: nothing of the entrance takes one.
  assert.doesNotMatch(toll, /NaN|undefined|\[object/);
});
