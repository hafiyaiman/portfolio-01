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
globalThis.window = Object.assign(target(), { location: { href: 'http://localhost:3000/game?perf', hostname: 'localhost' }, dispatchEvent() {} });
globalThis.document = Object.assign(target(), { hidden: false });
globalThis.history = { state: null, replaceState: (_, __, url) => { window.location.href = String(new URL(url, window.location.href)); } };
process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';

const { CLOSE, decodeState, encodeState } = await import('./protocol.ts');
const { inRoom, useRoomStore } = await import('./useRoomStore.ts');
const { localCar } = await import('./localCar.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useGarageStore } = await import('../garage/useGarageStore.ts');
const { DEFAULT_BUILD } = await import('../garage/catalog.ts');
const { useStage } = await import('../ui/stageStore.ts');
const { endBustScene, useChaseStore } = await import('../chase/useChaseStore.ts');
const room = await import('./connection.ts');

const CODE = 'abcdefghjkmn';
const sockets = [];
let clock = 0;
class FakeSocket {
  readyState = 0; bufferedAmount = 0; sent = [];
  constructor(url) { this.url = url; sockets.push(this); }
  send(data) { this.sent.push(typeof data === 'string' ? JSON.parse(data) : decodeState(data.slice(0))); }
  close(code) { this.readyState = 3; this.closedWith = code; }
  accept() { this.readyState = 1; this.onopen?.(); }
  say(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
  end(code) { this.readyState = 3; this.onclose?.({ code }); }
  of(type) { return this.sent.filter(({ t }) => t === type); }
  get states() { return this.sent.filter(({ t }) => !t); }
  pong() { for (const { at } of this.of('ping').splice(0)) this.say({ t: 'pong', at, server: at + 1000 }); }
  welcome(players = []) { this.accept(); this.say({ t: 'welcome', slot: 2, players }); this.pong(); }
}
const ali = { slot: 0, name: 'Ali', build: '1000000000' };
const status = () => useRoomStore.getState().status;
const latest = () => sockets.at(-1);

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  room.net.open = url => new FakeSocket(url);
  room.net.now = () => clock;
  Math.random = () => 0.5;
  useGameStore.setState({ paused: false, startPoint: 'sempah', runStart: 'sempah' });
  useGarageStore.setState({ open: false, build: DEFAULT_BUILD });
  document.hidden = false;
  Object.assign(localCar, { ready: true, held: false });
  localCar.state.velocity = [0, 0, 20];
  t.after(() => { room.disconnect(); sockets.length = 0; window.location.href = 'http://localhost:3000/game?perf'; });
  return ms => { for (let i = 0; i < ms; i += 50) { clock += 50; t.mock.timers.tick(50); } };
}

test('room emotes require a compatible server and expire by car', t => {
  const tick = setup(t);
  room.joinRoom(CODE);
  latest().welcome([ali]);
  assert.equal(room.sendEmote('steady'), false);
  assert.deepEqual(latest().of('emote'), []);

  room.joinRoom(CODE);
  const socket = latest();
  socket.accept();
  socket.say({ t: 'welcome', slot: 2, players: [ali], emotes: true });
  socket.pong();
  assert.equal(room.sendEmote('steady'), true);
  assert.equal(room.sendEmote('finish'), false);
  assert.deepEqual(socket.of('emote'), [{ t: 'emote', id: 'steady' }]);
  const reactions = () => useRoomStore.getState().carEmotes;
  assert.equal(reactions()[2].name, 'You');

  socket.say({ t: 'emote', slot: 0, id: 'toString' });
  assert.equal(reactions()[0], undefined);
  tick(500);
  socket.say({ t: 'emote', slot: 0, id: 'tarik' });
  assert.equal(reactions()[0].name, 'Ali');
  assert.equal(reactions()[0].id, 'tarik');
  assert.equal(reactions()[2].id, 'steady');
  tick(1700);
  assert.equal(reactions()[2], undefined);
  assert.equal(reactions()[0].id, 'tarik');
  assert.equal(room.sendEmote('finish'), false);
  tick(400);
  assert.equal(room.sendEmote('finish'), true);
  socket.say({ t: 'leave', slot: 0 });
  assert.equal(reactions()[0], undefined);
  assert.equal(reactions()[2].id, 'finish');
  room.leaveRoom();
  assert.deepEqual(reactions(), {});
  assert.equal(room.sendEmote('finish'), false);
});

test('a chase starts and clears without changing the Online Room connection', t => {
  setup(t);
  room.joinRoom('234567');
  const socket = latest(), address = window.location.href;
  socket.accept();
  const setupChase = { t: 'chase-setup', mode: 'teams' };
  room.sendChase(setupChase);
  assert.deepEqual(socket.of('chase-setup'), []);
  socket.say({ t: 'welcome', slot: 2, players: [ali], chases: true });
  room.sendChase(setupChase);
  assert.deepEqual(socket.of('chase-setup'), [setupChase]);
  socket.say({ t: 'chase', chase: { id: 0, mode: 'teams', phase: 'lobby', host: 2, staging: false, go: 0, ends: 0, now: 10, winner: null, drivers: [] } });
  assert.equal(useChaseStore.getState().view?.mode, 'teams');
  socket.say({ t: 'chase', chase: null });
  assert.equal(useChaseStore.getState().view, null);
  assert.equal(window.location.href, address);
  assert.equal(latest(), socket);
  assert.equal(status(), 'joined');
});

test('a confirmed bust plays once only on the caught client and leaves the socket joined', t => {
  setup(t);
  room.joinRoom('234567');
  const socket = latest();
  socket.welcome([ali]);
  const driver = { name: 'Runner', role: 'runner', outcome: 'driving', ready: true,
    grid: 8720, at: 8730, level: 2, bust: 0, quiet: 0, nearest: 5, roadblock: null, metres: 10, survived: 4 };
  const a = { ...driver, slot: 0 }, b = { ...driver, slot: 2 };
  const capture = { at: 12000, patrol: [8, 13].map((slot, i) => ({ slot, position: [5 * i, 0, 0], rotation: [0, 0, 0, 1] })) };
  const chase = { id: 5, mode: 'wanted', phase: 'running', host: 2, staging: false, go: 0, ends: 20000, now: 10000,
    winner: null, drivers: [a, b] };
  const view = data => socket.say({ t: 'chase', chase: data });
  view(chase);
  const busted = person => ({ ...person, outcome: 'busted', bust: 1, capture });
  view({ ...chase, drivers: [busted(a), b] });
  assert.equal(useChaseStore.getState().scene, null);
  const last = { ...chase, phase: 'finished', captureFinished: true, drivers: [busted(a), busted(b)], winner: 'police' };
  view(last);
  assert.deepEqual(useChaseStore.getState().scene.capture, capture);
  endBustScene();
  view(last);
  assert.equal(useChaseStore.getState().scene, null);
  assert.equal(latest(), socket);
  assert.equal(status(), 'joined');
});

test('a first visit gets a name', t => {
  setup(t);
  stored.clear();
  room.loadName();
  assert.match(useRoomStore.getState().name, /^Driver \d{4}$/);
  assert.equal(stored.get('genting_drift_name'), useRoomStore.getState().name);
});

test('an invitation waits, joining says hello, leaving clears the address', t => {
  setup(t);
  window.location.href = `http://localhost:3000/game?perf&room=${CODE}`;
  assert.ok(room.openInvite());
  assert.equal(status(), 'invited');
  assert.equal(sockets.length, 0);
  room.joinRoom(CODE);
  assert.equal(latest().url, `wss://rooms.test/room/${CODE}`);
  latest().welcome([ali]);
  const [hello] = latest().of('hello');
  assert.equal(hello.build, '1000000000');
  assert.equal(hello.wet, true);
  assert.ok(hello.token.length >= 8 && hello.name);
  assert.equal(status(), 'joined');
  assert.equal(useRoomStore.getState().slot, 2);
  assert.ok(room.remotes.has(0));
  room.leaveRoom();
  assert.equal(status(), 'solo');
  assert.equal(room.remotes.size, 0);
  assert.equal(window.location.href, 'http://localhost:3000/game?perf=');
});

test('a damaged link is explained, an address without a room is not an invitation', t => {
  setup(t);
  assert.equal(room.openInvite(), false);
  assert.equal(status(), 'solo');
  window.location.href = 'http://localhost:3000/game?room=short';
  assert.equal(room.openInvite(), true);
  assert.equal(status(), 'badlink');
  assert.equal(sockets.length, 0);
});

test('ping is the latest room round trip and clears on disconnect', t => {
  const tick = setup(t);
  room.joinRoom(CODE);
  const socket = latest();
  socket.accept();
  socket.say({ t: 'welcome', slot: 2, players: [] });
  const ping = () => useRoomStore.getState().pingMs;
  assert.equal(ping(), null);
  const fast = socket.of('ping')[0].at;
  tick(50);
  socket.say({ t: 'pong', at: fast, server: fast + 1000 });
  assert.equal(ping(), 50);
  const slow = socket.of('ping').at(-1).at;
  tick(200);
  socket.say({ t: 'pong', at: slow, server: slow + 1000 });
  assert.equal(ping(), 200);
  assert.equal(room.serverClock.rtt, 50);
  socket.end(1006);
  assert.equal(status(), 'reconnecting');
  assert.equal(ping(), null);
});

test('creating a room puts it in the address', t => {
  setup(t);
  room.createRoom();
  assert.match(window.location.href, /\?perf=&room=[a-z2-9]{6}$/);
  assert.equal(new URL(window.location.href).searchParams.get('room'), useRoomStore.getState().code);
});

test('the car is sent only once the room and the clock are known', t => {
  setup(t);
  useGameStore.setState({ paused: true });
  room.joinRoom(CODE);
  room.sendState(localCar.state);
  latest().accept();
  room.sendState(localCar.state);
  latest().say({ t: 'welcome', slot: 2, players: [] });
  room.sendState(localCar.state);
  assert.equal(latest().states.length, 0);
  latest().pong();
  assert.equal(latest().states.length, 1, 'and then at once');
  latest().bufferedAmount = 300;
  room.sendState({ ...localCar.state, status: 'driving' });
  assert.equal(latest().states.length, 1, 'nothing piles up behind a stall');
  room.sendState(localCar.state);
  assert.equal(latest().states.length, 2, 'but a status is sent only once, so it has to go');
});

test('a newcomer is told where this car is', t => {
  setup(t);
  room.joinRoom(CODE);
  latest().welcome();
  useGameStore.setState({ paused: true });
  const before = latest().states.length;
  latest().say({ t: 'join', player: ali });
  assert.equal(latest().states.length, before + 1);
  assert.deepEqual(useRoomStore.getState().players, [ali]);
  assert.match(useRoomStore.getState().news, /Ali joined/);
  latest().say({ t: 'leave', slot: 0 });
  assert.equal(room.remotes.size, 0);
  assert.match(useRoomStore.getState().news, /Ali left/);
});

test('a moving car is shown by its next frame, not by an extra packet with a later time', t => {
  setup(t);
  room.joinRoom(CODE);
  latest().welcome();
  latest().say({ t: 'join', player: ali });
  assert.equal(latest().states.length, 0);
});

test('a car that finishes loading behind the menu is shown', t => {
  setup(t);
  localCar.ready = false;
  useGameStore.setState({ paused: true });
  room.joinRoom(CODE);
  latest().welcome();
  assert.equal(latest().states.length, 0);
  localCar.ready = true;
  room.showIfNew();
  room.showIfNew();
  assert.deepEqual(latest().states.map(({ status }) => status), ['paused']);
});

test('a name changed while connecting still arrives', t => {
  setup(t);
  room.joinRoom(CODE);
  latest().accept();
  room.setName('Changed');
  latest().say({ t: 'welcome', slot: 2, players: [] });
  assert.equal(latest().of('profile')[0]?.name, 'Changed');
  room.disconnect();
  room.joinRoom(CODE);
  latest().welcome();
  assert.equal(latest().of('profile').length, 0, 'nothing is repeated without a change');
});

test('packets reach their own car only', t => {
  setup(t);
  room.joinRoom(CODE);
  latest().welcome([ali]);
  const packet = slot => encodeState({ ...localCar.state, slot, status: 'driving', time: 5000 });
  latest().onmessage({ data: packet(0) });
  latest().onmessage({ data: packet(5) });
  latest().onmessage({ data: new ArrayBuffer(3) });
  latest().onmessage({ data: 'nonsense' });
  assert.equal(room.remotes.get(0).track.latest.time, 5000);
  assert.equal(room.remotes.size, 1);
});

test('a lost connection comes back and says hello again', t => {
  const pass = setup(t);
  room.joinRoom(CODE);
  latest().welcome([ali]);
  const token = latest().of('hello')[0].token;
  latest().end(1006);
  assert.equal(status(), 'reconnecting');
  assert.ok(inRoom(status()));
  assert.equal(room.remotes.size, 0);
  pass(1200);
  assert.equal(sockets.length, 2);
  latest().welcome([ali]);
  assert.equal(latest().of('hello')[0].token, token);
  assert.equal(status(), 'joined');
});

test('a dead connection is noticed without a close event', t => {
  const pass = setup(t);
  room.joinRoom(CODE);
  latest().welcome();
  pass(1500);
  latest().pong();
  pass(16_500);
  assert.equal(status(), 'reconnecting');
  latest().welcome();
  latest().pong();
  window.fire('offline');
  assert.equal(status(), 'reconnecting');
});

test('an unreachable server is given up after three tries', t => {
  const pass = setup(t);
  room.joinRoom(CODE);
  latest().end(1006); pass(1200);
  latest().end(1006); pass(2400);
  latest().end(1006); pass(20_000);
  assert.equal(sockets.length, 3);
  assert.equal(status(), 'unavailable');
});

test('refusals are final and named', t => {
  const pass = setup(t);
  for (const [code, name] of [[CLOSE.full, 'full'], [CLOSE.version, 'outdated'], [CLOSE.invalid, 'outdated'], [CLOSE.replaced, 'replaced'], [CLOSE.busy, 'busy'], [CLOSE.daily, 'daily']]) {
    room.joinRoom(CODE);
    latest().accept();
    const count = sockets.length;
    latest().end(code);
    assert.equal(status(), name);
    pass(20_000);
    assert.equal(sockets.length, count, `${name} does not try again`);
  }
});

test('pausing, the workshop and hiding each send one standing car', t => {
  setup(t);
  room.joinRoom(CODE);
  latest().welcome();
  const news = () => latest().sent.splice(0).filter(({ t }) => !t).map(({ status, velocity }) => [status, velocity[2]]);
  news();
  useGameStore.setState({ paused: true });
  assert.deepEqual(news(), [['paused', 0]]);
  useGarageStore.setState({ open: true });
  assert.deepEqual(news(), [['workshop', 0]]);
  useGarageStore.setState({ open: false });
  document.hidden = true;
  document.fire('visibilitychange');
  assert.deepEqual(news().at(-1), ['away', 0]);
});

test('reconnecting while paused shows the car once', t => {
  const pass = setup(t);
  room.joinRoom(CODE);
  latest().welcome();
  useGameStore.setState({ paused: true });
  latest().end(1006);
  pass(1200);
  latest().welcome();
  assert.deepEqual(latest().states.map(({ status }) => status), ['paused']);
});

test('a paused room is quiet, so it can sleep', t => {
  const pass = setup(t);
  room.joinRoom(CODE);
  latest().welcome();
  useGameStore.setState({ paused: true });
  pass(2000);
  latest().pong();
  latest().sent.length = 0;
  pass(60_000);
  assert.equal(latest().sent.length, 0);
});

test('a new name or build is passed on', t => {
  setup(t);
  room.joinRoom(CODE);
  latest().welcome([ali]);
  room.setName('  Siti ');
  assert.equal(latest().of('profile')[0].name, 'Siti');
  assert.equal(stored.get('genting_drift_name'), 'Siti');
  room.setName('   ');
  assert.equal(useRoomStore.getState().name, 'Siti');
  useGarageStore.setState({ build: { ...DEFAULT_BUILD, parts: { ...DEFAULT_BUILD.parts, front: 2 } } });
  assert.equal(latest().of('profile').at(-1).build, '1200000000');
  for (const car of ['s15', 's70', 'saga', 'x50', 'axia', 'myvi', 'civic']) {
    useGarageStore.setState({ build: { ...DEFAULT_BUILD, car, plate: 'WXY 1234' } });
    assert.equal(latest().of('profile').at(-1).plate, 'WXY 1234', car);
  }
  useGarageStore.setState({ build: DEFAULT_BUILD });
  assert.equal(latest().of('profile').at(-1).plate, undefined);
  latest().say({ t: 'profile', player: { ...ali, name: 'Abu' } });
  assert.equal(useRoomStore.getState().players[0].name, 'Abu');
  assert.equal(room.remotes.get(0).player.name, 'Abu');
});

test('leaving the page says goodbye once', t => {
  setup(t);
  room.joinRoom(CODE);
  latest().welcome();
  room.disconnect();
  room.disconnect();
  assert.equal(latest().closedWith, 1000);
  assert.equal(sockets.length, 1);
  assert.equal(status(), 'solo');
});

test('on Home a player is in the menus, and the car is told once the picker is still', t => {
  const pass = setup(t);
  t.after(() => useStage.setState({ stage: 'drive' }));
  useStage.setState({ stage: 'drive' });
  room.joinRoom(CODE);
  latest().welcome([ali]);
  useGameStore.setState({ paused: true });
  const before = latest().states.length;
  useStage.setState({ stage: 'start' });
  assert.equal(room.localStatus(), 'workshop');
  assert.deepEqual(latest().states.slice(before).map(({ status }) => status), ['workshop']);
  const turn = car => useGarageStore.setState({ build: { ...DEFAULT_BUILD, car } });
  for (const car of ['s70', 'saga', 'myvi']) { turn(car); pass(300); }
  assert.equal(latest().of('profile').length, 0);
  pass(700);
  assert.equal(latest().of('profile').length, 1);
  turn('saga');
  room.sendRace({ t: 'race-answer', id: 1, join: true });
  assert.deepEqual(latest().sent.slice(-2).map(({ t }) => t), ['profile', 'race-answer'], 'the server knows the car before the answer');
  pass(1500);
  assert.equal(latest().of('profile').length, 2);
  turn('axia');
  useStage.setState({ stage: 'drive' });
  assert.equal(latest().of('profile').length, 3, 'nothing waits on the road');
});
