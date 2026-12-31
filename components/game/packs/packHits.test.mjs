import test from 'node:test';
import assert from 'node:assert/strict';
import { LAP_START, placeOf } from '../multiplayer/raceRoutes.ts';
import { parsePacks } from './packMessages.ts';
import { PACK_ROWS } from './packRows.ts';
import { PACK, PackGame } from './packRules.ts';

const at = (metres, more = {}) => ({ metres: placeOf('loop', LAP_START + metres), driving: true, teleport: 0, position: [metres, 0, 0], ...more });
/** Drivers at these metres after the line, holding these packs. */
function race(metres, held = [], options = {}) {
  const grids = metres.map((_, grid) => grid), first = new PackGame(7, grids, options);
  metres.forEach((far, grid) => { for (let m = 0; m < far; m += 50) first.see(grid, at(m), 0); first.see(grid, at(far), 0); });
  const saved = first.save();
  held.forEach((pack, grid) => { saved.drivers[grid].held = pack ?? null; });
  const game = new PackGame(7, grids, { ...options, saved });
  game.tick(0);
  return game;
}
/** Holds another pack from now on. */
const give = (game, grid, pack) => { game.state.drivers[grid].held = pack; };
const effects = game => game.view().effects.map(({ grid, what, from, until }) => [grid, what, from, until]);
const last = game => { const one = game.view().news.at(-1); return one && [one.what, one.pack, one.by, one.to]; };
const T = 10_000;

// Who is hit

test('the nearest ahead is hit, and the leader hits the nearest behind', () => {
  for (const pack of ['kabus', 'monyet', 'durian']) {
    const game = race([300, 200, 100], ['turbo', 'turbo', pack]);
    assert.deepEqual(game.view().aim, [null, null, 1], pack);
    assert.ok(game.use(2, T));
    assert.deepEqual(game.view().flights.map(({ by, to, pack }) => [by, to, pack]), [[2, 1, pack]]);
    assert.equal(race([300, 200, 100], [pack, 'turbo', 'turbo']).view().aim[0], 1, `${pack} of the leader`);
  }
  assert.deepEqual(race([300, 200], ['teh', 'turbo']).view().aim, [null, null], 'these need no target');
});

test('those who cannot be hit are passed over', () => {
  const start = () => race([300, 200, 100], [null, null, 'kabus']), aim = game => { game.tick(T); return game.view().aim[2]; };
  for (const why of ['finished', 'out', 'lost']) { const game = start(); game.gone(1, why, T - 5000); assert.equal(aim(game), 0, why); }
  const paused = start();
  paused.see(1, at(200, { driving: false }), T - 5000);
  assert.equal(aim(paused), 0, 'paused');
  const moved = start();
  moved.see(1, at(200, { teleport: 1 }), T - 999);
  assert.equal(aim(moved), 0, 'put back on the road');
  assert.ok(moved.tick(T + 1), 'the pages hear of it');
  assert.equal(moved.view().aim[2], 1, 'a second later');
  const turbo = race([300, 200, 100], [null, 'turbo', 'kabus']);
  turbo.use(1, T);
  assert.equal(turbo.view().aim[2], 1, 'Turbo does not protect');
  const empty = race([300, 200, 100], ['turbo', null, 'monyet']);
  assert.equal(empty.view().aim[2], 0, 'the monkey wants a pack');
});

test('two packs never travel to one driver', () => {
  const game = race([400, 300, 200, 100], [null, null, 'kabus', 'durian']);
  assert.deepEqual(game.view().aim, [null, null, 1, 2]);
  const both = race([400, 300, 200, 100], [null, 'turbo', 'kabus', 'monyet']);
  both.use(2, T);
  assert.equal(both.view().aim[3], null, 'the only one with a pack has one on its way');
  const three = race([400, 300, 200], ['kabus', null, 'kabus']);
  three.use(0, T);
  assert.equal(three.view().aim[2], 0, 'the next one');
  three.use(2, T);
  assert.deepEqual(three.view().flights.map(({ to }) => to), [1, 0]);
});

