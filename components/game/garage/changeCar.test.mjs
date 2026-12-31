import test from 'node:test';
import assert from 'node:assert/strict';

const store = () => ({ getItem: () => null, setItem() {} });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
const { net, createRoom, leaveRoom } = await import('../multiplayer/connection.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { carPlace } = await import('../physics/carBody.ts');
const { useRaceStore } = await import('../race/useRaceStore.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { openScreen, closeScreens, useMenu } = await import('../ui/menuStore.ts');
const { useStage } = await import('../ui/stageStore.ts');
const { DEFAULT_BUILD, PAINTS } = await import('./catalog.ts');
const { changeCar, saveBuild } = await import('./changeCar.ts');
const { fitRide } = await import('./fitCar.ts');
const { useGarageStore } = await import('./useGarageStore.ts');
const game = useGameStore.getState, build = () => useGarageStore.getState().build;

test.beforeEach(() => {
  closeScreens();
  openScreen('car');
  carPlace.read = () => ({ distance: 7000, direction: -1 });
  useStage.setState({ stage: 'drive' });
  useGarageStore.setState({ build: { ...DEFAULT_BUILD, car: 'x50', paint: PAINTS[2].color } });
  useGameStore.setState({ paused: true, score: 900, speed: 80, resumeAt: null });
  useRaceStore.setState({ race: null, own: null, answered: false, resultOpen: false });
});
test.after(() => leaveRoom());

test('another car drives on at the same place with the same score and paint', () => {
  const { resetId } = game();
  assert.equal(changeCar('myvi'), true);
  assert.deepEqual([build().car, build().paint, game().resetId, game().paused, game().score, game().speed], ['myvi', PAINTS[2].color, resetId + 1, false, 900, 0]);
  assert.deepEqual([game().resumeAt, useMenu.getState().stack], [{ distance: 7000, direction: -1, score: 900 }, []]);
});

test('in a room the connection stays, and the others are told of the car', () => {
  const sent = [];
  let opened = 0, closed = 0;
  net.open = () => { opened++; return { close() { closed++; }, readyState: 1, send: text => { if (typeof text === 'string') sent.push(JSON.parse(text)); } }; };
  createRoom();
  useRoomStore.setState({ status: 'joined' });
  changeCar('saga');
  assert.deepEqual([useRoomStore.getState().status, opened, closed], ['joined', 1, 0]);
  assert.equal(sent.filter(({ t }) => t === 'profile').at(-1).build[0], '3');
});

test('no other car in a race, nor after joining one', () => {
  const race = { id: 4, kind: 'time', route: 'full', racers: [{ grid: 0, slot: 0, outcome: 'racing' }] };
  for (const phase of ['joining', 'countdown', 'racing']) {
    useRaceStore.setState({ race: { ...race, phase }, own: 0 });
    assert.equal(changeCar('myvi'), false);
    assert.deepEqual([build().car, game().paused], ['x50', true], phase);
  }
});

test('the same car with another setup is built again once, the same ride not at all', () => {
  const { resetId } = game();
  assert.equal(fitRide({ car: 'x50', setup: 'stock' }), true);
  assert.deepEqual([build().car, build().setups.x50, build().setups.myvi, game().resetId], ['x50', 'stock', 'modded', resetId + 1]);
  assert.equal(fitRide({ car: 'x50', setup: 'stock' }), false);
  assert.equal(game().resetId, resetId + 1);
});

test('from joining to the finish the workshop saves paint, parts and plate, and no other car or setup', () => {
  const inRace = { kind: 'time', route: 'full' }, mine = outcome => [{ grid: 0, slot: 0, outcome }];
  for (const race of [{ id: 4, phase: 'joining' }, { id: 4, phase: 'countdown' }, { id: 4, phase: 'racing' }, { id: -1, phase: 'countdown' }, { id: -1, phase: 'racing' }, { id: 5, phase: 'racing', kind: 'pack', route: 'loop' }]) {
    useRaceStore.setState({ race: { ...inRace, ...race, racers: mine('racing') }, own: 0 });
    const before = build(), text = JSON.stringify(race);
    assert.equal(saveBuild({ ...before, car: 'myvi' }), false, text);
    assert.equal(saveBuild({ ...before, setups: { ...before.setups, x50: before.setups.x50 === 'stock' ? 'modded' : 'stock' } }), false, text);
    assert.equal(build(), before, text);
    assert.equal(saveBuild({ ...before, paint: PAINTS[3].color, plate: `GTG ${race.id + 2}`, parts: { ...before.parts, spoiler: 1 } }), true, text);
    assert.deepEqual([build().paint, build().plate, build().parts.spoiler], [PAINTS[3].color, `GTG ${race.id + 2}`, 1]);
  }
  // Others still drive, and this player has finished.
  useRaceStore.setState({ race: { ...inRace, id: 4, phase: 'racing', racers: mine('finished') }, own: 0 });
  assert.equal(saveBuild({ ...build(), car: 'myvi' }), true);
  assert.equal(build().car, 'myvi');
});
