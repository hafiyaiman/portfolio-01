// Checks the limit of people online. Needs a server that allows three:
// npx wrangler dev --port 8788 --var MOST_ONLINE:3, then node smoke-cap.mjs ws://localhost:8788
import assert from 'node:assert/strict';
import { CLOSE, newRoomCode, PROTOCOL } from '../components/game/multiplayer/protocol.ts';

const base = process.argv[2] ?? 'ws://localhost:8788', wait = ms => new Promise(resolve => setTimeout(resolve, ms));
/** Resolves with the slot, or with the code of the refusal. */
const join = (code, token) => new Promise((resolve, reject) => {
  const socket = new WebSocket(`${base}/room/${code}`);
  socket.onopen = () => socket.send(JSON.stringify({ t: 'hello', v: PROTOCOL, token: `${token}-token`, name: token, build: '1000000000' }));
  socket.onmessage = ({ data }) => { const message = JSON.parse(data); if (message.t === 'welcome') resolve({ socket, slot: message.slot }); };
  socket.onclose = ({ code: closed }) => resolve({ socket, closed });
  setTimeout(() => reject(new Error(`no answer for ${token}`)), 8000);
});
const a = newRoomCode(), b = newRoomCode(), c = newRoomCode();

const ali = await join(a, 'ali'), siti = await join(a, 'siti'), mei = await join(b, 'mei');
assert.deepEqual([ali.slot, siti.slot, mei.slot], [0, 1, 0]);
assert.equal((await join(c, 'raj')).closed, CLOSE.busy, 'a new room');
assert.equal((await join(a, 'raj')).closed, CLOSE.busy, 'a room with free seats');
assert.equal(ali.socket.readyState, WebSocket.OPEN, 'people inside stay');
console.log('the fourth is refused in every room');

assert.equal((await join(a, 'siti')).slot, 1, 'a reload keeps its place');
console.log('a reload is still let in');

mei.socket.close(1000);
await wait(500);
const raj = await join(c, 'raj');
assert.equal(raj.slot, 0, 'a place that was given up is free');
assert.equal((await join(b, 'mei')).closed, CLOSE.busy);
console.log('leaving frees a place');

raj.socket.close(1000);
await wait(500);
const rush = await Promise.all(Array.from({ length: 6 }, (_, i) => join(i % 2 ? b : c, `rush-${i}`)));
assert.equal(rush.filter(({ slot }) => slot !== undefined).length, 1, 'only one of six at the same moment');
assert.ok(rush.every(({ slot, closed }) => slot !== undefined || closed === CLOSE.busy));
console.log('a rush does not get past the limit\nall checks passed');
process.exit(0);