test('with nobody to hit, Kabus and Durian stay in the hand, and it is said once a second at most', () => {
  for (const pack of ['kabus', 'durian']) {
    const game = race([300], [pack]);
    assert.ok(game.use(0, T));
    assert.deepEqual([game.view().held[0], last(game), game.view().flights], [pack, ['nobody', pack, 0, null], []]);
    assert.equal(game.use(0, T + 999), false);
    assert.ok(game.use(0, T + 1000));
  }
});

test('the last one on the road keeps the pack and can still use Turbo', () => {
  const game = race([300, 200], [null, 'durian']);
  game.gone(0, 'finished', T);
  game.use(1, T);
  assert.equal(game.view().held[1], 'durian');
  give(game, 1, 'turbo');
  assert.ok(game.use(1, T + 10));
  assert.equal(effects(game)[0][1], 'turbo');
});

// Payung

test('a Payung opened just before the hit stops it, one opened just after does not', () => {
  for (const [pack, wait] of [['kabus', PACK.arrives], ['monyet', PACK.arrives], ['durian', PACK.durian]]) for (const [by, blocked] of [[-1, true], [0, false], [1, false]]) {
    const game = race([300, 200], ['payung', pack]), lands = T + wait;
    game.use(1, T);
    game.tick(lands - 500);
    game.use(0, lands + by);
    game.tick(lands + 1);
    game.durian(0, game.view().flights[0]?.id ?? 0, true, lands + 20);
    assert.equal(last(game)[0], blocked ? 'blocked' : pack === 'monyet' ? 'stole' : 'hit', `${pack} ${by}`);
    assert.equal(game.view().shields.length, !blocked && pack !== 'monyet' ? 1 : 0, 'it stops one and is gone');
    assert.equal(game.view().flights.length, 0);
    if (blocked) assert.deepEqual(effects(game), []);
  }
});

test('a Payung that is over by then does not help, however late anybody looks', () => {
  const game = race([300, 200], ['payung', 'kabus']);
  game.use(0, T + PACK.arrives - PACK.payung);
  game.use(1, T);
  game.tick(T + 5000);
  assert.equal(last(game)[0], 'hit');
  const other = race([300, 200], ['payung', 'kabus']);
  other.use(0, T + PACK.arrives - PACK.payung + 1);
  other.use(1, T);
  other.tick(T + 5000);
  assert.equal(last(other)[0], 'blocked');
});

// Kabus and Monyet

test('Kabus gives 3 s of mist when it lands, not before', () => {
  const game = race([300, 200], [null, 'kabus']);
  game.use(1, T);
  assert.deepEqual([game.view().held[1], game.view().flights[0].lands], [null, T + 1500]);
  game.tick(T + 1499);
  assert.deepEqual(effects(game), []);
  assert.ok(game.tick(T + 1500));
  assert.deepEqual(effects(game), [[0, 'mist', T + 1500, T + 4500]]);
  assert.deepEqual(last(game), ['hit', 'kabus', 1, 0]);
});

test('the monkey takes the pack when it lands, and until then the hands of its sender are full', () => {
  const [{ metres }] = PACK_ROWS, game = race([metres + 5, metres], ['durian', 'monyet'], { random: () => 0 });
  game.use(1, T);
  assert.deepEqual(game.view().held, ['durian', null]);
  assert.equal(game.claim(1, 0, 0, T + 100), false, 'full hands');
  assert.equal(game.view().taken.length, 0);
  game.tick(T + 1500);
  assert.deepEqual(game.view().held, [null, 'durian']);
  assert.deepEqual(last(game), ['stole', 'durian', 1, 0]);
});

test('a pack used just before the monkey arrives is saved', () => {
  for (const [before, saved] of [[1, true], [0, false]]) {
    const game = race([300, 200], ['turbo', 'monyet']);
    game.use(1, T);
    game.use(0, T + 1500 - before);
    game.tick(T + 1500);
    assert.equal(effects(game).length, saved ? 1 : 0);
    assert.deepEqual([game.view().held, last(game)], [[null, 'turbo'], [saved ? 'gone' : 'stole', 'turbo', 1, 0]]);
  }
});

