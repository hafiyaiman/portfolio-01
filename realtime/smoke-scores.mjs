// Checks the leaderboards of a running room server: node smoke-scores.mjs ws://localhost:8787
// It takes about seven minutes, because the server times every run with its own clock.
// With OWNER_KEY set it takes its players off the list again, so set it for a server that people use.
import assert from 'node:assert/strict';
import { newRoomCode, parseServerMessage, PROTOCOL } from '../components/game/multiplayer/protocol.ts';
import { finishOf, lengthOf, ROUTE_IDS, START_METRES } from '../components/game/multiplayer/raceRoutes.ts';
import { parseListReply } from '../components/game/multiplayer/scoreMessages.ts';
import { soonest } from './scoreRules.ts';

const base = process.argv[2] ?? 'ws://localhost:8787', url = `${base.replace(/^ws/, 'http')}/scores`, owner = process.env.OWNER_KEY;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const newKey = () => newRoomCode() + newRoomCode();
const ask = (message, headers) => fetch(url, { method: 'POST', headers, body: JSON.stringify(message) });
const told = async message => { const response = await ask(message); assert.equal(response.status, 200, await response.clone().text()); return response.json(); };
const listed = async (key, room, route, car, road) => { const list = parseListReply(await told({ t: 'list', key, ...(route && { route }), ...(room && { room }), ...(car && { car }), ...(road && { road }) })); assert.ok(list); assert.equal(list.road, road ?? 'dry'); return list; };
/** By the server's word, because an earlier test player may have the same name. */
const isOn = ({ rows, own }) => !!own || rows.some(({ you }) => you);
const names = ({ rows, own }) => [...rows, ...(own ? [own] : [])].map(({ name }) => name);
const name = what => `Test ${what}`;

const solo = newKey(), a = newKey(), b = newKey(), cheat = newKey(), down = newKey(), wet = newKey(), code = newRoomCode();
assert.equal((await ask({ t: 'list', key: solo }, { Origin: 'https://example.com' })).status, 403, 'another site');
assert.equal((await ask({ t: 'list', key: 'x' })).status, 400);
assert.equal((await fetch(url)).status, 405);
assert.equal((await ask({ t: 'owner', owner: 'wrong', act: 'list' })).status, 403);
assert.deepEqual((await listed(solo, code)).room, { time: { rows: [], own: null, of: 0 }, drift: { rows: [], own: null, of: 0 } });
console.log('strangers are refused, and an unknown room has an empty list');

const quick = await told({ t: 'start', key: cheat, kind: 'time', car: 's15' });
assert.deepEqual(await told({ t: 'finish', key: cheat, run: quick.run, name: name('cheat'), time: 310_000, points: 0 }), { counted: false, why: 'unchecked' });
console.log('an invented run is refused');

/** Seconds from Go at which a car that needs `seconds` for the road is here: slow where the road is slow. */
const passes = (metres, seconds, route = 'full') => soonest(metres, route) / soonest(finishOf(route), route) * seconds;

/** Drives alone. `pause` ms go by at the end without the game's clock. */
async function drive(key, who, kind, car, seconds, { points = 0, pause = 0, route, road } = {}) {
  const LENGTH = lengthOf(route ?? 'full'), { run, road: agreed } = await told({ t: 'start', key, kind, car, ...(route && { route }), ...(road && { road }) }), began = performance.now();
  assert.equal(agreed, road ?? 'dry');
  for (let km = 1; km * 1000 < LENGTH; km++) {
    await wait(began + passes(START_METRES + km * 1000, seconds, route) * 1000 - performance.now());
    await told({ t: 'progress', key, run, metres: START_METRES + km * 1000, points: Math.round(points * km * 1000 / LENGTH) });
  }
  await wait(began + seconds * 1000 + pause - performance.now());
  return told({ t: 'finish', key, run, name: name(who), time: seconds * 1000, points });
}

