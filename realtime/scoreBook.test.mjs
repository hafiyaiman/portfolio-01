import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { FINISH_METRES, START_METRES } from '../components/game/multiplayer/raceMessages.ts';
import { lengthOf } from '../components/game/multiplayer/raceRoutes.ts';
import { ResultTable, ScoreBook } from './scoreBook.ts';

const keyOf = name => `key-of-${name}`.padEnd(24, '-');
function open(random) {
  const db = new DatabaseSync(':memory:'), sql = (query, ...values) => db.prepare(query).all(...values).map(row => ({ ...row }));
  return { sql, book: new ScoreBook(sql, random) };
}
const race = (book, name, result, at, more) => book.race({ key: keyOf(name), name, kind: 'time', car: 's15', result, ...more }, at);
const names = (book, viewer = 'nobody', kind = 'time') => book.list(keyOf(viewer)).global[kind].rows.map(({ place, name, result }) => `${place} ${name} ${result}`);

/** A run alone that reports every kilometre at an even speed. Returns the news. */
function solo(book, name, { seconds = 500, kind = 'time', car = 's15', points = 0, wait = 0, time = seconds * 1000, begin = 0, skip = () => false, setup, mode } = {}) {
  const key = keyOf(name), run = book.start(key, kind, car, begin, undefined, undefined, setup), length = FINISH_METRES - START_METRES;
  for (let driven = 1000; driven < length; driven += 1000)
    if (!skip(driven)) book.progress(key, run, START_METRES + driven, points * driven / length, begin + driven / length * seconds * 1000);
  return book.finish(key, run, name, time, points, begin + (seconds + wait) * 1000, mode);
}

test('the fastest time and the most points are first, and the first of equals stays ahead', () => {
  const { book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Mei', 480_000, 2);
  race(book, 'Siti', 500_000, 3);
  assert.deepEqual(names(book), ['1 Mei 480000', '2 Ali 500000', '3 Siti 500000']);
  race(book, 'Ali', 900, 4, { kind: 'drift' });
  race(book, 'Mei', 1200, 5, { kind: 'drift' });
  assert.deepEqual(names(book, 'Ali', 'drift'), ['1 Mei 1200', '2 Ali 900']);
});

test('a player stands once, with the best result and its car', () => {
  const { book } = open();
  assert.deepEqual(race(book, 'Mei', 490_000, 1).standing, { place: 1, best: 490_000, improved: true });
  assert.deepEqual(race(book, 'Ali', 500_000, 2).standing, { place: 2, best: 500_000, improved: true });
  assert.deepEqual(race(book, 'Ali', 510_000, 3, { car: 's70' }).standing, { place: 2, best: 500_000, improved: false });
  assert.deepEqual(race(book, 'Ali', 500_000, 3).standing, { place: 2, best: 500_000, improved: false });
  assert.deepEqual(race(book, 'Ali', 450_000, 4, { car: 's70' }).standing, { place: 1, best: 450_000, improved: true });
  const { rows } = book.list(keyOf('Ali')).global.time;
  assert.deepEqual(rows.map(({ name, car, you }) => [name, car, you]), [['Ali', 's70', true], ['Mei', 's15', undefined]]);
});

test('everything is still there after the server has slept', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Mei', 480_000, 2);
  race(book, 'Ali', 470_000, 3);
  book.show(keyOf('Mei'), false);
  assert.deepEqual(names(new ScoreBook(sql)), ['1 Ali 470000']);
});

test('each player has a number of their own, and the key is never in a list', () => {
  const draws = [0, 0, 0, 0.5], { book } = open(() => draws.shift() ?? 0.9);
  race(book, 'Ali', 500_000, 1);
  book.race({ key: keyOf('Other'), name: 'Ali', kind: 'time', car: 's15', result: 510_000 }, 2);
  const { rows } = book.list(keyOf('Ali')).global.time;
  assert.deepEqual(rows.map(({ number }) => number), [1000, 5500]);
  assert.equal(JSON.stringify(book.list(keyOf('Ali'))).includes('key-of'), false);
});

