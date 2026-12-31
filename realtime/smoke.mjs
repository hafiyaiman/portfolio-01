// Checks a running room server: node smoke.mjs ws://localhost:8787
// It uses up the visitor's connections, so wait a minute before running it again.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { connect as connectSecurely } from 'node:tls';
import { CLOSE, decodeState, encodeState, newRoomCode, PROTOCOL } from '../components/game/multiplayer/protocol.ts';

const base = process.argv[2] ?? 'ws://localhost:8787';
const code = newRoomCode();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, what) {
  for (let i = 0; i < 100; i++) { if (check()) return; await wait(50); }
  throw new Error(`Waited too long for ${what}`);
}

function open(token, { path = `/room/${code}`, origin, hello = { t: 'hello', v: PROTOCOL, token, name: token, build: '1000000000' } } = {}) {
  const socket = new WebSocket(base + path, origin ? { headers: { Origin: origin } } : undefined);
  const client = { socket, messages: [], states: [], closed: null, refused: false };
  socket.binaryType = 'arraybuffer';
  socket.onopen = () => { if (hello) socket.send(JSON.stringify(hello)); };
  socket.onmessage = ({ data }) => typeof data === 'string' ? client.messages.push(JSON.parse(data)) : client.states.push(decodeState(data));
  socket.onclose = event => { client.closed = event.code; };
  socket.onerror = () => { client.refused = socket.readyState !== WebSocket.OPEN; };
  client.got = type => client.messages.filter(({ t }) => t === type);
  return client;
}

const players = [];
for (let i = 0; i < 8; i++) {
  const client = open(`player-${i}-token`);
  await until(() => client.got('welcome').length, `welcome ${i}`);
  assert.equal(client.got('welcome')[0].slot, i);
  assert.equal(client.got('welcome')[0].players.length, i);
  assert.equal(client.got('welcome')[0].race, null);
  players.push(client);
}
await until(() => players[0].got('join').length === 7, 'seven joins');
console.log('eight joined');

const ninth = open('player-9-token');
await until(() => ninth.closed, 'the ninth to be refused');
assert.equal(ninth.closed, CLOSE.full);

const state = {
  slot: 0, status: 'driving', braking: true, reversing: false, handbrake: false, horn: true, teleport: 1, time: 12345,
  position: [1, 2, 3], rotation: [0, 0, 0, 1], velocity: [0, 0, 20], spin: [0, 0, 0], steer: 0, contacts: 15, rpm: 4000, throttle: 1, rearOmega: 60, routeDistance: 10,
};
const forged = encodeState(state);
new Uint8Array(forged)[1] = 7;
players[3].socket.send(forged);
await until(() => players.filter(({ states }) => states.length).length === 7, 'the packet at seven players');
await wait(200);
players.forEach(({ states }, i) => {
  assert.equal(states.length, i === 3 ? 0 : 1);
  if (i !== 3) assert.deepEqual([states[0].slot, states[0].horn, states[0].position], [3, true, [1, 2, 3]]);
});
assert.equal(ninth.states.length, 0);
console.log('packets reach the other seven, with the true slot');

assert.equal(players[3].got('welcome')[0].emotes, true);
players[3].socket.send(JSON.stringify({ t: 'emote', id: 'tarik', slot: 7 }));
players[3].socket.send(JSON.stringify({ t: 'emote', id: 'finish' }));
await until(() => players.filter(client => client.got('emote').length).length === 7, 'the emote at seven players');
await wait(200);
players.forEach((client, i) => {
  assert.deepEqual(client.got('emote'), i === 3 ? [] : [{ t: 'emote', id: 'tarik', slot: 3 }]);
});
console.log('emotes reach the room with the true slot and the cooldown limits repeats');

players[0].socket.send(JSON.stringify({ t: 'ping', at: 5 }));
await until(() => players[0].got('pong').length, 'a pong');
assert.equal(players[0].got('pong')[0].at, 5);
assert.ok(Math.abs(players[0].got('pong')[0].server - Date.now() % 2 ** 32) < 60_000);

const leaves = players[1].got('leave').length;
const again = open('player-5-token');
await until(() => again.got('welcome').length && players[5].closed, 'a reload in the full room');
assert.equal(players[5].closed, CLOSE.replaced);
assert.equal(again.got('welcome')[0].slot, 5);
assert.ok(!again.got('welcome')[0].players.some(({ slot }) => slot === 5), 'not listed as an own friend');
await wait(300);
assert.equal(players[1].got('leave').length, leaves, 'nobody is told the player left');
console.log('a reload takes its own seat back');

again.socket.send(JSON.stringify({ t: 'profile', name: 'New name', build: '1100000000' }));
await until(() => players[1].got('profile').length, 'the new name');
assert.deepEqual(players[1].got('profile')[0].player, { slot: 5, name: 'New name', build: '1100000000' });

