import test from 'node:test';
import assert from 'node:assert/strict';

const store = () => ({ getItem: () => null, setItem() {} });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
const { net, leaveRoom } = await import('../multiplayer/connection.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useGarageStore } = await import('../garage/useGarageStore.ts');
const { useRaceStore } = await import('../race/useRaceStore.ts');
const { leaveHunt, useHuntStore } = await import('../hunt/huntControl.ts');
const { continueDriving, driveToHunt, driveToRace, goHome, grantWish, homeLead, hostOnline, joinOnline, openStage, openWorkshop, playSolo, roomCodeIn, useStage } = await import('./stage.ts');

const { closeScreens, openScreen, useMenu } = await import('./menuStore.ts');
const CODE = 'abcdefghjkmn';
let opened;
net.open = url => { opened = url; return { close() {}, readyState: 0 }; };
test.beforeEach(() => { closeScreens(); leaveRoom(); leaveHunt(); opened = null; useStage.setState({ stage: 'opening', joining: false, waiting: false, wish: null }); useGameStore.setState({ paused: false, score: 0, resumeAt: null }); useRaceStore.setState({ race: null, own: null, resultOpen: false }); });
test.after(() => leaveRoom());

test('the game opens with the start screen, an invitation goes straight to its room', () => {
  openStage(false);
  assert.equal(useStage.getState().stage, 'start');
  openStage(true);
  assert.equal(useStage.getState().stage, 'drive');
});

test('solo drives off without a room', () => {
  useGameStore.setState({ paused: true });
  playSolo();
  assert.deepEqual([useStage.getState().stage, useGameStore.getState().paused, useRoomStore.getState().status, opened], ['drive', false, 'solo', null]);
});

test('a new room waits in the menu, where the room code is', () => {
  hostOnline();
  assert.deepEqual([useStage.getState().stage, useStage.getState().joining, useGameStore.getState().paused, useRoomStore.getState().status], ['drive', false, true, 'connecting']);
  assert.deepEqual(useMenu.getState().stack, ['friends']);
});

test('a friend drives off once the room answers', () => {
  assert.equal(joinOnline(`https://example.com/game?room=${CODE}`), true);
  assert.ok(opened.endsWith(`/room/${CODE}`));
  assert.deepEqual([useStage.getState().stage, useStage.getState().joining, useGameStore.getState().paused], ['drive', true, true]);
});

test('an incomplete link stays on the start screen', () => {
  openStage(false);
  for (const text of ['', 'hello', 'https://example.com/game', 'https://example.com/game?room=abc']) assert.equal(joinOnline(text), false);
  assert.deepEqual([useStage.getState().stage, opened], ['start', null]);
});

test('the room is found however the link was copied', () => {
  for (const text of [CODE, ` ${CODE}\n`, `https://example.com/game?room=${CODE}`, `example.com/game?x=1&room=${CODE}#top`, `Come drive! https://example.com/game?room=${CODE} now`])
    assert.equal(roomCodeIn(text), CODE, text);
  assert.equal(roomCodeIn(`https://example.com/game?room=${CODE}x`), null);
});

test('a short code is found however it was typed', () => {
  for (const text of ['kim2xp', 'KIM2XP', ' KIM 2XP ', 'kim-2xp', 'K1M 2XP', 'klm2xp', 'https://example.com/game?room=kim2xp']) assert.equal(roomCodeIn(text), 'kim2xp', text);
  for (const text of ['kim2x', 'kim2xpp', 'k0m2xp']) assert.equal(roomCodeIn(text), null, text);
});

test('going home keeps the run, and continuing goes back to it', () => {
  const place = { distance: 4200, direction: 1, score: 1500 };
  playSolo();
  useGameStore.setState({ score: 1500, resumeAt: place });
  goHome();
  assert.deepEqual([useStage.getState().stage, useStage.getState().waiting, useGameStore.getState().paused, useGameStore.getState().score], ['start', true, true, 1500]);
  assert.equal(useGameStore.getState().resumeAt, place);
  continueDriving();
  assert.deepEqual([useStage.getState().stage, useStage.getState().waiting, useGameStore.getState().paused, useGameStore.getState().score], ['drive', false, false, 1500]);
  assert.equal(useGameStore.getState().resumeAt, place);
});

test('the workshop opens from pause and goes back to the road, with the place, the score and the room', () => {
  const place = { distance: 4200, direction: 1, score: 1500 };
  hostOnline();
  useRoomStore.setState({ status: 'joined' });
  useGameStore.setState({ score: 1500, resumeAt: place });
  openWorkshop();
  assert.deepEqual([useGarageStore.getState().open, useStage.getState().stage, useGameStore.getState().paused], [true, 'drive', true]);
  useGarageStore.getState().setOpen(false);
  assert.deepEqual([useGameStore.getState().paused, useMenu.getState().stack], [true, ['friends']], 'back in the menu');
  continueDriving();
  assert.deepEqual([useGameStore.getState().paused, useMenu.getState().stack, useGameStore.getState().score, useGameStore.getState().resumeAt, useRoomStore.getState().status], [false, [], 1500, place, 'joined']);
});

test('going home keeps the room, and a run goes on alone whatever became of the room', () => {
  hostOnline();
  useRoomStore.setState({ status: 'joined' });
  goHome();
  assert.equal(useRoomStore.getState().status, 'joined');
  for (const change of [leaveRoom, () => useRoomStore.setState({ status: 'reconnecting' }), () => useRoomStore.setState({ status: 'full' })]) {
    change();
    continueDriving();
    assert.deepEqual([useStage.getState().stage, useGameStore.getState().paused], ['drive', false]);
    goHome();
  }
});

test('a finished race is put away on the way home', () => {
  playSolo();
  useRaceStore.setState({ race: { id: -1, kind: 'time', route: 'full', phase: 'finished', racers: [] }, own: 0, resultOpen: true });
  goHome();
  assert.equal(useRaceStore.getState().resultOpen, false);
});

test('alone a race from home starts at once', () => {
  openStage(false);
  driveToRace({ kind: 'time', route: 'sprint' });
  const { race } = useRaceStore.getState();
  assert.deepEqual([race.kind, race.route, race.phase, useStage.getState().stage, useStage.getState().wish, useGameStore.getState().paused], ['time', 'sprint', 'countdown', 'drive', null, false]);
});

test('in a room the others are asked once the road is there', () => {
  const sent = [];
  net.open = () => ({ close() {}, readyState: 1, send: text => sent.push(JSON.parse(text)) });
  hostOnline();
  useRoomStore.setState({ status: 'joined' });
  goHome();
  driveToRace({ kind: 'time', route: 'half', road: 'wet' });
  const races = () => sent.filter(({ t }) => t === 'race-start');
  assert.deepEqual([useStage.getState().stage, useStage.getState().wish, races()], ['drive', { kind: 'time', route: 'half', road: 'wet' }, []]);
  grantWish();
  grantWish();
  assert.deepEqual([useStage.getState().wish, races()], [null, [{ t: 'race-start', kind: 'time', route: 'half', road: 'wet' }]]);
});

test('a race that somebody else began meanwhile stands', () => {
  hostOnline();
  useRoomStore.setState({ status: 'joined' });
  goHome();
  driveToRace({ kind: 'time', route: 'half' });
  const race = { id: 4, kind: 'drift', route: 'full', phase: 'joining', racers: [] };
  useRaceStore.setState({ race });
  grantWish();
  assert.deepEqual([useStage.getState().wish, useRaceStore.getState().race], [null, race]);
});

test('Home says whether a run waits', () => {
  assert.deepEqual(homeLead({ waiting: false, startPoint: 'gohtong' }), { title: 'Drive', text: 'Free drive from Gohtong Jaya.' });
  assert.deepEqual(homeLead({ waiting: true, startPoint: 'gohtong' }), { title: 'Continue driving', text: 'Your place and score are kept.' });
});

test('Home opens at its buttons, whatever was open in pause', () => {
  playSolo();
  openScreen('settings');
  goHome();
  assert.deepEqual(useMenu.getState().stack, []);
});

test('a race asked for on Home is still asked for after a lost connection', () => {
  const sent = [];
  net.open = () => ({ close() {}, readyState: 1, send: text => sent.push(JSON.parse(text)) });
  hostOnline();
  useRoomStore.setState({ status: 'joined' });
  goHome();
  driveToRace({ kind: 'time', route: 'half' });
  useRoomStore.setState({ status: 'reconnecting' });
  grantWish();
  assert.deepEqual(useStage.getState().wish, { kind: 'time', route: 'half' });
  useRoomStore.setState({ status: 'joined' });
  grantWish();
  assert.deepEqual([useStage.getState().wish, sent.filter(({ t }) => t === 'race-start').length], [null, 1]);
});

test('the game opened anew has no screen left open', () => {
  openScreen('settings');
  openStage(false);
  assert.deepEqual(useMenu.getState().stack, []);
});

test('a night drives off and leaves no menu behind', () => {
  openStage(false);
  openScreen('hunt');
  assert.equal(driveToHunt(1), true);
  assert.deepEqual([useStage.getState().stage, useMenu.getState().stack, useHuntStore.getState().night, useHuntStore.getState().view, useGameStore.getState().paused], ['drive', [], 1, 'starting', false]);
});

test('a locked night, and a night in a room, stay in the menu', () => {
  openStage(false);
  openScreen('hunt');
  const stays = night => {
    assert.equal(driveToHunt(night), false);
    assert.deepEqual([useStage.getState().stage, useMenu.getState().stack, useHuntStore.getState().view], ['start', ['hunt'], 'off']);
  };
  stays(2);
  useRoomStore.setState({ status: 'joined' });
  stays(1);
});

test('a race for one class asked for on Home starts in a car that fits, whatever was fitted meanwhile', () => {
  const sent = [], { build } = useGarageStore.getState();
  net.open = () => ({ close() {}, readyState: 1, send: text => sent.push(JSON.parse(text)) });
  hostOnline();
  useRoomStore.setState({ status: 'joined', classes: true });
  goHome();
  driveToRace({ kind: 'time', route: 'half', road: 'dry', cls: 'C' });
  useGarageStore.setState({ build: { ...build, car: 'myvi', setups: { ...build.setups, myvi: 'modded' } } });
  grantWish();
  const [{ cls, car, setup }] = sent.filter(({ t }) => t === 'race-start');
  assert.deepEqual([cls, car, setup, useGarageStore.getState().build.setups.myvi], ['C', 'myvi', 'stock', 'stock']);
  useGarageStore.setState({ build });
});
