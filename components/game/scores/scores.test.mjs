import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };
globalThis.window = { location: { href: 'http://localhost:3000/game', hostname: 'localhost' } };
process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';

const { ownKey } = await import('../multiplayer/connection.ts');
const { FINISH_METRES } = await import('../multiplayer/raceMessages.ts');
const { fetchList, followSolo, hearRoomScore, listKey, loadScores, showMe, waitForRoomScore } = await import('./scores.ts');
const { boardOf, useScoreStore } = await import('./useScoreStore.ts');

const s15 = { car: 's15', setup: 'drift' }, s70 = { car: 's70', setup: 'stock' };
const settle = () => new Promise(resolve => setImmediate(resolve));
const state = () => useScoreStore.getState();
const asked = [];
/** Answers by the kind of question. A function may throw, as a lost connection does. */
function server(answers) {
  asked.length = 0;
  globalThis.fetch = async (url, { method, body }) => {
    assert.deepEqual([url, method], ['https://rooms.test/scores', 'POST']);
    const message = JSON.parse(body);
    asked.push(message);
    const answer = answers[message.t] ?? {}, value = typeof answer === 'function' ? await answer(message) : answer;
    return value instanceof Response ? value : Response.json(value);
  };
}
const lists = { time: { rows: [], own: null }, drift: { rows: [], own: null } };
const counted = { counted: true, global: { place: 3, best: 500_000, improved: true }, room: null };

test('the key is made once and kept', () => {
  const key = ownKey();
  assert.match(key, /^[a-z0-9]{24}$/);
  assert.equal(ownKey(), key);
  assert.ok([...stored.values()].includes(key));
});

test('a run alone is told at Go, at each kilometre and at the finish', async () => {
  server({ start: { run: 'abcdefghjkmn' }, finish: counted });
  const run = { kind: 'time', route: 'half', farthest: 60, points: 0, time: null };
  followSolo(run, s70, 'Ali');
  await settle();
  assert.deepEqual(asked, [{ t: 'start', key: ownKey(), kind: 'time', route: 'half', car: 's70', setup: 'stock' }]);
  for (run.farthest = 60; run.farthest < 2500; run.farthest += 10) { followSolo(run, s70, 'Ali'); await settle(); }
  assert.deepEqual(asked.slice(1).map(({ t, run, metres }) => [t, run, metres]), [['progress', 'abcdefghjkmn', 1060], ['progress', 'abcdefghjkmn', 2060]]);
  run.farthest = FINISH_METRES; run.time = 500_000.4;
  followSolo(run, s70, 'Ali');
  followSolo(run, s70, 'Ali');
  assert.equal(state().news, 'sending');
  await settle(); await settle();
  assert.deepEqual(asked.slice(3).filter(({ t }) => t !== 'list'), [{ t: 'finish', key: ownKey(), run: 'abcdefghjkmn', name: 'Ali', time: 500_000, points: 0 }]);
  assert.deepEqual(state().news, counted);
});

test('without a connection at the start nothing more is sent, and the card can say so', async () => {
  server({ start: () => { throw new TypeError('offline'); } });
  const run = { kind: 'time', route: 'half', farthest: 60, points: 0, time: null };
  followSolo(run, s15, 'Ali'); await settle(); await settle();
  assert.equal(state().news, null, 'nobody is disturbed while driving');
  run.farthest = 1500; followSolo(run, s15, 'Ali');
  run.time = 500_000; followSolo(run, s15, 'Ali'); await settle(); await settle();
  assert.equal(asked.length, 1);
  assert.equal(state().news, 'failed');
});

