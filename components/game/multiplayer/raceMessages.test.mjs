import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB_LENGTH } from '../environment/climb.ts';
import { START_POINTS } from '../environment/route.ts';
import { easiest, FINISH_METRES, inOrder, isMode, MODES, parseRace, parseRaceRequest, START_METRES } from './raceMessages.ts';

const racer = grid => ({ grid, slot: grid, name: 'Sixteen letters!', progress: 12345.6, points: 1234567, time: 1234567, outcome: 'finished' });
const race = { id: 1798000000, kind: 'drift', route: 'downhill', road: 'wet', phase: 'racing', by: 'Sixteen letters!', closes: 4294967295, go: 4294967295, racers: Array.from({ length: 8 }, (_, i) => racer(i)) };

test('the race runs from the Sempah start to the end of the climb', () => {
  assert.ok(Math.abs(FINISH_METRES - CLIMB_LENGTH) < 0.01);
  assert.equal(START_METRES, START_POINTS.sempah.distance);
});

test('a full race survives the wire and stays small', () => {
  const text = JSON.stringify(race);
  assert.deepEqual(parseRace(JSON.parse(text)), race);
  assert.ok(text.length < 2000, `${text.length}`);
  assert.deepEqual(parseRace({ ...race, racers: [{ ...racer(0), slot: null, time: null }] }).racers[0].slot, null);
});

test('an unreadable race is refused', () => {
  const bad = [
    null, 5, { ...race, id: -1 }, { ...race, kind: 'sprint' }, { ...race, phase: 'none' }, { ...race, go: NaN }, { ...race, by: 5 },
    { ...race, racers: [...race.racers, racer(8)] }, { ...race, racers: null },
    ...[{ name: undefined }, { outcome: 'lost' }, { points: null }, { slot: 8 }, { grid: 1.5 }, { time: 'x' }].map(change => ({ ...race, racers: [{ ...racer(0), ...change }] })),
  ];
  bad.forEach((value, i) => assert.equal(parseRace(value), null, `${i}`));
});

test('requests are read strictly', () => {
  const good = [
    { t: 'race-start', kind: 'time', route: 'sprint', road: 'wet' }, { t: 'race-answer', id: 3, join: false }, { t: 'race-leave', id: 3 },
    { t: 'race-progress', id: 3, metres: 100.5, points: 7 }, { t: 'race-finish', id: 3, time: 500000, points: 0 },
  ];
  for (const message of good) assert.deepEqual(parseRaceRequest({ ...message, more: 1 }), message);
  const bad = [
    { t: 'race-start', kind: 'x' }, { t: 'race-start', kind: 'time', route: 'moon' }, { t: 'race-start', kind: 'time', route: 'full', road: 'snow' }, { t: 'race-answer', id: 3 }, { t: 'race-leave', id: 1.5 }, { t: 'race-progress', id: 3, metres: -1, points: 0 },
    { t: 'race-progress', id: 3, metres: Infinity, points: 0 }, { t: 'race-finish', id: 3, time: 5, points: -1 }, { t: 'race-win', id: 3 },
  ];
  bad.forEach((value, i) => assert.equal(parseRaceRequest(value), null, `${i}`));
});

test('a race without a road is dry, and an unknown road is refused', () => {
  const race = { id: 3, kind: 'time', route: 'half', phase: 'joining', by: 'Ali', closes: 5, go: 0, racers: [] };
  assert.equal(parseRace(race).road, 'dry');
  assert.equal(parseRace({ ...race, road: 'wet' }).road, 'wet');
  assert.equal(parseRace({ ...race, road: 'snow' }), null);
  assert.equal(parseRaceRequest({ t: 'race-start', kind: 'time' }).road, 'dry');
});

test('a pack race is on the loop, and nothing else is', () => {
  const ask = (kind, route) => parseRaceRequest({ t: 'race-start', kind, route, road: 'dry' });
  assert.deepEqual(ask('pack', 'loop'), { t: 'race-start', kind: 'pack', route: 'loop', road: 'dry' });
  assert.equal(ask('pack', 'full'), null);
  assert.equal(ask('pack'), null);
  assert.equal(ask('time', 'loop'), null);
  assert.equal(ask('drift', 'loop'), null);
  const packs = { ...race, kind: 'pack', route: 'loop' };
  assert.deepEqual(parseRace(packs), packs);
  assert.equal(parseRace({ ...race, route: 'loop' }), null);
  assert.equal(parseRace({ ...race, kind: 'pack' }), null);
});

test('a pack race is ordered by time, then by how far the others came', () => {
  const done = (grid, time) => ({ ...racer(grid), time, progress: 10_196 }), late = (grid, progress) => ({ ...racer(grid), time: null, progress, outcome: 'late' });
  const racers = [{ ...racer(0), outcome: 'out', time: null }, late(1, 4000), done(2, 420_000), late(3, 9000), done(4, 400_000)];
  assert.deepEqual(inOrder('pack', racers).map(({ grid }) => grid), [4, 2, 3, 1, 0]);
});

