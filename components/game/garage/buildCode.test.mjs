import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_LIVERIES, CATALOG, CATEGORIES, DEFAULT_BUILD, LIVERIES, PAINTS, SETUPS } from './catalog.ts';
import { carIn, decodeBuild, encodeBuild } from './buildCode.ts';

test('every option and paint survives', () => {
  for (const category of CATEGORIES) CATALOG[category].options.forEach((_, option) => {
    const build = { ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, [category]: option } };
    assert.deepEqual(decodeBuild(encodeBuild(build)), build);
  });
  for (const { color } of PAINTS) assert.equal(decodeBuild(encodeBuild({ ...DEFAULT_BUILD, paint: color })).paint, color);
  assert.match(encodeBuild(DEFAULT_BUILD), /^1\d{9}$/);
  const digits = new Set();
  for (const car of Object.keys(SETUPS)) for (const { color } of PAINTS) {
    const build = { ...DEFAULT_BUILD, car, paint: color }, code = encodeBuild(build);
    if (car !== 's15') assert.match(code, CAR_LIVERIES[car] ? /^[78]1\d$/ : /^[2-6]0\d$/);
    digits.add(code[0]);
    assert.deepEqual(decodeBuild(code), build);
    assert.equal(carIn(code), car);
  }
  assert.equal(digits.size, Object.keys(SETUPS).length);
});

test('a mixed colour reaches friends in a code the room server lets through', () => {
  const parts = Object.fromEntries(CATEGORIES.map(category => [category, CATALOG[category].options.length - 1]));
  for (const car of Object.keys(SETUPS)) for (const paint of ['#000000', '#ff7a12', '#0000fe', '#fffffe']) {
    const build = { ...DEFAULT_BUILD, car, paint, ...(car === 's15' && { parts }) }, code = encodeBuild(build);
    assert.match(code, /^\d{1,16}$/);
    assert.equal(carIn(code), car);
    assert.deepEqual(decodeBuild(code), build);
  }
  // The last bit of blue is left out.
  assert.equal(decodeBuild(encodeBuild({ ...DEFAULT_BUILD, paint: '#ffffff' })).paint, '#fffffe');
  assert.equal(decodeBuild('209999999').paint, DEFAULT_BUILD.paint);
});

test('a friend who still has the non-turbo S70 shows up in the S70', () => assert.deepEqual(decodeBuild('211'), decodeBuild('201')));

test('the livery of a car reaches friends', () => {
  for (const car of Object.keys(CAR_LIVERIES)) for (const livery of LIVERIES) for (const paint of [PAINTS[1].color, '#ff7a12']) {
    const build = { ...DEFAULT_BUILD, car, livery, paint };
    assert.deepEqual(decodeBuild(encodeBuild(build)), build);
  }
});

test('anything else is the default car', () => {
  for (const code of ['garbage', '', '2000000000', '2', '20', '3000', '900', '000', '1', '1999999999']) assert.deepEqual(decodeBuild(code), DEFAULT_BUILD, code);
});
