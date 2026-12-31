import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, ShaderChunk } from 'three';
import { SplashPool, CROWN, LIVES, THROWN } from '../effects/splashDrops.ts';
import { APART, CLOSES, PIECES, WakeTrack } from '../effects/wakeTrack.ts';
import { CONDITIONS, conditionsRow } from '../ui/graphicsRows.ts';
import { Scene } from '../weather/scene.ts';
import { air, setAirFog } from './airFog.ts';
import { finishCar, kindOf } from './carFinish.ts';
import { film, unfilm } from './film.ts';
import { airAt, createAir } from './lightingSettings.ts';
import { isLight } from './picture.ts';

test('colours that are given as they are seen come out of the film as they went in', () => {
  for (const hex of ['#b9cfd1', '#1b2536', '#efb07a', '#93a8bc', '#070b16', '#808080']) {
    const wanted = new Color(hex), got = film(unfilm(wanted, new Color()), new Color());
    for (const part of ['r', 'g', 'b']) assert.ok(Math.abs(got[part] - wanted[part]) < 0.01, `${hex} ${part}: ${got[part]} for ${wanted[part]}`);
  }
});

test('the two lowest effects keep drawing straight to the screen', () => {
  assert.deepEqual(['low', 'medium', 'high'].map(effects => isLight({ effects })), [false, true, true]);
});

test('without the picture the fog is that of three.js', () => {
  const now = createAir();
  airAt(0, 1100, now);
  setAirFog(false, now, { x: 0, y: 0, z: 1 }, { mist: 0.9, rain: 0, wet: 0 }, 0, 0, 0.016);
  assert.equal(air[3], 0, 'the flag that all materials read');
  assert.match(ShaderChunk.fog_fragment, /mix\( gl_FragColor\.rgb, fogColor, fogFactor \)/);
});

test('subuh is cool and sunset is warm', () => {
  const at = daylight => airAt(0, 1100, createAir(), null, daylight), dawn = at({ night: 0, dusk: 1, dawn: 1 }), sunset = at({ night: 0, dusk: 1, dawn: 0 });
  assert.ok(dawn.haze.b > dawn.haze.r, 'blue grey air');
  assert.ok(sunset.haze.r > sunset.haze.b * 1.3, 'golden air');
  assert.ok(sunset.toward.r / sunset.toward.b > sunset.away.r / sunset.away.b, 'warmer towards the sun than behind one');
  assert.ok(dawn.sun < 0.6 * sunset.sun, 'the light before sunrise is faint');
});

test('the eight conditions differ, and the row walks through all of them', () => {
  assert.equal(CONDITIONS.length, 8);
  assert.equal(new Set(CONDITIONS.map(({ time, choice }) => `${time} ${choice}`)).size, 8);
  const seen = [];
  let now = ['real', 'real'];
  for (let i = 0; i < 9; i++) { const row = conditionsRow(...now, (...next) => { now = next; }); seen.push(row.value); row.next(); }
  assert.deepEqual(now, ['real', 'real']);
  assert.deepEqual(seen, ['Genting now', ...CONDITIONS.map(({ name }) => name)]);
  assert.equal(conditionsRow('night', 'haze', () => {}).value, 'Your own mix');
});

test('weather that is chosen comes slowly, and at once only for another drive', () => {
  const clear = { cloud: 0, rain: 0, wet: 0, storm: 0, haze: 0, mist: null }, heavy = { cloud: 1, rain: 0.85, wet: 1, storm: 0, haze: 0, mist: 0.45 }, scene = new Scene();
  scene.follow(() => clear, 0, 'a', 'clear');
  let last = 0;
  for (let t = 16; t <= 20_000; t += 16) {
    scene.follow(() => heavy, t, 'a', 'heavy');
    const { rain } = scene.at(0);
    assert.ok(rain - last < 0.02 && rain >= last - 1e-6, `${last} to ${rain} at ${t} ms`);
    last = rain;
  }
  assert.ok(last > 0.8, `${last} after 20 s`);
  scene.follow(() => clear, 20_016, 'b', 'clear');
  assert.equal(scene.at(0).rain, 0);
});

test('paint has a clear coat, glass clears where one looks straight through, and tyres are dull', () => {
  const named = (Type, name, more) => Object.assign(new Type(more), { name });
  assert.deepEqual(['Myvi paint', 'Silvia pearl silver', 'S70 dark glass', 'S70 tire', 'S70 chrome'].map(name => kindOf({ name, transparent: false })), ['paint', 'paint', 'window', 'rubber', null]);
  assert.equal(finishCar(named(MeshPhysicalMaterial, 'Myvi paint')).clearcoat, 1);
  assert.ok(finishCar(named(MeshStandardMaterial, 'S70 tire')).roughness > 0.8);
  const glass = finishCar(named(MeshStandardMaterial, 'Smoked glass', { transparent: true })), shader = { fragmentShader: '#include <opaque_fragment>' };
  glass.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /totalSpecular/);
  assert.notEqual(glass.customProgramCacheKey(), new MeshStandardMaterial().customProgramCacheKey());
});

test('splashes reuse the oldest, and only what is new goes to the graphics card', () => {
  const pool = new SplashPool(4), { begin } = pool.geometry.attributes;
  for (let i = 0; i < 5; i++) pool.add(i % 2 ? THROWN : CROWN, i, 0, 0, 10 + i, 0.02, 0.5);
  assert.deepEqual([0, 1, 2, 3].map(i => begin.getX(i)), [4, 1, 2, 3]);
  assert.equal(pool.until, 14 + LIVES[CROWN]);
  assert.equal(begin.updateRanges.length, 5);
  pool.sent();
  assert.equal(begin.updateRanges.length, 0);
});

test('the track of the wheels never joins its front to its end', () => {
  const track = new WakeTrack(), { look, position } = track.geometry.attributes, rows = PIECES + 1;
  for (let i = 0; i < rows * 2 + 7; i++) track.put([0, 1, 2, 3].map(k => ({ x: k, y: 0, z: i * APART })), i * 0.05 + 100, 1, APART, true);
  const front = (rows * 2 + 7) % rows;
  assert.ok(look.getY(front * 2) > 100);
  assert.equal(look.getZ(((front + 1) % rows) * 2), 0, 'the row after the front is empty');
  for (let i = 0; i < position.count; i++) assert.ok(Number.isFinite(position.getX(i)));
  // At 60 m/s the strip is still long enough to fade before it is overwritten at low speed.
  assert.ok(PIECES * APART > 100 && CLOSES < 6);
});
