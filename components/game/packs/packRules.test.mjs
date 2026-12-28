import test from 'node:test';
import assert from 'node:assert/strict';
import { FINISH_METRES, LAP_START, placeOf } from '../multiplayer/raceRoutes.ts';
import { PACK_IDS } from './packMessages.ts';
import { PACK_ROWS } from './packRows.ts';
import { drawPack, PACK, PackGame } from './packRules.ts';

const plain = { practice: false, durianOut: false };
const at = metres => ({ metres: placeOf('loop', LAP_START + metres), driving: true, teleport: 0, position: [0, 0, 0] });
/** A race whose drivers stand at these metres after the line. */
function race(metres, share = 0, options = {}) {
  const game = new PackGame(7, metres.map((_, grid) => grid), { random: () => share, ...options });
  metres.forEach((far, grid) => drive(game, grid, far));
  return game;
}
/** To a place, in steps that a car can make. */
function drive(game, grid, to, now = 0, from = 0) {
  let changed = false;
  for (let metres = from; metres < to; metres += 50) changed = game.see(grid, at(metres), now) || changed;
  return game.see(grid, at(to), now) || changed;
}
const ROW = 3, THERE = PACK_ROWS[ROW].metres;

test('of two who claim one pack, the first gets it and the other hears it', () => {
  const game = race([THERE, THERE - 5]);
  assert.ok(game.claim(0, ROW, 1, 1000));
  assert.ok(game.claim(1, ROW, 1, 1040));
  const { held, news } = game.view(1040);
  assert.ok(held[0] && held[1] === null);
  assert.deepEqual([news.length, news.at(-1).what, news.at(-1).by, news.at(-1).at], [1, 'late', 1, 1040]);
});

test('a taken pack is back after 4 seconds', () => {
  const game = race([THERE, THERE]);
  game.claim(0, ROW, 1, 1000);
  assert.equal(game.tick(4999), false);
  assert.deepEqual(game.view(4999).taken, [{ row: ROW, box: 1, back: 5000 }]);
  assert.ok(game.tick(5000));
  assert.equal(game.view(5000).taken.length, 0);
  assert.ok(game.claim(1, ROW, 1, 5000));
  assert.ok(game.view(5000).held[1]);
});

test('full hands, a pack far away and a second press change nothing', () => {
  const game = race([THERE, THERE - 41, THERE + 40]);
  assert.ok(game.claim(0, ROW, 0, 1000));
  assert.equal(game.claim(0, ROW, 1, 1100), false, 'full hands');
  assert.equal(game.claim(1, ROW, 1, 1100), false, '41 m away');
  assert.ok(game.claim(2, ROW, 1, 1100), '40 m past it');
  assert.equal(game.claim(1, ROW, 9, 1100) || game.claim(1, 25, 0, 1100) || game.claim(5, ROW, 2, 1100), false, 'no such pack or driver');
  assert.ok(game.use(0, 2000));
  assert.equal(game.use(0, 2001), false);
  assert.equal(game.view(2001).effects.length, 1);
  assert.equal(game.view(2001).held[0], null);
});

test('the pack that was just opened is not lost to its own driver', () => {
  const game = race([THERE, 0]);
  game.claim(0, ROW, 1, 1000);
  game.use(0, 1100);
  assert.equal(game.claim(0, ROW, 1, 1200), false);
  assert.deepEqual(game.view(1200).news, []);
});

/** How long the Turbo of each driver pushes, first to last. */
const pushes = drivers => Array.from({ length: drivers }, (_, place) => {
  // The one who claims stands at the row, the others before and behind.
  const game = race(Array.from({ length: drivers }, (_, other) => THERE + (place - other) * 60));
  assert.deepEqual(game.order(), Array.from({ length: drivers }, (_, i) => i));
  game.claim(place, ROW, 0, 1000);
  game.use(place, 1500);
  const [{ grid, what, from, until }] = game.view(1500).effects;
  assert.deepEqual([grid, what, from], [place, 'turbo', 1500]);
  return until - from;
});
test('a Turbo lasts 2 s, and 2.5 s for the last two, but never for the first', () => {
  assert.deepEqual(pushes(5), [2000, 2000, 2000, 2500, 2500]);
  assert.deepEqual(pushes(2), [2000, 2500]);
  assert.deepEqual(pushes(1), [2000]);
});

test('a second Turbo starts the time again', () => {
  const game = race([THERE]);
  game.claim(0, ROW, 0, 900);
  game.use(0, 1000);
  game.claim(0, ROW, 1, 1500);
  game.use(0, 2000);
  assert.deepEqual(game.view(2000).effects, [{ grid: 0, what: 'turbo', from: 2000, until: 4000 }]);
  game.tick(3999);
  assert.equal(game.view(3999).effects.length, 1);
  assert.ok(game.tick(4000));
  assert.equal(game.view(4000).effects.length, 0);
});

test('a Payung stands for 12 s', () => {
  const game = race([THERE], 0.2);
  game.claim(0, ROW, 0, 900);
  assert.equal(game.view(900).held[0], 'payung');
  game.use(0, 1000);
  assert.deepEqual(game.view(1000).shields, [{ grid: 0, until: 13_000 }]);
  game.tick(12_999);
  assert.equal(game.view(12_999).shields.length, 1);
  assert.ok(game.tick(13_000));
  assert.equal(game.view(13_000).shields.length, 0);
});

