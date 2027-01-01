import test from 'node:test';
import assert from 'node:assert/strict';
import { FINISH_METRES, HELD_SEAT_MS, mostPoints } from '../components/game/multiplayer/raceMessages.ts';
import { PACK_ROWS } from '../components/game/packs/packRows.ts';
import { finishOf, LAP_START, placeOf, ROUTE_IDS } from '../components/game/multiplayer/raceRoutes.ts';
import { RoomRace, viewFor } from './raceRules.ts';
import { soonest } from './scoreRules.ts';

const seats = count => Array.from({ length: count }, (_, i) => ({ token: `t${i}`, slot: i, name: `P${i}` }));
const MINUTE = 60_000;

/** A race under way with this many racers. Go was at `go`. */
function racing(count, kind = 'time', route) {
  const all = seats(count), room = new RoomRace();
  room.start(kind, all[0], all, 0, route);
  const { id } = room.race;
  all.slice(1).forEach(seat => room.answer(id, seat, true, all, 0));
  assert.equal(room.race.phase, 'countdown');
  const { go } = room.race;
  room.tick(all, go);
  return { room, all, id, go };
}
const outcomes = room => room.view().racers.map(({ name, outcome }) => `${name} ${outcome}`);

test('a race closes joining after 15 s and goes 8 s later', () => {
  const all = seats(2), room = new RoomRace();
  assert.equal(room.start('time', all[0], all, 0), true);
  assert.equal(room.race.phase, 'joining');
  assert.equal(room.tick(all, 14_999), false);
  assert.equal(room.tick(all, 15_000), true);
  assert.deepEqual([room.race.phase, room.race.go], ['countdown', 23_000]);
  assert.equal(room.tick(all, 22_999), false);
  room.tick(all, 23_000);
  assert.equal(room.race.phase, 'racing');
});

test('joining closes at once when everyone has answered', () => {
  const all = seats(3), room = new RoomRace();
  room.start('drift', all[0], all, 0);
  room.answer(room.race.id, all[1], true, all, 1000);
  assert.equal(room.race.phase, 'joining');
  room.answer(room.race.id, all[2], false, all, 4000);
  assert.deepEqual([room.race.phase, room.race.go], ['countdown', 12_000]);
  assert.deepEqual(outcomes(room), ['P0 racing', 'P1 racing']);
});

test('alone in a room it does not wait', () => {
  const [me] = seats(1), room = new RoomRace();
  room.start('time', me, [me], 0);
  assert.deepEqual([room.race.phase, room.race.go], ['countdown', 8000]);
});

test('the first of two starters counts', () => {
  const all = seats(3), room = new RoomRace();
  room.start('time', all[0], all, 0);
  assert.equal(room.start('drift', all[1], all, 1), false);
  assert.deepEqual([room.race.by, room.race.kind], ['P0', 'time']);
});

test('a new race needs the old one to be finished', () => {
  const { room, all, id, go } = racing(2);
  assert.equal(room.start('time', all[1], all, go + 1), false);
  room.leave(id, 't0', go + 2);
  room.leave(id, 't1', go + 3);
  assert.equal(room.race.phase, 'finished');
  assert.equal(room.start('drift', all[1], all, go + 4), true);
  assert.equal(room.race.id, id + 1);
});

test('a room that was empty in between does not give the same id again', () => {
  const [me] = seats(1), room = new RoomRace();
  room.start('time', me, [me], 1_000_000);
  const { id } = room.race;
  room.lost('t0', [], 1_001_000);
  room.tick([], 1_070_000);
  assert.equal(room.race, null);
  room.start('time', me, [me], 1_080_000);
  assert.notEqual(room.race.id, id);
});

test('a newcomer keeps joining open, and one who leaves does not', () => {
  const all = seats(3), room = new RoomRace();
  room.start('time', all[0], all.slice(0, 2), 0);
  room.answer(room.race.id, all[1], true, all, 1000);
  assert.equal(room.race.phase, 'joining');
  room.lost('t2', all.slice(0, 2), 2000);
  assert.equal(room.race.phase, 'countdown');
});

test('nobody joins twice or after joining has closed', () => {
  const all = seats(3), room = new RoomRace();
  room.start('time', all[0], all, 0);
  room.answer(room.race.id, all[1], true, all, 0);
  assert.equal(room.answer(room.race.id, all[1], true, all, 1), false);
  room.tick(all, 15_000);
  assert.equal(room.answer(room.race.id, all[2], true, all, 15_001), false);
  assert.equal(room.race.entrants.length, 2);
});

test('joining with nobody left in it is dropped', () => {
  const all = seats(3), room = new RoomRace();
  room.start('time', all[0], all, 0);
  room.leave(room.race.id, 't0', 1000);
  assert.equal(room.race, null);
});