test('a new name shows after the next counted run', () => {
  const { book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Ali', 900, 1, { kind: 'drift' });
  book.race({ key: keyOf('Ali'), name: 'Ali B', kind: 'time', car: 's15', result: 600_000 }, 2);
  assert.deepEqual(names(book), ['1 Ali B 500000']);
  assert.deepEqual(names(book, 'x', 'drift'), ['1 Ali B 900']);
});

test('the best 50, and the own place under them', () => {
  const { book } = open();
  for (let i = 0; i < 60; i++) race(book, `P${i}`, 400_000 + i, i);
  const far = book.list(keyOf('P57')).global.time;
  assert.equal(far.rows.length, 50);
  assert.deepEqual([far.own.place, far.own.name, far.own.you], [58, 'P57', true]);
  assert.equal(book.owner({ act: 'list' }).time.length, 60, 'the owner sees everyone');
  assert.equal(book.list(keyOf('P3')).global.time.own, null);
  assert.equal(book.list(keyOf('nobody')).global.time.own, null);
});

test('who does not want to be shown is on no global list, and comes back', () => {
  const { book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Mei', 480_000, 2);
  book.show(keyOf('Mei'), false);
  assert.deepEqual(names(book), ['1 Ali 500000']);
  assert.deepEqual([book.list(keyOf('Mei')).shown, book.list(keyOf('Ali')).shown], [false, true]);
  assert.equal(race(book, 'Mei', 470_000, 3).standing, null);
  book.show(keyOf('Mei'), true);
  assert.deepEqual(names(book), ['1 Mei 470000', '2 Ali 500000']);
  book.show(keyOf('New'), false);
  assert.equal(book.list(keyOf('New')).shown, false, 'also before the first run');
});

test('a run alone counts', () => {
  const { book } = open();
  assert.deepEqual(solo(book, 'Ali'), { counted: true, global: { place: 1, best: 500_000, improved: true }, room: null });
  assert.deepEqual(solo(book, 'Mei', { seconds: 480, wait: 1 }).global, { place: 1, best: 480_000, improved: true });
  assert.deepEqual(solo(book, 'Ali', { kind: 'drift', points: 9000 }).global, { place: 1, best: 9000, improved: true });
  assert.equal(solo(book, 'Ali', { skip: driven => driven === 4000 }).counted, true, 'one lost report is no harm');
});

test('a slow network is no pause, and two lost reports are no harm', () => {
  const { book } = open();
  assert.equal(solo(book, 'Ali', { wait: 6 }).counted, true);
  assert.equal(solo(book, 'Ali', { time: 504_000 }).counted, true, 'the start was told late');
  assert.equal(solo(book, 'Ali', { skip: driven => driven === 4000 || driven === 5000 }).counted, true);
});

test('drift points collected in tiny steps do not count', () => {
  const { sql, book } = open(), key = keyOf('A'), run = book.start(key, 'drift', 's15', 0);
  for (let second = 1; second < 500; second++) book.progress(key, run, START_METRES + second * 26, second * 3600, second * 1000);
  assert.equal(book.finish(key, run, 'A', 500_000, 499 * 3600, 500_000).counted, false);
  const slow = book.start(key, 'drift', 's15', 0);
  book.progress(key, slow, START_METRES + 100, 0, 5000);
  assert.equal(sql('SELECT metres FROM runs')[0].metres, START_METRES, 'and small ones are not even stored');
});

test('invented players cannot fill the server', () => {
  const { sql, book } = open();
  for (let i = 0; i < 1000; i++) assert.equal(book.show(keyOf(`N${i}`), false), true);
  assert.equal(book.show(keyOf('N1000'), false), false);
  assert.equal(sql('SELECT * FROM players').length, 1000);
  race(book, 'Ali', 500_000, 1);
  assert.equal(book.show(keyOf('Ali'), false), true, 'who has driven is always heard');
});

test('a paused run does not count', () => {
  const { book } = open();
  assert.deepEqual(solo(book, 'Ali', { wait: 20 }), { counted: false, why: 'paused' });
  assert.deepEqual(names(book), []);
});

test('invented runs do not count', () => {
  const { book } = open(), refused = { counted: false, why: 'unchecked' };
  assert.deepEqual(solo(book, 'A', { seconds: 290 }), refused, 'faster than the road allows');
  assert.deepEqual(solo(book, 'A', { time: 480_000, seconds: 200 }), refused, 'more time than has passed');
  assert.deepEqual(solo(book, 'A', { skip: () => true }), refused, 'nothing between start and finish');
  assert.deepEqual(solo(book, 'A', { kind: 'drift', points: 5_000_000 }), refused);
  assert.deepEqual(solo(book, 'A', { kind: 'drift', points: 0 }), { counted: false, why: 'points' });
  assert.deepEqual(book.finish(keyOf('A'), 'abcdefghjkmn', 'A', 500_000, 0, 500_000), refused, 'a run that never began');
  const key = keyOf('B'), run = book.start(key, 'time', 's15', 0);
  book.progress(key, run, 5000, 0, 1000);
  for (let km = 6; km < 14; km++) book.progress(key, run, km * 1000, 0, km * 40_000);
  assert.deepEqual(book.finish(key, run, 'B', 520_000, 0, 520_000), refused, 'a jump is remembered');
  assert.deepEqual(names(book), []);
});

test('a run is used once, belongs to its player, and a new one takes its place', () => {
  const { sql, book } = open(), key = keyOf('Ali');
  const old = book.start(key, 'time', 's15', 0), run = book.start(key, 'time', 's15', 10);
  assert.notEqual(old, run);
  assert.equal(sql('SELECT * FROM runs').length, 1);
  assert.equal(book.finish(keyOf('Mei'), run, 'Mei', 500_000, 0, 500_000).counted, false);
  assert.equal(book.finish(key, old, 'Ali', 500_000, 0, 500_000).counted, false);
  assert.equal(sql('SELECT * FROM runs').length, 1, 'the running one is untouched');
  solo(book, 'Ali');
  assert.equal(sql('SELECT * FROM runs').length, 0);
  book.start(keyOf('Gone'), 'time', 's15', 0);
  book.start(key, 'time', 's15', 2 * 3_600_000);
  assert.equal(sql('SELECT * FROM runs').length, 1, 'given up runs go');
});

test('the owner blocks a player, whose results go and stay away', () => {
  const { sql, book } = open(() => 0.25);
  race(book, 'Cheat', 301_000, 1);
  const [{ number }] = book.owner({ act: 'list' }).time;
  assert.equal(book.owner({ act: 'block', number }).done, true);
  assert.deepEqual(names(book), []);
  assert.deepEqual(book.blockedKeys(), [keyOf('Cheat')]);
  assert.deepEqual([race(book, 'Cheat', 300_500, 2).standing, race(book, 'Cheat', 300_500, 2).blocked], [null, true]);
  assert.deepEqual(solo(book, 'Cheat'), { counted: false, why: 'blocked' });
  assert.equal(race(new ScoreBook(sql), 'Cheat', 300_500, 2).blocked, true);
  assert.deepEqual(book.owner({ act: 'list' }).blocked.map(player => player.number), [number]);
  book.owner({ act: 'unblock', number });
  assert.deepEqual(book.blockedKeys(), []);
  assert.equal(solo(book, 'Cheat').counted, true);
  assert.equal(book.owner({ act: 'block', number: 77 }).done, false);
});

test('the owner removes one result, or all of a player', () => {
  const { book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Ali', 900, 1, { kind: 'drift' });
  const [{ number }] = book.owner({ act: 'list' }).time;
  book.owner({ act: 'remove', number, kind: 'time' });
  assert.deepEqual([names(book), names(book, 'x', 'drift')], [[], ['1 Ali 900']]);
  book.owner({ act: 'remove', number });
  assert.deepEqual(names(book, 'x', 'drift'), []);
  assert.equal(race(book, 'Ali', 510_000, 2).standing.improved, true, 'they may try again');
});

test('a room list needs no players table', () => {
  const { sql } = open(), table = new ResultTable(sql);
  assert.deepEqual(table.put('time', { key: keyOf('Ali'), number: null, name: 'Ali', car: 's15', result: 500_000, at: 1 }), { place: 1, best: 500_000, improved: true });
  table.put('time', { key: keyOf('Ali'), number: 4821, name: 'Ali', car: 's15', result: 510_000, at: 2 });
  assert.equal(new ResultTable(sql).lists(keyOf('Ali')).time.rows[0].number, 4821, 'the number may be known later');
  table.clear();
  for (const kept of [table, new ResultTable(sql)]) for (const car of [undefined, 's15']) assert.deepEqual(kept.lists('', undefined, 50, 'full', car).time.rows, []);
});

test('each route has lists of its own, and results from before the routes stay on the full climb', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Ali', 210_000, 2, { route: 'downhill' });
  race(book, 'Mei', 205_000, 3, { route: 'downhill' });
  const again = new ScoreBook(sql), times = route => again.list(keyOf('Ali'), route).global.time.rows.map(({ name, result }) => `${name} ${result}`);
  assert.deepEqual([undefined, 'full', 'downhill', 'half'].map(times), [['Ali 500000'], ['Ali 500000'], ['Mei 205000', 'Ali 210000'], []]);
  const [, ali] = again.owner({ act: 'list', route: 'downhill' }).time;
  again.owner({ act: 'remove', number: ali.number, kind: 'time', route: 'downhill' });
  assert.deepEqual([times('downhill'), times('full')], [['Mei 205000'], ['Ali 500000']]);
});

test('a run alone on another route counts there, and is judged by its own length', () => {
  const { book } = open(), key = keyOf('Ali');
  const drive = (route, seconds) => {
    const run = book.start(key, 'time', 's15', 0, route), length = lengthOf(route);
    for (let driven = 1000; driven < length; driven += 1000) book.progress(key, run, START_METRES + driven, 0, driven / length * seconds * 1000);
    return book.finish(key, run, 'Ali', seconds * 1000, 0, seconds * 1000);
  };
  for (const [route, seconds] of [['half', 320], ['sprint', 200], ['descent', 480], ['downhill', 190]]) {
    assert.equal(drive(route, seconds).counted, true, route);
    assert.equal(book.list(key, route).global.time.rows[0].result, seconds * 1000);
    assert.equal(drive(route, 60).counted, false, `${route} in a minute`);
  }
  assert.deepEqual(names(book), [], 'none of them is a full climb');
});

test('the table that a server from before the routes reads holds the full climb only', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Ali', 210_000, 2, { route: 'downhill' });
  race(book, 'Ahmad', 190_000, 3, { route: 'sprint', kind: 'time' });
  assert.deepEqual(sql('SELECT kind FROM results'), [{ kind: 'time' }]);
  assert.equal(sql('SELECT kind FROM route_results').length, 2);
});

const inCar = (book, car, viewer = 'nobody') => book.list(keyOf(viewer), 'full', car).global.time.rows.map(({ place, name, result }) => `${place} ${name} ${result}`);

test('each car keeps its own best, and the list of all cars stays as it was', () => {
  const { book, sql } = open();
  race(book, 'Ali', 480_000, 1);
  race(book, 'Ali', 600_000, 2, { car: 'myvi' });
  race(book, 'Ali', 590_000, 3, { car: 'myvi' });
  race(book, 'Ali', 595_000, 4, { car: 'myvi' });
  race(book, 'Mei', 580_000, 5, { car: 'myvi' });
  assert.deepEqual(inCar(book, 'myvi'), ['1 Mei 580000', '2 Ali 590000']);
  assert.deepEqual(names(book), ['1 Ali 480000', '2 Mei 580000']);
  assert.deepEqual(inCar(new ScoreBook(sql), 'myvi'), ['1 Mei 580000', '2 Ali 590000'], 'after a sleep');
});

test('results from before are in the list of their car, and looking writes nothing', () => {
  const { book, sql } = open();
  race(book, 'Ali', 480_000, 1, { car: 's70' });
  sql('DELETE FROM car_results');
  const again = new ScoreBook(sql);
  assert.deepEqual(inCar(again, 's70'), ['1 Ali 480000']);
  assert.equal(sql('SELECT * FROM car_results').length, 0);
  race(again, 'Mei', 500_000, 2);
  assert.equal(sql('SELECT * FROM car_results').length, 2);
});

test('a better result that an older server stored counts for its car', () => {
  const { book, sql } = open();
  race(book, 'Ali', 480_000, 1);
  sql('UPDATE results SET result = 470000');
  assert.deepEqual(inCar(new ScoreBook(sql), 's15'), ['1 Ali 470000']);
});

test('names, hiding, blocking and removing reach the lists of the cars', () => {
  const { book } = open(), number = name => book.list(keyOf('x'), 'full', 'myvi').global.time.rows.find(row => row.name === name)?.number;
  for (const [i, name] of ['Ali', 'Mei', 'Siti'].entries()) { race(book, name, 480_000 + i, i); race(book, name, 600_000 + i, i, { car: 'myvi' }); }
  book.race({ key: keyOf('Ali'), name: 'Ali B', kind: 'time', car: 's15', result: 700_000 }, 9);
  book.show(keyOf('Mei'), false);
  assert.deepEqual(inCar(book, 'myvi'), ['1 Ali B 600000', '2 Siti 600002']);
  book.owner({ act: 'remove', number: number('Siti'), kind: 'time', route: 'full' });
  assert.deepEqual(inCar(book, 'myvi'), ['1 Ali B 600000']);
  book.owner({ act: 'block', number: number('Ali B'), route: 'full' });
  assert.deepEqual(inCar(book, 'myvi'), []);
});

test('a player below the 50 sees who is around them, and how many there are', () => {
  const { book } = open();
  for (let i = 1; i <= 60; i++) race(book, `P${i}`, 400_000 + i * 1000, i);
  const { time } = book.list(keyOf('P55')).global;
  assert.deepEqual([time.rows.length, time.of, time.own.place, time.near.map(({ place }) => place)], [50, 60, 55, [53, 54, 55, 56, 57]]);
  assert.deepEqual(book.list(keyOf('P60')).global.time.near.map(({ place }) => place), [58, 59, 60]);
  assert.equal(book.list(keyOf('P50')).global.time.near, undefined);
});

test('who an older server has removed or renamed is so in the lists of the cars too', () => {
  const { book, sql } = open();
  for (const name of ['Ali', 'Mei']) race(book, name, 480_000, 1, { car: 'myvi' });
  sql('DELETE FROM results WHERE name = ?', 'Ali');
  sql('UPDATE results SET name = ?', 'Mei B');
  assert.deepEqual(inCar(new ScoreBook(sql), 'myvi'), ['1 Mei B 480000']);
});

test('a player removed before the first new result does not come back with it', () => {
  const { book, sql } = open();
  race(book, 'Ali', 480_000, 1);
  sql('DELETE FROM car_results');
  const again = new ScoreBook(sql);
  again.owner({ act: 'remove', number: again.list('x').global.time.rows[0].number, route: 'full' });
  race(again, 'Mei', 500_000, 2);
  assert.deepEqual(sql('SELECT name FROM car_results'), [{ name: 'Mei' }]);
});

test('wet and dry are two lists, and those from before the rain are dry', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1);
  race(book, 'Ali', 600_000, 2, { road: 'wet' });
  race(book, 'Mei', 590_000, 3, { road: 'wet', car: 'myvi' });
  race(book, 'Ali', 250_000, 4, { road: 'wet', route: 'downhill' });
  assert.deepEqual(sql('SELECT kind, result FROM results'), [{ kind: 'time', result: 500_000 }], 'an older server finds its table as it was');
  const again = new ScoreBook(sql), rows = (road, route, car) => again.list(keyOf('Ali'), route, car, road).global.time.rows.map(({ name, result }) => `${name} ${result}`);
  assert.deepEqual([rows(), rows('dry'), rows('wet'), rows('wet', 'downhill'), rows('dry', 'downhill')], [['Ali 500000'], ['Ali 500000'], ['Mei 590000', 'Ali 600000'], ['Ali 250000'], []]);
  assert.deepEqual([rows('wet', 'full', 'myvi'), rows('dry', 'full', 'myvi')], [['Mei 590000'], []]);
  assert.deepEqual([again.list(keyOf('Ali')).road, again.list(keyOf('Ali'), 'full', undefined, 'wet').road], ['dry', 'wet']);
});

