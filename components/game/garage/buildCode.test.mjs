import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, CATEGORIES, DEFAULT_BUILD, PAINTS } from './catalog.ts';
import { decodeBuild, encodeBuild } from './buildCode.ts';

test('every option and paint survives', () => {
  for (const category of CATEGORIES) CATALOG[category].options.forEach((_, option) => {
    const build = { ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, [category]: option } };
    assert.deepEqual(decodeBuild(encodeBuild(build)), build);
  });
  for (const { color } of PAINTS) assert.equal(decodeBuild(encodeBuild({ ...DEFAULT_BUILD, paint: color })).paint, color);
  assert.match(encodeBuild(DEFAULT_BUILD), /^1\d{9}$/);
  for (const { color } of PAINTS) {
    const build = { ...DEFAULT_BUILD, car: 's70', paint: color };
    assert.match(encodeBuild(build), /^20\d$/);
    assert.deepEqual(decodeBuild(encodeBuild(build)), build);
  }
});

test('a friend who still has the non-turbo S70 shows up in the S70', () => assert.deepEqual(decodeBuild('211'), decodeBuild('201')));

test('anything else is the default car', () => {
  for (const code of ['garbage', '', '2000000000', '2', '20', '3000', '1', '1999999999']) assert.deepEqual(decodeBuild(code), DEFAULT_BUILD, code);
});