test("the evening's score and the hits are read strictly, and an older server sends neither", () => {
  const packs = { ...race, kind: 'pack', route: 'loop', phase: 'finished' }, row = { grid: 0, name: 'Aina', points: 34, added: 10 }, hit = { grid: 0, got: 6, gave: 1 };
  const full = { ...packs, evening: [row, { ...row, grid: null, added: 0 }], hits: [hit] };
  assert.deepEqual(parseRace(full), full);
  assert.ok(!('evening' in parseRace(packs)) && !('hits' in parseRace(packs)));
  const bad = [{ evening: 5 }, { evening: [{ ...row, grid: 8 }] }, { evening: [{ ...row, name: 1 }] }, { evening: [{ ...row, points: -1 }] }, { evening: Array(17).fill(row) }, { hits: [{ ...hit, got: 1.5 }] }, { hits: [null] }, { hits: Array(9).fill(hit) }];
  bad.forEach((more, i) => assert.equal(parseRace({ ...full, ...more }), null, `${i}`));
});

test('the easiest mode wins', () => {
  assert.deepEqual([...MODES], ['arcade', 'sport', 'pro']);
  assert.equal(easiest('pro', 'arcade'), 'arcade');
  assert.equal(easiest('arcade', 'pro'), 'arcade');
  assert.equal(easiest('sport', 'sport'), 'sport');
  assert.equal(easiest(null, 'pro'), 'pro');
  assert.ok(MODES.every(isMode) && !isMode('easy') && !isMode(undefined));
});

const start = { t: 'race-start', kind: 'time', route: 'full', road: 'dry' }, ride = { car: 's15', setup: 'stock' };

test('a start, an answer and a finish may name a class, a ride and a mode', () => {
  for (const message of [
    { ...start, ...ride }, { ...start, ...ride, cls: 'A' }, { ...start, kind: 'drift', car: 's15', setup: 'drift' }, { ...start, kind: 'pack', route: 'loop', ...ride },
    { t: 'race-answer', id: 1, join: true, ...ride }, { t: 'race-finish', id: 1, time: 5, points: 0, mode: 'pro' },
  ]) assert.deepEqual(parseRaceRequest(message), message);
  assert.deepEqual(parseRaceRequest({ t: 'race-start', kind: 'time' }), { t: 'race-start', kind: 'time', route: 'full', road: 'dry' });
  // Who stays out needs no car.
  for (const more of [ride, { car: 'bus' }]) assert.deepEqual(parseRaceRequest({ t: 'race-answer', id: 1, join: false, ...more }), { t: 'race-answer', id: 1, join: false });
});

test('a wrong class, ride or mode refuses the request', () => {
  const answer = { t: 'race-answer', id: 1, join: true }, finish = { t: 'race-finish', id: 1, time: 5, points: 0 };
  for (const bad of [
    { ...start, ...ride, cls: 'X' }, { ...start, ...ride, cls: null }, { ...start, ...ride, kind: 'drift', setup: 'drift', cls: 'A' }, { ...start, ...ride, kind: 'pack', route: 'loop', cls: 'A' },
    { ...start, cls: 'A' }, { ...start, car: 's15' }, { ...start, setup: 'stock' }, { ...start, car: 'axia', setup: 'drift' },
    { ...answer, car: 'axia', setup: 'drift' }, { ...answer, car: 's15' }, { ...answer, setup: 'stock' }, { ...answer, car: 'bus', setup: 'stock' },
    { ...finish, mode: 'easy' }, { ...finish, mode: null },
  ]) assert.equal(parseRaceRequest(bad), null, JSON.stringify(bad));
});

test('a race may have a class, and racers a car, a setup and a mode', () => {
  const timed = { ...race, kind: 'time', cls: 'S', racers: [{ ...racer(0), car: 'civic', setup: 'modded', mode: 'arcade' }] };
  assert.deepEqual(parseRace(timed), timed);
  assert.equal(parseRace({ ...timed, cls: 'X' }), null);
  // A later server may know more setups and modes.
  const read = more => parseRace({ ...timed, racers: [{ ...racer(0), ...more }] })?.racers[0];
  assert.deepEqual(read({ car: 'civic', setup: 'rally', mode: 'easy' }), { ...racer(0), car: 'civic' });
  assert.deepEqual(read({ car: 'axia', setup: 'drift', mode: 'pro' }), { ...racer(0), car: 'axia', mode: 'pro' });
  assert.deepEqual(read({ setup: 'stock' }), racer(0));
  assert.equal(read({ car: 'bus' }), undefined);
});
