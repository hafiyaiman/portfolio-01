import test from 'node:test';
import assert from 'node:assert/strict';
import { FINISH_METRES } from '../multiplayer/raceMessages.ts';
import { finishOf } from '../multiplayer/raceRoutes.ts';
import { EVENTS, formatTime, listRows, popupText, clockText, eveningLine, funnyLine, MODE_TEXT, resultRows, resultTitle, toGo } from './raceText.ts';

const racer = (grid, more = {}) => ({ grid, slot: grid, name: `Driver ${grid}`, progress: 5000, points: 0, time: null, outcome: 'racing', ...more });
const race = (racers, more = {}) => ({ id: 7, kind: 'time', route: 'full', phase: 'racing', by: 'Ali', closes: 12_000, go: 20_000, racers, ...more });

const s15 = { car: 's15', setup: 'drift' }, myvi = { car: 'myvi', setup: 'stock' };

test('times are cut off, not rounded', () => {
  assert.deepEqual([0, 59_999, 252_690, 3_600_000].map(formatTime), ['00:00.0', '00:59.9', '04:12.6', '60:00.0']);
});

test('the way to go', () => assert.deepEqual([7400, 1000, 999.6, 850.4, 0].map(toGo), ['7.4 km to go', '1.0 km to go', '1.0 km to go', '850 m to go', '0 m to go']));

test('the popup says who, what, where and when', () => {
  assert.deepEqual(popupText(race([]), 0, s15, s15), { title: 'Ali wants to race: Time attack', text: 'Sempah to the resort. Starts in 12 s', join: 'Join' });
  assert.equal(popupText(race([], { kind: 'drift' }), 500, s15, s15).title, 'Ali wants to race: Drift');
  assert.deepEqual(popupText(race([], { kind: 'drift' }), 0, myvi, s15), { title: 'Ali wants to race: Drift', text: 'Your car scores no points. Starts in 12 s', join: 'Join in the S15' });
  assert.equal(popupText(race([]), 0, myvi, myvi).join, 'Join', 'any car can race the clock');
  assert.match(popupText(race([]), 13_000, s15, s15).text, /Starts in 0 s$/);
  assert.match(popupText(race([], { closes: 2000 }), 2 ** 32 - 3000, s15, s15).text, /Starts in 5 s$/, 'the clock starts again at 0');
});

test('the list says how far the others are', () => {
  const rows = listRows(race([racer(3, { outcome: 'finished', time: 252_690, progress: FINISH_METRES }), racer(0, { progress: 5180.4 }), racer(1), racer(2, { progress: 4910 }), racer(4, { outcome: 'out' })]), 1, 8);
  assert.deepEqual(rows.map(row => [row.place, row.grid, row.detail, row.you]), [[1, 3, '04:12.6', false], [2, 0, '+180 m', false], [3, 1, '', true], [4, 2, '-90 m', false], [5, 4, 'Out', false]]);
  assert.equal(listRows(race([racer(0), racer(1)]), 1, 8)[0].detail, '+0 m');
  const drift = listRows(race([racer(0, { points: 12_480 }), racer(1, { points: 900 }), racer(2, { outcome: 'out', points: 5 })], { kind: 'drift' }), 1, 8);
  assert.deepEqual(drift.map(row => row.detail), ['12,480', '900', 'Out']);
});

test('on a small screen the first and those around you are listed', () => {
  const eight = race(Array.from({ length: 8 }, (_, grid) => racer(grid)));
  const places = own => listRows(eight, own, 4).map(row => row.place);
  assert.deepEqual([5, 0, 1, 7].map(places), [[1, 5, 6, 7], [1, 2, 3, 4], [1, 2, 3, 4], [1, 6, 7, 8]]);
  assert.equal(listRows(race([racer(0), racer(1)]), 1, 4).length, 2);
});

test('the result of each kind', () => {
  const racers = [racer(0, { outcome: 'finished', time: 521_200, points: 9000 }), racer(1, { outcome: 'late', progress: FINISH_METRES - 1200, points: 3100 }), racer(2, { outcome: 'out', points: 50 })];
  const rows = kind => resultRows(race(racers, { kind, phase: 'finished' }), 0).map(row => [row.place, row.detail, row.you]);
  assert.deepEqual(rows('time'), [[1, '08:41.2', true], [null, 'Did not finish', false], [null, 'Did not finish', false]]);
  const onTheRoad = resultRows(race([racers[0], racer(1, { progress: FINISH_METRES - 1200 })]), 0)[1];
  assert.deepEqual([onTheRoad.place, onTheRoad.detail], [2, '1.2 km to go']);
  assert.deepEqual(rows('drift'), [[1, '9,000', true], [2, '3,100 (did not finish)', false], [null, 'Did not finish', false]]);
});