const TABLE = { 'First': [15, 45, 40, 0, 0, 0], 'Front half': [25, 20, 25, 15, 15, 0], 'Back half': [35, 10, 10, 20, 20, 5], 'Last': [45, 5, 0, 20, 15, 15] };
function shares(place, drivers, options, draws = 20_000) {
  const count = Object.fromEntries(PACK_IDS.map(pack => [pack, 0]));
  for (let i = 0; i < draws; i++) count[drawPack(place, drivers, (i + 0.5) / draws, options)]++;
  return PACK_IDS.map(pack => count[pack] / draws);
}
const near = (got, wanted, most, about) => got.forEach((share, i) => assert.ok(Math.abs(share - wanted[i]) < most, `${about}, ${PACK_IDS[i]}: ${share} and not ${wanted[i]}`));

test('draws follow the table', () => {
  assert.equal(drawPack(1, 8, 0.99, plain), 'teh');
  assert.equal(drawPack(8, 8, 0.99, plain), 'durian');
  assert.equal(drawPack(8, 8, 0.99, { ...plain, durianOut: true }), 'turbo');
  assert.equal(drawPack(2, 2, 0.99, plain), 'durian');
  assert.equal(drawPack(2, 3, 0.99, plain), 'monyet');
  for (const [place, drivers, row] of [[1, 8, 'First'], [2, 8, 'Front half'], [4, 8, 'Front half'], [5, 8, 'Back half'], [6, 8, 'Back half'], [8, 8, 'Last'], [1, 1, 'First']])
    near(shares(place, drivers, plain), TABLE[row].map(share => share / 100), 0.02, `${place} of ${drivers}`);
  near(shares(1, 1, { ...plain, practice: true }), PACK_IDS.map(() => 1 / 6), 0.02, 'practice');
});

test('a race with some of the packs draws only those, in the same proportion', () => {
  const two = { ...plain, only: ['turbo', 'payung'] };
  near(shares(1, 8, two), [0.25, 0.75, 0, 0, 0, 0], 0.02, 'first');
  near(shares(8, 8, two), [0.9, 0.1, 0, 0, 0, 0], 0.02, 'last');
  near(shares(1, 1, { ...two, practice: true }), [0.5, 0.5, 0, 0, 0, 0], 0.02, 'practice');
  const game = race([THERE, 0], 0.99, { only: ['turbo', 'payung'] });
  game.claim(0, ROW, 0, 1000);
  assert.equal(game.view(1000).held[0], 'payung');
});

test('the place counts at the moment of claiming', () => {
  const game = race([0, 40, THERE - 50], 0.99);
  assert.deepEqual(game.order(), [2, 1, 0]);
  assert.ok(drive(game, 0, THERE, 500), 'the order has changed');
  assert.deepEqual(game.order(), [0, 2, 1]);
  game.claim(0, ROW, 0, 1000);
  assert.equal(game.view(1000).held[0], 'teh');
});

test('progress: nobody jumps ahead, comes round the wrong way or counts on the climb', () => {
  const game = race([10, 0]);
  assert.equal(game.see(1, at(200), 100), false, '200 m in no time');
  assert.equal(game.see(1, { ...at(0), metres: FINISH_METRES - 20 }, 200), false, 'on the climb');
  assert.equal(game.see(1, { ...at(0), metres: null }, 300), false);
  assert.equal(game.see(1, { ...at(0), metres: placeOf('loop', LAP_START - 200) }, 400), false, 'backwards over the line is no lap');
  assert.deepEqual(game.order(), [0, 1]);
  assert.ok(game.see(1, at(11), 500));
  assert.deepEqual(game.order(), [1, 0]);
});

test('who was away is where they drove to meanwhile', () => {
  const game = race([100, 0]);
  assert.ok(game.gone(1, 'lost', 1000));
  assert.deepEqual(game.order(), [0]);
  assert.ok(game.see(1, at(600), 21_000), 'in 20 s');
  assert.deepEqual(game.order(), [1, 0]);
});

test('who loses the connection keeps the pack, and who finishes or leaves does not', () => {
  for (const [why, left] of [['lost', 'turbo'], ['finished', null], ['out', null]]) {
    const game = race([THERE, 0]);
    game.claim(0, ROW, 0, 1000);
    assert.ok(game.gone(0, why, 2000));
    assert.equal(game.view(2000).held[0], left, why);
    assert.deepEqual(game.order(), [1]);
    assert.equal(game.use(0, 2100), false, 'not from outside');
    assert.equal(game.see(0, at(THERE + 1), 2200), why === 'lost');
    assert.equal(game.gone(0, why, 2300), why === 'lost', 'told twice');
    assert.equal(game.order().length, 1);
  }
});

test('a view has the clock of the room, and the last six things that happened', () => {
  const game = race([THERE, THERE, 0]), start = 2 ** 32 * 400 - 1000;
  game.claim(0, ROW, 0, start);
  for (let i = 0; i < 8; i++) game.claim(1, ROW, 0, start + i);
  const { taken, news, race: id, aim, spills, flights } = game.view(start + 10);
  assert.equal(taken[0].back, PACK.boxBack - 1000);
  assert.deepEqual([id, news.length, aim, spills, flights], [7, 6, [null, null, null], [], []]);
  assert.equal(new Set(news.map(({ id }) => id)).size, 6);
});

test('a saved game goes on as it was', () => {
  const game = race([THERE, THERE, 0]);
  game.claim(0, ROW, 0, 1000);
  game.claim(1, ROW, 0, 1000);
  game.claim(1, ROW, 1, 1000);
  game.use(1, 1200);
  game.gone(2, 'finished', 1300);
  const again = new PackGame(7, [0, 1, 2], { random: () => 0, saved: JSON.parse(JSON.stringify(game.save())) });
  assert.deepEqual(again.view(1300), game.view(1300));
  for (const one of [game, again]) { one.see(0, at(THERE + 30), 1400); one.use(0, 1500); one.claim(0, ROW, 2, 1600); one.tick(5000); }
  assert.deepEqual(again.view(5000), game.view(5000));
  assert.deepEqual(again.save(), game.save());
});
