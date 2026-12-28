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