players[2].socket.close(1000, 'bye');
await until(() => players[1].got('leave').length === leaves + 1 && players[2].closed, 'the leave');
assert.equal(players[1].got('leave').at(-1).slot, 2);
const late = open('player-late-token');
await until(() => late.got('welcome').length, 'a late player');
assert.equal(late.got('welcome')[0].slot, 2);

const outdated = open('x', { hello: { t: 'hello', v: 99 } });
const garbage = open('x', { hello: { t: 'nonsense' } });
const early = open('x', { hello: null });
await until(() => early.socket.readyState === WebSocket.OPEN, 'an open socket');
early.socket.send(forged);
await until(() => outdated.closed && garbage.closed && early.closed, 'refusals');
assert.deepEqual([outdated.closed, garbage.closed, early.closed], [CLOSE.version, CLOSE.invalid, CLOSE.invalid]);

for (let i = 0; i < 400; i++) players[7].socket.send(forged);
await until(() => players[7].closed, 'the flood to be stopped');
assert.equal(players[7].closed, CLOSE.tooFast);
console.log('bad clients are refused');

// A program can ignore the close and go on talking on the same connection.
const { hostname, port, protocol } = new URL(base), secure = protocol === 'wss:';
const raw = secure ? connectSecurely({ host: hostname, port: port || 443, servername: hostname }) : connect(port || 80, hostname);
await new Promise(resolve => raw.once(secure ? 'secureConnect' : 'connect', resolve));
raw.on('error', () => {});
raw.write(`GET /room/${code} HTTP/1.1\r\nHost: ${hostname}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\n\r\n`);
await new Promise(resolve => raw.once('data', resolve));
const frame = text => { const mask = randomBytes(4), body = Buffer.from(text); return Buffer.concat([body.length < 126 ? Buffer.from([0x81, 0x80 | body.length]) : Buffer.from([0x81, 0xfe, body.length >> 8, body.length & 255]), mask, body.map((byte, i) => byte ^ mask[i % 4])]); };
raw.write(frame('garbage'));
await wait(200);
raw.write(frame(JSON.stringify({ t: 'hello', v: PROTOCOL, token: 'refused-token', name: 'Refused', build: '1' })));
await wait(400);
assert.ok(!players[1].got('join').some(({ player }) => player.name === 'Refused'), 'a refused connection cannot join');
raw.destroy();

players[6].socket.send(JSON.stringify({ t: 'profile', name: 'player-6-token', build: '1000000000' }));
await wait(200);
for (let i = 0; i < 40; i++) players[6].socket.send(JSON.stringify({ t: 'profile', name: 'Flicker', build: String(i % 2) }));
await until(() => players[6].closed, 'the flicker to be stopped');
assert.equal(players[6].closed, CLOSE.tooFast);
console.log('refused connections stay out, profiles are limited');

const stranger = open('stranger-token', { origin: 'https://evil.example' });
const lost = open('lost-token', { path: '/room/nope' });
await until(() => stranger.refused && lost.refused, 'refused handshakes');

const path = `/room/${newRoomCode()}`;
const silent = Array.from({ length: 24 }, () => open('silent', { path, hello: null }));
await until(() => silent.every(({ socket }) => socket.readyState === WebSocket.OPEN), 'silent sockets');
const crowded = open('crowded-token', { path });
await until(() => crowded.refused, 'a crowded room to refuse');
await wait(10_500);
const polite = open('polite-token', { path });
// Cloudflare sends the close but may not hang up, so the client can stay in CLOSING.
await until(() => polite.got('welcome').length && silent.every(({ socket }) => socket.readyState !== WebSocket.OPEN), 'silent sockets to make room');
console.log('silent sockets are limited and closed');

let turnedAway = 0;
for (let i = 0; i < 10 && !turnedAway; i++) {
  const many = Array.from({ length: 20 }, () => open('many', { path: `/room/${newRoomCode()}`, hello: null }));
  await until(() => many.every(({ socket, refused }) => refused || socket.readyState === WebSocket.OPEN), 'answers');
  turnedAway = many.filter(({ refused }) => refused).length;
  for (const { socket } of many) socket.close();
  await wait(200);
}
// Online each of Cloudflare's machines counts for itself, so there this proves nothing.
if (!secure) assert.ok(turnedAway, 'one visitor cannot open connections without end');
console.log(turnedAway ? 'one visitor is limited' : 'one visitor was not limited');

for (const { socket } of [...players, again, late]) if (socket.readyState === WebSocket.OPEN) socket.close(1000);
console.log('all checks passed');
await wait(300);
process.exit(0);