async function join(who, key) {
  const socket = new WebSocket(`${base}/room/${code}`), client = { socket, race: null, slot: null, scored: null, heard: '' };
  socket.onopen = () => socket.send(JSON.stringify({ t: 'hello', v: PROTOCOL, token: `token-of-${who}`, name: name(who), build: who === 'b' ? '200' : '1000000000', key }));
  socket.onmessage = ({ data }) => {
    client.heard += data;
    const message = parseServerMessage(data);
    if (message.t === 'welcome') client.slot = message.slot;
    if (message.t === 'welcome' || message.t === 'race') client.race = message.race;
    if (message.t === 'scored') client.scored = message;
  };
  client.say = message => socket.send(JSON.stringify(message));
  while (client.slot === null) await wait(50);
  return client;
}
async function raceInRoom() {
  const [one, two] = [await join('a', a), await join('b', b)];
  one.say({ t: 'race-start', kind: 'time' });
  while (two.race?.phase !== 'joining') await wait(50);
  const { id } = one.race;
  two.say({ t: 'race-answer', id, join: true });
  while (one.race.phase !== 'racing') await wait(20);
  const go = performance.now();
  await Promise.all([[one, 330], [two, 340]].map(async ([client, seconds]) => {
    let metres = START_METRES;
    for (let at = 2; at < seconds; at += 2) {
      while (passes(metres + 1, seconds) < at) metres++;
      await wait(go + at * 1000 - performance.now());
      client.say({ t: 'race-progress', id, metres, points: 0 });
    }
    await wait(go + seconds * 1000 - performance.now());
    client.say({ t: 'race-finish', id, time: seconds * 1000, points: 0 });
  }));
  await wait(3000);
  assert.deepEqual([one.scored.race, one.scored.news.counted, one.scored.news.room], [id, true, { place: 1, best: 330_000, improved: true }]);
  assert.deepEqual(two.scored.news.room, { place: 2, best: 340_000, improved: true });
  assert.ok(one.scored.news.global.place < two.scored.news.global.place);
  for (const { heard } of [one, two]) for (const key of [a, b]) assert.equal(heard.includes(key), false, 'nobody hears a key');
  one.socket.close(1000);
  two.socket.close(1000);
  await wait(2000);
  const { room } = await listed(a, code);
  assert.deepEqual(room.time.rows.map(({ name, car, you }) => [name, car, !!you]), [[name('a'), 's15', true], [name('b'), 's70', false]]);
  console.log('a race of two is on both lists, and the room keeps its list when everyone has left');
}

const results = await Promise.allSettled([
  drive(solo, 'solo', 'drift', 's15', 320, { points: 5000 }).then(news => {
    assert.equal(news.counted, true);
    assert.deepEqual([news.global.best, news.global.improved, news.room], [5000, true, null]);
    console.log('a run alone counts');
  }),
  drive(cheat, 'paused', 'time', 's70', 320, { pause: 15_000 }).then(news => {
    assert.deepEqual(news, { counted: false, why: 'paused' });
    console.log('a paused run does not');
  }),
  drive(down, 'down', 'time', 's70', 170, { route: 'downhill' }).then(async news => {
    assert.equal(news.counted, true);
    const on = async route => names((await listed(down, undefined, route)).global.time).includes(name('down'));
    assert.deepEqual([await on('downhill'), await on('descent'), await on('full')], [true, false, false]);
    const [all, own, other] = await Promise.all([undefined, 's70', 'myvi'].map(async car => (await listed(down, undefined, 'downhill', car)).global.time));
    assert.ok(isOn(all) && isOn(own) && !isOn(other));
    assert.ok(own.of >= 1 && all.of >= own.of && own.rows.every(({ car }) => car === 's70'));
    console.log('a run down the mountain counts on its own list only, and on the list of its car');
  }),
  drive(wet, 'wet', 'time', 's70', 180, { route: 'downhill', road: 'wet' }).then(async news => {
    assert.equal(news.counted, true);
    const [onWet, onDry] = await Promise.all(['wet', 'dry'].map(async road => isOn((await listed(wet, undefined, 'downhill', undefined, road)).global.time)));
    assert.deepEqual([onWet, onDry], [true, false]);
    console.log('a wet run counts on the wet list only');
  }),
  raceInRoom(),
]);
try {
  for (const { reason } of results) if (reason) throw reason;
  let { global, shown } = await listed(solo);
  assert.ok(shown && isOn(global.drift) && isOn((await listed(a)).global.time) && !isOn((await listed(cheat)).global.time));
  await told({ t: 'show', key: solo, show: false });
  ({ global, shown } = await listed(solo));
  assert.deepEqual([shown, isOn(global.drift)], [false, false]);
  await told({ t: 'show', key: solo, show: true });
  assert.ok(isOn((await listed(solo)).global.drift));
  console.log('hiding and showing again');
} finally {
  if (owner) {
    // Only the players of this run: a real one may be called Test too.
    await told({ t: 'show', key: solo, show: true });
    const own = async () => (await Promise.all([solo, a, b, cheat, down, wet].flatMap(key => ROUTE_IDS.flatMap(route => ['dry', 'wet'].map(async road => {
      const { global } = await listed(key, undefined, route, undefined, road);
      return Object.values(global).flatMap(list => [...list.rows, ...(list.own ? [list.own] : [])]).filter(({ you }) => you);
    }))))).flat();
    for (const { number } of await own()) await told({ t: 'owner', owner, act: 'remove', number });
    assert.deepEqual(await own(), []);
    console.log('the test players are off the list');
  }
}
console.log('all leaderboard checks passed');
process.exit(0);
