import test from 'node:test';
import assert from 'node:assert/strict';

const saved = new Map([['genting_drift_start', 'gohtong']]);
const store = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store, sessionStorage: store,
});
const { START_POINTS } = await import('../environment/route.ts');
const { START_ORDER, useGameStore } = await import('../stores/useGameStore.ts');
const { useRaceStore } = await import('../race/useRaceStore.ts');
const { startRace } = await import('../race/raceControl.ts');
const { pauseButtons, pauseGroups, restartAt, restartRace, turnStart } = await import('./pauseButtons.ts');
const { START_NAMES } = await import('./startNames.ts');
const game = useGameStore.getState;

test('what pause offers', () => {
  const free = ['resume', 'race', 'fun', 'friends', 'recover', 'restart', 'car', 'settings', 'home'];
  for (const [view, solo, buttons] of [
    [null, true, free], [null, false, free], ['result', true, free], ['result', false, free],
    ['racing', true, ['resume', 'restart-race', 'recover', 'leave', 'settings']],
    ['racing', false, ['resume', 'recover', 'leave', 'friends', 'settings']],
    ['waiting', false, ['resume', 'recover', 'leave', 'friends', 'settings']],
    ['asking', false, ['join', ...free]],
  ]) assert.deepEqual(pauseButtons({ view, solo }), buttons, `${view} ${solo}`);
  assert.deepEqual(pauseButtons({ view: null, solo: true, saman: true }), ['resume', 'race', 'fun', 'friends', 'recover', 'restart', 'car', 'saman', 'settings', 'home']);
});

test('free drive has its buttons in groups, and no button is lost', () => {
  const [, ...rest] = pauseButtons({ view: null, solo: true }), groups = pauseGroups(rest, 'Race options');
  assert.deepEqual(groups.map(({ title }) => title), ['Play something else', 'This drive', null]);
  assert.deepEqual(groups.flatMap(({ buttons }) => buttons), rest);
  assert.ok(groups[0].buttons.includes('fun'));
});

test('in the middle of a race or a mode, Fun Play waits and one title stands over all', () => {
  for (const now of [{ view: 'racing' }, { view: null, hunted: true }, { view: null, tandem: 'computer' }, { view: null, tandem: 'friend' }]) {
    const [, ...rest] = pauseButtons({ solo: true, ...now });
    assert.ok(!rest.includes('fun'));
    assert.deepEqual(pauseGroups(rest, 'Options'), [{ title: 'Options', buttons: rest }]);
  }
});

test('the start points have the names of the route, and go round', () => {
  for (const start of START_ORDER) assert.equal(START_NAMES[start], START_POINTS[start].label);
  assert.deepEqual([turnStart('resort', 1), turnStart('resort', -1), turnStart('papanSuhu', 1)], ['papanSuhu', 'gohtong', 'sempah']);
});

test('only Restart changes the start point, and begins there without a score', () => {
  useGameStore.setState({ paused: true, score: 700 });
  const { resetId } = game();
  turnStart(game().startPoint, 1);
  assert.deepEqual([game().startPoint, game().score, saved.get('genting_drift_start')], ['gohtong', 700, 'gohtong']);
  restartAt('resort');
  assert.deepEqual([game().runStart, game().startPoint, game().resetId, game().paused, game().score, saved.get('genting_drift_start')], ['resort', 'resort', resetId + 1, false, 0, 'resort']);
});

test('Restart race begins the same race from its line', () => {
  startRace('time', 'half', 'wet');
  useRaceStore.setState(({ race }) => ({ race: { ...race, phase: 'racing' } }));
  const { id } = useRaceStore.getState().race;
  restartRace();
  const { race, own } = useRaceStore.getState();
  assert.deepEqual([race.kind, race.route, race.road, race.phase, own], ['time', 'half', 'wet', 'countdown', 0]);
  assert.notEqual(race.id, id);
});
