import test from 'node:test';
import assert from 'node:assert/strict';
import { START_POINTS } from '../environment/route.ts';

const saved = new Map([['genting_drift_start', 'gohtong']]);
globalThis.window = { dispatchEvent() {} };
globalThis.localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
const { losesRun, START_ORDER, useGameStore } = await import('./useGameStore.ts');
const { startPointRow } = await import('../ui/startPointRow.ts');
const store = () => useGameStore.getState();

test('the saved start is used from the first run', () => {
  assert.equal(store().startPoint, 'gohtong');
  assert.equal(store().runStart, 'gohtong');
});

test('the menu offers the starts of the route, Genting Sempah first', () => {
  assert.deepEqual([...START_ORDER], Object.keys(START_POINTS));
  for (const start of START_ORDER) assert.equal(startPointRow(start, start, () => {}).value, START_POINTS[start].label);
});

test('the row steps through the starts and wraps round', () => {
  const chosen = [], row = startPointRow('resort', 'resort', start => chosen.push(start));
  row.next(); row.prev();
  assert.deepEqual(chosen, ['papanSuhu', 'gohtong']);
  startPointRow('papanSuhu', 'papanSuhu', start => chosen.push(start)).next();
  assert.equal(chosen[2], 'sempah');
  assert.notEqual(startPointRow('resort', 'sempah', () => {}).help, row.help, 'says when the car will move');
});

test('another start is saved, and the car moves there when driving resumes', () => {
  store().setPaused(true);
  const { resetId } = store();
  useGameStore.setState({ score: 500 });
  store().setStartPoint('resort');
  assert.equal(saved.get('genting_drift_start'), 'resort');
  assert.deepEqual([store().resetId, store().runStart, store().paused], [resetId, 'gohtong', true]);
  store().setPaused(false);
  assert.deepEqual([store().resetId, store().runStart, store().paused, store().score], [resetId + 1, 'resort', false, 0]);
});

test('choosing the current start again keeps the run', () => {
  store().setPaused(true);
  const { resetId } = store();
  store().setStartPoint('sempah');
  store().setStartPoint('resort');
  store().setPaused(false);
  assert.equal(store().resetId, resetId);
});

test('restart goes to the chosen start, recovering stays on this run', () => {
  store().setPaused(true);
  store().setStartPoint('sempah');
  const { resetId, softResetId } = store();
  store().resetInPlace();
  assert.deepEqual([store().resetId, store().softResetId, store().startPoint, store().paused], [resetId, softResetId + 1, 'resort', false]);
  store().setStartPoint('sempah');
  store().reset();
  assert.equal(store().runStart, 'sempah');
});

test('a new start asks first when a score or a long drive would be lost', () => {
  store().reset();
  const other = store().runStart === 'resort' ? 'sempah' : 'resort', { runStart, resetId } = store();
  const asks = (score, fromStart) => { useGameStore.setState({ score, fromStart }); return losesRun(store()); };
  assert.equal(asks(500, 5000), false, 'the start is unchanged');
  store().setPaused(true);
  store().setStartPoint(other);
  assert.deepEqual([asks(0, 0), asks(0, 20), asks(1, 0), asks(0, 400)], [false, false, true, true]);
  store().keepRun();
  assert.deepEqual([store().startPoint, saved.get('genting_drift_start'), store().fromStart, store().paused], [runStart, runStart, 400, true]);
  store().setPaused(false);
  assert.equal(store().resetId, resetId);
});