test('time attack is ordered by time, then late by distance, then out', () => {
  const { room, all, id, go } = racing(5);
  room.finish(id, 't1', 500_000, 0, go + 500_000);
  room.finish(id, 't0', 490_000, 0, go + 500_100);
  room.progress(id, 't2', 8000, 0, go + 500_200);
  room.progress(id, 't3', 9000, 0, go + 500_200);
  room.progress(id, 't4', 12_000, 0, go + 500_200);
  room.leave(id, 't4', go + 500_300);
  assert.equal(room.race.phase, 'racing');
  // They stood still before that, so the clock of each is fresh from the progress above.
  for (let at = 60_000; at < 3 * MINUTE; at += 60_000) for (const token of ['t2', 't3']) room.progress(id, token, (token === 't2' ? 8000 : 9000) + at / 1000, 0, go + 500_200 + at);
  room.tick(all, go + 500_000 + 3 * MINUTE);
  assert.deepEqual(outcomes(room), ['P0 finished', 'P1 finished', 'P3 late', 'P2 late', 'P4 out']);
});

test('drift is ordered by points, a late driver among finishers, out last', () => {
  const { room, all, id, go } = racing(4, 'drift');
  room.progress(id, 't3', 10_000, 90_000, go + 400_000);
  room.leave(id, 't3', go + 400_001);
  room.progress(id, 't2', 12_000, 5000, go + 599_000);
  room.finish(id, 't0', 600_000, 4000, go + 600_000);
  room.finish(id, 't1', 601_000, 6000, go + 601_000);
  for (let at = 1; at <= 4; at++) room.progress(id, 't2', 12_000 + at * 60, 5000, go + 599_000 + at * MINUTE);
  room.tick(all, go + 600_000 + 5 * MINUTE);
  assert.deepEqual(outcomes(room), ['P1 finished', 'P2 late', 'P0 finished', 'P3 out']);
});

test('equal drift points: the earlier finisher is first', () => {
  const { room, id, go } = racing(2, 'drift');
  room.finish(id, 't0', 610_000, 700, go + 610_000);
  room.finish(id, 't1', 600_000, 700, go + 610_000);
  assert.deepEqual(outcomes(room), ['P1 finished', 'P0 finished']);
});

for (const [kind, minutes] of [['time', 3], ['drift', 5]]) test(`ends ${minutes} min after the first finisher in ${kind}`, () => {
  const { room, all, id, go } = racing(2, kind), first = go + 500_000;
  room.finish(id, 't0', 500_000, 0, first);
  for (let at = 0; at < minutes; at++) room.progress(id, 't1', 5000 + at * 60, 0, first + at * MINUTE);
  room.tick(all, first + minutes * MINUTE - 1);
  assert.equal(room.race.phase, 'racing');
  room.tick(all, first + minutes * MINUTE);
  assert.equal(room.race.phase, 'finished');
});

test('ends 40 min after Go when everyone keeps moving', () => {
  const { room, all, id, go } = racing(1);
  for (let at = 1; at < 40; at++) { room.progress(id, 't0', 100 + at * 60, 0, go + at * MINUTE); room.tick(all, go + at * MINUTE); }
  assert.equal(room.race.phase, 'racing');
  room.tick(all, go + 40 * MINUTE);
  assert.deepEqual([room.race.phase, ...outcomes(room)], ['finished', 'P0 late']);
});

test('ends as soon as nobody is racing', () => {
  const { room, id, go } = racing(2);
  room.finish(id, 't0', 500_000, 0, go + 500_000);
  room.leave(id, 't1', go + 500_001);
  assert.equal(room.race.phase, 'finished');
});

test('less than 50 m of new road in 90 s is out, 50 m starts the 90 s again', () => {
  const { room, all, id, go } = racing(2);
  room.progress(id, 't0', 109, 0, go + 80_000);
  room.progress(id, 't1', 110, 0, go + 80_000);
  room.tick(all, go + 90_000);
  assert.deepEqual(outcomes(room), ['P1 racing', 'P0 out']);
  room.tick(all, go + 169_999);
  assert.equal(room.race.phase, 'racing');
  room.tick(all, go + 170_000);
  assert.equal(room.race.phase, 'finished');
});

test('a lost racer has 60 s, keeps the seat, and may finish on returning', () => {
  const { room, all, id, go } = racing(2);
  room.progress(id, 't0', 13_000, 0, go + 480_000);
  room.progress(id, 't1', 12_000, 0, go + 480_000);
  room.lost('t0', all.slice(1), go + 490_000);
  assert.deepEqual(room.held(go + 549_999), [{ token: 't0', slot: 0 }]);
  room.tick(all.slice(1), go + 549_999);
  assert.equal(room.back('t0', id, go + 549_999, 0), true);
  assert.deepEqual(room.held(go + 549_999), []);
  assert.equal(room.finish(id, 't0', 495_000, 0, go + 550_000), true);
  assert.equal(room.view().racers[0].time, 495_000);
});

test('a lost racer who stays away for 60 s is out', () => {
  const { room, all, id, go } = racing(2);
  room.lost('t0', all.slice(1), go);
  room.tick(all.slice(1), go + 60_000);
  assert.deepEqual(outcomes(room), ['P1 racing', 'P0 out']);
  assert.deepEqual(room.held(go + 60_000), []);
  assert.equal(room.back('t0', id, go + 61_000, 0), false);
});

