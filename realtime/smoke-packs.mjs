// Eight drivers in a pack race on a running room server: node --experimental-strip-types smoke-packs.mjs ws://localhost:8787
// It takes about three minutes, because the times are the real ones and nobody laps the loop faster.
// A slow line: a number after the address is so many ms more each way.
import assert from 'node:assert/strict';
import { encodeState, newRoomCode, parseServerMessage, PROTOCOL } from '../components/game/multiplayer/protocol.ts';
import { finishOf, LAP_START, placeOf, START_METRES } from '../components/game/multiplayer/raceRoutes.ts';
import { since } from '../components/game/multiplayer/serverClock.ts';
import { routeFrame } from '../components/game/environment/route.ts';
import { PACK_ROWS } from '../components/game/packs/packRows.ts';

const base = process.argv[2] ?? 'ws://localhost:8787', LAG = Number(process.argv[3] ?? 0), FINISH = finishOf('loop');
/** Longest that a claim may take in ms, besides the time on the line, and how long each took. */
const CLAIM = 250, took = [];
const late = act => (LAG ? setTimeout(act, LAG) : act());
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, what, seconds = 5) {
  for (let i = 0; i < seconds * 20; i++) { if (check()) return; await wait(50); }
  throw new Error(`Waited too long for ${what}`);
}
const placeAt = metres => routeFrame(metres).point.toArray();
async function join(code, name, { race, packs = true, client = {} } = {}) {
  const socket = new WebSocket(`${base}/room/${code}`);
  Object.assign(client, { name, socket, slot: null, closed: null, race: null, packs: null, kinds: new Set() });
  const post = data => late(() => socket.readyState === 1 && socket.send(data));
  socket.onopen = () => post(JSON.stringify({ t: 'hello', v: PROTOCOL, token: `token-of-${name}`, name, build: '1', wet: true, ...(race && { race }), ...(packs && { packs }) }));
  socket.binaryType = 'arraybuffer';
  socket.onmessage = ({ data }) => late(() => {
    if (typeof data !== 'string' || client.socket !== socket) return;
    const message = parseServerMessage(data);
    assert.ok(message, data);
    client.kinds.add(message.t);
    if (message.t === 'welcome') client.slot = message.slot;
    if (message.t === 'welcome' || message.t === 'race') client.race = message.race;
    if (message.t === 'pong') client.line = since(Date.now(), message.at);
    if (message.t === 'packs') {
      client.packs = message.packs;
      const { asked, grid } = client;
      if (asked && (client.packs?.held[grid] || client.packs?.news.some(({ at, what, by }) => what === 'late' && by === grid && since(at, asked) >= 0))) { took.push({ all: Date.now() - asked, line: client.line }); client.asked = null; }
    }
  });
  socket.onclose = ({ code: reason }) => { client.closed = reason; };
  client.say = message => post(JSON.stringify(message));
  client.drive = (routeDistance, status = 'driving') => post(encodeState({ slot: 0, status, teleport: 0, time: Date.now() % 2 ** 32, position: client.position = placeAt(routeDistance), rotation: [0, 0, 0, 1], velocity: [0, 0, 0], spin: [0, 0, 0], steer: 0, contacts: 15, rpm: 0, throttle: 0, rearOmega: 0, routeDistance }));
  await until(() => client.slot !== null, `${name} to be welcomed`).catch(error => { throw new Error(`${error.message} (state ${socket.readyState}, closed ${client.closed})`); });
  return client;
}

// An older page beside a new one.
{
  const code = newRoomCode(), a = await join(code, 'New'), old = await join(code, 'Old', { packs: false });
  a.say({ t: 'race-start', kind: 'pack', route: 'loop' });
  await until(() => a.race && old.race, 'the invitation');
  assert.deepEqual([a.race.kind, old.race.kind, old.race.by], ['pack', 'time', 'Reload to join. New']);
  old.say({ t: 'race-answer', id: a.race.id, join: false });
  await until(() => a.packs, 'the referee', 12);
  a.drive(placeOf('loop', LAP_START));
  await wait(500);
  assert.deepEqual([old.closed, old.race, old.kinds.has('packs')], [null, null, false]);
  a.socket.close(1000); old.socket.close(1000);
  console.log('an older page is told to reload, stays in the room and hears nothing of packs');
}

