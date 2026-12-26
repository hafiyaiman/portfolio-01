import assert from 'node:assert/strict';
import test from 'node:test';
import { nearest } from './nearest.ts';

const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

test('arrow keys follow what is on the screen', () => {
  const cars = [box(0, 0, 100, 50), box(110, 0, 100, 50), box(220, 0, 100, 50)], solo = box(0, 60, 320, 60), online = box(0, 130, 320, 60);
  const all = [...cars, solo, online];
  assert.equal(nearest(solo, all, 'up'), 0);
  assert.equal(nearest(solo, all, 'down'), 4);
  assert.equal(nearest(cars[0], all, 'right'), 1);
  assert.equal(nearest(cars[2], all, 'left'), 1);
  assert.equal(nearest(cars[2], all, 'down'), 3);
  assert.equal(nearest(cars[2], all, 'right'), -1);
  assert.equal(nearest(online, all, 'down'), -1);
});

test('down stays in its own column, right goes to the row beside it', () => {
  const rail = [box(0, 0, 140, 44), box(0, 48, 140, 44)], rows = [box(156, 0, 300, 60), box(156, 64, 300, 60)], all = [...rail, ...rows];
  assert.equal(nearest(rail[0], all, 'down'), 1);
  assert.equal(nearest(rail[0], all, 'right'), 2);
  assert.equal(nearest(rows[0], all, 'down'), 3);
  assert.equal(nearest(rows[1], all, 'left'), 1);
});