test('the title of the result', () => {
  const done = grid => racer(grid, { outcome: 'finished', time: 1000 + grid });
  const three = race([done(0), done(1), done(2), racer(3, { outcome: 'out' })]);
  assert.deepEqual([0, 1, 2, 3].map(own => resultTitle(three, own)), ['You won', 'You came 2nd', 'You came 3rd', 'You did not finish']);
  assert.equal(resultTitle(race([done(0), racer(1, { outcome: 'late' })]), 1), 'You did not finish');
  assert.equal(resultTitle(race([done(0)]), 0), 'Finished');
  assert.equal(resultTitle(race([done(0)]), 0, true), 'New best time');
  assert.equal(resultTitle(race([done(0)], { kind: 'drift' }), 0, true), 'New best score');
  // Someone still driving can score more, so nobody has won yet.
  assert.equal(resultTitle(race([done(0), racer(1)], { kind: 'drift' }), 0), 'Finished');
  assert.equal(resultTitle(race([done(0), racer(1)]), 0), 'You won');
});

test('the clock stops at the finish line, before the room has heard of it', () => {
  assert.deepEqual(clockText('time', { elapsed: 65_000, time: null, points: 0, farthest: FINISH_METRES - 1200 }), ['01:05.0', '1.2 km to go']);
  assert.deepEqual(clockText('time', { elapsed: 70_000, time: 65_000, points: 0, farthest: FINISH_METRES }), ['01:05.0', 'Finished']);
  assert.deepEqual(clockText('drift', { elapsed: 65_000, time: null, points: 1200, farthest: FINISH_METRES - 1200 }), ['1,200', '01:05.0, 1.2 km to go']);
  assert.deepEqual(clockText('drift', { elapsed: 70_000, time: 65_000, points: 1200, farthest: FINISH_METRES }), ['1,200', '01:05.0, finished']);
});

test('a pack race reads as what it is, in every car', () => {
  const pack = (racers, more) => race(racers, { kind: 'pack', route: 'loop', ...more });
  assert.equal(EVENTS.pack, 'Kelam Kabut');
  assert.deepEqual(popupText(pack([]), 0, myvi, myvi), { title: 'Ali wants to race: Kelam Kabut', text: 'Once round the resort. Grab packs, use them on your friends. Starts in 12 s', join: 'Join' });
  assert.equal(popupText(pack([], { road: 'wet' }), 0, s15, s15).text, 'Once round the resort, wet road. Grab packs, use them on your friends. Starts in 12 s');
  assert.deepEqual(clockText('pack', { elapsed: 65_000, time: null, points: 0, farthest: finishOf('loop') - 1200, finish: finishOf('loop') }), ['01:05.0', '1.2 km to go']);
  const racers = [racer(0, { outcome: 'finished', time: 521_200 }), racer(1, { outcome: 'late' })];
  assert.deepEqual(resultRows(pack(racers), 0).map(row => [row.place, row.detail]), [[1, '08:41.2'], [2, toGo(finishOf('loop') - 5000)]], 'who is still driving has a place');
  assert.equal(listRows(pack([racer(0, { progress: 5100 }), racer(1)]), 1, 8)[0].detail, '+100 m');
  assert.equal(resultTitle(pack([racers[0], racer(1)]), 0), 'You won', 'the first over the line has won');
});

test('in a pack race the referee says who is where, and no old distances are shown', () => {
  const pack = race([racer(3, { outcome: 'finished', time: 252_690 }), racer(0, { progress: 5100 }), racer(1), racer(2), racer(4, { outcome: 'out' })], { kind: 'pack' });
  assert.deepEqual(listRows(pack, 1, 8, [2, 1, 0]).map(row => [row.place, row.grid, row.detail]), [[1, 3, '04:12.6'], [2, 2, ''], [3, 1, ''], [4, 0, ''], [5, 4, 'Out']]);
  assert.deepEqual(listRows(pack, 1, 8, [1, 0]).map(row => row.grid), [3, 1, 0, 2, 4], 'who is lost comes after those on the road');
});

