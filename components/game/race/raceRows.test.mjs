import test from 'node:test';
import assert from 'node:assert/strict';
import { raceRows } from './raceRows.ts';

const calls = [];
const actions = { start: kind => calls.push(kind), choose: route => calls.push(route), join: () => calls.push('join'), leave: () => calls.push('leave') };
const rows = more => raceRows({ view: null, startable: true, kind: null, together: false, drifts: true, bests: {}, route: 'full', asked: null, ...more }, actions);
const labels = more => { const { first, events } = rows(more); return [first.map(row => row.label), events.map(row => row.label)]; };

test('the events with the best results', () => {
  const [, time, drift] = rows({ bests: { time: 521_200, drift: 12_480 } }).events;
  assert.deepEqual([time.label, time.note, time.help], ['Time attack', '08:41.2', 'Sempah to the resort, against the clock.']);
  assert.deepEqual([drift.label, drift.note, drift.help], ['Drift race', '12,480', 'Sempah to the resort, for the most drift points.']);
  assert.equal(rows({}).events[1].note, undefined);
  assert.match(rows({ together: true }).events[1].help, /clock\. Your friends are asked to join\.$/);
  time.run(); drift.run();
  assert.deepEqual(calls.splice(0), ['time', 'drift']);
});

test('while others race the events wait', () => {
  for (const row of rows({ startable: false }).events) { assert.deepEqual([row.unavailable, row.help], [true, 'Wait for the race to end.']); row.run(); }
  assert.deepEqual(calls, []);
});

test('in a race there is only leaving it', () => {
  for (const view of ['racing', 'waiting']) assert.deepEqual(labels({ view, startable: false }), [[], ['Leave race']]);
  rows({ view: 'racing' }).events[0].run();
  assert.deepEqual(calls.splice(0), ['leave']);
});

test('an open question comes first', () => {
  assert.deepEqual(labels({ view: 'asking', startable: false, kind: 'time' }), [['Join race'], ['Time attack', 'Drift race']]);
  assert.match(rows({ view: 'asking', kind: 'drift', drifts: false }).first[0].help, /Your car cannot score drift points.*S15/);
  rows({ view: 'asking', kind: 'time' }).first[0].run();
  assert.deepEqual(calls.splice(0), ['join']);
});

test('the route is chosen above the events, and they say where it leads', () => {
  const [route, time] = rows({ route: 'half' }).events;
  assert.deepEqual([route.label, route.value, route.help, time.help], ['Race route', 'Half climb', 'Sempah to Gohtong Jaya, 8.2 km. Choose the route, then the race.', 'Sempah to Gohtong Jaya, against the clock.']);
  route.next(); route.prev(); rows({ route: 'downhill' }).events[0].run();
  assert.deepEqual(calls.splice(0), ['sprint', 'full', 'full'], 'it goes round');
  assert.match(rows({ view: 'asking', kind: 'time', asked: 'downhill' }).first[0].help, /^The resort to Gohtong Jaya\./, 'the race that is asked about, not the one chosen here');
  assert.ok(!rows({ startable: false }).events.some(row => row.label === 'Race route'), 'nothing to choose while others race');
});