const code = newRoomCode(), all = [];
for (let i = 0; i < 8; i++) all.push(await join(code, `D${i}`));
all[0].say({ t: 'race-start', kind: 'pack', route: 'loop', road: 'wet' });
await until(() => all.every(({ race }) => race?.phase === 'joining'), 'the invitation');
const { id } = all[0].race;
all.slice(1).forEach(one => one.say({ t: 'race-answer', id, join: true }));
await until(() => all.every(({ race, packs }) => race.phase === 'racing' && packs), 'Go', 12);
all.forEach(one => { one.grid = one.race.racers.find(({ slot }) => slot === one.slot).grid; });
console.log('eight drivers, one Go');

const seconds = () => since(Date.now(), all[0].race.go) / 1000;
/** Neighbours pass each other on the way. */
const progressOf = ({ grid }) => Math.min(FINISH, START_METRES + 30 - grid * 3 + seconds() * (67 + grid * 0.35));
const counts = { claimed: 0, late: 0, turbo: 0, payung: 0, teh: 0, kabus: 0, monyet: 0, durian: 0, same: 0, touched: 0 }, passed = new Map(), owners = new Map(), heard = new Set();
let settled = null, kept = null;
const LOSER = 3;
let pause = null;
function step(one) {
  if (one.done || one.away) return;
  const metres = progressOf(one);
  // The first one that something flies to on purpose goes into the menu for 2 s.
  const { flights, spills } = one.packs, coming = flights.find(({ to }) => to === one.grid);
  if (one.grid !== LOSER && !pause && coming?.lands && since(coming.lands, Date.now()) > 300 + 2 * LAG) pause = { grid: one.grid, id: coming.id, pack: coming.pack, due: coming.lands, until: Date.now() + 2000, off: false };
  const paused = pause?.grid === one.grid && Date.now() < pause.until;
  one.drive(placeOf('loop', metres), paused ? 'paused' : 'driving');
  if (paused && coming?.id === pause.id && coming.lands === null) pause.off = true;
  if (pause?.grid === one.grid && coming?.id === pause.id && coming.lands) pause.lands = coming.lands;
  if (paused) return;
  if (coming?.mark && coming.lands && since(Date.now(), coming.lands) >= 0 && one.met !== coming.id) { one.met = coming.id; one.say({ t: 'race-pack-durian', id, flight: coming.id, hit: coming.id % 3 > 0 }); }
  one.wet ??= new Set();
  for (const { id: spill, by, at, from } of spills) if (!one.wet.has(spill) && (by !== one.grid || since(Date.now(), from) > 2100) && Math.hypot(...at.map((value, i) => value - one.position[i])) < 6) { one.wet.add(spill); counts.touched++; one.say({ t: 'race-pack-touch', id, spill }); }
  if (seconds() - (one.told ?? 0) > 2) { one.told = seconds(); one.say({ t: 'race-progress', id, metres: Math.floor(metres), points: 0 }); }
  const row = PACK_ROWS.findIndex((place, i) => !passed.get(`${one.grid} ${i}`) && metres >= LAP_START + place.metres);
  if (row >= 0) {
    passed.set(`${one.grid} ${row}`, true);
    // Two and two want the same one. Hands are full while their monkey is out.
    if (!one.packs.held[one.grid] && !flights.some(({ pack, by }) => pack === 'monyet' && by === one.grid)) { one.say({ t: 'ping', at: Date.now() % 2 ** 32 }); one.say({ t: 'race-pack-claim', id, row, box: Math.floor(one.grid / 2) % PACK_ROWS[row].across.length }); one.claimed = { row, at: Date.now() }; one.asked = Date.now(); }
  }
  const held = one.packs.held[one.grid];
  if (one.claimed && held) { owners.set(`${one.claimed.row} ${one.grid}`, held); counts.claimed++; counts[held]++; one.claimed = null; }
  // Also what a monkey brought, and again when there was nobody to hit.
  if (held && !one.useAt) one.useAt = seconds() + 1 + one.grid % 3;
  if (one.useAt && seconds() > one.useAt && !(one.grid === LOSER && !kept)) { one.useAt = null; one.say({ t: 'race-pack-use', id }); one.say({ t: 'race-pack-use', id }); }
  if (metres >= FINISH) { one.done = true; one.say({ t: 'race-finish', id, time: Math.round(seconds() * 1000), points: 0 }); }
}
const driving = setInterval(() => all.forEach(step), 1000 / 15);

