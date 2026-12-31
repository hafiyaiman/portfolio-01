import test from 'node:test';
import assert from 'node:assert/strict';
import { ordinal, resultStanding, scoreLine, showName } from './scoreText.ts';

const at = (place, best, improved = true) => ({ place, best, improved });
const line = (global, room = null, kind = 'time') => scoreLine({ counted: true, global, room }, kind);

test('places in words', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111, 1012].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th', '1012th']);
});

test('the line on the result card', () => {
  assert.equal(line(at(12, 500_000), at(2, 500_000)), 'Global: 12th. Room: 2nd.');
  assert.equal(line(at(12, 500_000)), 'Global: 12th.');
  assert.equal(line(at(12, 581_200, false)), 'Your best is still 09:41.2, 12th.');
  assert.equal(line(at(12, 581_200, false), at(1, 590_000)), 'Your best is still 09:41.2, 12th. Room: 1st.');
  assert.equal(line(at(3, 12_480, false), null, 'drift'), 'Your best is still 12,480, 3rd.');
  assert.equal(line(null, at(2, 5)), 'Room: 2nd.');
  assert.equal(scoreLine({ counted: true, global: null, room: at(2, 5), missed: true }, 'time'), 'Room: 2nd. The global leaderboard did not answer.');
  assert.equal(line(null), 'You are hidden from the global leaderboard.');
  assert.equal(scoreLine('sending', 'time'), 'Checking your place on the leaderboard.');
});

test('a run that does not count says why', () => {
  assert.equal(scoreLine({ counted: false, why: 'paused' }, 'time'), 'Not on the leaderboard: the game was paused, or the connection was too slow.');
  for (const why of ['unchecked', 'points', 'blocked']) assert.match(scoreLine({ counted: false, why }, 'time'), /^Not on the leaderboard: /);
  assert.equal(scoreLine('failed', 'time'), 'Not on the leaderboard: no connection to the server.');
  assert.equal(scoreLine('daily', 'time'), 'Not on the leaderboard: it is closed until 8:00 am Malaysia time.');
  assert.equal(scoreLine('unanswered', 'time'), 'The server has not answered yet. Look at the leaderboard later.');
  assert.equal(scoreLine(null, 'time'), null);
});

const row = (place, name, number, more) => ({ place, name, number, car: 's15', result: 500_000 + place, ...more });

test('a number is added only where a name stands twice', () => {
  const rows = [row(1, 'Ali', 4821), row(2, 'Mei', 1000), row(3, 'Ali', 77), row(4, 'ali', null)];
  assert.deepEqual(rows.map(one => showName(one, rows)), ['Ali #4821', 'Mei', 'Ali #77', 'ali']);
});

const placed = (place, result, more) => ({ place, name: `P${place}`, number: place, car: 's15', result, ...more });
const standing = more => resultStanding({ news: { counted: true, global: { place: 7, best: 541_200, improved: true }, room: null }, kind: 'time', car: 'myvi', result: 541_200, all: null, inCar: null, ...more });
const mine = { car: 'myvi', you: true };
test('a new best stands between its neighbours of all cars', () => {
  const all = { rows: [placed(5, 530_000), placed(6, 536_800, { name: 'Farah' }), placed(7, 541_200, mine), placed(8, 544_000), placed(9, 550_000)], own: null, of: 23 };
  const { heading, rows, line, place } = standing({ all });
  assert.deepEqual([heading, rows.map(row => row.place), line, place], [null, [6, 7, 8], 'Next to beat: Farah, 4.4 s ahead.', '7th of 23']);
  const first = standing({ all: { rows: [placed(1, 541_200, mine), placed(2, 550_000)], own: null, of: 2 } });
  assert.deepEqual([first.rows.length, first.line], [2, 'Nobody is faster.']);
  const far = { rows: [placed(1, 480_000)], own: placed(60, 541_200, mine), of: 80, near: [58, 59, 60, 61].map(place => placed(place, 480_000 + place * 1020, place === 60 ? mine : {})) };
  assert.deepEqual(standing({ all: far }).rows.map(row => row.place), [59, 60, 61]);
});

