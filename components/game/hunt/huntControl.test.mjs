import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map(), store = () => ({ getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
const { useGarageStore } = await import('../garage/useGarageStore.ts');
const { raceKey } = await import('../race/useRaceKeys.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { endHunt, goAgain, hunt, leaveHunt, setGentle, startHunt, useHuntStore } = await import('./huntControl.ts');
const { readHunt } = await import('./huntSaves.ts');

const state = useHuntStore.getState, first = state(), build = useGarageStore.getState().build;
test.beforeEach(() => {
  leaveHunt();
  stored.clear();
  useHuntStore.setState(first, true);
  useGarageStore.setState({ build });
  useGameStore.setState({ paused: false });
});
const escape = (night, seconds = 180) => {
  assert.equal(startHunt(night), true);
  hunt.seconds = seconds;
  endHunt('escaped');
};

test('a locked night does not start', () => {
  assert.equal(startHunt(2), false);
  assert.equal(state().view, 'off');
});

test('the night that has just opened is next, once', () => {
  escape(1);
  assert.deepEqual([state().night, state().opened, state().newBest], [1, 2, true]);
  assert.equal(goAgain(), true);
  assert.deepEqual([state().night, state().opened], [2, null]);
  assert.equal(goAgain(), true);
  assert.equal(state().night, 2);
});

test('without a night the same one starts again', () => {
  escape(1);
  assert.equal(startHunt(), true);
  assert.deepEqual([state().night, state().opened], [1, null]);
});

test('J on the result starts the night that has just opened, N leaves', () => {
  for (const [code, view, night] of [['KeyJ', 'starting', 2], ['KeyN', 'off', 1]]) {
    useHuntStore.setState(first, true);
    escape(1);
    hunt.endedAt = -Infinity;
    assert.equal(raceKey(code), true);
    assert.deepEqual([state().view, state().night], [view, night]);
  }
});

test('an escape without storage still opens the next night', () => {
  const { localStorage } = globalThis;
  globalThis.localStorage = { getItem: () => null, setItem() { throw new Error('blocked'); } };
  try {
    escape(1);
    assert.equal(startHunt(2), true);
  } finally { globalThis.localStorage = localStorage; }
});

test('the time belongs to the car that was driven', () => {
  useGarageStore.setState({ build: { ...build, car: 'myvi' } });
  escape(1, 200);
  assert.deepEqual(state().saves.best[1], { myvi: 200 });
  assert.deepEqual(readHunt(), state().saves);
});

test('being caught keeps how close it was', () => {
  const caught = left => { startHunt(1); hunt.left = left; endHunt('caught'); return state().closest; };
  assert.deepEqual([caught(640), caught(900), caught(500)], [true, false, true]);
  assert.deepEqual([readHunt().nearest, state().opened, state().newBest], [{ 1: 500 }, null, false]);
  startHunt();
  assert.equal(state().closest, false);
  endHunt('escaped');
  assert.equal(state().closest, false);
});

test('only the first escape of a night is the first', () => {
  const firsts = [[1, 180], [1, 170], [2, 180]].map(([night, seconds]) => { escape(night, seconds); return state().firstTime; });
  assert.deepEqual(firsts, [true, false, true]);
  startHunt(3);
  assert.equal(state().firstTime, false);
  endHunt('caught');
  assert.equal(state().firstTime, false);
});

test('only the car itself says that it is on the road, so a start again does not wait for it', () => {
  assert.equal(hunt.mounted, false);
  startHunt(1);
  assert.equal(hunt.mounted, false);
  hunt.mounted = true;
  endHunt('caught');
  startHunt();
  assert.equal(hunt.mounted, true);
  hunt.mounted = false;
});

test('gentle is remembered', () => {
  setGentle(true);
  assert.deepEqual([state().saves.gentle, readHunt().gentle], [true, true]);
});