test('returning without the race id is out', () => {
  const { room, all, go } = racing(2);
  room.lost('t0', all.slice(1), go + 1000);
  assert.equal(room.back('t0', null, go + 2000, 0), true);
  assert.deepEqual(outcomes(room), ['P1 racing', 'P0 out']);
});

test('returning without the race id while joining asks again', () => {
  const all = seats(3), room = new RoomRace();
  room.start('time', all[0], all, 0);
  room.answer(room.race.id, all[1], true, all, 0);
  room.back('t1', null, 1000, 1);
  assert.deepEqual(outcomes(room), ['P0 racing']);
  assert.equal(room.answer(room.race.id, all[1], true, all, 2000), true);
});

test('a racer who is out, or finished and gone, has no slot', () => {
  const { room, all, id, go } = racing(3);
  room.leave(id, 't0', go + 1);
  room.finish(id, 't1', 500_000, 0, go + 500_000);
  room.lost('t1', [all[0], all[2]], go + 500_001);
  const slots = Object.fromEntries(room.view().racers.map(({ name, slot }) => [name, slot]));
  assert.deepEqual(slots, { P0: null, P1: null, P2: 2 });
});

test('impossible numbers change nothing', () => {
  const { room, id, go } = racing(1, 'drift'), now = go + 400_000;
  const refused = [
    () => room.finish(id, 't0', 299_000, 0, now),
    () => room.finish(id, 't0', 402_001, 0, now),
    () => room.finish(id, 't0', 390_000, mostPoints(FINISH_METRES) + 1, now),
    () => room.progress(id, 't0', FINISH_METRES + 1, 0, now),
    () => room.progress(id, 't0', 1000, mostPoints(1000) + 1, now),
    () => room.progress(id + 1, 't0', 1000, 0, now),
  ];
  refused.forEach((call, i) => assert.equal(call(), false, `${i}`));
  assert.equal(room.progress(id, 't0', 1000, 500, now), true);
  assert.equal(room.progress(id, 't0', 900, 400, now), false);
  assert.deepEqual([room.view().racers[0].progress, room.view().racers[0].points], [1000, 500]);
});

test('progress before Go, and from someone who did not join, changes nothing', () => {
  const all = seats(2), room = new RoomRace();
  room.start('time', all[0], all, 0);
  room.tick(all, 15_000);
  assert.equal(room.progress(room.race.id, 't0', 100, 0, 16_000), false);
  room.tick(all, 23_000);
  assert.equal(room.progress(room.race.id, 't1', 100, 0, 24_000), false);
  assert.equal(room.finish(room.race.id, 't1', 500_000, 0, 600_000), false);
});

test('dropped when nobody is connected and no seat is held', () => {
  const { room, go } = racing(1);
  room.lost('t0', [], go);
  assert.ok(room.race);
  room.tick([], go + 60_000);
  assert.equal(room.race, null);
});

test('a finished race goes with the last player', () => {
  const { room, id, go } = racing(1);
  room.finish(id, 't0', 500_000, 0, go + 500_000);
  assert.equal(room.race.phase, 'finished');
  room.lost('t0', [], go + 500_001);
  assert.equal(room.race, null);
});

test('next() names the earliest deadline', () => {
  const all = seats(2), room = new RoomRace();
  assert.equal(room.next(), null);
  room.start('time', all[0], all, 0);
  assert.equal(room.next(), 15_000);
  room.tick(all, 15_000);
  assert.equal(room.next(), 23_000);
  room.tick(all, 23_000);
  assert.equal(room.next(), 23_000 + 90_000);
  room.lost('t0', [all[1]], 30_000);
  assert.equal(room.next(), 90_000);
  room.leave(room.race.id, 't0', 31_000);
  assert.equal(room.next(), null);
});

test('it goes on from what was stored', () => {
  const { room, id, go } = racing(2);
  const again = new RoomRace(JSON.parse(JSON.stringify(room.race)));
  assert.equal(again.finish(id, 't0', 500_000, 0, go + 500_000), true);
  assert.equal(room.view().racers[0].outcome, 'racing');
});

test('the clock in the view is 32 bit', () => {
  const [me] = seats(1), room = new RoomRace(), now = 1_798_000_000_000;
  room.start('time', me, [me], now);
  assert.equal(room.view().go, (now + 8000) % 2 ** 32);
});

test('a newcomer who gets the seat of a racer is never taken for them', () => {
  // The minute is over, but the room has not woken up for it yet.
  const late = racing(2);
  late.room.lost('t0', late.all.slice(1), late.go);
  assert.equal(late.room.back('new', null, late.go + 60_000, 0), true);
  assert.deepEqual(late.room.view().racers.map(({ name, slot, outcome }) => [name, slot, outcome]), [['P1', 1, 'racing'], ['P0', null, 'out']]);
  // The server was restarted, so nobody was seen leaving.
  const { room, id, go } = racing(2);
  assert.equal(room.back('new', null, go + 1000, 0), true);
  assert.deepEqual(room.view().racers.map(({ slot, outcome }) => [slot, outcome]), [[null, 'racing'], [1, 'racing']]);
  assert.equal(room.back('t0', id, go + 2000, 2), true);
  assert.deepEqual(room.view().racers.map(({ slot }) => slot), [2, 1]);
  assert.equal(room.back('t0', id, go + 2000, 2), false);
});

