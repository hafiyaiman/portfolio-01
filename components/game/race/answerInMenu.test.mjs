import test from 'node:test';
import assert from 'node:assert/strict';

const store = () => ({ getItem: () => null, setItem() {} });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
const { useGarageStore } = await import('../garage/useGarageStore.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useStage } = await import('../ui/stage.ts');
const { openScreen, closeScreens, useMenu } = await import('../ui/menuStore.ts');
const { useRaceStore } = await import('./useRaceStore.ts');
const { answerInMenu } = await import('./answerInMenu.ts');

const ask = (kind = 'time', more = {}) => useRaceStore.setState({ race: { id: 9, kind, route: 'full', phase: 'joining', by: 'Ali', closes: 0, go: 0, racers: [], ...more }, offer: null, own: null, answered: false, resultOpen: false });
const answered = () => useRaceStore.getState().answered;
test.beforeEach(() => {
  useRoomStore.setState({ status: 'joined' });
  useStage.setState({ stage: 'drive', waiting: false });
  useGameStore.setState({ paused: true });
  useGarageStore.setState(({ build }) => ({ build: { ...build, car: 'myvi' } }));
  closeScreens();
  ask();
});

test('J joins from pause, closes the menus and drives on', () => {
  openScreen('settings');
  assert.equal(answerInMenu('KeyJ', false), true);
  assert.deepEqual([answered(), useGameStore.getState().paused, useMenu.getState().stack], [true, false, []]);
});

test('J from Home goes back to the road', () => {
  useStage.setState({ stage: 'start', waiting: true });
  openScreen('leaderboard');
  assert.equal(answerInMenu('KeyJ', false), true);
  assert.deepEqual([answered(), useStage.getState().stage, useGameStore.getState().paused, useMenu.getState().stack], [true, 'drive', false, []]);
});

test('N declines and leaves the menu as it is', () => {
  openScreen('settings');
  assert.equal(answerInMenu('KeyN', false), true);
  assert.deepEqual([answered(), useGameStore.getState().paused, useMenu.getState().stack], [true, true, ['settings']]);
});

test('letters in a field and keys without a question answer nothing', () => {
  for (const code of ['KeyJ', 'KeyN']) assert.equal(answerInMenu(code, true), false);
  assert.equal(answerInMenu('KeyR', false), false);
  assert.equal(answered(), false);
  useRaceStore.setState({ answered: true });
  assert.equal(answerInMenu('KeyJ', false), false);
  assert.equal(useGameStore.getState().paused, true);
});

test('nobody can join while the connection is lost', () => {
  useRoomStore.setState({ status: 'reconnecting' });
  assert.equal(answerInMenu('KeyJ', false), false);
  assert.deepEqual([answered(), useGameStore.getState().paused], [false, true]);
});

test('a car that cannot drift joins a drift race in the S15', () => {
  ask('drift');
  answerInMenu('KeyJ', false);
  assert.equal(useGarageStore.getState().build.car, 's15');
});

test('in a menu K turns to another car of the class and stays there', () => {
  ask('time', { cls: 'S' });
  openScreen('settings');
  assert.equal(answerInMenu('KeyK', true), false, 'a letter in a field');
  assert.equal(answerInMenu('KeyK', false), true);
  assert.deepEqual([answered(), useGameStore.getState().paused, useMenu.getState().stack], [false, true, ['settings']]);
  const { offer } = useRaceStore.getState();
  answerInMenu('KeyJ', false);
  const { build } = useGarageStore.getState();
  assert.deepEqual({ car: build.car, setup: build.setups[build.car] }, offer);
  ask('time');
  assert.equal(answerInMenu('KeyK', false), false);
});