test('a lost report is made up for by the next one, and a used up day is told', async () => {
  let lost = true;
  server({ start: { run: 'abcdefghjkmn' }, progress: () => { if (lost) throw new TypeError('offline'); return {}; }, finish: () => Response.json({ error: 'daily' }, { status: 503 }) });
  const run = { kind: 'drift', route: 'half', farthest: 60, points: 0, time: null };
  followSolo(run, s15, 'Ali'); await settle();
  run.farthest = 1100; followSolo(run, s15, 'Ali'); await settle(); await settle();
  lost = false;
  run.farthest = 2100; run.points = 12.4; followSolo(run, s15, 'Ali'); await settle();
  assert.deepEqual(asked.filter(({ t }) => t === 'progress').map(({ metres, points }) => [metres, points]), [[1100, 0], [2100, 12]]);
  run.time = 500_000; followSolo(run, s15, 'Ali'); await settle(); await settle(); await settle();
  assert.equal(state().news, 'daily');
});

test('a finish that was sent and not answered may still have counted', async () => {
  server({ start: { run: 'abcdefghjkmn' }, finish: () => { throw new TypeError('offline'); } });
  const run = { kind: 'time', route: 'half', farthest: 60, points: 0, time: null };
  followSolo(run, s15, 'Ali'); await settle(); await settle();
  run.time = 500_000; followSolo(run, s15, 'Ali'); await settle(); await settle(); await settle();
  assert.equal(state().news, 'unanswered');
});

test('an answer about an earlier run is not shown with a later one', async () => {
  let answer;
  server({ start: { run: 'abcdefghjkmn' }, finish: () => new Promise(resolve => { answer = resolve; }) });
  const first = { kind: 'time', route: 'half', farthest: 60, points: 0, time: null }, second = { ...first };
  followSolo(first, s15, 'Ali'); await settle(); await settle();
  first.time = 500_000; followSolo(first, s15, 'Ali'); await settle(); await settle();
  followSolo(second, s15, 'Ali');
  assert.equal(state().news, null);
  answer(counted); await settle(); await settle();
  assert.equal(state().news, null);
});

test('a race in a room waits for the word of the room', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  waitForRoomScore(7);
  assert.equal(state().news, 'sending');
  hearRoomScore(6, counted);
  assert.equal(state().news, 'sending', 'another race');
  hearRoomScore(7, counted);
  assert.deepEqual(state().news, counted);
  t.mock.timers.tick(20_000);
  assert.deepEqual(state().news, counted);
  waitForRoomScore(8);
  t.mock.timers.tick(20_000);
  assert.equal(state().news, 'unanswered');
});

test('lists are loaded, and fail in words', async () => {
  server({ list: { global: lists, room: lists, shown: true } });
  const loading = loadScores('abcdefghjkmn');
  assert.equal(state().status, 'loading');
  await loading;
  assert.deepEqual([asked[0].room, state().status, !!state().lists.room], ['abcdefghjkmn', 'ready', true]);
  await loadScores(null, 'full');
  assert.equal('room' in asked[1], false);
  server({ list: () => Response.json({ error: 'daily' }, { status: 503 }) });
  await loadScores(null, 'full');
  assert.equal(state().status, 'daily');
  server({ list: { nonsense: 1 } });
  await loadScores(null, 'full');
  assert.equal(state().status, 'failed');
});

test('pressing again while hiding is under way does nothing', async () => {
  server({ list: { global: lists, shown: false } });
  useScoreStore.setState({ status: 'ready', lists: { global: lists, shown: true } });
  const first = showMe(false);
  assert.equal(await showMe(true), true);
  await first;
  assert.deepEqual(asked.filter(({ t }) => t === 'show').map(({ show }) => show), [false]);
});

test('hiding takes effect at once and is undone when it fails', async () => {
  server({ list: { global: lists, shown: true } });
  await loadScores(null, 'full');
  const hiding = showMe(false);
  assert.equal(state().lists.shown, false);
  await hiding;
  assert.deepEqual(asked.map(({ t }) => t), ['list', 'show', 'list']);
  server({ show: () => { throw new TypeError('offline'); } });
  await loadScores(null, 'full').catch(() => {});
  useScoreStore.setState({ status: 'ready', lists: { global: lists, shown: true } });
  assert.equal(await showMe(false), false);
  assert.equal(state().lists.shown, true);
});

