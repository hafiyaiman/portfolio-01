import test from 'node:test';
import assert from 'node:assert/strict';
import { boardEmpty, boardMessage, boardRows } from './boardRows.ts';

const calls = [];
const actions = { turnPlace: () => calls.push('place'), turnKind: () => calls.push('kind'), chooseRoute: route => calls.push(route), show: () => calls.push('show'), retry: () => calls.push('retry') };
const row = { place: 1, name: 'Ali', number: 4821, car: 's15', result: 500_000, you: true };
const empty = { rows: [], own: null }, lists = { time: { rows: [row], own: null }, drift: empty };
const now = more => ({ status: 'ready', lists: { global: lists, room: { time: empty, drift: empty }, shown: true }, place: 'global', kind: 'time', route: 'full', together: false, ...more });
const labels = more => boardRows(now(more), actions).map(({ label }) => label);

test('alone there is only the global list', () => {
  assert.deepEqual(labels(), ['Race route', 'Event', 'Ali', 'Show my results']);
  assert.deepEqual(labels({ together: true }), ['Leaderboard', 'Race route', 'Event', 'Ali', 'Show my results']);
  assert.deepEqual(labels({ together: true, place: 'room' }), ['Leaderboard', 'Race route', 'Event'], 'a room is only for those in it');
});

test('a row of the list can be looked at and not pressed', () => {
  const [route, event, ali, show] = boardRows(now(), actions);
  assert.deepEqual([ali.place, ali.own, ali.unavailable, ali.note], [1, true, true, 'S15, 08:20.0']);
  route.next(); route.prev(); event.next(); show.next();
  assert.deepEqual(calls.splice(0), ['half', 'downhill', 'kind', 'show']);
  assert.match(boardRows(now({ route: 'downhill' }), actions)[1].help, /^The fastest from the resort to Gohtong Jaya\./);
  assert.match(event.help, /Everyone who plays can see/);
  assert.equal(show.value, 'On');
});

test('trouble, waiting and an empty list have words of their own', () => {
  assert.equal(boardMessage(now()), '');
  assert.match(boardMessage(now({ status: 'loading', lists: null })), /^Loading/);
  assert.equal(boardMessage(now({ status: 'loading' })), '', 'the old list stays while a new one loads');
  assert.equal(boardEmpty(now()), '');
  assert.equal(boardEmpty(now({ kind: 'drift', status: 'failed' })), '');
  assert.match(boardEmpty(now({ kind: 'drift' })), /^No points yet/);
  assert.match(boardEmpty(now({ place: 'room' })), /^No times yet in this room/);
  assert.match(boardMessage(now({ status: 'daily' })), /8:00 am Malaysia time/);
  assert.match(boardMessage(now({ status: 'failed', lists: null })), /could not be loaded/);
  assert.deepEqual(labels({ status: 'failed' }), ['Race route', 'Event', 'Try again']);
  boardRows(now({ status: 'failed' }), actions)[2].run();
  assert.deepEqual(calls.splice(0), ['retry']);
});