async function sameForAll() {
  // News may still be on its way to some.
  for (let i = 0; i < 40; i++) {
    const seen = new Set(all.filter(({ away }) => !away).map(({ packs }) => JSON.stringify(packs)));
    if (seen.size === 1) { counts.same++; return; }
    await wait(5);
  }
  throw new Error(`After ${seconds().toFixed(1)} s they do not agree`);
}
const loser = all.find(({ grid }) => grid === LOSER);
let lostAt = null;
const happened = {};
while (all.some(({ race }) => race.phase !== 'finished')) {
  assert.ok(all.every(({ closed, away }) => away || closed === null), 'the server has closed a connection: was it restarted?');
  if (seconds() > 220) throw new Error(`The race does not end: ${JSON.stringify(all[0].race.racers)}`);
  await wait(1000);
  await sameForAll();
  const { packs } = all[0];
  for (const { packs: heardBy } of all) for (const { id: one, what, pack } of heardBy?.news ?? []) if (!heard.has(one)) { heard.add(one); const key = `${what} ${pack}`; happened[key] = (happened[key] ?? 0) + 1; if (what === 'late') counts.late++; }
  assert.equal(new Set(packs.flights.map(({ to }) => to).filter(to => to !== null)).size, packs.flights.filter(({ to }) => to !== null).length, 'one on its way to each');
  assert.ok([...packs.held, ...packs.flights.map(({ pack }) => pack)].filter(pack => pack === 'durian').length < 2, 'one durian');
  assert.equal(new Set(packs.taken.map(({ row, box }) => `${row} ${box}`)).size, packs.taken.length, 'a pack is taken once');
  const have = packs.held[LOSER];
  if (lostAt === null && have && seconds() > 20) {
    lostAt = seconds();
    loser.away = true;
    kept = have;
    loser.socket.close(1000);
    settled = wait(6000).then(async () => {
      assert.ok(!all[0].packs.order.includes(LOSER), 'who is away is not in the order');
      await join(code, loser.name, { race: id, client: loser });
      await until(() => loser.packs, 'the packs after coming back');
      assert.equal(loser.packs.held[LOSER], kept, 'the pack they held');
      loser.away = false;
      await wait(500 + 2 * LAG);
      assert.ok(all[0].packs.order.includes(LOSER), 'back in the order');
      console.log(`one was away for 6 s and still had their ${kept}`);
    });
  }
}
clearInterval(driving);
await settled;
assert.deepEqual(all[0].race.racers.map(({ outcome }) => outcome), Array(8).fill('finished'));
assert.ok(counts.claimed > 60 && counts.late > 5 && counts.turbo > 0 && counts.payung > 0 && counts.touched > 0, JSON.stringify(counts));
const did = (what, ...packs) => packs.reduce((sum, pack) => sum + (happened[`${what} ${pack}`] ?? 0), 0);
assert.ok(did('hit', 'teh') && did('hit', 'kabus') && did('stole', 'turbo', 'payung', 'teh', 'kabus', 'durian') + did('gone', 'turbo') && did('blocked', 'teh', 'kabus', 'monyet', 'durian'), JSON.stringify(happened));
assert.ok(pause?.off, 'a pause puts the hit off');
if (pause.lands) assert.ok(since(pause.lands, pause.until) >= 800, 'it lands a second after driving on');
console.log(`a pause put off a ${pause.pack}. What happened: ${JSON.stringify(happened)}`);
console.log(`all eight finished, first in ${(all[0].race.racers[0].time / 1000).toFixed(1)} s. ${JSON.stringify(counts)}`);
{
  const { evening, hits, racers } = all[0].race, seen = Object.entries(happened).reduce((sum, [what, count]) => sum + (what.startsWith('hit') ? count : 0), 0);
  assert.deepEqual(evening.map(({ grid, points, added }) => [grid, points, added]), [10, 8, 6, 5, 4, 3, 2, 1].map((got, i) => [racers[i].grid, got, got]));
  assert.ok(hits.reduce((sum, { got }) => sum + got, 0) >= seen, `${JSON.stringify(hits)}, and ${seen} were heard of`);
  console.log(`the evening's score is there, and ${hits.reduce((sum, { got }) => sum + got, 0)} hits`);
}
// Sent just before each claim, a ping tells the line's own time.
const sorted = of => took.map(of).sort((a, b) => a - b), whole = sorted(one => one.all), besides = sorted(one => one.all - one.line);
console.log(`${took.length} claims answered, ${LAG} ms more each way: half within ${whole[took.length >> 1]} ms, the slowest ${whole.at(-1)} ms. Without the line's own time at most ${besides.at(-1)} ms. Later than ${CLAIM + 2 * LAG} ms: ${whole.filter(ms => ms > CLAIM + 2 * LAG).length}`);
assert.ok(took.length > 60 && besides.at(-1) <= CLAIM, 'a claim took too long');
console.log('all pack checks passed');
process.exit(0);