test('turning to another route while hiding is under way keeps the new route', async () => {
  const rows = route => ({ ...lists, time: { rows: [{ place: 1, name: route, number: 1, car: 's15', result: 1 }], own: null } });
  let tell;
  server({ list: ({ route }) => ({ global: rows(route), shown: true }), show: () => new Promise(resolve => { tell = () => resolve({}); }) });
  await loadScores(null, 'full');
  const hiding = showMe(false);
  await loadScores(null, 'half');
  tell();
  await hiding;
  assert.equal(state().lists.global.time.rows[0].name, 'half');
});

test('the list of one car is another list, and stays chosen while hiding', async () => {
  server({ list: { global: lists, shown: true } });
  await loadScores(null, 'full');
  const wait = loadScores(null, 'full', 'myvi');
  assert.equal(state().lists, null, 'the old rows are not those of the Myvi');
  await wait;
  await showMe(false);
  assert.deepEqual(asked.filter(({ t }) => t === 'list').map(({ car }) => car), [undefined, 'myvi', 'myvi']);
});

test('a list can be fetched without turning the leaderboard', async () => {
  server({ list: { global: lists, shown: true } });
  await loadScores(null, 'half');
  const before = state();
  assert.deepEqual(await fetchList(null, 'full', 'saga'), { global: lists, shown: true });
  assert.deepEqual([asked.at(-1).route, asked.at(-1).car, state() === before], ['full', 'saga', true]);
  server({ list: () => { throw new TypeError('offline'); } });
  assert.equal(await fetchList(null, 'full'), null);
});

test('after a counted run alone the list it stands on is asked for once', async () => {
  const slower = { ...counted, global: { ...counted.global, improved: false } };
  for (const [news, car, name] of [[counted, undefined, 'all'], [slower, 's15', 'inCar']]) {
    server({ start: { run: 'abcdefghjkmn' }, finish: news, list: { global: lists, shown: true } });
    followSolo({ kind: 'time', route: 'half', farthest: 9000, time: 500_000, points: 0 }, s15, 'Ali');
    for (let i = 0; i < 6; i++) await settle();
    const wanted = asked.filter(({ t }) => t === 'list');
    assert.deepEqual(wanted.map(({ car, route }) => [car, route]), [[car, 'half']]);
    assert.deepEqual(state().around, { all: null, inCar: null, [name]: lists.time });
  }
});

test('a list that comes after the next race began is not shown', async () => {
  let answer;
  server({ start: { run: 'abcdefghjkmn' }, finish: counted, list: () => new Promise(done => { answer = done; }) });
  followSolo({ kind: 'time', route: 'full', farthest: 13000, time: 500_000, points: 0 }, s15, 'Ali');
  for (let i = 0; i < 6; i++) await settle();
  followSolo({ kind: 'time', route: 'full', farthest: 60, time: null, points: 0 }, s15, 'Ali');
  answer({ global: lists, shown: true });
  for (let i = 0; i < 6; i++) await settle();
  assert.equal(state().around, null);
});

test('a server that knows lists of one car is remembered while the next list loads or fails', async () => {
  const known = { ...lists, time: { rows: [], own: null, of: 0 }, drift: { rows: [], own: null, of: 0 } };
  server({ list: { global: lists, shown: true } });
  await loadScores(null, 'full');
  assert.equal(state().perCar, false, 'an older server');
  server({ list: { global: known, shown: true } });
  await loadScores(null, 'half');
  assert.equal(state().perCar, true);
  const next = loadScores(null, 'full', 'myvi');
  assert.deepEqual([state().lists, state().perCar], [null, true]);
  await next;
  server({ list: () => { throw new TypeError('offline'); } });
  await loadScores(null, 'half');
  assert.deepEqual([state().status, state().perCar], ['failed', true]);
});

