import test from 'node:test';
import assert from 'node:assert/strict';
import { friendsRows, keepSelection, roomBadge, roomMessage, roomNews, rowId } from './friendsRows.ts';

const calls = [];
const actions = Object.fromEntries(['create', 'join', 'retry', 'leave', 'cancel', 'driveAlone', 'copy', 'reload', 'edit'].map(name => [name, () => calls.push(name)]));
actions.rename = value => value;
const room = (status, players = []) => ({ status, code: 'abcdefghjkmn', slot: 0, name: 'Siti', players, news: 'Ali joined.' });
const player = (slot, name = 'Ali') => ({ slot, name, build: '1000000000' });
const labels = (...args) => friendsRows(room(...args), null, actions).map(row => row.label);
const ids = (...args) => friendsRows(room(...args), null, actions).map(rowId);

test('every status offers its own choices', () => {
  assert.deepEqual(labels('solo'), ['Create room', 'Name']);
  for (const status of ['invited', 'replaced']) assert.deepEqual(labels(status), ['Join room', 'Name', 'Drive alone']);
  assert.deepEqual(labels('connecting'), ['Cancel', 'Name']);
  for (const status of ['joined', 'reconnecting']) assert.deepEqual(labels(status, [player(1)]), ['Copy invite link', 'Name', 'Ali', 'Leave room']);
  assert.deepEqual(labels('full'), ['Try again', 'Create room', 'Name', 'Drive alone']);
  assert.deepEqual(labels('badlink'), ['Create room', 'Name', 'Drive alone']);
  assert.deepEqual(labels('outdated'), ['Reload', 'Name', 'Drive alone']);
  assert.deepEqual(labels('unavailable'), ['Try again', 'Name', 'Drive alone']);
});

test('rows do what they say', () => {
  for (const row of friendsRows(room('full'), null, actions)) row.run();
  assert.deepEqual(calls, ['retry', 'create', 'edit', 'driveAlone']);
});

test('two friends with one name are two rows', () => {
  const list = ids('joined', [player(1), player(4)]);
  assert.equal(new Set(list).size, list.length);
});

test('friends coming and going leave the selection alone', () => {
  let list = ids('joined', [player(1)]);
  let at = keepSelection({ id: null, index: 3 }, list);
  assert.equal(list[at.index], 'leave');
  for (const players of [[player(1), player(2)], [player(2)], []]) {
    list = ids('joined', players);
    at = keepSelection(at, list);
    assert.equal(list[at.index], 'leave');
  }
});

test('a friend who leaves does not put Leave room under the thumb', () => {
  const before = ids('joined', [player(1), player(2)]), after = ids('joined', [player(1)]);
  const at = keepSelection(keepSelection({ id: null, index: 3 }, before), after);
  assert.equal(after[at.index], rowId(friendsRows(room('joined', [player(1)]), null, actions)[2]));
});

test('a new status always has a selected row', () => {
  let at = keepSelection({ id: null, index: 0 }, ids('solo'));
  for (const status of ['connecting', 'joined', 'full', 'invited', 'solo']) {
    at = keepSelection(at, ids(status));
    assert.equal(at.index, 0, status);
  }
});

test('the link is shown when it cannot be copied', () => {
  const [copy] = friendsRows(room('joined'), { link: 'https://example.com/game?room=abcdefghjkmn', copied: false }, actions);
  assert.equal(copy.input.value, 'https://example.com/game?room=abcdefghjkmn');
  assert.ok(copy.input.readOnly);
  assert.equal(friendsRows(room('joined'), null, actions)[0].input, undefined);
});

test('a copied link is confirmed on the row, which stays selected', () => {
  const [before] = friendsRows(room('joined'), null, actions), [after] = friendsRows(room('joined'), { link: null, copied: true }, actions);
  assert.equal(after.label, 'Link copied');
  assert.equal(rowId(after), rowId(before));
});

test('every problem is explained and announced', () => {
  assert.equal(roomNews(room('badlink')), roomMessage(room('badlink')));
  assert.equal(roomBadge(room('badlink')), null);
  for (const status of ['full', 'outdated', 'unavailable', 'replaced']) {
    assert.ok(roomMessage(room(status)).length > 20);
    assert.equal(roomNews(room(status)), roomMessage(room(status)));
    assert.equal(roomBadge(room(status)), 'Not connected');
  }
  assert.equal(roomNews(room('joined')), 'Ali joined.');
  assert.equal(roomNews(room('solo')), '');
  assert.equal(roomBadge(room('solo')), null);
  assert.equal(roomBadge(room('invited')), null);
  assert.equal(roomBadge(room('joined')), '1 driver');
  assert.equal(roomBadge(room('joined', [player(1)])), '2 drivers');
  assert.equal(roomBadge(room('reconnecting')), 'Reconnecting');
});