test('removing, blocking and renaming on wet lists', () => {
  const { book } = open(), rows = road => book.list(keyOf('x'), 'full', undefined, road).global.time.rows.map(({ name, result }) => `${name} ${result}`);
  const both = () => { race(book, 'Ali', 500_000, 1); race(book, 'Ali', 600_000, 2, { road: 'wet' }); };
  both();
  const [{ number }] = book.owner({ act: 'list', road: 'wet' }).time;
  book.owner({ act: 'remove', number, kind: 'time', road: 'wet' });
  assert.deepEqual([rows('dry'), rows('wet')], [['Ali 500000'], []]);
  both();
  book.owner({ act: 'remove', number, kind: 'time' });
  assert.deepEqual([rows('dry'), rows('wet')], [[], ['Ali 600000']]);
  both();
  book.race({ key: keyOf('Ali'), name: 'Ali B', kind: 'time', car: 's15', result: 700_000 }, 5);
  assert.deepEqual([rows('dry'), rows('wet')], [['Ali B 500000'], ['Ali B 600000']]);
  book.owner({ act: 'block', number });
  assert.deepEqual([rows('dry'), rows('wet')], [[], []]);
});

test('a run alone counts on the road it was started on', () => {
  const { book } = open(), key = keyOf('Ali'), run = book.start(key, 'time', 's15', 0, 'full', 'wet'), length = FINISH_METRES - START_METRES;
  for (let driven = 1000; driven < length; driven += 1000) book.progress(key, run, START_METRES + driven, 0, driven / length * 500_000);
  assert.equal(book.finish(key, run, 'Ali', 500_000, 0, 500_000).global.place, 1);
  assert.deepEqual([names(book), book.list(key, 'full', undefined, 'wet').global.time.rows[0].result], [[], 500_000]);
});