const drive = async run => {
  followSolo(run, s15, 'Ali');
  for (let i = 0; i < 3; i++) await settle();
  run.farthest = 1500; followSolo(run, s15, 'Ali');
  run.time = 500_000; followSolo(run, s15, 'Ali');
  for (let i = 0; i < 6; i++) await settle();
};
test('a wet run says so at the start, and stands on the wet list', async () => {
  server({ start: { run: 'abcdefghjkmn', road: 'wet' }, finish: counted, list: { global: lists, shown: true, road: 'wet' } });
  await drive({ kind: 'time', route: 'half', road: 'wet', farthest: 60, points: 0, time: null });
  assert.deepEqual(asked.map(({ t, road }) => [t, road]), [['start', 'wet'], ['progress', undefined], ['finish', undefined], ['list', 'wet']]);
  assert.deepEqual([state().news, state().around], [counted, { all: lists.time, inCar: null }]);
});

test('an older server cannot count a wet run, and is not told of it', async () => {
  server({ start: { run: 'abcdefghjkmn' }, finish: counted });
  await drive({ kind: 'time', route: 'half', road: 'wet', farthest: 60, points: 0, time: null });
  assert.deepEqual(asked.map(({ t }) => t), ['start'], 'it would stand among the dry ones');
  assert.deepEqual(state().news, { counted: false, why: 'unchecked' });
});

test('a server that knows wet lists is remembered, and dry rows of an older one are not shown as wet', async () => {
  server({ list: ({ road }) => ({ global: lists, shown: true, road }) });
  await loadScores(null, 'full', undefined, 'wet');
  assert.deepEqual([asked[0].road, state().roads, state().lists.road], ['wet', true, 'wet']);
  assert.equal((await fetchList(null, 'full', undefined, 'wet')).road, 'wet');
  server({ list: { global: lists, shown: true } });
  await loadScores(null, 'full', undefined, 'wet');
  assert.deepEqual([state().roads, state().lists], [false, null]);
  assert.equal(await fetchList(null, 'full', undefined, 'wet'), null);
  assert.deepEqual(await fetchList(null, 'full', undefined, 'dry'), { global: lists, shown: true });
});

test('the finish tells the easiest mode of the run', async () => {
  server({ start: { run: 'abcdefghjkmn' }, finish: counted, list: { global: lists, shown: true } });
  await drive({ kind: 'time', route: 'half', mode: 'arcade', farthest: 60, points: 0, time: null });
  assert.deepEqual(asked.filter(({ t }) => t !== 'list').map(({ t, setup, mode }) => [t, setup, mode]), [['start', 'drift', undefined], ['progress', undefined, undefined], ['finish', undefined, 'arcade']]);
});

test('a list of one class is asked for, and another answer is not taken for it', async () => {
  server({ list: ({ cls }) => ({ global: lists, shown: true, road: 'dry', ...(cls && { classes: true, cls }) }) });
  assert.equal((await fetchList(null, 'half', undefined, 'dry', 'B')).cls, 'B');
  assert.equal(asked.at(-1).cls, 'B');
  assert.ok(await fetchList(null, 'half', undefined, 'dry', null));
  assert.equal('cls' in asked.at(-1), false);
  server({ list: { global: lists, shown: true, road: 'dry' } });
  assert.equal(await fetchList(null, 'half', undefined, 'dry', 'B'), null);
});