/** Racer 0 reports every 2 s at an even speed and finishes after this many ms. */
function driven(room, id, go, { time = 500_000, late = 0, points = 0, skip = () => false } = {}) {
  for (let at = 2000; at < time; at += 2000)
    if (!skip(at)) room.progress(id, 't0', 60 + (FINISH_METRES - 60) * at / time, points * at / time, go + at);
  return room.finish(id, 't0', time, points, go + time + late);
}

test('a finish that was watched all the way is for the leaderboard', () => {
  const { room, id, go } = racing(1);
  assert.equal(room.fairResult('t0'), null);
  assert.ok(driven(room, id, go, { late: 400 }));
  assert.deepEqual(room.fairResult('t0'), { kind: 'time', route: 'full', road: 'dry', result: 500_000 });
  const drift = racing(1, 'drift');
  driven(drift.room, drift.id, drift.go, { points: 9000 });
  assert.deepEqual(drift.room.fairResult('t0'), { kind: 'drift', route: 'full', road: 'dry', result: 9000 });
});

test('a finish that was not is only for the race', () => {
  for (const [why, how] of [['told late', { late: 20_000 }], ['a jump', { skip: at => at > 100_000 && at < 300_000 }]]) {
    const { room, id, go } = racing(1);
    assert.ok(driven(room, id, go, how), why);
    assert.equal(room.fairResult('t0'), null, why);
  }
  const { room, id, go } = racing(1);
  assert.equal(driven(room, id, go, { time: 290_000 }), false, 'nobody is that fast');
  const drift = racing(1, 'drift');
  driven(drift.room, drift.id, drift.go);
  assert.equal(drift.room.fairResult('t0'), null, 'no points');
});

test('a race from before this version can still finish', () => {
  const { room, id, go } = racing(1), old = JSON.parse(JSON.stringify(room.race));
  for (const entrant of old.entrants) { delete entrant.seen; delete entrant.fair; }
  const again = new RoomRace(old);
  assert.ok(driven(again, id, go));
  assert.equal(again.fairResult('t0'), null);
});

test('a race goes over the route it was started with, and ends at its finish', () => {
  for (const route of ROUTE_IDS) {
    const { room, id, go } = racing(2, 'time', route), finish = finishOf(route), quickest = soonest(finish, route);
    assert.equal(room.view().route, route);
    assert.equal(room.progress(id, 't0', finish + 50, 0, go + quickest * 2), false, `${route}: past the finish`);
    assert.equal(room.finish(id, 't0', quickest - 1000, 0, go + quickest * 2), false, `${route}: nobody is that fast`);
    assert.ok(room.finish(id, 't0', quickest * 1.5, 0, go + quickest * 2), route);
    assert.deepEqual([room.view().racers[0].outcome, room.view().racers[0].progress], ['finished', finish]);
  }
  const { room } = racing(1), { route, ...old } = room.race;
  assert.equal(route, 'full');
  assert.equal(new RoomRace(old).view().route, 'full', 'a race kept from before the routes');
});

const wetSeats = (...knows) => seats(knows.length).map((seat, i) => ({ ...seat, ...(knows[i] && { wet: true }) }));

test('a race has the road it was started with, and one saved without a road is dry', () => {
  const all = wetSeats(true, true), room = new RoomRace();
  assert.equal(room.start('time', all[0], all, 0, 'half', 'wet'), true);
  assert.deepEqual([room.view().road, room.view().route], ['wet', 'half']);
  const old = new RoomRace();
  old.start('time', all[0], all, 0);
  assert.equal(old.view().road, 'dry');
  const { road: _, ...saved } = old.race;
  assert.equal(new RoomRace(saved).view().road, 'dry');
});

test('a page from before the rain can neither start nor enter a wet race, but may once it is reloaded', () => {
  const all = wetSeats(true, false), room = new RoomRace();
  assert.equal(room.start('time', all[1], all, 0, 'full', 'wet'), false);
  assert.equal(room.race, null);
  room.start('time', all[0], all, 0, 'full', 'wet');
  const { id } = room.race;
  room.answer(id, all[1], true, all, 1000);
  assert.deepEqual([room.race.phase, room.view().racers.map(({ name }) => name)], ['joining', ['P0']]);
  const reloaded = { ...all[1], wet: true };
  assert.equal(room.answer(id, reloaded, true, [all[0], reloaded], 9000), true);
  assert.deepEqual([room.race.phase, outcomes(room)], ['countdown', ['P0 racing', 'P1 racing']]);
});

