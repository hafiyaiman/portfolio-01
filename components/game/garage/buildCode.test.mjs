import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, CATEGORIES, DEFAULT_BUILD, PAINTS } from './catalog.ts';
import { decodeBuild, encodeBuild } from './buildCode.ts';

test('every option and paint survives', () => {
  for (const category of CATEGORIES) CATALOG[category].options.forEach((_, option) => {
    const build = { parts: { ...DEFAULT_BUILD.parts, [category]: option }, paint: DEFAULT_BUILD.paint };
    assert.deepEqual(decodeBuild(encodeBuild(build)), build);
  });
  for (const { color } of PAINTS) assert.equal(decodeBuild(encodeBuild({ ...DEFAULT_BUILD, paint: color })).paint, color);
  assert.match(encodeBuild(DEFAULT_BUILD), /^1\d{9}$/);
});

test('anything else is the default car', () => {
  for (const code of ['garbage', '', '2000000000', '1', '1999999999']) assert.deepEqual(decodeBuild(code), DEFAULT_BUILD, code);
});