const knowing = ({ cls, road }) => ({ global: { ...lists, time: { rows: [{ place: 1, name: cls ?? 'Open', number: 1, car: 's15', result: 1 }], own: null, of: 1 } }, shown: true, road, classes: true, ...(cls && { cls }) });
const leader = () => state().lists?.global.time.rows[0].name;
test('the leaderboard of a class is asked for, and a server without classes is remembered', async () => {
  server({ list: knowing });
  await loadScores(null, 'half', undefined, 'dry', 'B');
  assert.deepEqual([asked[0].cls, leader(), state().classes], ['B', 'B', true]);
  await showMe(false);
  assert.deepEqual(asked.filter(({ t }) => t === 'list').map(({ cls }) => cls), ['B', 'B'], 'hiding keeps the class');
  server({ list: { global: lists, shown: true, road: 'dry' } });
  await loadScores(null, 'half', undefined, 'dry', 'B');
  assert.deepEqual([state().lists, state().classes], [null, false], 'the open list is not that of class B');
  await loadScores(null, 'half');
  assert.deepEqual([!!state().lists, state().classes, state().status], [true, false, 'ready']);
});

test('a late answer does not take the place of a newer one, and is never shown under another heading', async () => {
  const answers = [];
  server({ list: message => new Promise(done => { answers.push(() => done(knowing(message))); }) });
  const shown = cls => boardOf(state(), listKey(null, 'full', undefined, 'dry', cls));
  const isAsked = async count => { while (answers.length < count) await new Promise(done => setTimeout(done, 20)); };
  const first = loadScores(null, 'full', undefined, 'dry', 'S');
  await isAsked(1);
  const second = loadScores(null, 'full', undefined, 'dry', 'A');
  await isAsked(2);
  answers[1](); await second;
  answers[0](); await first;
  assert.equal(leader(), 'A');
  assert.equal(shown('A').lists.global.time.rows[0].name, 'A');
  assert.deepEqual(shown('B'), { status: 'loading', lists: null }, 'chosen, and not asked for yet');
});

test('turning quickly asks only for the list it stops at, and slow turning stays within the limit of the server', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 600_000 });
  server({ list: knowing });
  const turn = cls => { loadScores(null, 'full', undefined, 'dry', cls); };
  turn('S');
  assert.equal(asked.length, 1, 'the first at once');
  for (const cls of ['A', 'B', 'C']) { t.mock.timers.tick(100); await settle(); turn(cls); }
  t.mock.timers.tick(300); await settle();
  assert.deepEqual(asked.map(({ cls }) => cls), ['S', 'C']);
  t.mock.timers.tick(60_000);
  const from = asked.length;
  for (let ms = 0; ms < 60_000; ms += 500) { turn(ms % 1000 ? 'A' : 'B'); t.mock.timers.tick(500); await settle(); }
  assert.ok(asked.length - from > 30 && asked.length - from <= 50, `${asked.length - from} in a minute`);
  t.mock.timers.tick(5000); await settle();
  assert.equal(asked.at(-1).cls, 'A', 'the last one is asked for in any case');
});

test('after a run alone the list of its class is asked for, unless the best there stands', async () => {
  const within = improved => ({ ...counted, inClass: { cls: 'S', global: { place: 1, best: 500_000, improved }, room: null } });
  for (const improved of [true, false]) {
    server({ start: { run: 'abcdefghjkmn' }, finish: within(improved), list: knowing });
    followSolo({ kind: 'time', route: 'half', road: 'dry', farthest: 9000, time: 500_000, points: 0 }, s15, 'Ali');
    for (let i = 0; i < 6; i++) await settle();
    assert.deepEqual(asked.filter(({ t }) => t === 'list').map(({ cls, car }) => [cls, car]), improved ? [['S', undefined]] : []);
    assert.equal(state().around?.inClass?.rows[0].name, improved ? 'S' : undefined);
  }
});

test('the lists of the Race screen count towards the limit too', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 1_800_000 });
  server({ list: lists });
  for (let i = 0; i < 20; i++) await fetchList(null, 'full');
  assert.equal(asked.length, 20);
  t.mock.timers.tick(1000);
  loadScores(null, 'half');
  assert.equal(asked.length, 20, 'not at once');
  t.mock.timers.tick(1000); await settle();
  assert.equal(asked.length, 21);
});
