import test from 'node:test';
import assert from 'node:assert/strict';
import { parseClientMessage, parseServerMessage, PROTOCOL } from './protocol.ts';
import { parseAwasReply, parseListReply, parseScoreNews, parseScoreRequest } from './scoreMessages.ts';

const key = 'k'.repeat(24), run = 'abcdefghjkmn';
const read = value => parseScoreRequest(JSON.stringify(value));

test('requests are read, and names cleaned', () => {
  assert.deepEqual(read({ t: 'list', key }), { t: 'list', key, route: 'full', road: 'dry' }, 'a page from before the routes');
  assert.deepEqual(read({ t: 'list', key, route: 'half', room: run }), { t: 'list', key, route: 'half', road: 'dry', room: run });
  assert.deepEqual(read({ t: 'list', key, car: 'myvi', room: run }), { t: 'list', key, route: 'full', road: 'dry', room: run, car: 'myvi' });
  for (const car of ['saga', 'x50', 'axia', 'myvi']) assert.equal(read({ t: 'start', key, kind: 'time', car })?.car, car);
  assert.deepEqual(read({ t: 'start', key, kind: 'time', car: 's70', more: 1 }), { t: 'start', key, kind: 'time', route: 'full', road: 'dry', car: 's70' });
  assert.equal(read({ t: 'start', key, kind: 'drift', route: 'downhill', car: 's15' }).route, 'downhill');
  assert.deepEqual(read({ t: 'progress', key, run, metres: 1060, points: 0 }), { t: 'progress', key, run, metres: 1060, points: 0 });
  assert.deepEqual(read({ t: 'finish', key, run, name: '  Ali\n', time: 500_000, points: 3 }), { t: 'finish', key, run, name: 'Ali', time: 500_000, points: 3 });
  assert.deepEqual(read({ t: 'show', key, show: false }), { t: 'show', key, show: false });
  assert.deepEqual(read({ t: 'owner', owner: 'secret', act: 'block', number: 4821 }), { t: 'owner', owner: 'secret', route: 'full', road: 'dry', act: 'block', number: 4821 });
  assert.deepEqual(read({ t: 'owner', owner: 'secret', act: 'list' }), { t: 'owner', owner: 'secret', route: 'full', road: 'dry', act: 'list' });
});

test('anything else is refused', () => {
  for (const bad of [
    { t: 'list' }, { t: 'list', key: 'short' }, { t: 'list', key: `${key}'` }, { t: 'list', key, room: 'x' }, { t: 'list', key, route: 'x' }, { t: 'list', key, car: 'bus' }, { t: 'list', key, car: null }, { t: 'start', key, kind: 'x', car: 's15' }, { t: 'start', key, kind: 'time', car: 'gtr' },
    { t: 'start', key, kind: 'drift', car: 's70' }, { t: 'start', key, kind: 'drift', car: 'myvi' }, { t: 'start', key, kind: 'time', car: 'toString' }, { t: 'progress', key, run, metres: -1, points: 0 }, { t: 'progress', key, run: 1, metres: 1, points: 0 },
    { t: 'finish', key, run, name: '', time: 1, points: 0 }, { t: 'finish', key, run, name: 'Ali', time: '1', points: 0 }, { t: 'show', key, show: 1 },
    { t: 'owner', owner: 'secret', act: 'block' }, { t: 'owner', owner: 'secret', act: 'drop', number: 1 }, { t: 'x', key }, null, [],
  ]) assert.equal(read(bad), null, JSON.stringify(bad));
  assert.equal(parseScoreRequest('{'), null);
  assert.equal(parseScoreRequest(JSON.stringify({ t: 'list', key, more: 'x'.repeat(1000) })), null);
});

const row = { place: 1, name: 'Ali', number: 4821, car: 's15', result: 500_000 };
const lists = { time: { rows: [{ ...row, you: true }], own: null }, drift: { rows: [], own: null } };

test('lists are read, and broken ones are not', () => {
  assert.deepEqual(parseListReply({ global: lists, shown: true }), { global: lists, shown: true });
  assert.deepEqual(parseListReply({ global: lists, room: lists, shown: false }), { global: lists, room: lists, shown: false });
  for (const bad of [null, {}, { global: lists }, { global: { time: lists.time }, shown: true }, { global: { ...lists, time: { rows: [{ ...row, result: 'x' }], own: null } }, shown: true }])
    assert.equal(parseListReply(bad), null);
});

test('a newer server says how many there are and who is around the player', () => {
  const near = [{ ...row, place: 54 }, { ...row, place: 55, you: true }], time = { rows: [row], own: near[1], of: 60, near };
  assert.deepEqual(parseListReply({ global: { ...lists, time }, shown: true }).global.time, time);
  for (const bad of [{ near: [{ ...row, place: 0 }] }, { near: 'x' }, { of: -1 }, { of: 1.5 }, { of: '3' }])
    assert.equal(parseListReply({ global: { ...lists, time: { ...time, ...bad } }, shown: true }), null, JSON.stringify(bad));
  assert.equal(parseListReply({ global: { ...lists, time: { rows: [], own: null, of: 0 } }, shown: true }).global.time.of, 0);
});

test('news about a result', () => {
  const good = { counted: true, global: { place: 12, best: 500_000, improved: true }, room: null };
  assert.deepEqual(parseScoreNews(good), good);
  assert.equal(parseScoreNews({ ...good, missed: true }).missed, true);
  assert.deepEqual(parseScoreNews({ counted: false, why: 'paused' }), { counted: false, why: 'paused' });
  for (const bad of [null, { counted: true }, { counted: false, why: 'x' }, { counted: true, global: { place: 'a' }, room: null }]) assert.equal(parseScoreNews(bad), null);
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: 'scored', race: 7, news: good })), { t: 'scored', race: 7, news: good });
  assert.equal(parseServerMessage(JSON.stringify({ t: 'scored', race: 7, news: {} })), null);
});