test('an invitation to a wet race says so', () => {
  assert.equal(popupText(race([], { road: 'wet' }), 0, s15, s15).text, 'Sempah to the resort, wet road. Starts in 12 s');
  assert.equal(popupText(race([], { road: 'wet', kind: 'drift' }), 0, myvi, s15).text, 'Your car scores no points. Wet road. Starts in 12 s');
});

test('who still drives at the end of a pack race has a place, who is out has none', () => {
  const ended = race([racer(0, { outcome: 'finished', time: 521_200 }), racer(1, { outcome: 'late', progress: finishOf('loop') - 850 }), racer(2, { outcome: 'out' })], { kind: 'pack', route: 'loop', phase: 'finished' });
  assert.deepEqual(resultRows(ended, 1).map(row => [row.place, row.detail]), [[1, '08:41.2'], [2, '850 m to go'], [null, 'Did not finish']]);
  assert.deepEqual([0, 1, 2].map(own => resultTitle(ended, own)), ['You won', 'You came 2nd', 'You did not finish']);
  assert.equal(resultTitle(race([racer(0, { outcome: 'late' })], { kind: 'pack', route: 'loop' }), 0), 'You did not finish', 'alone there are no places');
});

test('one funny line', () => {
  const names = grid => ['Aina', 'Ben', 'Citra'][grid], line = (...totals) => funnyLine(totals.map(([got, gave], grid) => ({ grid, got, gave })), names);
  assert.equal(line([6, 1], [2, 4], [0, 3]), 'Aina was hit 6 times. Sorry, Aina.');
  assert.equal(line([1, 0], [0, 1]), 'Aina was hit once. Sorry, Aina.');
  assert.equal(line([2, 0], [0, 2]), 'Aina was hit twice. Sorry, Aina.');
  assert.equal(line([2, 1], [2, 3], [0, 0]), 'Ben hit the others 3 times. Watch out for Ben.');
  assert.equal(line([1, 1], [1, 1]), '2 hits, fairly shared.');
  assert.equal(line([0, 0], [0, 0]), 'Nobody was hit. Too polite.');
});

test('who leads the evening, from the second race on', () => {
  const row = (name, points, added) => ({ grid: null, name, points, added });
  assert.equal(eveningLine([row('Aina', 10, 10), row('Ben', 8, 8)]), null);
  assert.equal(eveningLine([row('Aina', 18, 8), row('Ben', 14, 6)]), 'Aina leads the evening with 18 points.');
  assert.equal(eveningLine([row('Aina', 18, 8), row('Ben', 18, 10), row('Citra', 5, 0)]), 'Aina and Ben lead the evening with 18 points.');
  assert.equal(eveningLine([row('A', 9, 0), row('B', 9, 5), row('C', 9, 5)]), '3 drivers lead the evening with 9 points.');
});

test('an invitation names the class, and the car where it is not the own one', () => {
  const asked = race([], { cls: 'B' }), modded = { car: 'myvi', setup: 'modded' };
  assert.deepEqual(popupText(asked, 0, modded, modded), { title: 'Ali wants to race: Time attack, class B', text: 'Sempah to the resort. Starts in 12 s', join: 'Join' });
  assert.equal(popupText(asked, 0, myvi, modded).join, 'Join in the Myvi Modded');
  assert.equal(popupText(asked, 0, s15, { car: 'x50', setup: 'stock' }).join, 'Join in the X50 Stock');
});

test('the class stands in the rows of a time attack only, the mode in those of a drift race too', () => {
  const racers = [racer(0, { car: 'myvi', setup: 'modded', mode: 'sport', outcome: 'finished', time: 500_000 }), racer(1, { car: 's15', setup: 'drift' }), racer(2, { car: 's15' })];
  for (const rows of [resultRows(race(racers), 0), listRows(race(racers), 0, 8)]) assert.deepEqual(rows.map(({ cls, mode }) => [cls, mode]), [['B', 'sport'], ['A', null], [null, null]]);
  for (const [kind, first] of [['drift', 'sport'], ['pack', null]]) for (const rows of [resultRows(race(racers, { kind }), 0), listRows(race(racers, { kind }), 0, 8)]) assert.deepEqual(rows.map(({ cls, mode }) => [cls, mode]), [[null, first], [null, null], [null, null]], kind);
  assert.deepEqual(MODE_TEXT, { arcade: 'Arcade', sport: 'Sport', pro: 'Pro' });
});