const MODDED = { car: 's70', setup: 'modded' }, X50 = { car: 'x50', setup: 'modded' }, AXIA = { car: 'axia', setup: 'stock' };
const CLASSES = ['S', 'A', 'B', 'C'];
const inClass = (book, cls, { viewer = 'nobody', route, road } = {}) => book.list(keyOf(viewer), route, undefined, road, cls).global.time.rows.map(({ place, name, car, result }) => `${place} ${name} ${car} ${result}`);
const classLists = (book, more) => CLASSES.map(cls => inClass(book, cls, more));

test('a time counts in Open and in its class', () => {
  const { book } = open();
  assert.deepEqual(race(book, 'Ali', 500_000, 1, MODDED).inClass, { place: 1, best: 500_000, improved: true });
  const slower = race(book, 'Ali', 560_000, 2, AXIA);
  assert.deepEqual([slower.standing.improved, slower.inClass], [false, { place: 1, best: 560_000, improved: true }]);
  assert.deepEqual(names(book), ['1 Ali 500000']);
  assert.deepEqual(classLists(book), [[], ['1 Ali s70 500000'], [], ['1 Ali axia 560000']]);
  const asked = book.list(keyOf('Ali'), 'full', undefined, 'dry', 'A'), all = book.list(keyOf('Ali'));
  assert.deepEqual([asked.classes, asked.cls, all.classes, 'cls' in all], [true, 'A', true, false]);
});

test('one row for each player and class', () => {
  const { book } = open();
  race(book, 'Ali', 500_000, 1, MODDED);
  assert.deepEqual(race(book, 'Ali', 490_000, 2, X50).inClass, { place: 1, best: 490_000, improved: true });
  assert.deepEqual(inClass(book, 'A'), ['1 Ali x50 490000']);
  assert.equal(book.list(keyOf('Ali'), 'full', undefined, 'dry', 'A').global.time.of, 1);
  race(book, 'Mei', 495_000, 3, MODDED);
  assert.deepEqual(race(book, 'Mei', 498_000, 4, X50).inClass, { place: 2, best: 495_000, improved: false });
});

