import test from 'node:test';
import assert from 'node:assert/strict';
import { boardEmpty, boardMessage, boardView, classFilter, firstClass, gapText, justDriven, rowWords, standingText } from './boardView.ts';

const row = (place, you) => ({ place, name: `P${place}`, number: place, car: 's15', result: 480_000 + place * 1000, ...(you && { you: true }) });
const list = (of, own) => { const rows = Array.from({ length: Math.min(50, of) }, (_, i) => row(i + 1, i + 1 === own)); return { rows, own: own > 50 ? row(own, true) : null, of, ...(own > 50 && { near: [own - 2, own - 1, own, own + 1, own + 2].filter(p => p <= of).map(p => row(p, p === own)) }) }; };
const places = (...args) => boardView(...args).map(entry => (entry === 'gap' ? '-' : entry.place));

test('few players are all shown, many as the first three and those around you', () => {
  assert.deepEqual(places(list(8, 7), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(23, 7), false), [1, 2, 3, '-', 5, 6, 7, 8, 9]);
  assert.deepEqual(places(list(23, 1), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(23, 6), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(23, 23), false), [1, 2, 3, '-', 21, 22, 23]);
  assert.deepEqual(places(list(23, 0), false), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(places(list(80, 60), false), [1, 2, 3, '-', 58, 59, 60, 61, 62]);
  assert.equal(places(list(80, 60), true).length, 56);
});

test('nobody stands on the list twice at the edge of the first 50', () => {
  assert.deepEqual(places(list(80, 51), false), [1, 2, 3, '-', 49, 50, 51, 52, 53]);
  for (const own of [50, 51, 52, 53]) {
    const all = places(list(80, own), true).filter(place => place !== '-');
    assert.deepEqual(all, [...new Set(all)].sort((a, b) => a - b), `place ${own}`);
  }
  assert.deepEqual(places(list(80, 51), true).slice(-4), [50, 51, 52, 53]);
});

test('an older server says neither how many there are nor who is near', () => {
  const { rows } = list(60, 0);
  assert.deepEqual(places({ rows, own: row(60, true) }, false), [1, 2, 3, '-', 60]);
  assert.equal(standingText({ rows, own: row(60, true) }, 'time'), '60th.');
  assert.deepEqual(places({ rows: rows.slice(0, 2), own: null }, false), [1, 2]);
});

test('the distance to the row above agrees with the results on the screen', () => {
  const at = result => ({ ...row(1), result });
  assert.equal(gapText('time', at(541_200), at(536_800)), '+4.4');
  assert.equal(gapText('time', at(541_209), at(536_899)), '+4.4', 'both are cut off to tenths');
  assert.equal(gapText('drift', at(11_280), at(12_480)), '-1,200');
  assert.equal(gapText('time', at(541_200)), '');
});

test('where the player stands in words', () => {
  assert.equal(standingText(list(23, 7), 'time'), '7th of 23. 1.0 s behind P6.');
  assert.equal(standingText(list(23, 1), 'time'), '1st of 23.');
  assert.equal(standingText(list(80, 60), 'time'), '60th of 80. 1.0 s behind P59.');
  assert.equal(standingText(list(23, 0), 'time'), '');
  const drift = { rows: [{ ...row(1), result: 9000 }, { ...row(2, true), result: 7800 }], own: null, of: 2 };
  assert.equal(standingText(drift, 'drift'), '2nd of 2. 1,200 points behind P1.');
});

const empty = { rows: [], own: null, of: 0 }, lists = { time: { rows: [row(1)], own: null, of: 1 }, drift: empty };
const now = more => ({ status: 'ready', lists: { global: lists, room: { time: empty, drift: empty }, shown: true }, place: 'global', kind: 'time', car: null, ...more });
test('trouble, waiting and an empty list have words of their own', () => {
  assert.equal(boardMessage(now()), '');
  assert.match(boardMessage(now({ status: 'loading', lists: null })), /^Loading/);
  assert.equal(boardMessage(now({ status: 'loading' })), '', 'the old list stays while a new one loads');
  assert.match(boardMessage(now({ status: 'daily' })), /8:00 am Malaysia time/);
  assert.match(boardMessage(now({ status: 'failed', lists: null })), /could not be loaded/);
  assert.equal(boardEmpty(now()), '');
  assert.equal(boardEmpty(now({ kind: 'drift', status: 'failed' })), '');
  assert.equal(boardEmpty(now({ kind: 'drift' })), 'No points yet. Finish a drift race to be the first.');
  assert.equal(boardEmpty(now({ place: 'room' })), 'No times yet in this room. Finish a time attack to be the first.');
  assert.equal(boardEmpty(now({ car: 'myvi', lists: { global: { time: empty, drift: empty }, shown: true } })), 'No times in the Myvi yet. Set the first one.');
});

test('an empty wet list asks for a wet race', () => {
  const wet = more => boardEmpty(now({ road: 'wet', lists: { global: { time: empty, drift: empty }, room: { time: empty, drift: empty }, shown: true }, ...more }));
  assert.equal(wet(), 'No wet times yet. Finish a wet race to be the first.');
  assert.equal(wet({ kind: 'drift' }), 'No wet points yet. Finish a wet drift race to be the first.');
  assert.equal(wet({ place: 'room' }), 'No wet times yet in this room. Finish a wet race to be the first.');
  assert.equal(wet({ car: 'myvi' }), 'No wet times in the Myvi yet. Set the first one.');
});

test('an empty list of a class says which car it needs', () => {
  const none = more => boardEmpty(now({ cls: 'C', lists: { global: { time: empty, drift: empty }, room: { time: empty, drift: empty }, shown: true }, ...more }));
  assert.equal(none(), 'No times in class C yet. Finish a time attack in a class C car to be the first.');
  assert.equal(none({ place: 'room' }), 'No times in class C yet in this room. Finish a time attack in a class C car to be the first.');
  assert.equal(none({ road: 'wet' }), 'No wet times in class C yet. Finish a wet race in a class C car to be the first.');
});

test('a row says class, setup and mode where they are known, and nothing else', () => {
  assert.deepEqual(rowWords('time', { ...row(1), car: 'myvi', setup: 'modded', mode: 'sport' }), { cls: 'B', setup: 'Modded', mode: 'Sport' });
  assert.deepEqual(rowWords('time', row(1)), { cls: null, setup: '', mode: '' });
  assert.deepEqual(rowWords('time', { ...row(1), mode: 'pro' }), { cls: null, setup: '', mode: 'Pro' });
  assert.deepEqual(rowWords('drift', { ...row(1), setup: 'drift', mode: 'arcade' }), { cls: null, setup: '', mode: 'Arcade' }, 'drift points have a mode, but no class and no setup');
  assert.deepEqual(rowWords('drift', row(1)), { cls: null, setup: '', mode: '' }, 'an old one has none');
});

test('the leaderboard opens on the class of the race just driven, else on that of the Race screen', () => {
  const driven = { kind: 'time', phase: 'finished', cls: 'B', racers: [{ grid: 0, outcome: 'finished' }] }, at = more => firstClass({ race: driven, own: 0, chosen: 'C', fromRace: false, ...more });
  assert.equal(at(), 'B');
  assert.equal(at({ race: { ...driven, cls: undefined } }), null, 'it was open to all');
  for (const more of [{ race: null }, { race: { ...driven, kind: 'drift' } }, { race: { ...driven, phase: 'racing', racers: [{ grid: 0, outcome: 'racing' }] } }, { own: null }]) assert.equal(at(more), 'C', JSON.stringify(more));
  assert.equal(at({ fromRace: true }), 'C', 'just chosen on the Race screen');
  assert.equal(at({ fromRace: true, chosen: null }), 'B', 'the Race screen always begins on Open');
  assert.equal(at({ race: null, chosen: null }), null);
});

test('a race is driven once this player has finished, while others are still on their way', () => {
  const race = (phase, ...outcomes) => ({ kind: 'time', phase, cls: 'B', road: 'wet', racers: outcomes.map((outcome, grid) => ({ grid, outcome })) });
  const going = race('racing', 'finished', 'racing', 'out');
  assert.equal(justDriven(going, 0), going);
  for (const own of [1, 2, null]) assert.equal(justDriven(going, own), null, `grid ${own}`);
  const over = race('finished', 'finished', 'late');
  assert.equal(justDriven(over, 1), over);
  assert.equal(justDriven(over, null), null, 'only watched');
  assert.equal(justDriven(null, null), null);
  assert.equal(firstClass({ race: going, own: 0, chosen: null, fromRace: false }), 'B');
  assert.equal(firstClass({ race: going, own: 1, chosen: null, fromRace: false }), null);
});

test('only time attack has classes, and the one chosen is there again after the cameras', () => {
  const seen = ['time', 'awas', 'drift', 'time'].map(event => classFilter(event, true, 'B'));
  assert.deepEqual(seen, [{ offered: true, cls: 'B' }, { offered: false, cls: null }, { offered: false, cls: null }, { offered: true, cls: 'B' }]);
  assert.deepEqual(classFilter('time', null, 'B'), { offered: true, cls: 'B' }, 'from a summons the server has not said yet whether it knows classes');
  assert.deepEqual(classFilter('time', false, 'B'), { offered: false, cls: null }, 'an older server');
});
