import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL_SIZE, cellKey, selectCells } from './cells.ts';

/** Flat square cells around the origin, all of which exist. */
function grid(from, to) {
  const cells = [];
  for (let x = from; x <= to; x++) for (let z = from; z <= to; z++) cells.push({ key: `${x}_${z}`, x, z, file: '', bytes: 1,
    bounds: { min: [x * CELL_SIZE, 0, z * CELL_SIZE], max: [(x + 1) * CELL_SIZE, 10, (z + 1) * CELL_SIZE] } });
  return { version: 1, revision: 'test', cellSize: CELL_SIZE, cells };
}
const world = grid(-10, 10), none = new Map();
const find = (list, key) => list.find(w => w.key === key);
const full = { draw: true, collide: true, detail: 0 };

test('cell keys use floor division on both sides of the origin', () => {
  assert.equal(cellKey(0, 191.9), '0_0');
  assert.equal(cellKey(-0.1, 192), '-1_1');
});

test('ranges are measured to cell bounds', () => {
  // The car is in cell 0; cell 2 starts 288 m away, cell 3 480 m away and cell 4 672 m away.
  const list = selectCells(world, 96, 96, 0, 0, 650, none);
  assert.deepEqual({ ...find(list, '1_0'), priority: 0 }, { key: '1_0', draw: true, collide: true, detail: 0, priority: 0 });
  assert.deepEqual({ ...find(list, '2_0'), priority: 0 }, { key: '2_0', draw: true, collide: true, detail: 1, priority: 0 });
  assert.deepEqual({ ...find(list, '3_0'), priority: 0 }, { key: '3_0', draw: true, collide: false, detail: 1, priority: 0 });
  assert.equal(find(list, '4_0'), undefined);
});

test('collision reaches 300 m even with a shorter view distance', () => {
  const cell = find(selectCells(world, 96, 96, 0, 0, 250, none), '2_0');
  assert.equal(cell.collide, true);
  assert.equal(cell.draw, false);
});

test('the workshop streams visible cells without requesting collision', () => {
  const list = selectCells(world, 96, 96, 0, 0, 250, none, false);
  assert.equal(find(list, '0_0').draw, true);
  assert.equal(find(list, '2_0'), undefined);
  assert.ok(list.every(cell => !cell.collide));
});

test('cells ahead come before cells behind, and collision cells come first', () => {
  const list = selectCells(world, 96, 96, 0, 40, 1100, none);
  const at = key => list.findIndex(w => w.key === key);
  assert.ok(at('0_1') < at('0_-1'));
  assert.ok(at('0_4') < at('0_-4'));
  assert.ok(list.findLastIndex(w => w.collide) < list.findIndex(w => !w.collide));
  for (let i = 1; i < list.length; i++) assert.ok(list[i].priority >= list[i - 1].priority);
});

test('crossing a limit back and forth by 10 m changes nothing once loaded', () => {
  // Cell 4 starts at x = 768; the limits are 650 m for drawing, 300 m for collision and 250 m for detail.
  for (const limit of [650, 300, 250]) {
    const inside = 768 - limit + 5;
    const loaded = new Map();
    for (const x of [inside, inside - 10, inside, inside - 10]) {
      const cell = find(selectCells(world, x, 96, 0, 0, 650, loaded), '4_0');
      assert.ok(cell, `Dropped at ${x} with limit ${limit}`);
      const state = { draw: cell.draw, collide: cell.collide, detail: cell.detail };
      if (loaded.has('4_0')) assert.deepEqual(state, loaded.get('4_0'));
      loaded.set('4_0', state);
    }
  }
});

test('a loaded cell is dropped 100 m beyond its limit', () => {
  const loaded = new Map([['4_0', full]]);
  assert.ok(find(selectCells(world, 768 - 749, 96, 0, 0, 650, loaded), '4_0'));
  assert.equal(find(selectCells(world, 768 - 751, 96, 0, 0, 650, loaded), '4_0'), undefined);
});

test('a downloaded cell that is not shown yet is kept without widening its ranges', () => {
  const loaded = new Map([['4_0', { draw: false, collide: false, detail: 1 }]]);
  const cell = find(selectCells(world, 768 - 700, 96, 0, 0, 650, loaded), '4_0');
  assert.equal(cell.draw, false);
  assert.equal(cell.collide, false);
});

test('short view distances also bring the detailed ground closer', () => {
  // Cell 1 starts 187 m from the car.
  const at = view => find(selectCells(world, 5, 96, 0, 0, view, none), '1_0').detail;
  assert.equal(at(250), 1);
  assert.equal(at(650), 0);
});

test('a cell behind the car stops being drawn in detail soon, but keeps its collision and its data', () => {
  // Cell 4 starts at x = 768. Past a limit by 30 m everything holds; by 60 m only collision and the loaded data do.
  const states = (limit, past, view) => {
    const cell = find(selectCells(world, 768 - limit - past, 96, 0, 0, view, new Map([['4_0', full]])), '4_0');
    return { draw: cell.draw, collide: cell.collide, detail: cell.detail };
  };
  assert.deepEqual(states(650, 30, 650).draw, true);
  assert.deepEqual(states(650, 60, 650).draw, false);
  assert.deepEqual(states(250, 30, 650), { draw: true, collide: true, detail: 0 });
  assert.deepEqual(states(250, 60, 650), { draw: true, collide: true, detail: 1 });
  assert.deepEqual(states(300, 90, 650).collide, true);
  assert.deepEqual(states(300, 110, 650).collide, false);
  assert.deepEqual(states(250, 60, 250), { draw: false, collide: true, detail: 1 });
});

test('weaving along a cell edge changes nothing after the first pass, on any preset', () => {
  for (const view of [250, 400, 650, 1100, 1800]) for (const limit of [view, 300, 250, 150]) {
    let loaded = new Map(), changes = 0;
    for (let i = 0; i < 1000; i++) {
      const list = selectCells(world, 768 - limit - 5 + 12 * Math.sin(i / 7), 96 + 12 * Math.cos(i / 11), 0, 0, view, loaded);
      const next = new Map(list.map(({ key, draw, collide, detail }) => [key, { draw, collide, detail }]));
      if (i > 500) for (const key of new Set([...loaded.keys(), ...next.keys()])) {
        const [a, b] = [loaded.get(key), next.get(key)];
        if (!a || !b || a.draw !== b.draw || a.collide !== b.collide || (a.draw && a.detail !== b.detail)) changes++;
      }
      loaded = next;
    }
    assert.equal(changes, 0, `view ${view}, limit ${limit}`);
  }
});
