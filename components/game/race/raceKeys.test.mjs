import test from 'node:test';
import assert from 'node:assert/strict';
import { useGarageStore } from '../garage/useGarageStore.ts';
import { useGameStore } from '../stores/useGameStore.ts';
import { useRoomStore } from '../multiplayer/useRoomStore.ts';
import { offerIn, seesFinish, useRaceStore, viewOf } from './useRaceStore.ts';
import { onRaceKey, raceKey } from './useRaceKeys.ts';

const race = (phase, kind = 'time') => ({ id: 9, kind, phase, by: 'Ali', closes: 0, go: 0, racers: [{ grid: 0, slot: 3, name: 'Ali', progress: 60, points: 0, time: null, outcome: 'racing' }] });
const show = more => useRaceStore.setState({ race: null, own: null, answered: false, resultOpen: false, newBest: false, ...more });
const state = useRaceStore.getState;
const press = (code, more = {}) => {
  let stopped = false;
  onRaceKey({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault: () => { stopped = true; }, ...more });
  return stopped;
};
test.beforeEach(() => { useRoomStore.setState({ status: 'joined', classes: true }); useGameStore.setState({ paused: false }); show({}); });

test('J joins and N declines while a popup is open', () => {
  for (const code of ['KeyJ', 'KeyN']) {
    show({ race: race('joining') });
    assert.equal(viewOf(state()), 'asking');
    assert.equal(raceKey(code), true);
    assert.equal(state().answered, true);
    assert.equal(raceKey(code), false, 'answered once');
  }
  assert.equal(raceKey('KeyQ'), false);
});

test('N closes the result, and J waits for the others', () => {
  show({ race: { ...race('racing'), racers: [{ ...race('racing').racers[0], outcome: 'finished', time: 1 }] }, own: 0, resultOpen: true });
  assert.equal(viewOf(state()), 'result');
  assert.equal(raceKey('KeyJ'), true);
  assert.equal(state().resultOpen, true);
  assert.equal(raceKey('KeyN'), true);
  assert.equal(state().resultOpen, false);
});

test('J after a race alone starts the next one of the same kind', () => {
  useRoomStore.setState({ status: 'solo' });
  useGarageStore.setState({ build: { ...useGarageStore.getState().build, car: 's15' } });
  show({ race: { ...race('finished', 'drift'), id: -4 }, own: 0, resultOpen: true });
  raceKey('KeyJ');
  assert.deepEqual([state().race.phase, state().race.kind, state().resultOpen], ['countdown', 'drift', false]);
});

test('the keys do nothing in the menu, in a field, held down or with nothing open', () => {
  assert.equal(raceKey('KeyJ'), false);
  show({ race: race('joining') });
  useGameStore.setState({ paused: true });
  assert.equal(press('KeyJ'), false);
  useGameStore.setState({ paused: false });
  for (const more of [{ target: { tagName: 'INPUT' } }, { repeat: true }, { ctrlKey: true }]) assert.equal(press('KeyJ', more), false);
  assert.equal(state().answered, false);
  assert.equal(press('KeyJ'), true);
});

test('what the screen shows', () => {
  const mine = outcome => ({ ...race('racing'), racers: [{ ...race('racing').racers[0], outcome }] });
  for (const [more, view] of [
    [{}, null], [{ race: race('joining'), answered: true }, null], [{ race: race('joining'), own: 0, answered: true }, 'waiting'],
    [{ race: race('countdown'), own: 0 }, 'racing'], [{ race: race('racing') }, null], [{ race: mine('racing'), own: 0 }, 'racing'],
    [{ race: mine('out'), own: 0, resultOpen: true }, 'result'], [{ race: mine('out'), own: 0 }, null],
  ]) { show(more); assert.equal(viewOf(state()), view, JSON.stringify(more)); }
});

test('the car is not switched for a race that cannot start', () => {
  const build = { ...useGarageStore.getState().build, car: 's70' };
  useGarageStore.setState({ build });
  show({ race: race('finished', 'drift'), own: 0, resultOpen: true });
  useRoomStore.setState({ status: 'reconnecting' });
  raceKey('KeyJ');
  assert.equal(useGarageStore.getState().build.car, 's70');
});

test('only those in the race see the finish line, until it is over for them', () => {
  const mine = (phase, outcome) => ({ ...race(phase), racers: [{ ...race(phase).racers[0], outcome }] });
  for (const [more, seen] of [
    [{}, false], [{ race: race('joining'), own: 0 }, false],
    [{ race: race('countdown'), own: 0 }, true], [{ race: race('racing'), own: 0 }, true],
    // Driving freely while others race.
    [{ race: race('racing') }, false], [{ race: mine('racing', 'out'), own: 0 }, false],
    // It does not vanish over the car that crosses it.
    [{ race: mine('racing', 'finished'), own: 0 }, true], [{ race: mine('finished', 'finished'), own: 0, resultOpen: true }, true],
    [{ race: mine('finished', 'finished'), own: 0 }, false],
  ]) { show(more); assert.equal(seesFinish(state()), seen, JSON.stringify(more)); }
});

const drive = (car, setup) => useGarageStore.setState(({ build }) => ({ build: { ...build, car, setups: { ...build.setups, [car]: setup } } }));
const driven = () => { const { build } = useGarageStore.getState(); return [build.car, build.setups[build.car]]; };

test('K turns to another car of the class, and J joins in it', () => {
  drive('myvi', 'stock');
  show({ race: { ...race('joining'), cls: 'B' } });
  assert.deepEqual(offerIn(state()), { car: 'myvi', setup: 'modded' });
  assert.equal(press('KeyK'), true);
  const { car, setup } = offerIn(state());
  assert.notEqual(car, 'myvi');
  assert.deepEqual(driven(), ['myvi', 'stock'], 'nothing is fitted yet');
  press('KeyJ');
  assert.deepEqual([driven(), state().answered], [[car, setup], true]);
});

test('K is not heard where there is nothing to turn', () => {
  drive('myvi', 'modded');
  show({ race: { ...race('joining'), cls: 'B' } });
  assert.equal(press('KeyK'), false, 'the own car fits');
  drive('myvi', 'stock');
  show({ race: race('joining') });
  assert.equal(press('KeyK'), false, 'open to all');
  show({ race: { ...race('joining'), cls: 'B' }, answered: true });
  assert.equal(press('KeyK'), false, 'answered');
});

test('Race again asks for the same class, in the nearest car that fits', () => {
  useRoomStore.setState({ status: 'solo' });
  drive('myvi', 'modded');
  show({ race: { ...race('finished'), id: -4, cls: 'C' }, own: 0, resultOpen: true });
  raceKey('KeyJ');
  assert.deepEqual([state().race.phase, state().race.cls, driven()], ['countdown', 'C', ['myvi', 'stock']]);
});