test('a monkey that finds nobody with a pack brings a Turbo', () => {
  const game = race([300, 200], [null, 'monyet']);
  assert.ok(game.use(1, T));
  game.tick(T + 1499);
  assert.equal(game.view().held[1], null);
  game.tick(T + 1500);
  assert.deepEqual([game.view().held[1], last(game)], ['turbo', ['gone', 'turbo', 1, null]]);
});

// Going away and pausing

test('whose target finishes, leaves or is lost has empty hands, and nothing stays on its way', () => {
  for (const pack of ['kabus', 'monyet', 'durian']) for (const why of ['finished', 'out', 'lost']) {
    const game = race([300, 200], ['turbo', pack]);
    game.use(1, T);
    game.gone(0, why, T + 700);
    game.tick(T + 9000);
    assert.deepEqual([game.view().held[1], game.view().flights, effects(game), last(game)], [null, [], [], ['gone', pack, 1, 0]], `${pack} ${why}`);
  }
});

test('a sender who has left gets nothing from the monkey, and one who is lost finds it on coming back', () => {
  for (const [why, left] of [['out', ['turbo', null]], ['finished', ['turbo', null]], ['lost', [null, 'turbo']]]) {
    const game = race([300, 200], ['turbo', 'monyet']);
    game.use(1, T);
    game.gone(1, why, T + 100);
    game.tick(T + 1500);
    assert.deepEqual(game.view().held, left, why);
  }
});

test('a pause during the warning puts the hit off, it does not cancel it', () => {
  const game = race([300, 200], [null, 'kabus']);
  game.use(1, T);
  game.see(0, at(300, { driving: false }), T + 1000);
  assert.ok(game.tick(T + 1000), 'the pages hear of it');
  assert.equal(game.view().flights[0].lands, null);
  game.tick(T + 30_000);
  assert.deepEqual(effects(game), []);
  game.see(0, at(301), T + 30_100);
  game.tick(T + 30_100);
  assert.equal(game.view().flights[0].lands, T + 31_100);
  game.tick(T + 31_100);
  assert.deepEqual(effects(game), [[0, 'mist', T + 31_100, T + 34_100]]);
});

test('a short pause brings nothing earlier, and being put on the road again counts as one', () => {
  const short = race([300, 200], [null, 'durian']);
  short.use(1, T);
  short.see(0, at(300, { driving: false }), T + 100); short.tick(T + 100);
  short.see(0, at(300), T + 200); short.tick(T + 200);
  assert.equal(short.view().flights[0].lands, T + 2500);
  const put = race([300, 200], [null, 'durian']);
  put.use(1, T);
  put.tick(T + 1500);
  assert.deepEqual(put.view().flights[0].mark, [300, 0, 0]);
  put.see(0, at(300, { teleport: 1, position: [290, 0, 4] }), T + 2400); put.tick(T + 2400);
  const [{ lands, mark }] = put.view().flights;
  assert.deepEqual([lands, mark], [T + 3400, [290, 0, 4]], 'the durian picks its place again');
});

// Durian

test('the durian picks its side one second before, and keeps to it', () => {
  const game = race([300, 200], [null, 'durian']);
  game.use(1, T);
  game.see(0, at(310, { position: [310, 0, 2] }), T + 1400);
  game.tick(T + 1499);
  assert.equal(game.view().flights[0].mark, null);
  assert.ok(game.tick(T + 1500));
  game.see(0, at(330, { position: [330, 0, -3] }), T + 2000);
  game.tick(T + 2400);
  assert.deepEqual(game.view().flights[0].mark, [310, 0, 2]);
});