test('of equal times in a class the first stays ahead, and the same again is no better', () => {
  const { book } = open();
  race(book, 'Ali', 500_000, 1, MODDED);
  assert.deepEqual(race(book, 'Mei', 500_000, 2, MODDED).inClass, { place: 2, best: 500_000, improved: true });
  for (const ride of [MODDED, X50]) assert.deepEqual(race(book, 'Ali', 500_000, 3, ride).inClass, { place: 1, best: 500_000, improved: false });
  assert.deepEqual(inClass(book, 'A'), ['1 Ali s70 500000', '2 Mei s70 500000']);
});

test('a class list has the best 50 and who is around the player', () => {
  const { book } = open();
  for (let i = 1; i <= 60; i++) { race(book, `P${i}`, 400_000 + i * 1000, i, MODDED); race(book, `P${i}`, 400_500 + i * 1000, i, X50); }
  const { time } = book.list(keyOf('P55'), 'full', undefined, 'dry', 'A').global;
  assert.deepEqual([time.rows.length, time.of, time.own.place, time.near.map(({ place }) => place)], [50, 60, 55, [53, 54, 55, 56, 57]]);
});

test('a car that changes class takes its results along', () => {
  const { sql } = open(), table = cls => new ResultTable(sql, ({ car }) => (car === 's70' ? cls : 'C'));
  table('A').put('time', { key: keyOf('Ali'), number: 4821, name: 'Ali', result: 500_000, at: 1, ...MODDED });
  const rows = (cls, asked) => table(cls).lists('', undefined, 50, 'full', undefined, 'dry', asked).time.rows.length;
  assert.deepEqual([rows('A', 'A'), rows('A', 'B'), rows('B', 'A'), rows('B', 'B')], [1, 0, 0, 1]);
});

/** As the server from before the classes made and filled them. */
const BEFORE = [
  "CREATE TABLE IF NOT EXISTS players (key TEXT PRIMARY KEY, number INTEGER NOT NULL UNIQUE, name TEXT NOT NULL, hidden INTEGER NOT NULL, blocked INTEGER NOT NULL) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS runs (key TEXT PRIMARY KEY, id TEXT NOT NULL, kind TEXT NOT NULL, car TEXT NOT NULL, began INTEGER NOT NULL, metres REAL NOT NULL, points REAL NOT NULL, at INTEGER NOT NULL, fair INTEGER NOT NULL) WITHOUT ROWID",
  ...['results', 'route_results'].map(table => `CREATE TABLE IF NOT EXISTS ${table} (kind TEXT NOT NULL, key TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, car TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key)) WITHOUT ROWID`),
  "CREATE TABLE IF NOT EXISTS car_results (kind TEXT NOT NULL, key TEXT NOT NULL, car TEXT NOT NULL, number INTEGER, name TEXT NOT NULL, result REAL NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, key, car)) WITHOUT ROWID",
];
const OLD_ROWS = [['Ali', 1001, 's70', 500_000], ['Mei', 1002, 's15', 480_000], ['Siti', 1003, 'myvi', 610_000]];
const oldPut = (sql, name, number, car, result, at) => {
  sql("INSERT OR REPLACE INTO results (kind, key, number, name, car, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)", 'time', keyOf(name), number, name, car, result, at);
  sql("INSERT OR REPLACE INTO car_results (kind, key, car, number, name, result, at) VALUES (?, ?, ?, ?, ?, ?, ?)", 'time', keyOf(name), car, number, name, result, at);
};
function openOld() {
  const db = new DatabaseSync(':memory:'), sql = (query, ...values) => db.prepare(query).all(...values).map(row => ({ ...row }));
  BEFORE.forEach(query => sql(query));
  for (const [name, number, car, result] of OLD_ROWS) {
    sql("INSERT OR REPLACE INTO players (key, number, name, hidden, blocked) VALUES (?, ?, ?, ?, ?)", keyOf(name), number, name, 0, 0);
    oldPut(sql, name, number, car, result, 1);
  }
  return sql;
}

test('old results stay in Open and get no class', () => {
  const sql = openOld(), stored = table => sql(`SELECT kind, key, number, name, car, result, at FROM ${table}`), before = ['results', 'car_results'].map(stored);
  const book = new ScoreBook(sql), { rows } = book.list(keyOf('x')).global.time;
  assert.deepEqual(rows, [
    { place: 1, name: 'Mei', number: 1002, car: 's15', result: 480_000 },
    { place: 2, name: 'Ali', number: 1001, car: 's70', result: 500_000 },
    { place: 3, name: 'Siti', number: 1003, car: 'myvi', result: 610_000 },
  ]);
  assert.deepEqual(classLists(book), [[], [], [], []]);
  assert.deepEqual(['results', 'car_results'].map(stored), before, 'no row is changed');
  race(book, 'Ali', 520_000, 2, MODDED);
  assert.deepEqual([names(book)[1], inClass(book, 'A')], ['2 Ali 500000', ['1 Ali s70 520000']]);
});

test('a run under way while the server changes still counts, in Open only', () => {
  const sql = openOld(), key = keyOf('New'), length = FINISH_METRES - START_METRES;
  sql("INSERT OR REPLACE INTO runs (key, id, kind, car, began, metres, points, at, fair) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1)", key, 'abcdefghjkmn', 'time', 's70', 0, START_METRES, 0);
  const book = new ScoreBook(sql);
  for (let driven = 1000; driven < length; driven += 1000) book.progress(key, 'abcdefghjkmn', START_METRES + driven, 0, driven / length * 500_000);
  const news = book.finish(key, 'abcdefghjkmn', 'New', 500_000, 0, 500_000, 'pro');
  assert.deepEqual([news.counted, 'inClass' in news, classLists(book)], [true, false, [[], [], [], []]]);
});