test('a page that cannot join does not hold a wet race up for longer than 15 s, and can say not now', () => {
  const all = wetSeats(true, false), room = new RoomRace();
  room.start('time', all[0], all, 0, 'full', 'wet');
  room.answer(room.race.id, all[1], true, all, 1000);
  room.tick(all, 15_000);
  assert.deepEqual([room.race.phase, outcomes(room)], ['countdown', ['P0 racing']]);
  const other = new RoomRace();
  other.start('time', all[0], all, 0, 'full', 'wet');
  assert.equal(other.answer(other.race.id, all[1], false, all, 1000), true);
  assert.equal(other.race.phase, 'countdown');
});

test('a dry race is the same for old and new pages', () => {
  const all = wetSeats(true, false), room = new RoomRace();
  assert.equal(room.start('time', all[1], all, 0), true);
  room.answer(room.race.id, all[0], true, all, 0);
  assert.deepEqual([room.race.phase, outcomes(room)], ['countdown', ['P1 racing', 'P0 racing']]);
});

test('the invitation tells an old page to reload, and only while it can still join', () => {
  const all = wetSeats(true, false), room = new RoomRace();
  room.start('time', { ...all[0], name: 'Hafiy' }, all, 0, 'full', 'wet');
  const view = room.view();
  assert.equal(viewFor(view, { wet: true }), view);
  assert.deepEqual(viewFor(view, {}), { ...view, by: 'Reload to join. Hafiy' });
  assert.equal(viewFor(null, {}), null);
  room.tick(all, 15_000);
  assert.equal(viewFor(room.view(), {}).by, 'Hafiy');
  const dry = new RoomRace();
  dry.start('time', all[0], all, 0);
  assert.equal(viewFor(dry.view(), {}).by, 'P0');
});

test('the leaderboards hear which road a result is from', () => {
  const all = wetSeats(true), room = new RoomRace();
  room.start('time', all[0], all, 0, 'full', 'wet');
  const { id, go } = room.race;
  room.tick(all, go);
  Object.assign(room.race.entrants[0], { outcome: 'finished', time: 700_000, fair: true });
  assert.deepEqual(room.fairResult(all[0].token), { kind: 'time', route: 'full', road: 'wet', result: 700_000 });
  assert.equal(room.race.id, id);
});

const packSeats = count => seats(count).map(seat => ({ ...seat, wet: true, packs: true }));
/** A pack race in the asked phase. */
function packRace(phase, count = 2) {
  const all = packSeats(count), room = new RoomRace();
  all[0].name = 'Aina';
  assert.equal(room.start('pack', all[0], all, 0, 'loop'), true);
  const { id } = room.race;
  if (phase !== 'joining') all.slice(1).forEach(seat => room.answer(id, seat, true, all, 0));
  if (phase === 'racing') room.tick(all, room.race.go);
  assert.equal(room.race.phase, phase);
  return { room, all, id, go: room.race.go };
}

test('an older page reads what to do, joins nothing and stays in the room', () => {
  const { room, all, id } = packRace('joining'), view = room.view(), old = { ...all[1], packs: undefined };
  assert.equal(viewFor(view, { wet: true, packs: true }), view);
  const shown = viewFor(view, { wet: true });
  assert.deepEqual([shown.kind, shown.route, shown.by, shown.phase], ['time', 'full', 'Reload to join. Aina', 'joining']);
  assert.equal(viewFor(view, {}).by, 'Reload to join. Aina');
  for (const phase of ['countdown', 'racing']) assert.equal(viewFor(packRace(phase).room.view(), { wet: true }), null, phase);
  assert.equal(room.answer(id, old, true, all, 1000), false);
  assert.equal(room.race.phase, 'joining');
  assert.equal(new RoomRace().start('pack', old, all, 0, 'loop'), false);
  assert.equal(room.answer(id, all[1], true, all, 2000), true, 'and once it is reloaded it joins');
});

test('a pack race gives no result for a leaderboard', () => {
  const { room, id, go } = packRace('racing');
  for (let s = 10; s < 400; s += 10) room.progress(id, 't0', 60 + s * 25, 0, go + s * 1000);
  assert.equal(room.finish(id, 't0', 400_000, 0, go + 400_000), true);
  assert.equal(room.view().racers[0].outcome, 'finished');
  assert.equal(room.fairResult('t0'), null);
});

test('nobody laps the loop faster than 70 m/s all the way', () => {
  const { room, id, go } = packRace('racing');
  assert.equal(room.finish(id, 't0', 143_900, 0, go + 143_900), false);
  assert.equal(room.finish(id, 't0', 200_000, 0, go + 200_000), true);
  assert.equal(room.race.ends, go + 200_000 + 3 * MINUTE);
  assert.equal(room.view().racers[0].progress, finishOf('loop'));
});

const ROW = PACK_ROWS[0];
const carAt = metres => ({ status: 'driving', teleport: 0, position: [0, 0, 0], routeDistance: placeOf('loop', LAP_START + metres) });
/** A pack race in which everybody has just driven to the first row. */
function atTheRow(count = 2) {
  const { room, all, id, go } = packRace('racing', count);
  for (let metres = 0; metres <= ROW.metres; metres += 30) all.forEach(({ token }, i) => room.see(token, carAt(metres - i), go + metres * 20));
  return { room, all, id, go, now: go + ROW.metres * 20 };
}
const claim = (id, box, row = 0) => ({ t: 'race-pack-claim', id, row, box });

