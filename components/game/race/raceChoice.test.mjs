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
const { chooseClass, openRace, setupsShown, shownCar, shownClass, shownRide, startChosen, turnCar, turnSetup, useRaceChoice } = await import('./raceChoice.ts');

const choice = () => useRaceChoice.getState(), build = () => useGarageStore.getState().build, race = () => useRaceStore.getState().race;
const mine = { ...DEFAULT_BUILD, car: 'myvi', paint: '#123456', setups: { ...DEFAULT_BUILD.setups, s15: 'stock' } };
test.beforeEach(() => {
  useGarageStore.setState({ build: mine });
  useRoomStore.setState({ status: 'solo', classes: false });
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
  assert.equal(startChosen({ kind: 'time', car: 'saga', setup: 'modded', cls: null }, 'sprint'), 'started');
  assert.deepEqual([useStage.getState().stage, build().car, race().route, useMenu.getState().stack], ['drive', 'saga', 'sprint', []]);
});

test('a race that cannot start changes nothing', () => {
  useRoomStore.setState({ status: 'reconnecting' });
  assert.equal(startChosen({ kind: 'time', car: 'saga', setup: 'modded', cls: null }, 'full'), 'offline');
  useRoomStore.setState({ status: 'joined' });
  useRaceStore.setState({ race: { id: 3, kind: 'time', route: 'full', phase: 'racing', racers: [] } });
  assert.equal(startChosen({ kind: 'time', car: 'saga', setup: 'modded', cls: null }, 'full'), 'busy');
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
  startChosen({ kind: 'time', car: 'myvi', setup: 'modded', road: 'wet', cls: null }, 'full');
  assert.equal(race().road, 'wet');
  useRaceStore.setState({ race: null, own: null });
  useStage.setState({ stage: 'start' });
  startChosen({ kind: 'time', car: 'myvi', setup: 'modded', road: 'wet', cls: null }, 'half');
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

const ride = () => { const { car, setup } = choice(); return [car, setup]; };

test('a class brings the nearest car that fits, and Open brings back the own one', () => {
  assert.deepEqual([ride(), choice().cls], [['myvi', 'modded'], null]);
  chooseClass('C');
  assert.deepEqual([ride(), choice().cls], [['myvi', 'stock'], 'C']);
  chooseClass(null);
  assert.deepEqual([ride(), choice().cls], [['myvi', 'modded'], null]);
  assert.equal(build(), mine, 'nothing counts before Start race');
});

test('a look at the other classes does not lose the car', () => {
  const seen = ['S', 'A', 'B', 'C', 'B'].map(cls => { chooseClass(cls); return ride().join(' '); });
  assert.deepEqual(seen, ['s15 modded', 's15 drift', 'myvi modded', 'myvi stock', 'myvi modded']);
  while (choice().car !== 'saga') turnCar(1);
  chooseClass('A');
  chooseClass('B');
  assert.deepEqual(ride(), ['saga', 'modded'], 'the one chosen last');
  chooseClass('S');
  chooseClass(null);
  assert.deepEqual(ride(), ['saga', 'modded'], 'open to all brings it back too');
});

test('cars and setups turn through those of the class only', () => {
  chooseClass('S');
  const seen = Array.from({ length: 4 }, () => { const now = ride(); turnCar(1); return now.join(' '); });
  assert.deepEqual([...new Set(seen)].sort(), ['civic modded', 's15 modded', 'satria modded']);
  assert.deepEqual(setupsShown(choice()), ['modded']);
  turnSetup(1);
  assert.equal(choice().setup, 'modded');
  turnCar(-1);
  assert.deepEqual([...new Set(seen)].includes(ride().join(' ')), true);
});

test('in Open each car comes with its own setup, and every setup can be chosen', () => {
  while (choice().car !== 's15') turnCar(1);
  assert.equal(choice().setup, 'stock', 'as it was last built');
  const seen = Array.from({ length: 3 }, () => { turnSetup(1); return choice().setup; });
  assert.deepEqual(seen, ['modded', 'drift', 'stock']);
  turnSetup(-1);
  assert.equal(choice().setup, 'drift');
});

test('a drift race has no class and its own choice of setup', () => {
  chooseClass('C');
  useRaceChoice.setState({ kind: 'drift' });
  assert.deepEqual([shownClass(choice()), shownRide(choice())], [null, { car: 's15', setup: 'stock' }]);
  turnSetup(1);
  assert.deepEqual(shownRide(choice()), { car: 's15', setup: 'modded' });
  useRaceChoice.setState({ kind: 'time' });
  assert.deepEqual([shownClass(choice()), ride()], ['C', ['myvi', 'stock']]);
  useRaceChoice.setState({ kind: 'drift' });
  startChosen(choice(), 'full');
  assert.deepEqual([build().car, build().setups.s15, race().cls], ['s15', 'modded', undefined]);
});

test('car, setup and class go along, from the road and from Home', () => {
  chooseClass('C');
  const { resetId } = useGameStore.getState();
  assert.equal(startChosen(choice(), 'full'), 'started');
  assert.deepEqual([build().car, build().setups.myvi, race().cls, useGameStore.getState().resetId], ['myvi', 'stock', 'C', resetId + 1]);
  useRaceStore.setState({ race: null, own: null });
  useGarageStore.setState({ build: mine });
  useStage.setState({ stage: 'start' });
  assert.equal(startChosen(choice(), 'half'), 'started');
  assert.deepEqual([build().car, build().setups.myvi, race().cls, race().route], ['myvi', 'stock', 'C', 'half']);
});

test('in a room the class waits with the race until the road is there', () => {
  useRoomStore.setState({ status: 'joined', classes: true });
  useStage.setState({ stage: 'start' });
  chooseClass('A');
  startChosen(choice(), 'half');
  assert.equal(useStage.getState().wish.cls, 'A');
});

test('a room that knows no classes has open races only', () => {
  chooseClass('C');
  useRoomStore.setState({ status: 'joined', classes: false });
  assert.equal(shownClass(choice()), null);
  startChosen(choice(), 'half');
  useStage.setState({ stage: 'start' });
  startChosen(choice(), 'half');
  assert.equal('cls' in useStage.getState().wish, false);
});

test('Race opens for all, or for the class of the race just driven', () => {
  chooseClass('B');
  openRace();
  assert.equal(choice().cls, null);
  openRace({ cls: 'C' });
  assert.deepEqual([choice().cls, ride()], ['C', ['myvi', 'stock']]);
  openRace({ kind: 'drift', cls: 'C' });
  assert.equal(choice().cls, null);
});