test('opening twice changes nothing', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1, { ...MODDED, mode: 'pro' });
  race(book, 'Mei', 560_000, 2, AXIA);
  const all = one => [undefined, ...CLASSES].map(cls => one.list(keyOf('Ali'), 'full', undefined, 'dry', cls));
  const schema = () => sql('SELECT sql FROM sqlite_master'), before = schema();
  assert.deepEqual(all(new ScoreBook(sql)), all(book));
  assert.deepEqual(schema(), before);
});

test('the server from before the classes still works on this database', () => {
  const { sql, book } = open(() => 0.25);
  race(book, 'Ali', 500_000, 1, { ...MODDED, mode: 'pro' });
  const [{ number }] = book.owner({ act: 'list' }).time;
  // What it does when it opens, starts a run and stores a result.
  BEFORE.forEach(query => sql(query));
  for (const table of ['results', 'route_results', 'car_results']) sql(`SELECT kind, key, number, name, car, result, at FROM ${table}`);
  sql("INSERT OR REPLACE INTO runs (key, id, kind, car, began, metres, points, at, fair) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1)", keyOf('Ali'), 'abcdefghjkmn', 'time', 's15', 0, START_METRES, 0);
  sql("UPDATE runs SET metres = ?, points = ?, at = ?, fair = ? WHERE key = ?", 1000, 0, 1, 1, keyOf('Ali'));
  assert.equal(sql("SELECT * FROM runs WHERE key = ? AND id = ?", keyOf('Ali'), 'abcdefghjkmn')[0].car, 's15');
  oldPut(sql, 'Ali', number, 's15', 470_000, 2);
  const again = new ScoreBook(sql);
  assert.deepEqual(again.list(keyOf('x')).global.time.rows, [{ place: 1, name: 'Ali', number, car: 's15', result: 470_000 }], 'its result has no setup and no mode');
  assert.deepEqual(inClass(again, 'A'), ['1 Ali s70 500000']);
});

test('a result carries its mode', () => {
  const { sql, book } = open(), shown = () => [undefined, 'A'].map(cls => book.list(keyOf('x'), 'full', undefined, 'dry', cls).global.time.rows.map(({ setup, mode, result }) => [setup, mode, result]));
  race(book, 'Ali', 500_000, 1, { ...MODDED, mode: 'arcade' });
  race(book, 'Ali', 510_000, 2, { ...MODDED, mode: 'pro' });
  assert.deepEqual(shown(), [[['modded', 'arcade', 500_000]], [['modded', 'arcade', 500_000]]]);
  race(book, 'Ali', 490_000, 3, { ...MODDED, mode: 'pro' });
  assert.deepEqual(shown(), [[['modded', 'pro', 490_000]], [['modded', 'pro', 490_000]]]);
  // From a page that tells neither.
  race(book, 'Ali', 480_000, 4, { car: 's70' });
  for (const one of [book, new ScoreBook(sql)]) for (const car of [undefined, 's70']) {
    const [row] = one.list(keyOf('x'), 'full', car).global.time.rows;
    assert.deepEqual([row.result, 'setup' in row, 'mode' in row], [480_000, false, false]);
  }
  assert.deepEqual(shown()[1], [['modded', 'pro', 490_000]]);
});

test('hidden, blocked and removed players leave the class lists', () => {
  const { sql, book } = open(), number = name => book.owner({ act: 'list' }).time.find(row => row.name === name).number;
  const both = expected => { for (const one of [book, new ScoreBook(sql)]) assert.deepEqual(inClass(one, 'A'), expected); };
  for (const [i, name] of ['Ali', 'Mei', 'Siti', 'Zul'].entries()) race(book, name, 500_000 + i, i, MODDED);
  race(book, 'Siti', 600_000, 5, { ...MODDED, road: 'wet' });
  book.show(keyOf('Mei'), false);
  assert.equal(race(book, 'Mei', 499_000, 6, MODDED).inClass, null);
  assert.deepEqual(race(book, 'Zul', 500_003, 6, MODDED).inClass, { place: 3, best: 500_003, improved: false }, 'who is hidden takes no place');
  both(['1 Ali s70 500000', '2 Siti s70 500002', '3 Zul s70 500003']);
  book.owner({ act: 'block', number: number('Ali') });
  book.owner({ act: 'remove', number: number('Siti'), kind: 'time' });
  both(['1 Zul s70 500003']);
  assert.deepEqual(inClass(book, 'A', { road: 'wet' }), ['1 Siti s70 600000'], 'removed from one board only');
  book.race({ key: keyOf('Zul'), name: 'Zul B', kind: 'time', ...AXIA, result: 710_000 }, 8);
  both(['1 Zul B s70 500003']);
  book.owner({ act: 'remove', number: number('Zul B') });
  both([]);
  assert.deepEqual(sql('SELECT name FROM setup_results ORDER BY name'), [{ name: 'Mei' }, { name: 'Siti' }]);
});

test('who an older server has removed or renamed is so in the class lists too', () => {
  const { sql, book } = open(), cheated = () => race(book, 'Ali', 301_000, 1, MODDED);
  cheated();
  race(book, 'Mei', 480_000, 1, MODDED);
  sql('DELETE FROM results WHERE name = ?', 'Ali');
  sql('UPDATE results SET name = ?', 'Mei B');
  let again = new ScoreBook(sql);
  assert.deepEqual(inClass(again, 'A'), ['1 Mei B s70 480000']);
  race(again, 'Ali', 520_000, 2, AXIA);
  race(again, 'Ali', 290_000, 3);
  again = new ScoreBook(sql);
  assert.deepEqual(classLists(again), [[], ['1 Mei B s70 480000'], [], ['1 Ali axia 520000']], 'what was removed does not come back with a new result');
});

test('a result that an older server has removed does not come back with one it stored later', () => {
  const { sql, book } = open(() => 0.25);
  race(book, 'Ali', 301_000, 1, MODDED);
  sql('DELETE FROM results');
  oldPut(sql, 'Ali', 3250, 's15', 500_000, 2);
  const again = new ScoreBook(sql);
  assert.deepEqual(inClass(again, 'A'), []);
  race(again, 'Ali', 300_500, 3);
  assert.deepEqual(inClass(new ScoreBook(sql), 'A'), []);
});

