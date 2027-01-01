import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map(), session = new Map();
const storage = map => ({ getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) });
const target = () => {
  const listeners = {};
  return { addEventListener: (type, call) => (listeners[type] ??= new Set()).add(call), removeEventListener: (type, call) => listeners[type]?.delete(call), fire: type => listeners[type]?.forEach(call => call({ type })) };
};
globalThis.localStorage = storage(stored);
globalThis.sessionStorage = storage(session);
globalThis.window = Object.assign(target(), { location: { href: 'http://localhost:3000/game', hostname: 'localhost' }, dispatchEvent() {} });
globalThis.document = Object.assign(target(), { hidden: false });
globalThis.history = { state: null, replaceState() {} };
process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';
// The real one answers late, in the middle of another test.
globalThis.fetch = async () => { throw new TypeError('offline'); };

const { useGameStore } = await import('../stores/useGameStore.ts');
const { loadGarageBuild, useGarageStore } = await import('../garage/useGarageStore.ts');
const { DEFAULT_BUILD, PAINTS } = await import('../garage/catalog.ts');
const { saveBuild } = await import('../garage/changeCar.ts');
const { followGivenBack } = await import('../garage/lendCar.ts');
const { joinRoom, leaveRoom, net } = await import('../multiplayer/connection.ts');
const { readBests } = await import('./bests.ts');
const { RaceRun } = await import('./raceRun.ts');
const { FINISH_METRES } = await import('../multiplayer/raceMessages.ts');
const { isRacing, offerIn, ownRacer, turnOffer, useRaceStore } = await import('./useRaceStore.ts');
const { roadInRace } = await import('./useRaceStore.ts');
const control = await import('./raceControl.ts');
const { finishOf } = await import('../multiplayer/raceRoutes.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { ridesIn } = await import('../garage/carClass.ts');
const { useScoreStore } = await import('../scores/useScoreStore.ts');

const sockets = [];
let clock = 0;
class FakeSocket {
  readyState = 0; bufferedAmount = 0; sent = [];
  constructor() { sockets.push(this); }
  send(data) { if (typeof data === 'string') this.sent.push(JSON.parse(data)); }
  close() { this.readyState = 3; }
  say(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
  of(type) { return this.sent.filter(({ t }) => t === type); }
  /** Opened, welcomed to seat 2 and with a clock that is 1000 ms ahead of this one. */
  welcome(race, more) {
    this.readyState = 1; this.onopen();
    this.say({ t: 'welcome', slot: 2, players: [], race, ...more });
    this.pong();
  }
  pong() { this.say({ t: 'pong', at: clock, server: clock + 1000 }); }
}
net.open = () => new FakeSocket();
net.now = () => clock;
const latest = () => sockets.at(-1);

const racer = (grid, slot, more) => ({ grid, slot, name: `P${slot}`, progress: 60, points: 0, time: null, outcome: 'racing', ...more });
const race = (phase, racers, more) => ({ id: 7, kind: 'time', route: 'full', phase, by: 'P0', closes: 15_000, go: 9000, racers, ...more });
const state = () => useRaceStore.getState();

function inRoom(t, first = null) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  clock = 0;
  stored.clear();
  useGameStore.setState({ paused: false });
  useGarageStore.setState({ build: DEFAULT_BUILD, open: false });
  useRaceStore.setState({ notice: null });
  joinRoom('abcdefghjkmn');
  latest().welcome(first);
  t.after(leaveRoom);
}
function alone(t) {
  clock = 0;
  stored.clear();
  document.hidden = false;
  useGameStore.setState({ paused: false });
  useGarageStore.setState({ build: DEFAULT_BUILD, open: false });
  t.after(control.leaveRace);
}

test('an invitation waits for an answer, and only one is needed', t => {
  inRoom(t, race('joining', [racer(0, 0)]));
  assert.deepEqual([state().answered, state().own], [false, null]);
  control.answerRace(false);
  assert.deepEqual(latest().of('race-answer'), [{ t: 'race-answer', id: 7, join: false }]);
  assert.equal(state().answered, true);
  latest().say({ t: 'race', race: race('joining', [racer(0, 0), racer(1, 1)]) });
  assert.equal(state().answered, true);
  latest().say({ t: 'race', race: race('joining', [racer(0, 0)], { id: 8 }) });
  assert.equal(state().answered, false, 'another race asks again');
});

test('a racer stays themselves when the seat goes to somebody else', t => {
  inRoom(t, race('joining', [racer(0, 0), racer(2, 2)]));
  assert.equal(state().own, 2);
  latest().say({ t: 'race', race: race('countdown', [racer(0, 0), racer(1, 2)]) });
  assert.equal(state().own, 1, 'the start line is set when joining closes');
  assert.ok(isRacing());
  latest().say({ t: 'race', race: race('racing', [racer(0, 2), racer(1, null, { outcome: 'out' })]) });
  assert.equal(ownRacer(state()).outcome, 'out');
  assert.equal(isRacing(), false);
  assert.equal(state().resultOpen, true);
});

test('someone who arrives during a race is not in it', t => {
  inRoom(t, race('racing', [racer(0, 0), racer(1, null, { outcome: 'out' })]));
  assert.equal(state().own, null);
  assert.equal(isRacing(), false);
});

test('the race is named after a lost connection and not on a fresh page', t => {
  inRoom(t);
  assert.equal('race' in latest().of('hello')[0], false);
  latest().say({ t: 'race', race: race('racing', [racer(0, 2)]) });
  latest().onclose({ code: 1006 });
  assert.ok(isRacing(), 'the race goes on while reconnecting');
  t.mock.timers.tick(1500);
  latest().welcome(race('racing', [racer(0, 2)]));
  assert.equal(latest().of('hello')[0].race, 7);
});

test('the time goes on while the clock is measured again', t => {
  inRoom(t, race('racing', [racer(0, 2)]));
  clock = 20_000;
  assert.equal(control.elapsed(), 12_000);
  latest().onclose({ code: 1006 });
  t.mock.timers.tick(1500);
  latest().readyState = 1; latest().onopen();
  clock = 21_000;
  assert.equal(control.elapsed(), 13_000);
});

test('a finish without a connection is sent afterwards', t => {
  inRoom(t, race('racing', [racer(0, 2)]));
  const run = new RaceRun('time', 'full', FINISH_METRES - 5);
  latest().onclose({ code: 1006 });
  run.follow(FINISH_METRES, 30, 500_000);
  clock = 501_000;
  control.report(run);
  assert.equal(readBests('s15', 'full').time, 500_000);
  t.mock.timers.tick(1500);
  latest().welcome(race('racing', [racer(0, 2)]));
  clock += 2000;
  control.report(run);
  assert.deepEqual(latest().of('race-finish'), [{ t: 'race-finish', id: 7, time: 500_000, points: 0 }]);
  latest().say({ t: 'race', race: race('finished', [racer(0, 2, { outcome: 'finished', time: 500_000 })]) });
  clock += 5000;
  control.report(run);
  assert.equal(latest().of('race-finish').length, 1);
  assert.deepEqual([state().resultOpen, state().newBest], [true, true]);
});

test('progress goes out every 2 s, and only when there is some', t => {
  inRoom(t, race('racing', [racer(0, 2)], { kind: 'drift' }));
  const run = new RaceRun('drift', 'full', 60);
  for (let at = 0; at < 6000; at += 100) {
    clock = 10_000 + at;
    run.follow(60 + at / 100, 10, at + 1);
    run.slide(1.26, 0.1);
    control.report(run);
  }
  assert.equal(latest().of('race-progress').length, 3);
  assert.ok(latest().of('race-progress').every(({ metres, points }) => Number.isInteger(points) && String(metres).length < 7));
  for (let at = 0; at < 6000; at += 100) { clock += 100; control.report(run); }
  assert.ok(latest().of('race-progress').length <= 4);
});

test('starting: one race at a time, and a car that drifts', t => {
  inRoom(t);
  assert.equal(control.startRace('time', 'full'), 'started');
  assert.deepEqual(latest().of('race-start'), [{ t: 'race-start', kind: 'time', route: 'full' }]);
  latest().say({ t: 'race', race: race('racing', [racer(0, 0)]) });
  assert.equal(control.startRace('time', 'full'), 'busy');
  latest().say({ t: 'race', race: race('finished', [racer(0, 0, { outcome: 'out' })]) });
  useGarageStore.setState({ build: { ...DEFAULT_BUILD, car: 's70' } });
  assert.equal(control.startRace('drift', 'full'), 'needs-s15');
  assert.equal(control.startRace('time', 'full'), 'started');
  latest().onclose({ code: 1006 });
  assert.equal(control.startRace('time', 'full'), 'offline');
});

test('joining with the S15 changes the car and keeps its parts', t => {
  inRoom(t, race('joining', [racer(0, 0)], { kind: 'drift' }));
  const build = { ...DEFAULT_BUILD, car: 's70', paint: DEFAULT_BUILD.paint }, { resetId } = useGameStore.getState();
  useGarageStore.setState({ build });
  control.answerRace(true);
  assert.equal(useGarageStore.getState().build.car, 's15');
  assert.equal(useGameStore.getState().resetId, resetId + 1);
  assert.equal(latest().of('race-answer')[0].join, true);
});

test('leaving the race is quiet, and leaving the room forgets it', t => {
  inRoom(t, race('racing', [racer(0, 2), racer(1, 0)]));
  control.leaveRace();
  assert.deepEqual(latest().of('race-leave'), [{ t: 'race-leave', id: 7 }]);
  latest().say({ t: 'race', race: race('racing', [racer(1, 0), racer(0, null, { outcome: 'out' })]) });
  assert.deepEqual([isRacing(), state().own, state().resultOpen], [false, null, false]);
  leaveRoom();
  assert.equal(state().race, null);
});

test('alone: 3 s from the start line, and no time passes in the menu', t => {
  alone(t);
  assert.equal(control.startRace('time', 'full'), 'started');
  assert.ok(isRacing());
  clock = 5000;
  assert.ok(control.elapsed() < -3000, 'waits for the road');
  control.armSolo();
  assert.equal(control.elapsed(), -3000);
  clock = 7000;
  assert.equal(control.elapsed(), -1000);
  useGameStore.setState({ paused: true });
  clock = 60_000;
  assert.equal(control.elapsed(), -1000);
  useGameStore.setState({ paused: false });
  clock = 62_000;
  assert.equal(control.elapsed(), 1000);
  document.hidden = true; document.fire('visibilitychange');
  clock = 90_000;
  assert.equal(control.elapsed(), 1000);
  document.hidden = false; document.fire('visibilitychange');
  clock = 91_000;
  assert.equal(control.elapsed(), 2000);
});

test('alone: the finish shows the result and keeps the best', t => {
  alone(t);
  control.startRace('drift', 'full');
  control.armSolo();
  clock = 4000;
  const run = new RaceRun('drift', 'full', FINISH_METRES - 5);
  run.follow(FINISH_METRES - 4, 30, 1);
  run.slide(77.6, 1);
  run.follow(FINISH_METRES, 30, 400_000);
  control.report(run);
  const { race: now, resultOpen, newBest } = state();
  assert.deepEqual([now.phase, now.racers[0].outcome, now.racers[0].time, now.racers[0].points, resultOpen, newBest], ['finished', 'finished', 400_000, 78, true, true]);
  assert.equal(readBests('s15', 'full').drift, 78);
  assert.equal(control.startRace('time', 'full'), 'started', 'again');
  assert.equal(state().resultOpen, false);
});

test('joining a room ends a race that was driven alone', t => {
  alone(t);
  control.startRace('time', 'full');
  inRoom(t);
  assert.equal(state().race, null);
});

test('an answer without a connection is not taken, so it can be given again', t => {
  inRoom(t, race('joining', [racer(0, 0)]));
  latest().readyState = 3; latest().onclose?.({ code: 1006 });
  control.answerRace(true);
  assert.equal(state().answered, false);
  t.mock.timers.tick(5000);
  latest().welcome(race('joining', [racer(0, 0)]));
  control.answerRace(true);
  assert.equal(latest().of('race-answer').length, 1);
});

test('an answer that was lost with the connection is asked for again', t => {
  inRoom(t, race('joining', [racer(0, 0)]));
  control.answerRace(true);
  assert.equal(state().answered, true);
  latest().readyState = 3; latest().onclose?.({ code: 1006 });
  t.mock.timers.tick(5000);
  latest().welcome(race('joining', [racer(0, 0)]));
  assert.equal(state().answered, false);
});

test('joining from the menu keeps the score, whatever start was chosen there', t => {
  inRoom(t, race('joining', [racer(0, 0)]));
  useGameStore.setState({ score: 5000, runStart: 'sempah', startPoint: 'resort', paused: true });
  control.answerRace(true);
  useGameStore.getState().setPaused(false);
  assert.equal(useGameStore.getState().score, 5000);
});

test('the leaderboard hears of a run alone from Go to the finish, and says so on the card', async t => {
  const asked = [], settle = () => new Promise(resolve => setImmediate(resolve));
  const { fetch } = globalThis;
  globalThis.fetch = async (_, { body }) => {
    asked.push(JSON.parse(body));
    return Response.json(asked.at(-1).t === 'start' ? { run: 'abcdefghjkmn' } : { counted: false, why: 'paused' });
  };
  t.after(() => { globalThis.fetch = fetch; });
  alone(t);
  control.startRace('time', 'full');
  control.armSolo();
  const run = new RaceRun('time', 'full', 60);
  clock = 1000;
  control.report(run);
  assert.deepEqual(asked, [], 'nothing before Go');
  clock = 3000;
  control.report(run);
  await settle();
  run.farthest = FINISH_METRES - 5;
  run.follow(FINISH_METRES, 30, 500_000);
  control.report(run);
  await settle(); await settle();
  assert.deepEqual(asked.map(({ t }) => t), ['start', 'finish']);
  assert.deepEqual(useScoreStore.getState().news, { counted: false, why: 'paused' });
});

test('in a room the word of the room is awaited', t => {
  inRoom(t, race('racing', [racer(0, 2)]));
  assert.match(latest().of('hello')[0].key, /^[\w-]{24}$/);
  const run = new RaceRun('time', 'full', FINISH_METRES - 5);
  run.follow(FINISH_METRES, 30, 500_000);
  clock = 501_000;
  control.report(run);
  assert.equal(useScoreStore.getState().news, 'sending');
  latest().say({ t: 'scored', race: 7, news: { counted: true, global: null, room: { place: 1, best: 500_000, improved: true } } });
  assert.equal(useScoreStore.getState().news.room.place, 1);
});

test('the road of a race holds from the countdown until the result is closed', t => {
  alone(t);
  assert.equal(roadInRace(state()), null);
  control.startRace('time', 'full', 'wet');
  assert.deepEqual([state().race.road, roadInRace(state())], ['wet', 'wet']);
  control.armSolo();
  clock = 4000;
  const run = new RaceRun('time', 'full', FINISH_METRES - 5, 'wet');
  run.follow(FINISH_METRES - 4, 30, 1);
  control.report(run);
  assert.equal(roadInRace(state()), 'wet');
  run.follow(FINISH_METRES, 30, 400_000);
  control.report(run);
  assert.deepEqual([state().race.phase, roadInRace(state())], ['finished', 'wet'], 'still while the result is read');
  assert.deepEqual([readBests('s15', 'full', 'wet').time, readBests('s15', 'full', 'dry').time], [400_000, undefined]);
  control.closeResult();
  assert.equal(roadInRace(state()), null);
});

test('in a room the road is asked for, and what the room answers holds', t => {
  inRoom(t);
  control.startRace('time', 'half', 'wet');
  assert.deepEqual(latest().of('race-start'), [{ t: 'race-start', kind: 'time', route: 'half', road: 'wet' }]);
  latest().say({ t: 'race', race: race('joining', [racer(0, 2)], { road: 'wet' }) });
  assert.equal(roadInRace(state()), null, 'still on the way to the start');
  latest().say({ t: 'race', race: race('countdown', [racer(0, 2), racer(1, 0)], { road: 'wet' }) });
  assert.equal(roadInRace(state()), 'wet');
  latest().say({ t: 'race', race: race('racing', [racer(1, 0), racer(0, 2, { outcome: 'out' })], { road: 'wet' }) });
  assert.equal(roadInRace(state()), null, 'out of the race');
  latest().say({ t: 'race', race: race('countdown', [racer(0, 2)], { id: 9 }) });
  assert.equal(roadInRace(state()), 'dry', 'an older room knows dry roads only');
});

test('a pack race alone is practice: no best is kept and no leaderboard hears of it', async t => {
  alone(t);
  const asked = [], { fetch } = globalThis;
  globalThis.fetch = async (...call) => { asked.push(call); return { ok: false, json: async () => ({}) }; };
  t.after(() => { globalThis.fetch = fetch; });
  // Answers to the tests before this one.
  await new Promise(done => setImmediate(done));
  useScoreStore.setState({ news: null, around: null });
  control.startRace('pack', 'loop', 'dry');
  control.armSolo();
  const run = new RaceRun('pack', 'loop');
  clock += 4000;
  control.report(run);
  assert.equal(state().race.phase, 'racing');
  run.time = 500_000;
  run.farthest = finishOf('loop');
  control.report(run);
  await new Promise(done => setImmediate(done));
  assert.deepEqual([state().race.phase, state().race.racers[0].outcome, state().resultOpen, state().newBest], ['finished', 'finished', true, false]);
  assert.deepEqual([asked, useScoreStore.getState().news, [...stored.keys()].filter(key => /best/i.test(key))], [[], null, []]);
});

test('alone: the result card knows the car, the setup and the easiest mode of the run', t => {
  alone(t);
  useGarageStore.setState({ build: { ...DEFAULT_BUILD, car: 'myvi', setups: { ...DEFAULT_BUILD.setups, myvi: 'modded' } } });
  control.startRace('time', 'full', 'dry');
  control.armSolo();
  clock = 4000;
  const run = new RaceRun('time', 'full', FINISH_METRES - 5);
  run.follow(FINISH_METRES - 4, 30, 1);
  run.noteMode('sport'); run.noteMode('arcade'); run.noteMode('pro');
  control.report(run);
  run.follow(FINISH_METRES, 30, 400_000);
  control.report(run);
  const { car, setup, mode } = ownRacer(state());
  assert.deepEqual([car, setup, mode], ['myvi', 'modded', 'arcade']);
});

test('the car and setup at Go hold to the end of a run, for the server and for both bests', async t => {
  const asked = [], { fetch } = globalThis;
  globalThis.fetch = async (_, { body }) => {
    asked.push(JSON.parse(body));
    return Response.json(asked.at(-1).t === 'start' ? { run: 'abcdefghjkmn' } : { counted: false, why: 'paused' });
  };
  t.after(() => { globalThis.fetch = fetch; });
  alone(t);
  useGarageStore.setState({ build: { ...DEFAULT_BUILD, car: 'myvi', setups: { ...DEFAULT_BUILD.setups, myvi: 'stock' } } });
  control.startRace('time', 'full');
  control.armSolo();
  const run = new RaceRun('time', 'full', FINISH_METRES - 5);
  control.report(run);
  clock = 4000;
  run.follow(FINISH_METRES - 4, 30, 1);
  run.noteMode('sport');
  control.report(run);
  useGarageStore.setState({ build: DEFAULT_BUILD });
  run.follow(FINISH_METRES, 30, 400_000);
  control.report(run);
  await new Promise(done => setImmediate(done));
  await new Promise(done => setImmediate(done));
  assert.deepEqual(asked.filter(({ t }) => t !== 'progress').map(({ t, car, setup, mode }) => [t, car, setup, mode]), [['start', 'myvi', 'stock', undefined], ['finish', undefined, undefined, 'sport']]);
  assert.deepEqual([readBests('myvi', 'full', 'dry').time, readBests('myvi', 'full', 'dry', 'stock').time, readBests('s15', 'full', 'dry').time], [400_000, 400_000, undefined]);
});

test('in a room the finish carries the mode, and the best is of the car and setup at Go', t => {
  inRoom(t, race('racing', [racer(0, 2)]));
  const run = new RaceRun('time', 'full', FINISH_METRES - 5);
  clock = 10_000;
  run.follow(FINISH_METRES - 4, 30, 1);
  run.noteMode('arcade');
  control.report(run);
  useGarageStore.setState({ build: { ...DEFAULT_BUILD, car: 'myvi' } });
  run.follow(FINISH_METRES, 30, 500_000);
  clock = 501_000;
  control.report(run);
  assert.deepEqual(latest().of('race-finish').map(({ mode }) => mode), ['arcade']);
  assert.deepEqual([readBests('s15', 'full', 'dry', DEFAULT_BUILD.setups.s15).time, readBests('myvi', 'full', 'dry').time], [500_000, undefined]);
});

const knows = { classes: true };
const drive = (car, setup) => useGarageStore.setState({ build: { ...DEFAULT_BUILD, car, setups: { ...DEFAULT_BUILD.setups, [car]: setup } } });
const driven = () => { const { build } = useGarageStore.getState(); return { car: build.car, setup: build.setups[build.car] }; };
/** In a room that knows classes, in this car. */
function inClassRoom(t, car, setup) {
  inRoom(t);
  latest().onclose({ code: 1006 });
  t.mock.timers.tick(1500);
  latest().welcome(null, knows);
  drive(car, setup);
}
const invite = (more, id = 7) => latest().say({ t: 'race', race: race('joining', [racer(0, 0)], { id, ...more }) });

test('a race for one class starts in a car of that class only, and says which', t => {
  inClassRoom(t, 'myvi', 'stock');
  assert.equal(latest().of('hello')[0].classes, true);
  assert.equal(control.startRace('time', 'full', 'dry', 'B'), 'needs-class');
  assert.deepEqual(latest().of('race-start'), []);
  assert.equal(control.startRace('time', 'full', 'dry', 'C'), 'started');
  assert.equal(control.startRace('time', 'full', 'dry'), 'started');
  drive('s15', 'drift');
  assert.equal(control.startRace('drift', 'full', 'dry', 'S'), 'started', 'a drift race has no class');
  assert.equal(control.startRace('pack', 'loop', 'dry'), 'started');
  assert.deepEqual(latest().of('race-start').map(({ kind, cls, car, setup }) => [kind, cls, car, setup]),
    [['time', 'C', 'myvi', 'stock'], ['time', undefined, 'myvi', 'stock'], ['drift', undefined, 's15', 'drift'], ['pack', undefined, undefined, undefined]]);
});

test('a room without classes hears of neither class nor car', t => {
  inRoom(t);
  drive('myvi', 'stock');
  assert.equal(useRoomStore.getState().classes, false);
  assert.equal(control.startRace('time', 'full', 'dry', 'S'), 'started');
  invite();
  control.answerRace(true);
  assert.deepEqual([latest().of('race-start'), latest().of('race-answer')], [[{ t: 'race-start', kind: 'time', route: 'full', road: 'dry' }], [{ t: 'race-answer', id: 7, join: true }]]);
});

test('the room says whether it knows classes, until the connection ends', t => {
  inClassRoom(t, 'myvi', 'stock');
  assert.equal(useRoomStore.getState().classes, true);
  latest().onclose({ code: 1006 });
  assert.equal(useRoomStore.getState().classes, false);
  t.mock.timers.tick(1500);
  latest().welcome(null, knows);
  leaveRoom();
  assert.equal(useRoomStore.getState().classes, false);
});

test('an invitation offers the own car where it fits, else the nearest', t => {
  inClassRoom(t, 'myvi', 'modded');
  const offer = (more, id) => { invite(more, id); return state().offer; };
  assert.deepEqual(offer({ cls: 'B' }, 7), { car: 'myvi', setup: 'modded' });
  assert.deepEqual(offer({ cls: 'C' }, 8), { car: 'myvi', setup: 'stock' });
  assert.deepEqual(offer({ cls: 'S' }, 9), ridesIn('S')[0]);
  assert.deepEqual(offer({}, 10), { car: 'myvi', setup: 'modded' });
  assert.deepEqual(offer({ kind: 'drift' }, 11), { car: 's15', setup: 'drift' });
});

test('the offer turns through the class and round, and stays when others answer', t => {
  inClassRoom(t, 'myvi', 'stock');
  invite({ cls: 'B' });
  const rides = ridesIn('B'), first = state().offer, seen = [];
  while (seen.length < rides.length) { seen.push(state().offer); turnOffer(1); }
  assert.deepEqual(state().offer, first);
  assert.deepEqual(new Set(seen.map(ride => JSON.stringify(ride))), new Set(rides.map(ride => JSON.stringify(ride))));
  turnOffer(-1);
  const { offer } = state();
  assert.notDeepEqual(offer, first);
  latest().say({ t: 'race', race: race('joining', [racer(0, 0), racer(1, 1)], { cls: 'B' }) });
  assert.deepEqual(state().offer, offer);
});

test('a car fitted while the question stands is the one to join in', t => {
  inClassRoom(t, 'myvi', 'modded');
  invite();
  drive('saga', 'stock');
  assert.deepEqual(offerIn(state()), { car: 'saga', setup: 'stock' });
  control.answerRace(true);
  assert.deepEqual(driven(), { car: 'saga', setup: 'stock' });
});

test('Join fits the car that is offered and sends it in the same press', t => {
  inClassRoom(t, 'myvi', 'stock');
  const { resetId } = useGameStore.getState();
  invite({ cls: 'B' });
  control.answerRace(true);
  assert.deepEqual([driven(), useGameStore.getState().resetId], [{ car: 'myvi', setup: 'modded' }, resetId + 1]);
  assert.deepEqual(latest().of('race-answer'), [{ t: 'race-answer', id: 7, join: true, car: 'myvi', setup: 'modded' }]);
  latest().say({ t: 'race', race: race('joining', [racer(0, 0), racer(1, 2, { car: 'myvi', setup: 'modded' })], { cls: 'B' }) });
  latest().say({ t: 'race', race: race('countdown', [racer(0, 0), racer(1, 2, { car: 'myvi', setup: 'modded' })], { cls: 'B' }) });
  assert.deepEqual([driven(), useGameStore.getState().resetId], [{ car: 'myvi', setup: 'modded' }, resetId + 1], 'it stays');
});

test('a ride that does not fit is never sent', t => {
  inClassRoom(t, 'myvi', 'stock');
  invite({ cls: 'A' });
  control.answerRace(true, { car: 'myvi', setup: 'stock' });
  const [{ car, setup }] = latest().of('race-answer');
  assert.ok(ridesIn('A').some(ride => ride.car === car && ride.setup === setup));
  assert.deepEqual(driven(), { car, setup });
});

test('a yes that came too late: the old car is back, with all its setups, and it is said', t => {
  inClassRoom(t, 's70', 'modded');
  useGarageStore.setState(({ build }) => ({ build: { ...build, setups: { ...build.setups, s15: 'stock' } } }));
  const { setups } = useGarageStore.getState().build;
  invite({ cls: 'S' });
  control.answerRace(true);
  assert.deepEqual(driven(), { car: 's15', setup: 'modded' });
  latest().say({ t: 'race', race: race('joining', [racer(0, 0), racer(1, 1)], { cls: 'S' }) });
  assert.equal(driven().car, 's15', 'still open');
  latest().say({ t: 'race', race: race('countdown', [racer(0, 0), racer(1, 1)], { cls: 'S' }) });
  assert.deepEqual([driven(), useGarageStore.getState().build.setups], [{ car: 's70', setup: 'modded' }, setups]);
  assert.equal(state().notice, 'The race began without you.');
  assert.notEqual(useRoomStore.getState().news, state().notice, 'it would be read out twice');
});

test('a race called off before the answer arrived gives the car back and says so', t => {
  inClassRoom(t, 'myvi', 'stock');
  invite({ cls: 'B' });
  control.answerRace(true);
  latest().say({ t: 'race', race: null });
  assert.equal(driven().setup, 'stock');
  assert.equal(state().notice, 'The race was called off. Your car is back.');
});

test('asked again after a lost connection, the first car is back and is offered from', t => {
  inClassRoom(t, 'myvi', 'stock');
  invite({ cls: 'B' });
  control.answerRace(true);
  latest().onclose({ code: 1006 });
  t.mock.timers.tick(1500);
  latest().welcome(race('joining', [racer(0, 0)], { cls: 'B' }), knows);
  assert.deepEqual([state().answered, driven().setup, state().offer, state().notice], [false, 'stock', { car: 'myvi', setup: 'modded' }, null]);
  control.answerRace(false);
  assert.equal(driven().setup, 'stock');
});

test('a car changed while the entry was on its way is changed back to the one entered', t => {
  inClassRoom(t, 'myvi', 'stock');
  control.startRace('time', 'full', 'dry', 'C');
  drive('civic', 'modded');
  latest().say({ t: 'race', race: race('joining', [racer(0, 2, { car: 'myvi', setup: 'stock' })], { cls: 'C' }) });
  assert.deepEqual(driven(), { car: 'myvi', setup: 'stock' });
});

test('alone every class can be raced, without a server', t => {
  alone(t);
  drive('myvi', 'stock');
  assert.equal(control.startRace('time', 'full', 'dry', 'B'), 'needs-class');
  assert.equal(control.startFitted('time', 'full', 'dry', 'B'), 'started');
  assert.deepEqual([state().race.cls, driven()], ['B', { car: 'myvi', setup: 'modded' }]);
});

/** What a reload would find. */
const reloaded = () => { const now = useGarageStore.getState(); loadGarageBuild(); const { build } = useGarageStore.getState(); useGarageStore.setState(now, true); return build; };
/** Own S70 Modded with an S15 saved as Drift, joining class S. */
function lentS15(t) {
  inClassRoom(t, 's70', 'modded');
  useGarageStore.getState().save({ ...useGarageStore.getState().build, setups: { ...useGarageStore.getState().build.setups, s15: 'drift' } });
  const own = useGarageStore.getState().build;
  invite({ cls: 'S' });
  control.answerRace(true);
  assert.deepEqual(driven(), { car: 's15', setup: 'modded' });
  return own;
}
const inIt = { car: 's15', setup: 'modded' };
const tell = (phase, racers, more) => latest().say({ t: 'race', race: race(phase, racers, { cls: 'S', ...more }) });
function reconnect(t, first) {
  latest().onclose({ code: 1006 });
  t.mock.timers.tick(1500);
  latest().welcome(first, knows);
}

test('a reload finds the own car until the race has begun, then the one it began in', t => {
  const own = lentS15(t);
  assert.deepEqual(reloaded(), own, 'before the room has answered');
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  assert.deepEqual(reloaded(), own, 'waiting');
  tell('countdown', [racer(0, 0), racer(1, 2, inIt)]);
  assert.deepEqual([reloaded().car, reloaded().setups.s15, driven()], ['s15', 'modded', inIt]);
});

test('paint and plate changed while waiting are stored with the own car, and stay when it is back', t => {
  const own = lentS15(t);
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  const more = { paint: PAINTS[3].color, plate: 'GTG 7', parts: { ...own.parts, spoiler: 1 } };
  useGarageStore.getState().save({ ...useGarageStore.getState().build, ...more });
  assert.deepEqual(reloaded(), { ...own, ...more });
  control.leaveRace();
  assert.deepEqual(useGarageStore.getState().build, { ...own, ...more });
});

test('a workshop left open follows the own car back, and keeps the paint, parts and plate being chosen', t => {
  const more = { paint: PAINTS[3].color, plate: 'GTG 7' };
  for (const [how, end] of [['called off', () => latest().say({ t: 'race', race: null })], ['begun without the player', () => tell('countdown', [racer(0, 0), racer(1, 1)])]]) {
    const own = lentS15(t);
    if (how === 'called off') tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
    let draft = useGarageStore.getState().build;
    const stop = followGivenBack(change => { draft = change(draft); });
    draft = { ...draft, ...more, parts: { ...draft.parts, spoiler: 1 } };
    end();
    assert.deepEqual(draft, { ...own, ...more, parts: { ...own.parts, spoiler: 1 } }, how);
    assert.equal(saveBuild(draft), true);
    assert.deepEqual([reloaded().car, reloaded().setups], [own.car, own.setups], how);
    stop();
    leaveRoom();
    t.mock.timers.reset();
  }
});

test('a workshop left open keeps another car or setup chosen there when the own car comes back, and the lent setup goes', t => {
  const own = lentS15(t), lent = useGarageStore.getState().build, [other] = ['drift', 'stock', 'modded'].filter(setup => ![inIt.setup, own.setups.s15].includes(setup));
  const drafts = [{ ...lent, car: 'myvi', setups: { ...lent.setups, myvi: 'stock' } }, { ...lent, setups: { ...lent.setups, s15: other } }], after = [];
  for (const draft of drafts) t.after(followGivenBack(change => { after.push(change(draft)); }));
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  control.leaveRace();
  assert.deepEqual(after, [{ ...drafts[0], setups: { ...drafts[0].setups, s15: own.setups.s15 } }, drafts[1]]);
});

test('a workshop left open keeps the car being chosen when the race begins in the lent one', t => {
  lentS15(t);
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  let draft = { ...useGarageStore.getState().build, car: 'myvi' };
  t.after(followGivenBack(change => { draft = change(draft); }));
  tell('countdown', [racer(0, 0), racer(1, 2, inIt)]);
  assert.deepEqual([draft.car, driven()], ['myvi', inIt]);
});

test('full or blocked storage changes nothing about it', t => {
  const { setItem } = localStorage;
  const own = lentS15(t);
  localStorage.setItem = () => { throw new Error('full'); };
  t.after(() => { localStorage.setItem = setItem; });
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  control.leaveRace();
  assert.deepEqual([useGarageStore.getState().build, reloaded()], [own, own]);
});

test('a car chosen in another tab meanwhile is not written over when the own one comes back', t => {
  const own = lentS15(t);
  stored.set('genting-s15-build-v1', JSON.stringify({ ...own, car: 'civic' }));
  control.answerRace(false);
  assert.deepEqual([driven().car, reloaded().car], ['s70', 'civic']);
});

test('a confirmed place that is lost gives the car back: begun, over, or asked again', t => {
  for (const [phase, notice] of [['countdown', 'The race began without you.'], ['racing', 'The race began without you.'], ['finished', 'The race began without you.'], ['joining', null]]) {
    const own = lentS15(t);
    tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
    reconnect(t, race(phase, [racer(0, 0), ...(phase === 'joining' ? [] : [racer(1, null, { ...inIt, outcome: 'out' })])], { cls: 'S' }));
    assert.deepEqual([useGarageStore.getState().build, state().notice], [own, notice], phase);
    leaveRoom();
    t.mock.timers.reset();
  }
});

test('a held place keeps the car over a lost connection', t => {
  lentS15(t);
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  reconnect(t, race('countdown', [racer(0, 0), racer(1, 2, inIt)], { cls: 'S' }));
  assert.deepEqual([driven(), state().notice, reloaded().car], [inIt, null, 's15']);
});

test('whoever leaves while waiting has the own car back, and nothing is said, then or later', t => {
  const own = lentS15(t);
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  control.leaveRace();
  assert.deepEqual([useGarageStore.getState().build, state().notice], [own, null]);
  tell('countdown', [racer(0, 0)]);
  assert.equal(state().notice, null);
  leaveRoom();
  t.mock.timers.reset();
  const again = lentS15(t);
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  leaveRoom();
  assert.deepEqual([useGarageStore.getState().build, state().notice], [again, null], 'left the room');
});

test('a race called off after the place was confirmed gives the car back, and speaks only of a car that changed', t => {
  const own = lentS15(t);
  tell('joining', [racer(0, 0), racer(1, 2, inIt)]);
  latest().say({ t: 'race', race: null });
  assert.deepEqual([useGarageStore.getState().build, state().notice], [own, 'The race was called off. Your car is back.']);
  useRaceStore.setState({ notice: null });
  invite({ cls: 'A' }, 8);
  control.answerRace(true);
  latest().say({ t: 'race', race: null });
  assert.deepEqual([useGarageStore.getState().build, state().notice], [own, null]);
});

test('another car fitted before the room answered stays, and the lent setup does not', t => {
  const own = lentS15(t);
  useGarageStore.getState().save({ ...useGarageStore.getState().build, car: 'saga' });
  tell('countdown', [racer(0, 0)]);
  assert.deepEqual(useGarageStore.getState().build, { ...own, car: 'saga' });
  assert.deepEqual(reloaded(), { ...own, car: 'saga' });
});

test('joining again in another car gives back the first one with both setups', t => {
  const own = lentS15(t);
  reconnect(t, race('joining', [racer(0, 0)], { cls: 'S' }));
  control.answerRace(true, { car: 'civic', setup: 'modded' });
  assert.deepEqual(driven(), { car: 'civic', setup: 'modded' });
  control.answerRace(false);
  assert.deepEqual(useGarageStore.getState().build, own);
});

test('a finished race in a welcome does not change the car', t => {
  inClassRoom(t, 'myvi', 'stock');
  reconnect(t, race('finished', [racer(0, 2, { ...inIt, outcome: 'finished', time: 500_000 })], { cls: 'S' }));
  assert.deepEqual([driven(), state().notice], [{ car: 'myvi', setup: 'stock' }, null]);
});
