import test from 'node:test';
import assert from 'node:assert/strict';

const KEY = 'genting_hunt_nights', stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
const { furthest, huntTime, isOpen, nightState, readHunt, withCaught, withEscape, writeHunt } = await import('./huntSaves.ts');

const NOTHING = { escaped: [], best: {}, nearest: {}, gentle: false };
const open = saves => [1, 2, 3].filter(night => isOpen(saves, night));
/** So that a change in place throws. */
const frozen = value => { Object.values(value).forEach(inner => typeof inner === 'object' && frozen(inner)); return Object.freeze(value); };
test.beforeEach(() => stored.clear());

test('at first only Night 1 is open, and each escape opens the next night once', () => {
  const none = readHunt();
  assert.deepEqual(none, NOTHING);
  assert.deepEqual([open(none), furthest(none)], [[1], 1]);

  const first = withEscape(none, 1, 's15', 178.41);
  assert.deepEqual([first.opened, first.newBest, open(first.saves), furthest(first.saves)], [2, true, [1, 2], 2]);
  const again = withEscape(first.saves, 1, 's15', 180);
  assert.deepEqual([again.opened, again.newBest, again.saves.best[1].s15, again.saves.escaped], [null, false, 178.41, [1]]);
  const other = withEscape(again.saves, 1, 'myvi', 200);
  assert.deepEqual([other.opened, other.newBest, other.saves.best[1]], [null, true, { s15: 178.41, myvi: 200 }]);

  const second = withEscape(other.saves, 2, 's15', 170), last = withEscape(second.saves, 3, 's15', 160);
  assert.deepEqual([second.opened, last.opened, last.newBest, furthest(last.saves)], [3, null, true, 3]);
});

test('the closest try of a night counts until it was escaped', () => {
  const one = withCaught(NOTHING, 1, 640), two = withCaught(one.saves, 1, 900), three = withCaught(two.saves, 1, 500);
  assert.deepEqual([one, two, three].map(({ saves, closest }) => [closest, saves.nearest[1]]), [[true, 640], [false, 640], [true, 500]]);
  assert.equal(withCaught(three.saves, 2, 900).closest, true, 'each night has its own');
  assert.equal(withCaught(withEscape(three.saves, 1, 's15', 180).saves, 1, 10).closest, false);
});

test('the saves that are given stay as they are', () => {
  const saves = frozen({ escaped: [1], best: { 1: { s15: 180 } }, nearest: { 2: 640 }, gentle: true });
  const escaped = withEscape(saves, 1, 's15', 170), caught = withCaught(saves, 2, 100);
  assert.deepEqual([escaped.saves.best[1].s15, caught.saves.nearest[2]], [170, 100]);
  assert.deepEqual([escaped.saves.gentle, caught.saves.gentle], [true, true]);
});

test('what is written is read again', () => {
  const saves = { escaped: [1, 2], best: { 1: { s15: 178.41, myvi: 200 } }, nearest: { 3: 640 }, gentle: true };
  writeHunt(saves);
  assert.deepEqual(readHunt(), saves);
});

test('rubbish and blocked storage read as nothing kept', () => {
  for (const text of ['{', '5', 'null', '{"escaped":[9,"1"],"best":{"1":{"s15":-3,"tank":5}},"nearest":{"1":"x"},"gentle":"yes"}', '{"escaped":7,"best":null,"nearest":{"1":-4}}']) {
    stored.set(KEY, text);
    assert.deepEqual(readHunt(), NOTHING, text);
  }
  const { localStorage } = globalThis;
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  try {
    assert.deepEqual(readHunt(), NOTHING);
    assert.doesNotThrow(() => writeHunt(NOTHING));
  } finally { globalThis.localStorage = localStorage; }
});

test('the single best time of the rough version is ignored', () => {
  stored.set('genting_hunt_best', '178.41');
  assert.deepEqual(readHunt(), NOTHING);
});

test('the state of a night in words', () => {
  assert.equal(nightState(NOTHING, 2, 's15'), 'Escape Night 1 to open');
  assert.equal(nightState(NOTHING, 3, 's15'), 'Escape Night 2 to open');
  assert.equal(nightState(NOTHING, 1, 's15'), 'Not escaped yet');
  assert.equal(nightState(withCaught(NOTHING, 1, 640).saves, 1, 's15'), 'Not escaped yet. Closest: 640 m');
  const { saves } = withEscape(NOTHING, 1, 's15', 178.41);
  assert.equal(nightState(saves, 1, 's15'), 'Your fastest: 2:58.41 in the S15');
  assert.equal(nightState(saves, 1, 'myvi'), 'Escaped. No time in the Myvi yet');
});

test('a time is rounded to hundredths first', () => {
  assert.deepEqual([178.41, 190.02, 59.999].map(huntTime), ['2:58.41', '3:10.02', '1:00.00']);
});
