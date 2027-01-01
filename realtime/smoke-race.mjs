// Runs a race on a running room server: node smoke-race.mjs ws://localhost:8787
// It takes about three quarters of a minute, because the times are the real ones.
import assert from 'node:assert/strict';
import { newRoomCode, parseServerMessage, PROTOCOL } from '../components/game/multiplayer/protocol.ts';
import { since } from '../components/game/multiplayer/serverClock.ts';

const base = process.argv[2] ?? 'ws://localhost:8787';
let code = newRoomCode();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, what, seconds = 5) {
  for (let i = 0; i < seconds * 20; i++) { if (check()) return; await wait(50); }
  throw new Error(`Waited too long for ${what}`);
}

const clients = new Set();
async function join(name, race, wet = true, classes = false) {
  const socket = new WebSocket(`${base}/room/${code}`), client = { socket, race: null, slot: null, closed: null };
  socket.onopen = () => socket.send(JSON.stringify({ t: 'hello', v: PROTOCOL, token: `token-of-${name}`, name, build: '1', ...(race && { race }), ...(wet && { wet }), ...(classes && { classes }) }));
  socket.onmessage = ({ data }) => {
    const message = parseServerMessage(data);
    assert.ok(message, data);
    if (message.t === 'welcome') client.slot = message.slot;
    if (message.t === 'welcome' || message.t === 'race') client.race = message.race;
  };
  socket.onclose = ({ code: reason }) => { client.closed = reason; clients.delete(client); };
  client.say = message => socket.send(JSON.stringify(message));
  await until(() => client.slot !== null, `${name} to be welcomed`);
  clients.add(client);
  return client;
}
const everyone = (check, what, seconds) => until(() => [...clients].every(check), what, seconds);
const outcomeOf = (client, name) => client.race.racers.find(racer => racer.name === name)?.outcome;

const a = await join('A'), b = await join('B'), c = await join('C');
a.say({ t: 'race-start', kind: 'time', route: 'descent' });
await everyone(({ race }) => race?.phase === 'joining', 'the invitation');
const { id } = a.race;
c.say({ t: 'race-start', kind: 'drift' });
b.say({ t: 'race-answer', id, join: true });
c.say({ t: 'race-answer', id, join: false });
await everyone(({ race }) => race.phase === 'countdown', 'the countdown');
assert.equal(new Set([...clients].map(({ race }) => race.go)).size, 1);
assert.deepEqual([a.race.kind, a.race.route, a.race.racers.map(({ name }) => name)], ['time', 'descent', ['A', 'B']]);
console.log('three answers, one countdown, on the route that was chosen');

const d = await join('D');
assert.equal(d.race.phase, 'countdown');
await everyone(({ race }) => race.phase === 'racing', 'Go', 12);
const late = since(Date.now(), d.race.go);
assert.ok(Math.abs(late) < 1500, `Go came ${late} ms late`);
console.log('the room wakes up for Go, and someone who came late sees the race');

const { racers } = a.race;
b.say({ t: 'race-progress', id, metres: 500, points: 0 });
await wait(300);
assert.equal(a.race.racers, racers, 'progress right after other news waits');
await wait(1800);
b.say({ t: 'race-progress', id, metres: 560, points: 0 });
await everyone(({ race }) => race.racers[0].progress === 560, 'progress');
b.socket.close(1000);
await until(() => b.closed, 'B to leave');
await wait(300);
const e = await join('E');
assert.equal(e.slot, 4, 'the seat of a racer is kept');
const again = await join('B', id);
assert.equal(again.slot, b.slot);
assert.equal(outcomeOf(again, 'B'), 'racing');
console.log('a racer comes back to the same seat');

a.say({ t: 'race-leave', id });
await everyone(client => outcomeOf(client, 'A') === 'out', 'A to be out');
assert.equal(d.race.phase, 'racing', 'the race goes on without the one who started it');
again.say({ t: 'race-finish', id, time: 60_000, points: 0 });
await wait(300);
assert.equal(outcomeOf(d, 'B'), 'racing', 'nobody finishes before they can');
again.socket.close(1000);
await until(() => again.closed, 'B to leave again');
await join('B');
await everyone(({ race }) => race.phase === 'finished', 'the end');
assert.deepEqual(d.race.racers.map(({ name, outcome }) => `${name} ${outcome}`), ['B out', 'A out']);
console.log('a reloaded racer is out, and the race ends');

d.say({ t: 'race-start', kind: 'drift' });
await everyone(({ race }) => race.phase === 'joining' && race.id === id + 1, 'another race');
await everyone(({ race }) => race.phase === 'countdown', 'joining to close by itself', 17);
assert.deepEqual([a.race.route, a.race.racers.map(({ name }) => name)], ['full', ['D']], 'a page from before the routes races the full climb');
console.log('joining closes after 15 s');
for (const client of [...clients]) client.socket.close(1000);
await until(() => !clients.size, 'everyone to leave');
await wait(300);

// A page from before the rain, in a room with a new one.
code = newRoomCode();
const f = await join('F'), old = await join('Old', undefined, false);
old.say({ t: 'race-start', kind: 'time', road: 'wet' });
await wait(300);
assert.equal(f.race, null, 'an old page starts no wet race');
f.say({ t: 'race-start', kind: 'time', road: 'wet' });
await everyone(({ race }) => race?.phase === 'joining', 'the wet invitation');
assert.deepEqual([f.race.road, f.race.by, old.race.by], ['wet', 'F', 'Reload to join. F']);
old.say({ t: 'race-answer', id: f.race.id, join: true });
await wait(300);
assert.deepEqual([f.race.phase, f.race.racers.map(({ name }) => name)], ['joining', ['F']], 'an old page does not enter');
old.socket.close(1000);
await until(() => old.closed, 'the old page to close');
await wait(300);
// Whoever is left has answered, so the race counts down without waiting.
await until(() => f.race.phase === 'countdown', 'the countdown');
console.log('a wet race keeps old pages out and tells them to reload');
for (const client of [...clients]) client.socket.close(1000);
await until(() => !clients.size, 'everyone to leave');
await wait(300);

// A race of one class. Nobody finishes it, and these players have no key, so it leaves no result.
code = newRoomCode();
const g = await join('G', undefined, true, true), h = await join('H', undefined, true, true);
g.say({ t: 'race-start', kind: 'time', cls: 'A', car: 's70', setup: 'modded' });
await everyone(({ race }) => race?.phase === 'joining', 'the invitation of the class');
assert.equal(h.race.cls, 'A');
h.say({ t: 'race-answer', id: h.race.id, join: true, car: 'axia', setup: 'stock' });
await wait(300);
assert.deepEqual([g.race.phase, g.race.racers.map(({ name }) => name)], ['joining', ['G']], 'a car of another class does not enter');
h.say({ t: 'race-answer', id: h.race.id, join: true, car: 'civic', setup: 'stock' });
await everyone(({ race }) => race.phase === 'countdown', 'the countdown');
assert.deepEqual(g.race.racers.map(({ name, car, setup }) => `${name} ${car} ${setup}`), ['G s70 modded', 'H civic stock']);
console.log('a race of one class refuses a car of another, and takes one that fits');
for (const client of [...clients]) client.socket.close(1000);
await wait(500);
console.log('all race checks passed');
process.exit(0);