test('a class row that its car has lost is passed over, and stays stored', () => {
  const { sql, book } = open(() => 0.25);
  race(book, 'Ali', 500_000, 1, MODDED);
  race(book, 'Mei', 510_000, 1, MODDED);
  const stored = sql('SELECT * FROM setup_results');
  // An older server has removed Ali, who then drove another car, faster.
  for (const table of ['results', 'car_results']) sql(`DELETE FROM ${table} WHERE name = ?`, 'Ali');
  oldPut(sql, 'Ali', 3250, 's15', 470_000, 2);
  assert.deepEqual(inClass(new ScoreBook(sql), 'A'), ['1 Mei s70 510000']);
  // Or the same car, slower.
  oldPut(sql, 'Ali', 3250, 's70', 505_000, 3);
  assert.deepEqual(inClass(new ScoreBook(sql), 'A'), ['1 Mei s70 510000']);
  assert.deepEqual(sql('SELECT * FROM setup_results'), stored);
  // The same time is the row's own.
  oldPut(sql, 'Ali', 3250, 's70', 500_000, 4);
  assert.deepEqual(inClass(new ScoreBook(sql), 'A'), ['1 Ali s70 500000', '2 Mei s70 510000']);
});

test('a run alone counts in its class', () => {
  const { book } = open(), first = { place: 1, best: 500_000, improved: true };
  assert.deepEqual(solo(book, 'Ali', { ...MODDED, mode: 'sport' }), { counted: true, global: first, room: null, inClass: { cls: 'A', global: first, room: null } });
  const [row] = book.list(keyOf('Ali'), 'full', undefined, 'dry', 'A').global.time.rows;
  assert.deepEqual(row, { place: 1, name: 'Ali', number: row.number, car: 's70', setup: 'modded', mode: 'sport', result: 500_000, you: true });
  assert.equal('inClass' in solo(book, 'Mei', { car: 's70', seconds: 480 }), false);
  assert.deepEqual([names(book), inClass(book, 'A')], [['1 Mei 480000', '2 Ali 500000'], ['1 Ali s70 500000']]);
  book.show(keyOf('Ali'), false);
  assert.deepEqual(solo(book, 'Ali', { ...MODDED, seconds: 470 }), { counted: true, global: null, room: null, inClass: { cls: 'A', global: null, room: null } });
});

test('drift results have no class', () => {
  const { sql, book } = open(), news = solo(book, 'Ali', { kind: 'drift', points: 9000, car: 's15', setup: 'modded', mode: 'pro' });
  assert.deepEqual([news.counted, 'inClass' in news], [true, false]);
  const { setup, mode } = book.list(keyOf('Ali')).global.drift.rows[0];
  assert.deepEqual([setup, mode], ['modded', 'pro']);
  assert.deepEqual(book.list(keyOf('Ali'), 'full', undefined, 'dry', 'S').global.drift, { rows: [], own: null, of: 0 });
  assert.equal(sql('SELECT * FROM setup_results').length, 0);
});

test('each route and road has class lists of its own', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1, MODDED);
  race(book, 'Ali', 210_000, 2, { ...MODDED, route: 'downhill' });
  race(book, 'Mei', 250_000, 3, { ...X50, route: 'downhill', road: 'wet' });
  for (const one of [book, new ScoreBook(sql)])
    assert.deepEqual([{}, { route: 'downhill' }, { route: 'downhill', road: 'wet' }, { road: 'wet' }].map(more => inClass(one, 'A', more)), [['1 Ali s70 500000'], ['1 Ali s70 210000'], ['1 Mei x50 250000'], []]);
});

test('a room list has classes too, and forgets them with the rest', () => {
  const { sql } = open(), table = new ResultTable(sql), key = keyOf('Ali');
  const rows = one => one.lists(key, undefined, 50, 'full', undefined, 'dry', 'A').time.rows;
  table.put('time', { key, number: null, name: 'Ali', result: 500_000, at: 1, ...MODDED });
  assert.deepEqual(table.classStanding('time', key, 'A', 500_000), { place: 1, best: 500_000, improved: true });
  table.put('time', { key, number: 4821, name: 'Ali', result: 510_000, at: 2, ...MODDED });
  for (const one of [table, new ResultTable(sql)]) assert.deepEqual(rows(one).map(({ number, result }) => [number, result]), [[4821, 500_000]]);
  table.put('time', { key, number: 4821, name: 'Ali', car: 's70', result: 490_000, at: 3 });
  for (const one of [table, new ResultTable(sql)]) for (const car of [undefined, 's70']) assert.deepEqual(one.lists('', undefined, 50, 'full', car).time.rows, [{ place: 1, name: 'Ali', number: 4821, car: 's70', result: 490_000 }], 'nothing stays from the result before');
  table.clear();
  for (const one of [table, new ResultTable(sql)]) assert.deepEqual(rows(one), []);
  assert.equal(sql('SELECT * FROM setup_results').length, 0);
});

test('a stored car or setup that this server does not know is passed over', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1, MODDED);
  race(book, 'Mei', 501_000, 1, MODDED);
  sql("UPDATE setup_results SET car = 'later' WHERE name = 'Ali'");
  assert.deepEqual(classLists(new ScoreBook(sql)), [[], ['1 Mei s70 501000'], [], []]);
});

