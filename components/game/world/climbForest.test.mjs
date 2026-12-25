import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { ForestTiles, packClimbForest, POSITION_STEP, readClimbForest, TILE } from './climbForest.ts';
import { binTrees, countInstances, fillInstances, ForestView, HIDDEN, prepareTrees, roomFor, TREE_VARIANTS } from './forestCells.ts';

const file = (plants, moves = new Map()) => packClimbForest(plants, moves).buffer;
const steps = n => n * POSITION_STEP;
const line = Array.from({ length: 20 }, (_, i) => [i * TILE + steps(100), -600.25, -5 * TILE + steps(7), 1.25, 0, i % 3]);

test('a plant survives the file on both sides of the origin', () => {
  const plants = [[steps(4095), -593.12, -steps(1), 1.27, Math.PI, 11], [-7000 * steps(1), 61.4, 3 * TILE, 2.3, 0, 9]];
  const forest = readClimbForest(file(plants, new Map([[24771, HIDDEN], [3, -7212], [40000, 30]])));
  assert.deepEqual([...forest.moves], [[24771, HIDDEN], [3, -7212], [40000, 30]]);
  const read = forest.tiles.flatMap(forest.plantsOf);
  assert.equal(read.length, 2);
  plants.forEach((plant, i) => plant.forEach((value, k) => assert.ok(Math.abs(read[i][k] - value) < 0.006, `${k}: ${read[i][k]} for ${value}`)));
  assert.equal(read[0][0], plants[0][0]);
  assert.equal(read[1][2], plants[1][2]);
});

test('sizes and heights that do not fit are refused', () => {
  assert.throws(() => file([[0, 0, 0, 2.6, 0, 0]]), RangeError);
  assert.throws(() => file([[0, 0, 0, 1, 0, 0], [1, 700, 1, 1, 0, 0]]), RangeError);
});

test('tiles near the camera open at once, distant ones one at a time, and they close behind it', () => {
  const tiles = new ForestTiles(readClimbForest(file(line)));
  const xs = change => change.added.map(cell => Math.floor(cell.batches[0].matrices.ultra[12] / TILE));
  assert.deepEqual(xs(tiles.update(0, -900, 650)), [0, 1], 'nearer than 250 m');
  assert.deepEqual(xs(tiles.update(0, -900, 650)), [2]);
  assert.deepEqual(xs(tiles.update(0, -900, 650)), [3]);
  assert.equal(tiles.update(0, -900, 650), null);
  const away = tiles.update(3000, -900, 650);
  assert.equal(away.removed.size, 4);
  assert.ok(xs(away).includes(15));
});

test('short views get smaller cells, long views fewer', () => {
  const field = Array.from({ length: 36 }, (_, i) => [i % 6 * 32 + 16, 0, Math.floor(i / 6) * 32 + 16, 1, 0, 0]);
  const cellsAt = viewDistance => new ForestTiles(readClimbForest(file(field))).update(0, 0, viewDistance).added.length;
  assert.deepEqual([250, 1800].map(cellsAt), [36, 16]);
});

test('a view keeps its choice for the cells that stay and reports what left', () => {
  const near = binTrees([[0, 0, -30, 1, 0, 0]]), far = binTrees([[0, 0, -500, 1, 0, 0]]), extra = binTrees([[10, 0, -600, 1, 0, 2]]);
  const view = new ForestView([...near, ...far]), camera = new PerspectiveCamera(58, 1.8, 0.1, 2000), none = { near: false, mid: false, far: false, reflected: false };
  view.update(camera, 'medium', 1100);
  assert.deepEqual(view.update(camera, 'medium', 1100), none);
  view.replace(new Set(), extra);
  assert.deepEqual(view.update(camera, 'medium', 1100), { ...none, far: true });
  assert.deepEqual(view.details, ['mid', 'far', 'far']);
  view.replace(new Set(near), []);
  assert.deepEqual(view.update(camera, 'medium', 1100), { ...none, mid: true, reflected: true });
  assert.deepEqual(view.details, ['far', 'far']);
  assert.deepEqual(view.update(camera, 'medium', 1100), none);
});

test('buffers only need room for what is shown, and grow rarely', () => {
  const cells = binTrees(line), details = cells.map((_, i) => i < 7 ? 'far' : null), counts = Array(TREE_VARIANTS).fill(5);
  countInstances(cells, details, 'far', 'ultra', counts);
  const buffers = counts.map(count => new Float32Array(roomFor(count, 0) * 16)), filled = Array(TREE_VARIANTS).fill(0);
  fillInstances(cells, details, 'far', 'ultra', buffers, filled);
  assert.deepEqual(filled, counts);
  assert.equal(counts.reduce((a, b) => a + b), 7);
  assert.equal(roomFor(0, 0), 0);
  let room = 0, grown = 0;
  for (let count = 1; count <= 20000; count++) {
    const next = roomFor(count, room);
    assert.ok(next >= count && next < Math.max(65, count * 2.5));
    if (next !== room) grown++;
    room = next;
  }
  assert.ok(grown <= 10, `${grown} times`);
  assert.equal(roomFor(10, room), room, 'never shrinks');
});

test('loop trees follow the ground the climb moved, or leave', () => {
  const rows = [0, 1, 2].map(i => [2000 + i * 50, -20, 2200, 1, 0, 2]);
  assert.deepEqual(prepareTrees(rows, new Map([[1, 250], [2, HIDDEN]])).map(t => t[1]), [-20, -17.5]);
});
