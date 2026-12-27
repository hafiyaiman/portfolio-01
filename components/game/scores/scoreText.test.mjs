import test from 'node:test';
import assert from 'node:assert/strict';
import { ordinal, scoreLine, scoreRows, showName } from './scoreText.ts';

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

test('the rows of a list, with the own one under a long list', () => {
  const list = { rows: [row(1, 'Mei', 1000), row(2, 'Ali', 1001, { car: 's70' })], own: row(80, 'Siti', 1002, { you: true }) };
  const rows = scoreRows(list, 'time');
  assert.deepEqual(rows.map(({ place, label, note, own }) => [place, label, note, own]), [
    [1, 'Mei', 'S15, 08:20.0', false], [2, 'Ali', 'S70, 08:20.0', false], [80, 'Siti', 'S15, 08:20.0', true],
  ]);
  assert.equal(rows[1].help, '2nd: Ali in the S70 R3.');
  assert.equal(rows[2].help, 'You are 80th in the Silvia S15.');
  assert.equal(new Set(rows.map(({ id }) => id)).size, 3);
  assert.equal(scoreRows({ rows: [{ ...row(1, 'Mei', 1), result: 12_480 }], own: null }, 'drift')[0].note, '12,480');
});
