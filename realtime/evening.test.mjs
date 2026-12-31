import test from 'node:test';
import assert from 'node:assert/strict';
import { finishOf, LAP_START, placeOf } from '../components/game/multiplayer/raceRoutes.ts';
import { parseRace } from '../components/game/multiplayer/raceMessages.ts';
import { addEvening, eveningOf, POINTS } from './evening.ts';
import { RoomRace } from './raceRules.ts';

const seats = count => Array.from({ length: count }, (_, i) => ({ token: `t${i}`, slot: i, name: `P${i}`, wet: true, packs: true }));
const entrant = (i, outcome, more = {}) => ({ token: `t${i}`, grid: i, slot: i, name: `P${i}`, progress: 5000 - i, points: 0, time: outcome === 'finished' ? 400_000 + i : null, outcome, ...more });
const over = (id, entrants, more = {}) => ({ id, kind: 'pack', route: 'loop', road: 'dry', phase: 'finished', entrants, ...more });
const points = (evening, race) => eveningOf(evening, race).map(({ name, points, added }) => [name, points, added]);
const NOTHING = { race: null, drivers: [] };

/** Drives a pack race in this room. `finish` lists the tokens in the order they come in. */
function drive(room, all, from, finish) {
  assert.ok(room.start('pack', all[0], all, from, 'loop'));
  const { id } = room.race;
  all.slice(1).forEach(seat => room.answer(id, seat, true, all, from));
  const { go } = room.race;
  room.tick(all, go);
  finish.forEach((token, i) => assert.ok(room.finish(id, token, 400_000 + i, 0, go + 400_000 + i)));
  return { id, go };
}