test('there is a referee only while a pack race is racing', () => {
  for (const phase of ['joining', 'countdown']) assert.equal(packRace(phase).room.packs, null, phase);
  const { room, all, id, go } = packRace('racing');
  assert.deepEqual([room.packs.race, room.packs.order, room.packs.held], [id, [0, 1], [null, null]]);
  for (const { token } of all) assert.ok(room.finish(id, token, 500_000, 0, go + 500_000));
  assert.deepEqual([room.race.phase, room.packs], ['finished', null]);
  const other = racing(2);
  assert.equal(other.room.packs, null, 'none for a time attack');
  assert.equal(other.room.see('t0', carAt(0), other.go + 10), false);
  assert.equal(other.room.pack(claim(other.id, 0), 't0', other.go + 10), false);
});

test('the referee hears of claims and uses, of this race and from its racers only', () => {
  const { room, id, now } = atTheRow();
  assert.equal(room.pack(claim(id + 1, 0), 't0', now), false, 'another race');
  assert.equal(room.pack(claim(id, 0), 'stranger', now), false);
  assert.ok(room.pack(claim(id, 0), 't0', now));
  assert.ok(room.packs.held[0]);
  assert.ok(room.pack({ t: 'race-pack-use', id }, 't0', now + 100));
  assert.equal(room.packs.held[0], null);
  // The first never draws one that needs a target.
  assert.equal(room.packs.effects.length + room.packs.shields.length + room.packs.spills.length, 1);
});

test('the news of the packs is told once, and a changed order not on every state', () => {
  const { room, id, now } = atTheRow();
  room.packNews(now);
  assert.equal(room.packNews(now + 1000), null, 'nothing new');
  room.pack(claim(id, 0), 't0', now + 1000);
  assert.equal(room.packNews(now + 1000).taken.length, 1, 'a claim at once');
  for (let i = 1; i <= 2; i++) assert.ok(room.see('t1', carAt(ROW.metres + i * 20), now + 1000 + i) || i > 1);
  assert.equal(room.packNews(now + 1010), null, 'overtaken right after other news');
  assert.deepEqual(room.packNews(now + 1250).order, [1, 0]);
  assert.equal(room.packNews(now + 1260), null);
});

test('who finishes, leaves or stands still is out of the order, and what they held is lost', () => {
  const { room, all, id, go, now } = atTheRow(4);
  all.forEach(({ token }, box) => assert.ok(room.pack(claim(id, box), token, now)));
  room.leave(id, 't1', now + 100);
  assert.deepEqual([room.packs.order, room.packs.held[1]], [[0, 2, 3], null]);
  assert.ok(room.packNews(now + 100));
  assert.ok(room.finish(id, 't0', 500_000, 0, go + 500_000));
  assert.deepEqual([room.packs.order, room.packs.held[0]], [[2, 3], null]);
  room.progress(id, 't2', 9000, 0, go + 500_000);
  room.tick(all, go + 500_001);
  assert.deepEqual([room.packs.order, room.packs.held[3]], [[2], null], 'stood still');
});

test('who is back within the minute finds the pack they held', () => {
  const { room, all, id, now } = atTheRow();
  room.pack(claim(id, 0), 't0', now);
  const held = room.packs.held[0];
  room.lost('t0', all.slice(1), now + 100);
  assert.deepEqual([room.packs.order, room.packs.held[0]], [[1], held]);
  assert.ok(room.back('t0', id, now + 20_000, 0));
  room.see('t0', carAt(ROW.metres + 500), now + 20_100);
  assert.deepEqual([room.packs.order, room.packs.held[0]], [[0, 1], held]);
  room.lost('t0', all.slice(1), now + 30_000);
  room.tick(all.slice(1), now + 90_000);
  assert.deepEqual(room.packs?.held[0] ?? null, null, 'too late');
});

test('a restarted server goes on with the packs as they were', () => {
  const { room, id, now } = atTheRow();
  room.pack(claim(id, 0), 't0', now);
  const again = new RoomRace(JSON.parse(JSON.stringify(room.saved)));
  assert.deepEqual(again.packs, room.packs);
  assert.ok(again.pack({ t: 'race-pack-use', id }, 't0', now + 100));
  assert.equal('packs' in racing(2).room.saved, false, 'other races are saved as before');
});

test('a driver the referee has lost sight of is back with the next report', () => {
  const at = metres => ({ status: 'driving', teleport: 0, position: [0, 0, 0], routeDistance: placeOf('loop', LAP_START + metres) }), [{ metres: ROW }] = PACK_ROWS;
  const silences = {
    'nothing heard since Go': () => {},
    // What stood in the line arrives together, and the car is far on.
    'a line that stood still': (room, go) => { room.see('t1', at(0), go + 1000); room.see('t1', at(ROW - 100), go + 1001); },
  };
  for (const [name, silence] of Object.entries(silences)) {
    const { room, id, go } = packRace('racing'), claim = now => { room.pack({ t: 'race-pack-claim', id, row: 0, box: 0 }, 't1', now); return room.packs.held[1]; };
    silence(room, go);
    // It drives on, and its states come as always.
    let now = go + 1002, far = ROW - 40;
    for (; far < ROW; far += 2, now += 67) room.see('t1', at(far), now);
    assert.equal(claim(now), null, `${name}: too far to believe`);
    room.progress(id, 't1', LAP_START + far, 0, now);
    room.see('t1', at(far + 2), now + 67);
    assert.ok(claim(now + 68), name);
  }
});