const slower = { counted: true, global: { place: 2, best: 500_000, improved: false }, room: null };
test('the best in this car only stands on the list of the car', () => {
  const inCar = { rows: [placed(1, 540_000, { car: 'myvi' }), placed(2, 541_200, mine)], own: null, of: 9 };
  const { heading, rows, place } = standing({ news: slower, inCar });
  assert.deepEqual([heading, rows.length, place], ['In the Myvi', 2, '2nd of 9']);
});

test('a slower run names the best in this car', () => {
  const inCar = { rows: [placed(3, 520_000, mine)], own: null, of: 9 };
  assert.deepEqual(standing({ news: slower, inCar }), { heading: null, place: null, rows: [], line: 'Your best in the Myvi is still 08:40.0, 3rd of 9.' });
});

test('otherwise the line of before is shown', () => {
  const all = { rows: [placed(7, 541_200, mine)], own: null, of: 23 };
  for (const more of [
    { all: null }, { all: { rows: all.rows, own: null } }, { all: { ...all, rows: [placed(1, 1)] } }, { news: 'sending', all }, { news: { counted: false, why: 'paused' }, all },
    { news: { counted: true, global: null, room: null }, all }, { news: { counted: true, global: { place: 7, best: 541_200, improved: true }, room: { place: 1, best: 541_200, improved: true } }, all },
    { news: slower, inCar: null },
  ]) assert.equal(standing(more), null, JSON.stringify(more));
});

const inB = (global, room = null) => ({ cls: 'B', global, room });
test('the place in the class comes first', () => {
  const said = (inClass, global, room = null, more) => scoreLine({ counted: true, global, room, inClass, ...more }, 'time');
  assert.equal(said(inB(at(3, 500_000)), at(41, 500_000)), 'Class B: 3rd. Global: 41st.');
  assert.equal(said(inB(at(3, 500_000), at(1, 500_000)), at(41, 500_000), at(2, 500_000)), 'Class B: 3rd. Global: 41st. Room: 2nd.');
  assert.equal(said(inB(at(3, 500_000, false)), at(41, 500_000, false)), 'Your best in class B is still 08:20.0, 3rd. Global: 41st.');
  assert.equal(said(inB(at(3, 500_000)), at(12, 470_000, false)), 'Class B: 3rd. Global: still 12th, with 07:50.0.', 'faster before in a car of another class');
  assert.equal(said(inB(null, at(1, 500_000)), null, at(2, 470_000, false), { missed: true }), 'Class B: 1st in this room. Room: 2nd. The global leaderboard did not answer.');
  assert.equal(said(inB(null), null), 'You are hidden from the global leaderboard.');
});

const classNews = (improved, global = { place: 41, best: 541_200, improved: true }) => ({ counted: true, global, room: null, inClass: inB({ place: 7, best: 541_200, improved }) });
test('a run alone stands on the list of its class', () => {
  const inClass = { rows: [placed(6, 536_800, { name: 'Farah' }), placed(7, 541_200, mine), placed(8, 544_000)], own: null, of: 23 };
  const all = { rows: [placed(41, 541_200, mine)], own: null, of: 90 };
  const { heading, place, rows, line } = standing({ news: classNews(true), inClass, all });
  assert.deepEqual([heading, place, rows.map(row => row.place), line], ['Class B', '7th of 23', [6, 7, 8], 'Class B: 7th. Global: 41st. Next to beat: Farah, 4.4 s ahead.']);
  const first = standing({ news: classNews(true), inClass: { rows: [placed(1, 541_200, mine)], own: null, of: 1 } });
  assert.match(first.line, /Nobody in class B is faster\.$/);
  assert.equal(standing({ news: classNews(true, { place: 2, best: 1, improved: false }), inClass }).heading, 'Class B', 'the best of all cars may be of another class');
  assert.equal(standing({ news: classNews(true), all }).heading, null, 'without the list of the class');
  assert.equal(standing({ news: classNews(false), inClass: { ...inClass, rows: [placed(7, 500_000, mine)] } }), null, 'the line says it');
});
