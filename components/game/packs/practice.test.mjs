import test from 'node:test';
import assert from 'node:assert/strict';

const saved = new Map(), store = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'http://localhost:3000/game', hostname: 'localhost' }, localStorage: store }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store, sessionStorage: store,
});
process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';
const sent = [];
globalThis.fetch = async (...call) => { sent.push(['fetch', ...call]); return new Response('{}'); };
const { localStatus, net } = await import('../multiplayer/connection.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useRaceStore } = await import('../race/useRaceStore.ts');
const control = await import('../race/raceControl.ts');
const { activeRun, RaceRun } = await import('../race/raceRun.ts');
const { dummyPose, followHits, followPacks, packNow, practise, spendPack } = await import('./packControl.ts');
const { ownPacks } = await import('./usePackStore.ts');
const { PACK_IDS } = await import('./packMessages.ts');
const { PACK } = await import('./packRules.ts');
const { PACK_ROWS } = await import('./packRows.ts');
const { LAP_START, START_METRES, LOOP_METRES, placeOf } = await import('../multiplayer/raceRoutes.ts');
const { routeFrame } = await import('../environment/route.ts');
const { newsText, aimText, namesOf } = await import('./packWords.ts');

let clock = 0, progress = START_METRES;
net.now = () => clock;
net.open = () => { sent.push(['socket']); return { readyState: 0, bufferedAmount: 0, send() {}, close() {} }; };
const [{ metres: ROW, across: [FIRST] }] = PACK_ROWS;
const race = () => useRaceStore.getState().race, view = () => ownPacks(), gap = () => dummyPose().progress - progress;

/** One frame of the game: the car drives on at so many m/s. */
function frame(speed, across = 0, ms = 16) {
  if (localStatus() === 'driving') progress += speed * ms / 1000;
  clock += ms;
  const metres = placeOf('loop', progress), { point, right } = routeFrame(metres), { x, y, z } = point.clone().addScaledVector(right, across);
  activeRun.current.follow(metres, speed, control.elapsed());
  control.report(activeRun.current);
  practise({ metres, driving: localStatus() === 'driving', teleport: 0, position: [x, y, z] });
  followPacks(progress - LAP_START, across, packNow());
  followHits({ x, z }, across, packNow());
}
const drive = (seconds, speed = 25, across = 0) => { for (let i = 0; i < seconds * 62.5; i++) frame(speed, across); };

/** After Go of a race alone, at the first row and with this pack in the hand. */
function holding(t, pack) {
  t.mock.method(Math, 'random', () => (PACK_IDS.indexOf(pack) + 0.5) / PACK_IDS.length);
  begin(t);
  while (progress < LAP_START + ROW + 1) frame(25, FIRST);
  assert.equal(view().held[0], pack);
}
function begin(t) {
  clock += 100_000;
  progress = START_METRES;
  sent.length = 0;
  useGameStore.setState({ paused: false });
  control.startRace('pack', 'loop', 'dry');
  control.armSolo();
  activeRun.current = new RaceRun('pack', 'loop');
  for (let i = 0; i < 200; i++) frame(0);
  assert.equal(race().phase, 'racing');
  t.after(() => { control.leaveRace(); activeRun.current = null; });
}

for (const pack of PACK_IDS) test(`${pack} can be drawn first, and used`, t => {
  holding(t, pack);
  spendPack();
  assert.equal(view().held[0], null);
  assert.equal(view().aim[0], null);
});

test('a Turbo alone lasts as long as most do, and not as for the last of a race', t => {
  holding(t, 'turbo');
  spendPack();
  const [{ from, until }] = view().effects;
  assert.equal(until - from, PACK.turbo);
});

test('Kabus reaches the dummy', t => {
  holding(t, 'kabus');
  assert.equal(aimText('kabus', view().aim[0], namesOf(race())), 'to the dummy');
  spendPack();
  drive(1.6);
  assert.deepEqual(view().effects.map(({ grid, what }) => [grid, what]), [[1, 'mist']]);
  assert.equal(newsText(view().news.at(-1), 0, namesOf(race())), 'Kabus hit the dummy');
});

test('the Durian spins the dummy round as soon as it lands, and the dummy drives on', t => {
  holding(t, 'durian');
  spendPack();
  drive(2.45);
  assert.equal(view().effects.length, 0);
  assert.equal(dummyPose().spin, null);
  drive(0.15);
  assert.deepEqual(view().effects.map(({ grid, what }) => [grid, what]), [[1, 'spin']], 'nobody waits for its word');
  drive(0.5);
  assert.ok(dummyPose().spin > 0.2 && dummyPose().spin < 0.4);
  drive(2);
  assert.equal(dummyPose().spin, null);
});

test('Monyet brings the Turbo of the dummy, which has another 5 s later and never uses one', t => {
  holding(t, 'monyet');
  drive(3);
  assert.equal(view().held[1], 'turbo');
  spendPack();
  drive(1.6);
  assert.deepEqual(view().held, ['turbo', null]);
  assert.equal(newsText(view().news.at(-1), 0, namesOf(race())), "You have the dummy's Turbo");
  drive(4.5);
  assert.equal(view().held[1], null);
  drive(0.6);
  assert.equal(view().held[1], 'turbo');
  assert.deepEqual(view().effects, []);
});

test('the dummy stays 40 to 80 m ahead, nearer to a slow car, and never jumps or turns back', t => {
  begin(t);
  let before = dummyPose().progress;
  const mean = {};
  for (const [speed, seconds] of [[10, 12], [50, 12], [30, 8], [0, 4], [20, 8]]) {
    for (let i = 0; i < seconds * 62.5; i++) {
      frame(speed);
      const now = dummyPose().progress, moved = (now - before) / 0.016;
      assert.ok(gap() >= 39.99 && gap() <= 80.01, `${gap()} m at ${speed} m/s`);
      assert.ok(moved >= 0 && moved < 75, `${moved} m/s`);
      before = now;
    }
    mean[speed] = gap();
  }
  assert.ok(mean[10] < mean[30] && mean[30] < mean[50], JSON.stringify(mean));
});

test('a pause of a minute changes no time that is left', t => {
  holding(t, 'kabus');
  spendPack();
  drive(1.6);
  const left = () => view().effects.map(({ until }) => until - packNow()), before = left(), at = dummyPose().progress;
  useGameStore.setState({ paused: true });
  for (let i = 0; i < 60; i++) frame(0, 0, 1000);
  assert.deepEqual(left(), before);
  assert.equal(dummyPose().progress, at);
  useGameStore.setState({ paused: false });
  drive(1);
  assert.ok(Math.abs(left()[0] - (before[0] - 1000)) < 20, `${left()} after ${before}`);
});

test('a whole lap leaves no best time, names no dummy in the result and sends nothing', t => {
  begin(t);
  saved.clear();
  while (race().phase !== 'finished') { frame(60, FIRST, 50); spendPack(); assert.ok(progress < LAP_START + LOOP_METRES + 50, 'it ends'); }
  assert.equal(race().racers.length, 1);
  assert.equal(race().racers[0].outcome, 'finished');
  assert.equal(useRaceStore.getState().newBest, false);
  assert.deepEqual([...saved.keys()].filter(key => /best|score/i.test(key)), []);
  assert.deepEqual(sent, []);
  assert.equal(dummyPose(), null, 'it leaves with the race');
});