const MODDED = { car: 's70', setup: 'modded' }, CIVIC = { car: 'civic', setup: 'stock' }, MYVI = { car: 'myvi', setup: 'modded' }, AXIA = { car: 'axia', setup: 'stock' };
const classSeats = count => packSeats(count).map(seat => ({ ...seat, classes: true }));
const ridesOf = room => room.view().racers.map(({ car, setup }) => car && `${car} ${setup}`);
/** A race for class A that the first of these players has started in the S70 Modded. */
function classRace(all) {
  const room = new RoomRace();
  assert.equal(room.start('time', all[0], all, 0, 'full', 'dry', { ride: MODDED, cls: 'A' }), true);
  return { room, id: room.race.id };
}

test('only cars of the class may start and join', () => {
  const all = classSeats(3), none = new RoomRace();
  assert.equal(none.start('time', all[0], all, 0, 'full', 'dry', { ride: AXIA, cls: 'A' }), false);
  assert.equal(none.start('time', all[0], all, 0, 'full', 'dry', { cls: 'A' }), false);
  assert.equal(none.start('drift', all[0], all, 0, 'full', 'dry', { ride: MODDED, cls: 'A' }), false, 'classes are for timed races');
  assert.equal(none.start('pack', all[0], all, 0, 'loop', 'dry', { ride: MODDED, cls: 'A' }), false);
  assert.equal(none.race, null);
  const { room, id } = classRace(all);
  assert.equal(room.view().cls, 'A');
  assert.equal(room.answer(id, all[1], true, all, 1000, MYVI), false);
  assert.equal(room.answer(id, all[1], true, all, 1000), false);
  assert.deepEqual([room.race.phase, ridesOf(room)], ['joining', ['s70 modded']]);
  assert.equal(room.answer(id, all[1], true, all, 14_000, CIVIC), true);
  assert.deepEqual(ridesOf(room), ['s70 modded', 'civic stock']);
  room.tick(all, 15_000);
  assert.equal(room.answer(id, all[2], true, all, 15_001, CIVIC), false, 'the entry is closed');
});

test('a second answer changes the ride while the entry is open, if it fits', () => {
  const all = classSeats(3), { room, id } = classRace(all);
  room.answer(id, all[1], true, all, 1000, CIVIC);
  assert.equal(room.answer(id, all[1], true, all, 2000, MYVI), false);
  assert.equal(room.answer(id, all[1], true, all, 2000), false);
  assert.equal(room.answer(id, all[1], true, all, 2000, CIVIC), false, 'nothing new');
  assert.deepEqual(ridesOf(room), ['s70 modded', 'civic stock']);
  assert.equal(room.answer(id, all[1], true, all, 3000, MODDED), true);
  assert.deepEqual([room.race.phase, ridesOf(room)], ['joining', ['s70 modded', 's70 modded']]);
  room.tick(all, 15_000);
  assert.equal(room.answer(id, all[1], true, all, 15_001, CIVIC), false);
  assert.deepEqual(ridesOf(room), ['s70 modded', 's70 modded']);
});

test('an open race takes every car, also from an old page that names none', () => {
  const all = [...classSeats(2), seats(3)[2]], room = new RoomRace();
  assert.equal(room.start('time', all[0], all, 0, 'full', 'dry', { ride: MODDED }), true);
  const { id } = room.race;
  assert.equal(room.answer(id, all[1], true, all, 1000, AXIA), true);
  assert.equal(room.answer(id, all[2], true, all, 2000), true);
  assert.equal(room.race.phase, 'countdown');
  assert.deepEqual(ridesOf(room), ['s70 modded', 'axia stock', undefined]);
  const view = room.view();
  assert.equal('cls' in view, false);
  assert.equal(['car', 'setup', 'mode'].some(field => field in view.racers[2]), false);
  assert.equal(new RoomRace().start('time', all[2], all, 0), true, 'and it can start one');
});

test('an old page is told to reload for a race of one class', () => {
  const all = classSeats(2), { classes: _, ...old } = all[1];
  all[0].name = 'Ali';
  const { room, id } = classRace(all), view = room.view(), { cls, ...open } = view;
  assert.equal(cls, 'A');
  assert.equal(viewFor(view, all[1]), view);
  assert.deepEqual(viewFor(view, old), { ...open, by: 'Reload to join. Ali' });
  assert.equal(room.answer(id, old, true, all, 1000, CIVIC), false);
  assert.equal(new RoomRace().start('time', old, all, 0, 'full', 'dry', { ride: MODDED, cls: 'A' }), false);
  assert.equal(room.tick(all, 14_999), false);
  assert.equal(room.tick(all, 15_000), true);
  assert.equal(room.race.phase, 'countdown');
  const shown = viewFor(room.view(), old);
  assert.deepEqual([shown.by, 'cls' in shown], ['Ali', false]);
});

