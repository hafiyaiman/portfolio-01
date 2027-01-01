import test from 'node:test';
import assert from 'node:assert/strict';
import { drivesLevelled, useRaceStore } from './useRaceStore.ts';

const state = (phase, outcome = 'racing', more = {}) => ({
  race: { id: 4, kind: 'pack', route: 'loop', road: 'dry', phase, racers: [{ grid: 0, slot: 0, outcome }, { grid: 1, slot: 1, outcome: 'racing' }] },
  own: 0, answered: true, resultOpen: false, newBest: false, before: null, route: 'full', ...more,
});

test('a pack race is driven in the levelled car from the countdown until the result is closed', () => {
  assert.equal(drivesLevelled(state('joining')), false);
  assert.equal(drivesLevelled(state('countdown')), true);
  assert.equal(drivesLevelled(state('racing')), true);
  assert.equal(drivesLevelled(state('racing', 'finished', { resultOpen: true })), true);
  assert.equal(drivesLevelled(state('finished', 'finished', { resultOpen: true })), true);
  assert.equal(drivesLevelled(state('finished', 'finished')), false);
});

test('nobody else drives it', () => {
  assert.equal(drivesLevelled(state('racing', 'out', { resultOpen: true })), false, 'left');
  assert.equal(drivesLevelled(state('racing', 'racing', { own: null })), false, 'not in it');
  assert.equal(drivesLevelled({ ...state('racing'), race: null }), false);
  const other = state('racing');
  assert.equal(drivesLevelled({ ...other, race: { ...other.race, kind: 'time' } }), false, 'another kind');
});

test('a notice does not wait behind a race, to be read after it', () => {
  const set = useRaceStore.setState, racing = state('racing'), notice = 'The race began without you.';
  set({ ...state('racing', 'racing', { own: null }), notice });
  assert.equal(useRaceStore.getState().notice, notice, 'nothing is shown of the race');
  set({ race: { ...racing.race, id: -1, phase: 'countdown' }, own: 0 });
  assert.equal(useRaceStore.getState().notice, null);
  set({ race: null, own: null });
  assert.equal(useRaceStore.getState().notice, null);
});
