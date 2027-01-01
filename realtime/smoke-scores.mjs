// Checks the leaderboards of a running room server: node smoke-scores.mjs ws://localhost:8787
// It takes about seven minutes, because the server times every run with its own clock.
// With OWNER_KEY set it takes its players off the list again, which can take some minutes more. Without the key it checks a server on this computer only.
import assert from 'node:assert/strict';
import { newId, newRoomCode, parseServerMessage, PROTOCOL } from '../components/game/multiplayer/protocol.ts';
import { finishOf, lengthOf, ROUTE_IDS, START_METRES } from '../components/game/multiplayer/raceRoutes.ts';
import { parseListReply } from '../components/game/multiplayer/scoreMessages.ts';
import { soonest } from './scoreRules.ts';

const base = process.argv[2] ?? 'ws://localhost:8787', url = `${base.replace(/^ws/, 'http')}/scores`, owner = process.env.OWNER_KEY, local = ['localhost', '127.0.0.1'].includes(new URL(base).hostname);
if (!owner && !local) {
  console.error(`Set OWNER_KEY for ${base}: without it the test players would stay on its lists. Nothing was sent.`);
  process.exit(1);
}
if (owner && !local && !base.startsWith('wss://')) {
  console.error(`${base} is not encrypted, and the OWNER_KEY would be sent there. Use wss://. Nothing was sent.`);
  process.exit(1);
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
/** Looks until it is so, but not for ever: the players have to come off the list in any case. */
async function until(so, what, seconds = 20) {
  for (const end = performance.now() + seconds * 1000; !so(); await wait(20)) if (performance.now() > end) throw new Error(`Waited ${seconds} s for ${what}`);
}
/** From here on no result may be sent any more, because the players are being taken off. */
let stopped = false;
const newKey = () => newId() + newId();
const ask = async (message, headers) => {
  if (stopped && (message.t === 'finish' || message.show === false)) throw new Error('stopped');
  return fetch(url, { method: 'POST', headers, body: JSON.stringify(message), signal: AbortSignal.timeout(20_000) });
};
/** Taking the players off the list again asks more than the server allows in a minute, so it waits. */
const heard = async message => { for (let tries = 0; ; tries++) { const response = await ask(message); if (response.status !== 429 || tries === 24) return response; await wait(5000); } };
const told = async message => { const response = await heard(message); assert.equal(response.status, 200, await response.clone().text()); return response.json(); };
const listed = async (key, room, route, car, road, cls) => { const list = parseListReply(await told({ t: 'list', key, ...(route && { route }), ...(room && { room }), ...(car && { car }), ...(road && { road }), ...(cls && { cls }) })); assert.ok(list); assert.equal(list.road, road ?? 'dry'); if (cls) assert.deepEqual([list.classes, list.cls], [true, cls]); return list; };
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

if (owner) assert.equal((await ask({ t: 'owner', owner, act: 'list' })).status, 200, 'OWNER_KEY does not open this server, so nothing was driven');

/** Seconds from Go at which a car that needs `seconds` for the road is here: slow where the road is slow. */
const passes = (metres, seconds, route = 'full') => soonest(metres, route) / soonest(finishOf(route), route) * seconds;

/** Drives alone. `pause` ms go by at the end without the game's clock. */
async function drive(key, who, kind, car, seconds, { points = 0, pause = 0, route, road, setup, mode } = {}) {
  const LENGTH = lengthOf(route ?? 'full'), { run, road: agreed } = await told({ t: 'start', key, kind, car, ...(setup && { setup }), ...(route && { route }), ...(road && { road }) }), began = performance.now();
  assert.equal(agreed, road ?? 'dry');
  for (let km = 1; km * 1000 < LENGTH; km++) {
    await wait(began + passes(START_METRES + km * 1000, seconds, route) * 1000 - performance.now());
    await told({ t: 'progress', key, run, metres: START_METRES + km * 1000, points: Math.round(points * km * 1000 / LENGTH) });
  }
  await wait(began + seconds * 1000 + pause - performance.now());
  return told({ t: 'finish', key, run, name: name(who), time: seconds * 1000, points, ...(mode && { mode }) });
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
  client.say = message => { if (!stopped) socket.send(JSON.stringify(message)); };
  await until(() => client.slot !== null, 'a place in the room');
  return client;
}
async function raceInRoom() {
  const [one, two] = [await join('a', a), await join('b', b)];
  one.say({ t: 'race-start', kind: 'time', car: 's15', setup: 'modded' });
  await until(() => two.race?.phase === 'joining', 'the invitation');
  const { id } = one.race;
  two.say({ t: 'race-answer', id, join: true, car: 's70', setup: 'modded' });
  await until(() => one.race.phase === 'racing', 'Go', 60);
  const go = performance.now();
  // Shows a Myvi from here on. What counts is the car of the entry.
  two.say({ t: 'profile', name: name('b'), build: '600' });
  await Promise.all([[one, 330], [two, 340]].map(async ([client, seconds]) => {
    let metres = START_METRES;
    for (let at = 2; at < seconds; at += 2) {
      while (passes(metres + 1, seconds) < at) metres++;
      await wait(go + at * 1000 - performance.now());
      client.say({ t: 'race-progress', id, metres, points: 0 });
    }
    await wait(go + seconds * 1000 - performance.now());
    client.say({ t: 'race-finish', id, time: seconds * 1000, points: 0, mode: 'pro' });
  }));
  await wait(3000);
  assert.deepEqual([one.scored.race, one.scored.news.counted, one.scored.news.room], [id, true, { place: 1, best: 330_000, improved: true }]);
  assert.deepEqual(two.scored.news.room, { place: 2, best: 340_000, improved: true });
  assert.ok(one.scored.news.global.place < two.scored.news.global.place);
  for (const [{ scored }, cls, best] of [[one, 'S', 330_000], [two, 'A', 340_000]]) {
    assert.deepEqual([scored.news.inClass.cls, scored.news.inClass.room], [cls, { place: 1, best, improved: true }]);
    assert.equal(scored.news.inClass.global.best, best);
  }
  for (const { heard } of [one, two]) for (const key of [a, b]) assert.equal(heard.includes(key), false, 'nobody hears a key');
  one.socket.close(1000);
  two.socket.close(1000);
  await wait(2000);
  const { room } = await listed(a, code);
  assert.deepEqual(room.time.rows.map(({ name, car, you }) => [name, car, !!you]), [[name('a'), 's15', true], [name('b'), 's70', false]]);
  const inA = await listed(b, code, undefined, undefined, undefined, 'A');
  assert.deepEqual(inA.room.time.rows.map(({ place, name, car, setup, mode }) => [place, name, car, setup, mode]), [[1, name('b'), 's70', 'modded', 'pro']]);
  assert.ok(isOn(inA.global.time));
  console.log('each is on the list of the class they entered with, also after changing the car');
  console.log('a race of two is on both lists, and the room keeps its list when everyone has left');
}

async function checkAll() {
  const quick = await told({ t: 'start', key: cheat, kind: 'time', car: 's15' });
  assert.deepEqual(await told({ t: 'finish', key: cheat, run: quick.run, name: name('cheat'), time: 310_000, points: 0 }), { counted: false, why: 'unchecked' });
  console.log('an invented run is refused');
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
    drive(down, 'down', 'time', 's70', 170, { route: 'downhill', setup: 'modded', mode: 'sport' }).then(async news => {
      assert.equal(news.counted, true);
      const on = async route => names((await listed(down, undefined, route)).global.time).includes(name('down'));
      assert.deepEqual([await on('downhill'), await on('descent'), await on('full')], [true, false, false]);
      const [all, own, other] = await Promise.all([undefined, 's70', 'myvi'].map(async car => (await listed(down, undefined, 'downhill', car)).global.time));
      assert.ok(isOn(all) && isOn(own) && !isOn(other));
      assert.ok(own.of >= 1 && all.of >= own.of && own.rows.every(({ car }) => car === 's70'));
      console.log('a run down the mountain counts on its own list only, and on the list of its car');
      assert.deepEqual([news.inClass.cls, news.inClass.global.best, news.inClass.room], ['A', 170_000, null]);
      const [inA, inB] = await Promise.all(['A', 'B'].map(async cls => (await listed(down, undefined, 'downhill', undefined, undefined, cls)).global.time));
      const { car, setup, mode } = [...inA.rows, inA.own].find(row => row?.you);
      assert.deepEqual([car, setup, mode, isOn(inB)], ['s70', 'modded', 'sport', false]);
      console.log('and on the list of its class, with its setup and mode');
    }),
    drive(wet, 'wet', 'time', 's70', 180, { route: 'downhill', road: 'wet' }).then(async news => {
      assert.equal(news.counted, true);
      const [onWet, onDry] = await Promise.all(['wet', 'dry'].map(async road => isOn((await listed(wet, undefined, 'downhill', undefined, road)).global.time)));
      assert.deepEqual([onWet, onDry], [true, false]);
      assert.equal('inClass' in news, false, 'without a setup it has no class');
      console.log('a wet run counts on the wet list only');
    }),
    raceInRoom(),
  ]);
  for (const { reason } of results) if (reason) throw reason;
  let { global, shown } = await listed(solo);
  assert.ok(shown && isOn(global.drift) && isOn((await listed(a)).global.time) && !isOn((await listed(cheat)).global.time));
  await told({ t: 'show', key: solo, show: false });
  ({ global, shown } = await listed(solo));
  assert.deepEqual([shown, isOn(global.drift)], [false, false]);
  await told({ t: 'show', key: solo, show: true });
  assert.ok(isOn((await listed(solo)).global.drift));
  console.log('hiding and showing again');
}

