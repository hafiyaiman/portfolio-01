import test from 'node:test';
import assert from 'node:assert/strict';

const store = () => ({ getItem: () => null, setItem() {} });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'http://localhost:3000/game', hostname: 'localhost' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';
const { joinRoom, leaveRoom, net } = await import('../multiplayer/connection.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useRaceStore } = await import('../race/useRaceStore.ts');
const race = await import('../race/raceControl.ts');
const { followPacks, openedAt, ownEffect, ownMist, slotTopped, packNow, practise, tailwind, spendPack, shielded, slotShielded, followHits } = await import('./packControl.ts');
const { ownPacks, receivePacks, usePackStore } = await import('./usePackStore.ts');
const { PACK_ROWS } = await import('./packRows.ts');
const { LAP_START, placeOf } = await import('../multiplayer/raceRoutes.ts');
const { routeFrame } = await import('../environment/route.ts');

let clock = 0, socket;
net.now = () => clock;
net.open = () => (socket = { readyState: 0, bufferedAmount: 0, sent: [], send(data) { if (typeof data === 'string') this.sent.push(JSON.parse(data)); }, close() {} });
const viewWith = more => ({ race: 7, order: [0, 1], held: [null, null], aim: [null, null], taken: [], shields: [], spills: [], flights: [], effects: [], news: [], ...more });
const packs = view => receivePacks(viewWith(view));
const asked = () => socket.sent.filter(({ t }) => t.startsWith('race-pack'));

/** In a room whose clock is the page's own, and in a pack race with grid place 0. */
function racing(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  clock = 1000;
  useGameStore.setState({ paused: false });
  joinRoom('abcdefghjkmn');
  socket.readyState = 1;
  socket.onopen();
  const racer = grid => ({ grid, slot: grid, name: `P${grid}`, progress: 60, points: 0, time: null, outcome: 'racing' });
  const say = message => socket.onmessage({ data: JSON.stringify(message) });
  say({ t: 'welcome', slot: 0, players: [], race: { id: 7, kind: 'pack', route: 'loop', road: 'dry', phase: 'racing', by: 'P1', closes: 0, go: 0, racers: [racer(0), racer(1)] } });
  say({ t: 'pong', at: clock, server: clock });
  useRaceStore.setState({ own: 0 });
  // Forgets the test before.
  const { race: now } = useRaceStore.getState();
  useRaceStore.setState({ race: null });
  followPacks(0, 0, clock);
  useRaceStore.setState({ race: now, own: 0 });
  followPacks(0, 0, clock);
  packs({});
  t.after(() => { leaveRoom(); useRaceStore.setState({ race: null, own: null }); });
  return { say };
}
const [{ metres: ROW, across: [FIRST] }] = PACK_ROWS;
/** Drives past a place, in frames of 1 m. */
const pass = (across, from = ROW - 5, to = ROW + 5) => { for (let metres = from; metres <= to; metres++) followPacks(metres, across, clock += 16); };

test('the packs of the room arrive, and those of another race are not shown', t => {
  const { say } = racing(t);
  say({ t: 'packs', packs: viewWith({ held: ['payung', null] }) });
  assert.equal(ownPacks().held[0], 'payung');
  say({ t: 'packs', packs: viewWith({ race: 6 }) });
  assert.equal(ownPacks(), null);
  assert.equal(usePackStore.getState().view.race, 6);
});

test('nothing is played late', t => {
  racing(t);
  packs({ effects: [{ grid: 0, what: 'spin', from: 1000, until: 3000 }, { grid: 1, what: 'turbo', from: 1000, until: 9000 }] });
  assert.equal(ownEffect(2000).spin, 0.5);
  assert.equal(ownEffect(3000).spin, null);
  assert.equal(ownEffect(3001).spin, null);
  assert.equal(ownEffect(999).spin, null, 'nor early');
  assert.equal(ownEffect(2000).turbo, 0, 'the Turbo of another');
  packs({ effects: [{ grid: 0, what: 'turbo', from: 1000, until: 3000 }, { grid: 0, what: 'slide', from: 1000, until: 2500 }] });
  assert.deepEqual(ownEffect(1500), { turbo: 0.75, slide: true, mist: 0, spin: null });
  assert.deepEqual(ownEffect(2500), { turbo: 0.25, slide: false, mist: 0, spin: null });
  packs({ effects: [{ grid: 0, what: 'turbo', from: 2 ** 32 - 500, until: 1500 }] });
  assert.equal(ownEffect(500).turbo, 0.5, 'while the clock begins again at 0');
});

test('a box within 1.3 m of the middle of the car is claimed, once per pass', t => {
  racing(t);
  pass(FIRST + 1.31);
  assert.deepEqual(asked(), [], '1.31 m beside it');
  pass(FIRST + 1.29);
  assert.deepEqual(asked(), [{ t: 'race-pack-claim', id: 7, row: 0, box: 0 }]);
  assert.ok(openedAt(0, 0) > 0, 'it opens before the server answers');
  pass(FIRST);
  assert.equal(asked().length, 1, 'the answer to the first is not there yet');
  clock += 1100;
  pass(FIRST);
  assert.equal(asked().length, 2, 'the next pass');
});

test('a car that is put somewhere else, goes backwards or skips a frame', t => {
  racing(t);
  followPacks(ROW - 200, FIRST, clock);
  followPacks(ROW + 5, FIRST, clock);
  assert.deepEqual(asked(), [], 'put there');
  followPacks(ROW - 1, FIRST, clock);
  assert.deepEqual(asked(), [], 'backwards');
  followPacks(ROW - 4, FIRST - 2, clock);
  followPacks(ROW + 4, FIRST + 2, clock);
  assert.equal(asked().length, 1, 'across it, between two frames');
});

test('nothing is claimed with full hands, or where a pack is taken', t => {
  racing(t);
  packs({ held: ['turbo', null] });
  pass(FIRST);
  packs({ taken: [{ row: 0, box: 0, back: clock + 4000 }] });
  pass(FIRST);
  assert.deepEqual(asked(), []);
  clock += 5000;
  pass(FIRST);
  assert.equal(asked().length, 1, 'it is back by the clock, before the server says so');
});

test('nobody claims before Go, after the finish or outside the race', t => {
  racing(t);
  const { race: now } = useRaceStore.getState();
  for (const state of [{ race: { ...now, racers: now.racers.map(racer => ({ ...racer, outcome: 'finished' })) } }, { race: { ...now, kind: 'time', route: 'full' } }, { race: now, own: null }, { race: null }]) {
    useRaceStore.setState({ own: 0, ...state });
    pass(FIRST);
    spendPack();
  }
  assert.deepEqual(asked(), []);
});

test('the button uses the pack that is held', t => {
  racing(t);
  spendPack();
  assert.deepEqual(asked(), []);
  packs({ held: ['turbo', null] });
  spendPack();
  assert.deepEqual(asked(), [{ t: 'race-pack-use', id: 7 }]);
});

test('the tailwind is nothing at 400 m, 2 percent at 700 m and 4 percent from 1000 m', () => {
  assert.deepEqual([-50, 0, 400, 700, 1000, 5000].map(tailwind), [0, 0, 0, 0.02, 0.04, 0.04]);
});

test('alone, the page is the referee, and time stands still in the menu', t => {
  t.mock.method(Math, 'random', () => 0);
  clock = 0;
  useGameStore.setState({ paused: false });
  race.startRace('pack', 'loop', 'dry');
  race.armSolo();
  t.after(race.leaveRace);
  clock = 4000;
  useRaceStore.setState(({ race: now }) => ({ race: { ...now, phase: 'racing' } }));
  const place = metres => ({ metres: placeOf('loop', LAP_START + metres), driving: true, teleport: 0, position: [0, 0, 0] });
  for (let metres = 0; metres <= ROW + 3; metres++) { clock += 16; practise(place(metres)); followPacks(metres, FIRST, packNow()); }
  const [held] = ownPacks().held;
  assert.equal(held, 'turbo');
  assert.equal(ownPacks().taken.length, 1);
  spendPack();
  const left = () => [...ownPacks().effects, ...ownPacks().shields][0].until - packNow();
  const before = left();
  assert.ok(before > 1900);
  useGameStore.setState({ paused: true });
  clock += 60_000;
  practise(place(ROW + 3));
  assert.equal(left(), before, 'a minute in the menu');
  useGameStore.setState({ paused: false });
  clock += 20_000;
  practise(place(ROW + 4));
  assert.deepEqual([ownPacks().effects, ownPacks().shields, ownPacks().taken], [[], [], []]);
});

test('a car has an open Payung until its moment, also for the player in that seat of the room', () => {
  const racer = (grid, slot) => ({ grid, slot, name: 'A', progress: 60, points: 0, time: null, outcome: 'racing' });
  useRaceStore.setState({ race: { id: 71, kind: 'pack', route: 'loop', road: 'dry', phase: 'racing', by: 'A', closes: 0, go: 0, racers: [racer(1, 4), racer(0, null)] }, own: 0 });
  receivePacks({ race: 71, order: [0, 1], held: [null, null], aim: [null, null], taken: [], shields: [{ grid: 1, until: 5000 }], spills: [], flights: [], effects: [], news: [] });
  assert.deepEqual([shielded(1, 4999), shielded(1, 5000), shielded(0, 4000)], [true, false, false]);
  assert.deepEqual([4, 1].map(slot => slotShielded(slot, 4000)), [true, false]);
  receivePacks(null);
  assert.equal(slotShielded(4, 4000), false);
  useRaceStore.setState({ race: null, own: null });
});

/** The own car is here now. */
const over = (x, z, now, across = 0) => followHits({ x, z }, across, now);
const hits = kind => socket.sent.filter(({ t }) => t === `race-pack-${kind}`);

test('the own car tells once that it touches a spill, also between two frames', t => {
  racing(t);
  const spill = { id: 9, by: 1, at: [0, 0, 0], from: 1000, until: 21_000 };
  packs({ spills: [spill] });
  over(0, -9, 2000); over(3, 9, 2016);
  assert.equal(hits('touch').length, 1, 'the way between them passes 1.5 m beside it');
  assert.equal(hits('touch')[0].spill, 9);
  over(3, 9, 2032);
  over(0, 0, 2050); over(0, 0.5, 2066); over(0, 1, 2082);
  assert.equal(hits('touch').length, 2, 'once each time it is reached');
  over(50, 0, 2100); over(2.8, 9, 2200);
  packs({ spills: [{ ...spill, id: 10, by: 0 }] });
  over(0, 0, 2999); over(0, 0.2, 2999.5);
  assert.equal(hits('touch').length, 2, 'the own one is fresh');
  over(0, 0.4, 3001);
  assert.equal(hits('touch').length, 3);
  over(30, 0, 3100);
  packs({ spills: [{ ...spill, id: 11 }] });
  over(0, 0, 21_001);
  assert.equal(hits('touch').length, 3, 'dried up');
});

for (const [i, [metres, across, hit]] of [[390, 1, true], [390, 3.4, true], [390, 3.6, false], [5133, -1.6, false], [5133, -1.4, true]].entries())
  test(`the own car, ${across} m from the middle, tells once whether the durian that rolls at 1 m has met it`, t => {
    // The mark is some way behind the car by now.
    const { point, right } = routeFrame(placeOf('loop', LAP_START + metres - 40)), mark = { x: point.x + right.x, z: point.z + right.z }, car = mark;
    racing(t);
    const flight = { id: 50 + i, pack: 'durian', by: 1, to: 0, used: 1000, lands: 3500, mark: [mark.x, 0, mark.z] };
    packs({ flights: [{ ...flight, id: 6, to: 1 }, flight] });
    over(car.x, car.z, 2600, across); over(car.x, car.z, 3499, across);
    assert.equal(hits('durian').length, 0);
    over(car.x, car.z, 3501, across); over(car.x, car.z, 3520, across);
    assert.deepEqual(hits('durian').map(({ flight, hit }) => [flight, hit]), [[50 + i, hit]]);
    packs({ flights: [{ ...flight, lands: 9000 }] });
    over(car.x, car.z, 9001, across);
    assert.equal(hits('durian').length, 2, 'put off, it comes again');
  });

test('nothing is claimed while the own monkey is on its way', t => {
  racing(t);
  packs({ flights: [{ id: 5, pack: 'monyet', by: 0, to: 1, used: 1000, lands: 2500, mark: null }] });
  pass(FIRST);
  assert.equal(asked().length, 0);
});

test('the mist closes in and lifts in 0.4 s, only for the driver who is in it', t => {
  racing(t);
  packs({ effects: [{ grid: 0, what: 'mist', from: 1000, until: 4000 }] });
  assert.deepEqual([900, 1200, 2500, 3800, 4100].map(ownMist), [0, 0.5, 1, 0.5, 0]);
  packs({ effects: [{ grid: 1, what: 'mist', from: 1000, until: 4000 }] });
  assert.equal(ownMist(2500), 0);
});

test('a name stands higher above an open Payung, and while a monkey jumps on the roof', t => {
  racing(t);
  const slot = useRaceStore.getState().race.racers.find(racer => racer.grid === 1).slot;
  assert.equal(slotTopped(slot, 1000), false);
  packs({ shields: [{ grid: 1, until: 2000 }] });
  assert.deepEqual([1000, 2100].map(now => slotTopped(slot, now)), [true, false]);
  packs({ flights: [{ id: 1, pack: 'monyet', by: 0, to: 1, used: 1000, lands: 2500, mark: null }] });
  assert.deepEqual([1500, 2150, 2300, 2500].map(now => slotTopped(slot, now)), [false, false, true, true]);
});

test('nothing about packs is sent before the room has let this player back in', t => {
  const { say } = racing(t);
  packs({ held: ['kabus', null], aim: [1, null] });
  const { race: before } = useRaceStore.getState();
  socket.onclose({ code: 1006 });
  t.mock.timers.tick(5000);
  socket.readyState = 1;
  socket.onopen();
  assert.equal(useRaceStore.getState().race, before, 'the race stays on the page');
  spendPack();
  assert.deepEqual(asked(), [], 'the server closes a connection that asks before it has a seat');
  say({ t: 'welcome', slot: 0, players: [], race: before });
  say({ t: 'pong', at: clock, server: clock });
  useRaceStore.setState({ own: 0 });
  packs({ held: ['kabus', null], aim: [1, null] });
  spendPack();
  assert.deepEqual(asked().map(({ t: what }) => what), ['race-pack-use']);
});

test('a pack driven through before the clock is known again does not stop later ones', t => {
  const { say } = racing(t);
  const { race: before } = useRaceStore.getState();
  // Half way through its round, the server's clock is farther than half a round from 0.
  const server = 3_000_000_000;
  socket.onclose({ code: 1006 });
  t.mock.timers.tick(5000);
  socket.readyState = 1;
  socket.onopen();
  say({ t: 'welcome', slot: 0, players: [], race: before });
  useRaceStore.setState({ own: 0 });
  packs({});
  for (let metres = ROW - 5; metres <= ROW + 5; metres++) followPacks(metres, FIRST, packNow());
  say({ t: 'pong', at: clock, server });
  const [, { metres: NEXT, across: [there] }] = PACK_ROWS;
  for (let metres = NEXT - 5; metres <= NEXT + 5; metres++) { clock += 16; followPacks(metres, there, packNow()); }
  assert.deepEqual(asked().map(({ row }) => row), [1]);
});