test('eight finishers get the eight numbers', () => {
  const race = over(5, Array.from({ length: 8 }, (_, i) => entrant(i, 'finished'))), evening = addEvening(NOTHING, race);
  assert.deepEqual(POINTS, [10, 8, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(points(evening, race), POINTS.map((got, i) => [`P${i}`, got, got]));
});

test('who still drives at the end gets the points of their place, who is out gets none', () => {
  const race = over(5, [entrant(0, 'out'), entrant(1, 'late', { progress: 3000 }), entrant(2, 'late', { progress: 4000 }), entrant(3, 'finished')]);
  assert.deepEqual(points(addEvening(NOTHING, race), race), [['P3', 10, 10], ['P2', 8, 8], ['P1', 6, 6], ['P0', 0, 0]]);
});

test('a race counts once, only when it is over, and only a pack race among several', () => {
  const race = over(5, [entrant(0, 'finished'), entrant(1, 'finished')]), once = addEvening(NOTHING, race);
  assert.equal(addEvening(once, race), once);
  for (const other of [{ ...race, phase: 'racing' }, { ...race, kind: 'time' }, over(6, [entrant(0, 'finished')])]) assert.equal(addEvening(NOTHING, other), NOTHING);
});

test('points add up, also for a renamed driver and for one who misses a race', () => {
  const first = addEvening(NOTHING, over(5, [entrant(0, 'finished'), entrant(1, 'finished'), entrant(2, 'finished')]));
  const race = over(6, [entrant(0, 'finished', { grid: 1, time: 500_000 }), entrant(1, 'finished', { grid: 0, name: 'Aina' })]), both = addEvening(first, race);
  assert.deepEqual(eveningOf(both, race), [
    { grid: 0, name: 'Aina', points: 18, added: 10 }, { grid: 1, name: 'P0', points: 18, added: 8 }, { grid: null, name: 'P2', points: 6, added: 0 },
  ]);
  assert.equal(first.drivers.length, 3);
  assert.equal(first.drivers[0].points, 10, 'what was before stays as it was');
});

test('the list stays short, and nobody of this race is missing from it', () => {
  let evening = NOTHING;
  for (let i = 0; i < 6; i++) evening = addEvening(evening, over(5 + i, Array.from({ length: 8 }, (_, k) => entrant(k, 'finished', { token: `r${i}-${k}` }))));
  const race = over(20, [entrant(0, 'out'), entrant(1, 'out')]), list = eveningOf(addEvening(evening, race), race);
  assert.ok(list.length <= 16, `${list.length}`);
  assert.deepEqual(list.filter(({ grid }) => grid !== null).map(({ grid }) => grid), [0, 1]);
});

test('the room tells it with the race that is over, without any token', () => {
  const all = seats(2), room = new RoomRace(), { id, go } = drive(room, all, 0, ['t1']);
  assert.equal(room.view().evening, undefined, 'not before everyone is in');
  room.finish(id, 't0', 450_000, 0, go + 450_000);
  const view = room.view();
  assert.deepEqual(view.evening, [{ grid: 1, name: 'P1', points: 10, added: 10 }, { grid: 0, name: 'P0', points: 8, added: 8 }]);
  assert.deepEqual(view.hits, [{ grid: 0, got: 0, gave: 0 }, { grid: 1, got: 0, gave: 0 }]);
  const text = JSON.stringify(view);
  assert.ok(!/token|"t0"|"t1"/.test(text), text);
  assert.deepEqual(parseRace(JSON.parse(text)), view);
  room.tick(all, go + 460_000);
  room.lost('t0', [all[1]], go + 470_000);
  assert.equal(room.view().evening[0].points, 10, 'told again, counted once');
});

test('it goes on after a server restart and over other races', () => {
  const all = seats(2), room = new RoomRace();
  drive(room, all, 0, ['t0', 't1']);
  const again = new RoomRace(JSON.parse(JSON.stringify(room.saved)), JSON.parse(JSON.stringify(room.evening)));
  assert.ok(again.start('time', all[0], all, 1_000_000));
  assert.equal(again.view().evening, undefined);
  again.leave(again.race.id, 't0', 1_000_001);
  assert.equal(again.race, null);
  drive(again, all, 2_000_000, ['t1', 't0']);
  assert.deepEqual(again.view().evening.map(({ points }) => points), [18, 18]);
});

test('an empty room forgets, also without a race', () => {
  const all = seats(2);
  for (const between of [false, true]) {
    const room = new RoomRace();
    drive(room, all, 0, ['t0', 't1']);
    if (between) { room.start('time', all[0], all, 1_000_000); room.leave(room.race.id, 't0', 1_000_001); assert.equal(room.race, null); }
    room.lost('t0', [all[1]], 1_100_000);
    assert.equal(room.evening.drivers.length, 2, 'one is still there');
    assert.equal(room.lost('t1', [], 1_200_000), true, 'so that it is stored');
    assert.equal(room.evening, null);
  }
});

test('who was still driving is ranked by where the referee saw them last', () => {
  const all = seats(3), room = new RoomRace(), { id, go } = drive(room, all, 0, []);
  const see = (token, metres, now) => room.see(token, { status: 'driving', teleport: 0, position: [0, 0, 0], routeDistance: placeOf('loop', LAP_START + metres) }, now);
  for (let metres = 0; metres <= 3000; metres += 30) { see('t1', metres, go + metres * 20); see('t2', metres + 20, go + metres * 20); }
  // Their own last reports are older, and the other way round.
  room.progress(id, 't1', 2900, 0, go + 60_000);
  room.progress(id, 't2', 2800, 0, go + 60_000);
  room.finish(id, 't0', 200_000, 0, go + 200_000);
  for (const [token, metres] of [['t1', 2960], ['t2', 2860]]) room.progress(id, token, metres, 0, go + 140_000);
  room.race.ends = go + 201_000;
  room.tick(all, go + 201_000);
  const { racers, evening } = room.view();
  assert.deepEqual(racers.map(({ grid, outcome }) => [grid, outcome]), [[0, 'finished'], [2, 'late'], [1, 'late']]);
  assert.ok(racers[1].progress > racers[2].progress && racers[1].progress < finishOf('loop'));
  assert.deepEqual(evening.map(({ grid, added }) => [grid, added]), [[0, 10], [2, 8], [1, 6]]);
});