test('the key travels in hello, and a bad one keeps nobody out', () => {
  const hello = { t: 'hello', v: PROTOCOL, token: 'abcdefgh1234', name: 'Ali', build: '1' };
  assert.equal(parseClientMessage(JSON.stringify({ ...hello, key })).key, key);
  assert.deepEqual(parseClientMessage(JSON.stringify({ ...hello, key: '<b>' })), hello);
});

test('the road is dry unless a page says wet', () => {
  for (const message of [{ t: 'list', key }, { t: 'start', key, kind: 'time', car: 's15' }, { t: 'owner', owner: 'secret', act: 'list' }]) {
    assert.deepEqual([undefined, 'dry', 'wet', 'snow', null].map(road => read({ ...message, road })?.road), ['dry', 'dry', 'wet', undefined, undefined], message.t);
  }
  assert.equal(read({ t: 'owner', owner: 'secret', act: 'remove', number: 4821, kind: 'time', road: 'wet' }).road, 'wet');
  assert.equal(parseListReply({ global: lists, shown: true, road: 'wet' }).road, 'wet');
  assert.equal('road' in parseListReply({ global: lists, shown: true }), false, 'an older server');
  assert.equal(parseListReply({ global: lists, shown: true, road: 'snow' }), null);
});

test('a request may name a class, a setup and a mode', () => {
  const full = { route: 'full', road: 'dry' };
  assert.deepEqual(read({ t: 'list', key, cls: 'A' }), { t: 'list', key, ...full, cls: 'A' });
  const begin = { t: 'start', key, kind: 'time', ...full, car: 's15', setup: 'modded' }, finish = { t: 'finish', key, run, name: 'Ali', time: 5, points: 0, mode: 'sport' };
  assert.deepEqual(read(begin), begin);
  assert.deepEqual(read(finish), finish);
  for (const bad of [
    { t: 'list', key, car: 's15', cls: 'A' }, { t: 'list', key, cls: 'Z' }, { t: 'list', key, cls: null },
    { ...begin, setup: 'rally' }, { ...begin, car: 'axia', setup: 'drift' }, { ...begin, setup: null }, { ...begin, car: undefined },
    { ...finish, mode: 'easy' }, { ...finish, mode: null },
  ]) assert.equal(read(bad), null, JSON.stringify(bad));
});

test('a row may have a setup and a mode, and unknown ones are left out', () => {
  const global = one => ({ time: { rows: [one], own: one, near: [one] }, drift: lists.drift });
  const full = { ...row, setup: 'stock', mode: 'pro' };
  assert.deepEqual(parseListReply({ global: global(full), shown: true }).global, global(full));
  assert.deepEqual(parseListReply({ global: global({ ...row, setup: 'rally', mode: 'easy' }), shown: true }).global, global(row));
  assert.deepEqual(parseListReply({ global: global({ ...row, car: 'axia', setup: 'drift' }), shown: true }).global, global({ ...row, car: 'axia' }));
});

test('a server that knows classes says so, and whose lists these are', () => {
  const reply = { global: lists, shown: true, classes: true, cls: 'B' };
  assert.deepEqual(parseListReply(reply), reply);
  assert.deepEqual(parseListReply({ ...reply, classes: 'yes', cls: undefined }), { global: lists, shown: true });
  assert.equal(parseListReply({ ...reply, cls: 'Z' }), null);
});

test('news may say the place in the class', () => {
  const standing = { place: 3, best: 500_000, improved: true }, good = { counted: true, global: standing, room: null, inClass: { cls: 'B', global: standing, room: null } };
  assert.deepEqual(parseScoreNews(good), good);
  for (const inClass of [null, { cls: 'Z', global: null, room: null }, { cls: 'B', global: null }, { cls: 'B', global: { place: 'a' }, room: null }])
    assert.equal(parseScoreNews({ ...good, inClass }), null, JSON.stringify(inClass));
});

test('the longest finish still fits', () => {
  const finish = { t: 'finish', key: 'k'.repeat(64), run, name: '\u{20BB7}'.repeat(16), time: 1234567.8901234567, points: 1234567.8901234567, mode: 'arcade' };
  assert.deepEqual(read(finish), finish);
});

test('a speed at an AWAS camera, and the list of them', () => {
  assert.deepEqual(read({ t: 'awas', key, name: ' Ali ', car: 'myvi', kmh: 142.3 }), { t: 'awas', key, name: 'Ali', car: 'myvi', kmh: 142.3 });
  for (const bad of [{ kmh: -5 }, { kmh: '142' }, { kmh: null }, { car: 'tank' }, { name: '' }, { key: 'x' }]) assert.equal(read({ t: 'awas', key, name: 'Ali', car: 'myvi', kmh: 142.3, ...bad }), null, JSON.stringify(bad));
  assert.deepEqual(read({ t: 'awas-list', key }), { t: 'awas-list', key });
  const reply = { speeds: { rows: [], own: null, of: 0 }, shown: true };
  assert.deepEqual(parseAwasReply(reply), reply);
  for (const bad of [null, {}, { shown: true }, { speeds: { rows: [{}], own: null }, shown: true }]) assert.equal(parseAwasReply(bad), null);
});
