import test from 'node:test';
import assert from 'node:assert/strict';
import { LAP_START, placeOf } from '../multiplayer/raceRoutes.ts';
import { PACK, PackGame } from './packRules.ts';
import { warningOf } from './warning.ts';

const T = 10_000, STEP = 10;
const at = (metres, more = {}) => ({ metres: placeOf('loop', LAP_START + metres), driving: true, teleport: 0, position: [metres, 0, 0], ...more });
/** Drivers at these metres after the line, holding these packs. */
function race(metres, held) {
  const grids = metres.map((_, grid) => grid), first = new PackGame(7, grids);
  metres.forEach((far, grid) => { for (let m = 0; m < far; m += 50) first.see(grid, at(m), 0); first.see(grid, at(far), 0); });
  const saved = first.save();
  held.forEach((pack, grid) => { saved.drivers[grid].held = pack; });
  return new PackGame(7, grids, { saved });
}
/** Every warning of driver 0 from a moment on, until the pack got there. */
function warned(game, from, until = from + 6000) {
  const seen = [];
  for (let now = from; now <= until; now += STEP) {
    game.tick(now);
    const warning = warningOf(game.view(), 0, now);
    if (warning) seen.push({ now, ...warning });
    if (!game.view().flights.length) return { seen, over: now };
  }
  assert.fail('it never got there');
}

for (const pack of ['kabus', 'monyet', 'durian']) {
  test(`${pack} warns from the moment it is used until it lands`, () => {
    const game = race([300, 200], ['turbo', pack]);
    game.use(1, T);
    const { seen } = warned(game, T), whole = pack === 'durian' ? PACK.durian : PACK.arrives;
    assert.equal(seen[0].now, T);
    assert.equal(seen.length, whole / STEP, 'without a gap, and not after it landed');
    assert.ok(seen.length * STEP >= 1000, 'a second at least');
    assert.ok(seen.every(one => one.pack === pack && one.by === 1));
    assert.equal(seen[0].share, 0);
    assert.ok(seen.at(-1).share > 0.98 && seen.every(({ share }, i) => !i || share > seen[i - 1].share), 'the time runs out evenly');
  });

  test(`${pack} warns for a second again after a pause`, () => {
    const game = race([300, 200], ['turbo', pack]);
    game.use(1, T);
    game.see(0, at(300, { driving: false }), T + 700);
    game.tick(T + 700);
    assert.equal(warningOf(game.view(), 0, T + 700), null, 'it waits');
    game.tick(T + 9000);
    assert.equal(warningOf(game.view(), 0, T + 9000), null);
    game.see(0, at(300), T + 9000);
    const { seen } = warned(game, T + 9000);
    assert.equal(seen[0].now, T + 9000);
    assert.ok(seen.length * STEP >= 1000, `${seen.length * STEP} ms`);
    assert.ok(seen.every(({ share }) => share >= 0 && share < 1));
  });
}

test('only the target is warned, and nobody of a monkey that found nobody', () => {
  const game = race([300, 200, 100], ['turbo', 'turbo', 'durian']);
  game.use(2, T);
  assert.deepEqual([0, 1, 2].map(own => warningOf(game.view(), own, T)?.pack ?? null), [null, 'durian', null]);
  const alone = race([300, 200], [null, 'monyet']);
  alone.use(1, T);
  assert.equal(alone.view().flights[0].to, null);
  assert.equal(warningOf(alone.view(), 0, T), null);
});

test('two warnings never cover each other: the one that lands first is shown, then the other', () => {
  const flight = (id, pack, by, lands) => ({ id, pack, by, to: 0, used: 1000, lands, mark: null }), view = { flights: [flight(1, 'durian', 2, 3500), flight(2, 'kabus', 1, 2500)] };
  assert.equal(warningOf(view, 0, 1200).pack, 'kabus');
  assert.equal(warningOf(view, 0, 2500).pack, 'durian');
  assert.equal(warningOf(view, 0, 3500), null);
});

test('the clock begins again at 0 in the middle of a warning', () => {
  const view = { flights: [{ id: 1, pack: 'kabus', by: 1, to: 0, used: 2 ** 32 - 500, lands: 1000, mark: null }] };
  assert.equal(warningOf(view, 0, 2 ** 32 - 500).share, 0);
  assert.ok(Math.abs(warningOf(view, 0, 0).share - 1 / 3) < 1e-9);
  assert.equal(warningOf(view, 0, 1000), null);
});