test('who comes back has the same seat and ride', () => {
  const all = classSeats(2), { room, id } = classRace(all);
  room.answer(id, all[1], true, all, 0, CIVIC);
  const { go } = room.race;
  room.tick(all, go);
  const before = room.view();
  room.lost('t1', [all[0]], go + 1000);
  const restored = new RoomRace(JSON.parse(JSON.stringify(room.saved)));
  for (const one of [room, restored]) {
    assert.deepEqual(one.held(go + 2000), [{ token: 't1', slot: 1 }]);
    assert.equal(one.back('t1', id, go + 1000 + HELD_SEAT_MS - 1, 1), true);
    assert.deepEqual(one.view(), before);
    assert.deepEqual([one.view().cls, ridesOf(one)], ['A', ['s70 modded', 'civic stock']]);
  }
});

test('the result has the ride of the entry and the mode of the finish', () => {
  const [me] = classSeats(1), { room, id } = classRace([me]), { go } = room.race;
  room.tick([me], go);
  assert.equal('mode' in room.view().racers[0], false);
  for (let at = 2000; at < 500_000; at += 2000) room.progress(id, 't0', 60 + (FINISH_METRES - 60) * at / 500_000, 0, go + at);
  assert.equal(room.finish(id, 't0', 500_000, 0, go + 500_000, 'sport'), true);
  assert.deepEqual(room.fairResult('t0'), { kind: 'time', route: 'full', road: 'dry', result: 500_000, ...MODDED, mode: 'sport' });
  assert.equal(room.view().racers[0].mode, 'sport');
  assert.equal(room.finish(id, 't0', 500_000, 0, go + 500_001, 'pro'), false, 'the first finish counts');
  assert.equal(room.fairResult('t0').mode, 'sport');
});

test('a pack race sends no rides', () => {
  const all = classSeats(2), room = new RoomRace();
  const noRides = phase => {
    assert.equal(room.view().phase, phase);
    for (const racer of room.view().racers) for (const field of ['car', 'setup', 'mode']) assert.equal(field in racer, false, `${field} while ${phase}`);
  };
  assert.equal(room.start('pack', all[0], all, 0, 'loop', 'dry', { ride: MODDED }), true);
  noRides('joining');
  const { id } = room.race;
  room.answer(id, all[1], true, all, 0, AXIA);
  noRides('countdown');
  const { go } = room.race;
  room.tick(all, go);
  noRides('racing');
  for (let s = 10; s < 400; s += 10) for (const { token } of all) room.progress(id, token, 60 + s * 25, 0, go + s * 1000);
  for (const { token } of all) assert.equal(room.finish(id, token, 400_000, 0, go + 400_000, 'pro'), true);
  noRides('finished');
});

test('a race saved before the classes is open', () => {
  const all = classSeats(2), before = new RoomRace();
  before.start('time', all[0], all, 0);
  const again = new RoomRace(JSON.parse(JSON.stringify(before.saved))), { id } = again.race;
  assert.equal('cls' in again.view(), false);
  assert.equal(again.answer(id, all[1], true, all, 1000, AXIA), true);
  assert.deepEqual(ridesOf(again), [undefined, 'axia stock']);
});

test('who leaves or reloads during the entry needs a car that fits again, and the next race may be open', () => {
  const all = classSeats(3), { room, id } = classRace(all), [, second] = all;
  room.answer(id, second, true, all, 1000, CIVIC);
  assert.equal(room.leave(id, 't1', 2000), true);
  assert.deepEqual(ridesOf(room), ['s70 modded']);
  assert.equal(room.answer(id, second, true, all, 3000, AXIA), false);
  assert.equal(room.answer(id, second, true, all, 3000), false);
  assert.equal(room.answer(id, second, true, all, 4000, MODDED), true);
  assert.deepEqual(ridesOf(room), ['s70 modded', 's70 modded']);
  // A reloaded page knows of no race.
  room.lost('t1', [all[0], all[2]], 5000);
  assert.equal(room.back('t1', null, 6000, 1), true);
  assert.deepEqual([room.race.phase, ridesOf(room)], ['joining', ['s70 modded']]);
  assert.equal(room.answer(id, second, true, all, 7000, AXIA), false);
  assert.equal(room.answer(id, second, true, all, 7000, CIVIC), true);
  assert.deepEqual(ridesOf(room), ['s70 modded', 'civic stock']);
  room.tick(all, 15_000);
  for (const token of ['t0', 't1']) room.leave(id, token, 16_000);
  assert.equal(room.race.phase, 'finished');
  assert.equal(room.start('time', second, all, 17_000, 'full', 'dry', { ride: AXIA }), true);
  assert.equal('cls' in room.view(), false);
  assert.equal(room.answer(id + 1, all[0], true, all, 18_000, MODDED), true);
  assert.deepEqual(ridesOf(room), ['axia stock', 's70 modded']);
});
