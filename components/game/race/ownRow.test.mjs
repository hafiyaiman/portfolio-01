import test from 'node:test';
import assert from 'node:assert/strict';
import { stepTo } from './ownRow.ts';

const view = { top: 100, bottom: 167 };

test('the list moves no further than the own row needs', () => {
  assert.equal(stepTo({ top: 110, bottom: 150 }, view), 0, 'in sight');
  assert.equal(stepTo({ top: 150, bottom: 190 }, view), 23, 'below');
  assert.equal(stepTo({ top: 80, bottom: 120 }, view), -20, 'above, once the row has moved up');
  assert.equal(stepTo({ top: 150, bottom: 240 }, view), 50, 'too tall: its beginning');
  assert.equal(stepTo({ top: 100, bottom: 167.4 }, view), 0, 'part of a pixel is no reason');
});