const rolling = () => {
  const game = race([300, 200], [null, 'durian']);
  game.use(1, T);
  game.tick(T + 1500);
  return { game, id: game.view().flights[0].id, lands: T + 2500 };
};
test('the own game says whether it hit; a dodge protects nobody', () => {
  const hit = rolling();
  hit.game.tick(hit.lands + 100);
  assert.equal(hit.game.view().flights.length, 1, 'it waits for a word');
  assert.equal(hit.game.durian(1, hit.id, false, hit.lands + 100), false, 'not from another driver');
  assert.ok(hit.game.durian(0, hit.id, true, hit.lands + 100));
  assert.deepEqual(effects(hit.game), [[0, 'spin', hit.lands + 100, hit.lands + 2100]]);
  assert.equal(hit.game.durian(0, hit.id, true, hit.lands + 120), false, 'told twice');
  const miss = rolling();
  assert.ok(miss.game.durian(0, miss.id, false, miss.lands + 100));
  assert.deepEqual([effects(miss.game), last(miss.game), miss.game.view().flights], [[], ['dodged', 'durian', 1, 0], []]);
  give(miss.game, 1, 'kabus');
  miss.game.tick(miss.lands + 101);
  assert.equal(miss.game.view().aim[1], 0);
});

test('without a word it hits after one second, and a word long before counts for nothing', () => {
  const { game, id, lands } = rolling();
  assert.equal(game.durian(0, id, false, lands - 600), false);
  game.durian(0, id, false, lands - 40);
  game.tick(lands);
  assert.equal(last(game)[0], 'dodged', 'a clock that is a little ahead');
  const quiet = rolling();
  quiet.game.tick(lands + 999);
  assert.deepEqual(effects(quiet.game), []);
  quiet.game.tick(lands + 1000);
  assert.deepEqual(effects(quiet.game), [[0, 'spin', lands + 1000, lands + 3000]]);
});

test('a spill touched while the durian waits for a word is the only hit', () => {
  for (const pack of [null, 'payung']) {
    const game = race([300, 200, 305], [pack, 'durian', 'teh']), lands = T + 2500;
    game.use(0, T);
    game.use(1, T);
    game.use(2, T);
    game.tick(lands);
    assert.ok(game.touch(0, game.view().spills[0].id, lands + 100));
    game.tick(lands + 1000);
    assert.deepEqual(game.view().news.map(({ what }) => what), [pack ? 'blocked' : 'hit', 'dodged']);
    assert.deepEqual(effects(game).map(([, what]) => what), pack ? [] : ['slide']);
  }
});

test('who dodges keeps the open Payung', () => {
  const { game, id, lands } = rolling();
  give(game, 0, 'payung');
  game.use(0, lands - 100);
  game.durian(0, id, false, lands + 50);
  assert.deepEqual([last(game)[0], game.view().shields.length], ['dodged', 1]);
});

test('there is one durian in a race, held or rolling', () => {
  const [{ metres }] = PACK_ROWS, game = race([metres + 5, metres, metres - 5], [null, 'durian', null], { random: () => 0.999 });
  game.claim(2, 0, 0, T);
  assert.equal(game.view().held[2], 'turbo');
  give(game, 2, null);
  game.use(1, T + 10);
  game.claim(2, 0, 1, T + 20);
  assert.equal(game.view().held[2], 'turbo', 'it is rolling');
  game.durian(0, game.view().flights[0].id, true, T + 2600);
  give(game, 2, null);
  game.claim(2, 0, 2, T + 2700);
  assert.equal(game.view().held[2], 'durian');
});

// Teh tarik

test('the maker of a spill is safe for 2 seconds, and a spill stays for others', () => {
  const game = race([300, 295, 290], ['teh']);
  assert.ok(game.use(0, T));
  const [{ id, by, at: place, from, until }] = game.view().spills;
  assert.deepEqual([by, place, from, until], [0, [300, 0, 0], T, T + 20_000]);
  assert.equal(game.touch(0, id, T + 1999), false);
  assert.ok(game.touch(1, id, T + 500));
  assert.ok(game.touch(2, id, T + 600));
  assert.ok(game.touch(0, id, T + 2000));
  assert.deepEqual(effects(game), [[2, 'slide', T + 600, T + 2100], [0, 'slide', T + 2000, T + 3500]], 'that of the first is over');
  assert.deepEqual(last(game), ['hit', 'teh', 0, 0]);
  assert.equal(game.view().spills.length, 1);
  assert.ok(game.tick(T + 20_000));
  assert.equal(game.view().spills.length, 0);
  assert.equal(game.touch(1, id, T + 20_001), false);
});