// Only the players of this run: a real one may be called Test too.
const players = { solo, a, b, cheat, down, wet }, left = new Map(Object.keys(players).map(who => [who, { name: name(who), number: null }]));
/** Takes one player off every list, and looks a second time, when nobody may be found. */
async function takeOff(who) {
  const key = players[who];
  // A hidden one is on no list and would not be found. It may not be hidden at all, so look in any case.
  const shown = who !== 'solo' || await told({ t: 'show', key, show: true }).then(() => true, error => void console.error(error));
  for (const last of [false, true]) for (const route of ROUTE_IDS) for (const road of ['dry', 'wet']) {
    const { global } = await listed(key, undefined, route, undefined, road);
    const found = Object.values(global).flatMap(list => [...list.rows, ...(list.own ? [list.own] : [])]).find(({ you }) => you);
    if (!found) continue;
    left.set(who, { name: found.name, number: found.number });
    // At once, from every list: whatever fails later, this one is gone.
    await told({ t: 'owner', owner, act: 'remove', number: found.number });
    assert.ok(!last, `${found.name} was still on a list after being removed`);
  }
  assert.ok(shown || left.get(who).number !== null, `${left.get(who).name} may still be hidden, and then is on a list again once shown`);
  left.delete(who);
}
/** The commands name this server, because owner.mjs asks the live one without it. */
function tellLeft() {
  if (!left.size) return;
  const command = `SCORES_URL=${url} node realtime/owner.mjs`, known = [...left.values()].filter(({ number }) => number !== null), unknown = [...left.values()].filter(({ number }) => number === null);
  console.error(`Perhaps still on the lists of ${base}. With the OWNER_KEY of that server:`);
  for (const { name, number } of known) console.error(`  ${name}: ${command} remove ${number}`);
  if (unknown.length) console.error(`  ${unknown.map(({ name }) => name).join(', ')}: number not found out. Look for it with\n${['', 'ROUTE=downhill ', 'ROUTE=downhill ROAD=wet '].map(where => `    ${where}${command} list`).join('\n')}`);
}

// Ctrl-C goes on to taking the players off. Pressed again, it only says who may be left.
const interrupted = new Promise((_, reject) => process.on('SIGINT', () => {
  if (stopped) { if (owner) tellLeft(); process.exit(1); }
  reject(new Error(owner ? 'Stopped. The test players are being taken off the list; Ctrl-C again leaves them there.' : 'Stopped.'));
}));
try {
  await Promise.race([checkAll(), interrupted]);
} catch (error) {
  // Said before the players are taken off, which may fail too.
  console.error(error);
  process.exitCode = 1;
}
stopped = true;
if (owner) {
  // One that fails does not keep the others on the list.
  for (const { reason } of await Promise.allSettled(Object.keys(players).map(takeOff))) if (reason) { console.error(reason); process.exitCode = 1; }
  tellLeft();
  if (!left.size) {
    for (const [key, route, cls] of [[a, 'full', 'S'], [b, 'full', 'A'], [down, 'downhill', 'A']]) assert.equal(isOn((await listed(key, undefined, route, undefined, undefined, cls)).global.time), false);
    console.log('the test players are off the list');
  }
}
if (!process.exitCode) console.log('all leaderboard checks passed');
process.exit();
