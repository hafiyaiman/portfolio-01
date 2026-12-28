import test from 'node:test';
import assert from 'node:assert/strict';
import { friendsRows, homeBadge, keepSelection, roomBadge, roomMessage, roomNews, rowId } from './friendsRows.ts';

const calls = [];
const actions = Object.fromEntries(['create', 'join', 'retry', 'leave', 'cancel', 'driveAlone', 'copy', 'reload', 'edit'].map(name => [name, () => calls.push(name)]));
actions.rename = value => value;
actions.teleport = slot => calls.push(`teleport ${slot}`);
const places = {};
const room = (status, players = []) => ({ status, code: 'abcdefghjkmn', slot: 0, name: 'Siti', players, news: 'Ali joined.' });
const player = (slot, name = 'Ali') => ({ slot, name, build: '1000000000' });
const labels = (...args) => friendsRows(room(...args), null, actions, places).map(row => row.label);
const ids = (...args) => friendsRows(room(...args), null, actions, places).map(rowId);

test('every status offers its own choices', () => {
  assert.deepEqual(labels('solo'), ['Create room', 'Name']);
  for (const status of ['invited', 'replaced']) assert.deepEqual(labels(status), ['Join room', 'Name', 'Drive alone']);
  assert.deepEqual(labels('connecting'), ['Cancel', 'Name']);
  for (const status of ['joined', 'reconnecting']) assert.deepEqual(labels(status, [player(1)]), ['Copy invite link', 'Name', '2. Ali', 'Leave room']);
  assert.deepEqual(labels('full'), ['Try again', 'Create room', 'Name', 'Drive alone']);
  assert.deepEqual(labels('badlink'), ['Create room', 'Name', 'Drive alone']);
  assert.deepEqual(labels('outdated'), ['Reload', 'Name', 'Drive alone']);
  for (const status of ['unavailable', 'busy', 'daily']) assert.deepEqual(labels(status), ['Try again', 'Name', 'Drive alone']);
});

test('rows do what they say', () => {
  for (const row of friendsRows(room('full'), null, actions, places)) row.run();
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
  assert.equal(after[at.index], rowId(friendsRows(room('joined', [player(1)]), null, actions, places)[2]));
});

test('a new status always has a selected row', () => {
  let at = keepSelection({ id: null, index: 0 }, ids('solo'));
  for (const status of ['connecting', 'joined', 'full', 'invited', 'solo']) {
    at = keepSelection(at, ids(status));
    assert.equal(at.index, 0, status);
  }
});

test('the link is shown when it cannot be copied', () => {
  const [copy] = friendsRows(room('joined'), { link: 'https://example.com/game?room=abcdefghjkmn', copied: false }, actions, places);
  assert.equal(copy.input.value, 'https://example.com/game?room=abcdefghjkmn');
  assert.ok(copy.input.readOnly);
  assert.equal(friendsRows(room('joined'), null, actions, places)[0].input, undefined);
});

test('a copied link is confirmed on the row, which stays selected', () => {
  const [before] = friendsRows(room('joined'), null, actions, places), [after] = friendsRows(room('joined'), { link: null, copied: true }, actions, places);
  assert.equal(after.label, 'Link copied');
  assert.equal(rowId(after), rowId(before));
});

test('every problem is explained and announced', () => {
  assert.equal(roomNews(room('badlink')), roomMessage(room('badlink')));
  assert.equal(roomBadge(room('badlink')), null);
  for (const status of ['full', 'busy', 'daily', 'outdated', 'unavailable', 'replaced']) {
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

test('a friend is chosen to go there', () => {
  calls.length = 0;
  const near = friendsRows(room('joined', [player(4)]), null, actions, { 4: { metres: 340 } })[2];
  const far = friendsRows(room('joined', [player(4)]), null, actions, { 4: { metres: 12_340 } })[2];
  assert.deepEqual([near.note, far.note], ['340 m', '12.3 km']);
  assert.ok(!near.unavailable);
  near.run();
  assert.deepEqual(calls, ['teleport 4']);
  assert.equal(near.help, far.help, 'the help is read aloud, so it must not count metres');
});

test('a friend who cannot be reached says why', () => {
  calls.length = 0;
  const helps = ['unknown', 'workshop', 'away', 'silent', 'loading'].map(reason => {
    const row = friendsRows(room('joined', [player(4)]), null, actions, { 4: { reason } })[2];
    assert.ok(row.unavailable && row.note && row.help);
    row.run();
    return row.help;
  });
  assert.equal(new Set(helps).size, 5);
  assert.deepEqual(calls, []);
  assert.ok(friendsRows(room('joined', [player(4)]), null, actions, {})[2].unavailable, 'not looked up yet');
});

test('nobody goes to a friend during a race', () => {
  const near = { 1: { metres: 200 } };
  const row = locked => friendsRows(room('joined', [player(1)]), null, actions, near, locked).find(({ id }) => id === 'player-1');
  assert.ok(!row(false).unavailable);
  assert.deepEqual([row(true).unavailable, row(true).help], [true, 'Finish or leave the race first.']);
  calls.length = 0;
  row(true).run();
  assert.deepEqual(calls, []);
});

test('the badge tells the others of a race', () => {
  assert.equal(roomBadge(room('joined', [player(1), player(2)]), true), '3 drivers, race running');
  assert.equal(roomBadge(room('joined', [player(1), player(2)])), '3 drivers');
  assert.equal(roomBadge(room('reconnecting'), true), 'Reconnecting');
  assert.equal(roomBadge(room('solo'), true), null);
});

test('from Home nobody can be joined on the road, and the row says how', () => {
  const at = place => friendsRows(room('joined', [player(1)]), null, actions, { 1: place }, false, false)[2];
  for (const place of [{ metres: 300 }, { reason: 'loading' }]) assert.deepEqual([at(place).unavailable, at(place).help], [true, 'Continue driving to go to them.']);
  assert.deepEqual([at({ reason: 'workshop' }).note, at({ reason: 'workshop' }).help], ['In the menus', 'Ali is in the menus. You can go there once they drive again.']);
});

test('Home says that the room is there, but not when it is lost', () => {
  assert.equal(homeBadge(room('joined', [player(1)]), true), 'In a room: 2 drivers, race running');
  assert.equal(homeBadge(room('reconnecting')), 'In a room: Reconnecting');
  assert.equal(homeBadge(room('full')), 'Your room: Not connected');
  assert.equal(homeBadge(room('solo')), null);
});
