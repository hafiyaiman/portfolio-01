import test from 'node:test';
import assert from 'node:assert/strict';

const store = () => ({ getItem: () => null, setItem() {} });
Object.assign(globalThis, {
  window: Object.assign(new EventTarget(), { location: { href: 'https://example.com/game' } }), history: { state: null, replaceState() {} },
  document: Object.assign(new EventTarget(), { hidden: false }), localStorage: store(), sessionStorage: store(),
});
const { DEFAULT_BUILD } = await import('../garage/catalog.ts');
const { useGarageStore } = await import('../garage/useGarageStore.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useStage } = await import('../ui/stageStore.ts');
const { backScreen, closeScreens, openScreen, useMenu } = await import('../ui/menuStore.ts');
const { useRaceStore } = await import('./useRaceStore.ts');
const { useWeatherStore } = await import('../weather/useWeatherStore.ts');
const { openRace, shownCar, startChosen, turnCar, useRaceChoice } = await import('./raceChoice.ts');

const choice = () => useRaceChoice.getState(), build = () => useGarageStore.getState().build, race = () => useRaceStore.getState().race;
const mine = { ...DEFAULT_BUILD, car: 'myvi', paint: '#123456', setups: { ...DEFAULT_BUILD.setups, s15: 'stock' } };
test.beforeEach(() => {
  useGarageStore.setState({ build: mine });
  useRoomStore.setState({ status: 'solo' });
  useRaceStore.setState({ race: null, own: null, resultOpen: false });
  useStage.setState({ stage: 'drive', wish: null });
  useGameStore.setState({ paused: true });
  useRaceChoice.setState({ kind: 'time' });
  useWeatherStore.setState({ choice: 'clear' });
  closeScreens();
  openRace();
});

test('a drift race is driven in the S15, and turning back brings the chosen car', () => {
  assert.equal(shownCar(choice()), 'myvi');
  turnCar(1);
  const other = shownCar(choice());
  assert.notEqual(other, 'myvi');
  useRaceChoice.setState({ kind: 'drift' });
  assert.equal(shownCar(choice()), 's15');
  useRaceChoice.setState({ kind: 'time' });
  assert.equal(shownCar(choice()), other);
  assert.equal(build(), mine, 'nothing counts before Start race');
});

test('a look at the leaderboard keeps the choice, opening Race again begins with the own car', () => {
  turnCar(1);
  const { car } = choice();
  openScreen('leaderboard');
  backScreen();
  assert.equal(choice().car, car);
  closeScreens();
  openRace();
  assert.equal(choice().car, 'myvi');
});

test('on the road the race begins in the chosen car, whose setup is kept', () => {
  const { resetId } = useGameStore.getState();
  useRaceChoice.setState({ kind: 'drift' });
  assert.equal(startChosen(choice(), 'half'), 'started');
  assert.deepEqual([build().car, build().setups.s15, race().kind, race().route], ['s15', 'stock', 'drift', 'half']);
  assert.deepEqual([useGameStore.getState().resetId, useGameStore.getState().paused, useMenu.getState().stack], [resetId + 1, false, []]);
});

test('Kelam Kabut is raced round the resort in any car, and the route for the other events is kept', () => {
  useRaceStore.setState({ route: 'half' });
  turnCar(1);
  useRaceChoice.setState({ kind: 'pack' });
  const { car } = choice();
  assert.equal(shownCar(choice()), car);
  assert.equal(startChosen(choice(), 'half'), 'started');
  assert.deepEqual([race().kind, race().route, build().car, useRaceStore.getState().route], ['pack', 'loop', car, 'half']);
  useRaceStore.setState({ race: null, own: null });
  useStage.setState({ stage: 'start' });
  startChosen(choice(), 'half');
  assert.equal(race().route, 'loop', 'from Home too');
});

test('the same car is not built again', () => {
  const { resetId } = useGameStore.getState();
  startChosen(choice(), 'full');
  assert.deepEqual([useGameStore.getState().resetId, build()], [resetId, mine]);
});

test('from Home the road comes first', () => {
  useStage.setState({ stage: 'start' });
  assert.equal(startChosen({ kind: 'time', car: 'saga' }, 'sprint'), 'started');
  assert.deepEqual([useStage.getState().stage, build().car, race().route, useMenu.getState().stack], ['drive', 'saga', 'sprint', []]);
});

test('a race that cannot start changes nothing', () => {
  useRoomStore.setState({ status: 'reconnecting' });
  assert.equal(startChosen({ kind: 'time', car: 'saga' }, 'full'), 'offline');
  useRoomStore.setState({ status: 'joined' });
  useRaceStore.setState({ race: { id: 3, kind: 'time', route: 'full', phase: 'racing', racers: [] } });
  assert.equal(startChosen({ kind: 'time', car: 'saga' }, 'full'), 'busy');
  assert.deepEqual([build(), useGameStore.getState().paused, useMenu.getState().stack], [mine, true, ['race']]);
});

test('Race opens on the road there is now, and a road that was switched stays', () => {
  assert.equal(choice().road, 'dry');
  for (const [weather, road] of [['drizzle', 'wet'], ['storm', 'wet'], ['kabus', 'dry'], ['haze', 'dry']]) {
    useWeatherStore.setState({ choice: weather });
    openRace();
    assert.equal(choice().road, road, weather);
  }
  useRaceChoice.setState({ road: 'wet' });
  useWeatherStore.setState({ choice: 'clear' });
  openScreen('leaderboard');
  backScreen();
  assert.equal(choice().road, 'wet');
  openRace({ road: 'wet' });
  assert.equal(choice().road, 'wet', 'the race just driven');
});

test('real rain makes it wet too, for as long as the road is', () => {
  const now = Date.now(), side = { temperature: 15, humidity: 95, lowCloud: 90, visibility: 5000 };
  const rained = Array.from({ length: 12 }, (_, i) => ({ at: now - (11 - i) * 900_000, mm: 3, storm: false }));
  useWeatherStore.setState({ choice: 'real', pretend: { now, weather: { at: now, top: side, foot: side, cloud: 95, rain: rained, dust: 5 } } });
  openRace();
  const { road } = choice();
  useWeatherStore.setState({ pretend: null });
  assert.equal(road, 'wet');
});

test('the chosen road goes along, from the road and from Home', () => {
  startChosen({ kind: 'time', car: 'myvi', road: 'wet' }, 'full');
  assert.equal(race().road, 'wet');
  useRaceStore.setState({ race: null, own: null });
  useStage.setState({ stage: 'start' });
  startChosen({ kind: 'time', car: 'myvi', road: 'wet' }, 'half');
  assert.deepEqual([race().route, race().road], ['half', 'wet']);
});

test('Kelam Kabut opens on its own screen in Fun Play, and Race never on it', () => {
  closeScreens();
  openScreen('fun');
  openRace({ kind: 'pack' });
  assert.deepEqual([choice().kind, useMenu.getState().stack], ['pack', ['fun', 'pack']]);
  closeScreens();
  openRace();
  assert.deepEqual([choice().kind, useMenu.getState().stack], ['time', ['race']]);
  useRaceChoice.setState({ kind: 'drift' });
  openRace();
  assert.equal(choice().kind, 'drift', 'the event last driven');
});