test('the fastest at the AWAS cameras is first, each player once, and no impossible speed counts', () => {
  const { sql, book } = open(), speeds = (from = book, viewer = 'nobody') => from.awasList(keyOf(viewer)).speeds.rows.map(({ place, name, car, result }) => `${place} ${name} ${car} ${result}`);
  assert.deepEqual(book.awas(keyOf('Ali'), 'Ali', 'myvi', 150.26, 1), { counted: true, global: { best: 150.3, improved: true, place: 1 }, room: null });
  assert.deepEqual(book.awas(keyOf('Mei'), 'Mei', 'civic', 201, 2).global, { best: 201, improved: true, place: 1 });
  assert.deepEqual(book.awas(keyOf('Ali'), 'Ali', 's15', 120, 3).global, { best: 150.3, improved: false, place: 2 });
  for (const [car, kmh] of [['axia', 260], ['civic', 5000], ['s15', 60]]) assert.deepEqual(book.awas(keyOf('Cheat'), 'Cheat', car, kmh, 4), { counted: false, why: 'unchecked' });
  assert.deepEqual(speeds(), ['1 Mei civic 201', '2 Ali myvi 150.3']);
  assert.equal(book.awasList(keyOf('Ali')).speeds.rows[1].you, true);
  // After a restart, under a new name, and hidden.
  book.awas(keyOf('Ali'), 'Ali Baba', 'myvi', 100, 5);
  assert.deepEqual(speeds(new ScoreBook(sql)), ['1 Mei civic 201', '2 Ali Baba myvi 150.3']);
  book.show(keyOf('Mei'), false);
  assert.deepEqual(speeds(), ['1 Ali Baba myvi 150.3']);
  assert.equal(book.awas(keyOf('Mei'), 'Mei', 'civic', 220, 6).global, null);
  assert.deepEqual(names(book), [], 'no race result comes of it');
});

test('the owner takes a speed away with the player, and a blocked one sets no other', () => {
  const { book } = open();
  for (const name of ['Ali', 'Mei']) book.awas(keyOf(name), name, 's15', 130, 1);
  const number = name => book.awasList('x').speeds.rows.find(row => row.name === name).number;
  book.owner({ act: 'remove', number: number('Ali') });
  book.owner({ act: 'block', number: number('Mei') });
  assert.deepEqual(book.awasList('x').speeds, { rows: [], own: null, of: 0 });
  assert.deepEqual(book.awas(keyOf('Mei'), 'Mei', 's15', 140, 2), { counted: false, why: 'blocked' });
});

const STORED = ['results', 'route_results', 'car_results', 'setup_results', 'speeds'];
const storedIn = sql => Object.fromEntries(STORED.map(table => [table, sql(`SELECT * FROM ${table}`)]));
const speedsOf = (book, viewer = 'nobody') => book.awasList(keyOf(viewer)).speeds.rows.map(({ place, name, car, result }) => `${place} ${name} ${car} ${result}`);
/** Results of every kind for one player. */
function everything(book, name, at = 1) {
  book.awas(keyOf(name), name, 'civic', 200 + at, at);
  race(book, name, 500_000 + at, at, { ...MODDED, mode: 'pro' });
  race(book, name, 210_000 + at, at, { ...MODDED, route: 'downhill' });
  race(book, name, 900 + at, at, { kind: 'drift', setup: 'drift' });
}

test('speeds have no class, setup or mode, and a class list has no speeds', () => {
  const { book } = open(() => 0.25);
  everything(book, 'Ali');
  assert.deepEqual(book.awasList(keyOf('x')), { speeds: { rows: [{ place: 1, name: 'Ali', number: 3250, car: 'civic', result: 201 }], own: null, of: 1 }, shown: true });
  assert.equal('inClass' in book.awas(keyOf('Ali'), 'Ali', 'civic', 250, 2), false);
  assert.deepEqual(classLists(book), [[], ['1 Ali s70 500001'], [], []]);
});

test('a result of one kind leaves the stored rows of the others alone', () => {
  const { sql, book } = open();
  everything(book, 'Ali');
  everything(book, 'Mei', 2);
  const before = storedIn(sql);
  book.awas(keyOf('Ali'), 'Ali', 's15', 250, 3);
  const faster = storedIn(sql);
  assert.notDeepEqual(faster.speeds, before.speeds);
  assert.deepEqual({ ...faster, speeds: null }, { ...before, speeds: null });
  race(book, 'Ali', 400_000, 4, AXIA);
  race(book, 'Ali', 5000, 4, { kind: 'drift' });
  book.owner({ act: 'remove', number: book.owner({ act: 'list' }).time[0].number, kind: 'time' });
  assert.deepEqual([names(book), storedIn(sql).speeds], [['1 Mei 500002'], faster.speeds], 'removed from one list of races, the speed stays');
});

test('a new name, hiding, blocking and removing reach every list', () => {
  const { sql, book } = open(), number = name => book.owner({ act: 'list' }).time.find(row => row.name === name).number;
  const seen = one => [names(one), names(one, 'x', 'drift'), inClass(one, 'A'), inClass(one, 'A', { route: 'downhill' }), inCar(one, 's70'), speedsOf(one)].map(rows => rows.map(row => row.split(' ')[1]).sort());
  const all = (...expected) => { for (const one of [book, new ScoreBook(sql)]) assert.deepEqual(seen(one), Array(6).fill(expected)); };
  for (const [i, name] of ['Ali', 'Mei', 'Siti'].entries()) everything(book, name, i + 1);
  all('Ali', 'Mei', 'Siti');
  book.awas(keyOf('Ali'), 'Ben', 'myvi', 90, 5);
  all('Ben', 'Mei', 'Siti');
  race(book, 'Ali', 700_000, 6, AXIA);
  all('Ali', 'Mei', 'Siti');
  book.show(keyOf('Mei'), false);
  all('Ali', 'Siti');
  book.show(keyOf('Mei'), true);
  book.owner({ act: 'block', number: number('Siti') });
  all('Ali', 'Mei');
  book.owner({ act: 'remove', number: number('Ali') });
  all('Mei');
  for (const [table, rows] of Object.entries(storedIn(sql))) assert.deepEqual([...new Set(rows.map(({ key }) => key))], [keyOf('Mei')], table);
});

test('a name from a camera also reaches a result that is not stored by car yet', () => {
  const { sql, book } = open();
  race(book, 'Ali', 500_000, 1, MODDED);
  sql('DELETE FROM car_results');
  const again = new ScoreBook(sql);
  again.awas(keyOf('Ali'), 'Ben', 'myvi', 90, 2);
  race(again, 'Mei', 600_000, 3);
  for (const one of [again, new ScoreBook(sql)]) assert.deepEqual(inCar(one, 's70'), ['1 Ben 500000']);
  assert.deepEqual(sql('SELECT name FROM car_results ORDER BY name'), [{ name: 'Ben' }, { name: 'Mei' }]);
});