test('a Payung stops one spill, a spill far away does nothing, and neither does one under a paused car', () => {
  const game = race([300, 295, 200, 296], ['teh', 'payung']);
  game.use(0, T);
  game.use(1, T);
  const [{ id }] = game.view().spills;
  assert.ok(game.touch(1, id, T + 100));
  assert.deepEqual([last(game), game.view().shields, effects(game)], [['blocked', 'teh', 0, 1], [], []]);
  assert.equal(game.touch(1, id, T + 4099), false, 'safe after a block');
  assert.ok(game.touch(1, id, T + 4100));
  assert.equal(game.touch(2, id, T + 100), false, '100 m away');
  game.see(3, at(296, { driving: false }), T + 200);
  assert.equal(game.touch(3, id, T + 4100), false);
});

// Safe

test('nobody is hit during an effect or for 4 seconds after it', () => {
  const game = race([300, 295], ['teh', 'kabus']);
  game.use(0, T);
  const [{ id }] = game.view().spills;
  // Mist from T + 1500 to T + 4500 on the first.
  game.use(1, T);
  game.tick(T + 1500);
  const until = T + 4500;
  give(game, 1, 'durian');
  for (const now of [until - 1, until + 3999]) {
    game.tick(now);
    assert.equal(game.touch(0, id, now), false);
    assert.equal(game.view().aim[1], null);
  }
  assert.ok(game.tick(until + 4000));
  assert.equal(game.view().aim[1], 0);
  assert.ok(game.touch(0, id, until + 4000));
});

test('a theft protects for 4 seconds', () => {
  const game = race([300, 200], ['turbo', 'monyet']);
  game.use(1, T);
  game.tick(T + 1500);
  give(game, 1, 'kabus');
  game.tick(T + 5499);
  assert.equal(game.view().aim[1], null);
  game.tick(T + 5500);
  assert.equal(game.view().aim[1], 0);
});

test('what is on its way to a driver who slides meanwhile misses', () => {
  for (const pack of ['kabus', 'durian']) {
    const game = race([300, 299, 200], ['teh', null, pack]);
    game.use(0, T);
    game.use(2, T);
    assert.ok(game.touch(1, game.view().spills[0].id, T + 1000));
    game.tick(T + 4000);
    assert.deepEqual([last(game), game.view().flights], [['dodged', pack, 2, 1], []]);
    assert.equal(game.view().effects.length, 0);
  }
});

test('a restarted server goes on with what is on its way', () => {
  const { game, lands } = rolling(), again = new PackGame(7, [0, 1], { saved: JSON.parse(JSON.stringify(game.save())) });
  for (const one of [game, again]) one.tick(lands + 1000);
  assert.deepEqual(again.view(), game.view());
  assert.equal(effects(again)[0][1], 'spin');
});

/** The same numbers at every run. */
function numbers(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
test('a thousand random races of 2, 3 and 8 drivers', () => {
  const met = new Set();
  for (let seed = 0; seed < 1000; seed++) {
    const random = numbers(seed), drivers = [2, 3, 8][seed % 3], some = list => list[Math.floor(random() * list.length)];
    let game = new PackGame(7, Array.from({ length: drivers }, (_, i) => i), { random }), now = 1e12;
    const cars = Array.from({ length: drivers }, () => ({ metres: 360, teleport: 0, driving: true, left: false }));
    const say = grid => { const { metres, teleport, driving } = cars[grid]; return game.see(grid, at(metres, { teleport, driving }), now); };
    const check = () => {
      const view = game.view(), about = `race ${seed}`, clash = new Map();
      assert.ok(parsePacks(JSON.parse(JSON.stringify(view))), about);
      const durians = view.held.filter(pack => pack === 'durian').length + view.flights.filter(({ pack }) => pack === 'durian').length;
      assert.ok(durians <= 1, `${about}: ${durians} durians`);
      const targets = view.flights.map(({ to }) => to).filter(to => to !== null);
      assert.equal(new Set(targets).size, targets.length, `${about}: two to one driver`);
      for (const { by, pack } of view.flights) if (pack === 'monyet') assert.equal(view.held[by], null, `${about}: holds two`);
      for (const { grid, what, from, until } of view.effects) if (what !== 'turbo') { assert.ok(!clash.has(grid), `${about}: two effects`); clash.set(grid, [from, until]); }
      for (const { what, pack } of view.news) met.add(`${what} ${pack}`);
    };
    for (let i = 0; i < 12; i++) for (let grid = 0; grid < drivers; grid++) say(grid);
    for (let i = 0; i < 160; i++) {
      now += Math.floor(random() * 400);
      const grid = Math.floor(random() * drivers), car = cars[grid], act = random();
      if (car.left) { /* gone for good */ }
      else if (act < 0.3) { game.claim(grid, 0, Math.floor(random() * 4), now); }
      else if (act < 0.55) game.use(grid, now);
      else if (act < 0.65) { car.metres = 340 + random() * 60; say(grid); }
      else if (act < 0.7) { car.driving = !car.driving; say(grid); }
      else if (act < 0.73) { car.teleport++; say(grid); }
      else if (act < 0.83) { const { spills } = game.view(); if (spills.length) game.touch(grid, some(spills).id, now); }
      else if (act < 0.93) { for (const { id, to } of game.view().flights) game.durian(to, id, random() < 0.6, now); }
      else if (act < 0.95) game.gone(grid, 'lost', now);
      else if (act < 0.955) { car.left = true; game.gone(grid, some(['finished', 'out']), now); }
      else if (act < 0.97) game = new PackGame(7, [], { random, saved: JSON.parse(JSON.stringify(game.save())) });
      else game.tick(now);
      check();
    }
    for (let grid = 0; grid < drivers; grid++) { cars[grid].driving = true; if (!cars[grid].left) say(grid); }
    for (const end = now + 60_000; now < end; now += 500) { game.tick(now); check(); }
    const { flights, spills, shields, effects, taken } = game.view();
    assert.deepEqual([flights, spills, shields, effects, taken], [[], [], [], [], []], `race ${seed}: everything ends`);
  }
  for (const wanted of ['hit teh', 'hit kabus', 'hit durian', 'blocked teh', 'blocked kabus', 'blocked monyet', 'blocked durian', 'dodged durian', 'stole payung', 'gone turbo', 'gone kabus', 'nobody kabus', 'late teh']) assert.ok(met.has(wanted), `${wanted} never happened`);
});

test('the hits of the race are counted, without blocked, missed or stolen packs', () => {
  const game = race([300, 200, 100], [null, null, 'kabus']);
  game.use(2, T);
  game.tick(T + PACK.arrives);
  assert.deepEqual(game.totals(), [{ grid: 0, got: 0, gave: 0 }, { grid: 1, got: 1, gave: 0 }, { grid: 2, got: 0, gave: 1 }]);
  give(game, 0, 'payung');
  game.use(0, T + 2000);
  give(game, 2, 'kabus');
  game.use(2, T + 2000);
  game.tick(T + 2000 + PACK.arrives);
  assert.equal(last(game)[0], 'blocked');
  assert.deepEqual(game.totals()[2], { grid: 2, got: 0, gave: 1 });
});

test('a driver in their own tea was hit, but has hit nobody', () => {
  const game = race([300, 200], ['teh']);
  game.use(0, T);
  assert.ok(game.touch(0, game.view().spills[0].id, T + PACK.spillOwn));
  assert.deepEqual(game.totals()[0], { grid: 0, got: 1, gave: 0 });
});
