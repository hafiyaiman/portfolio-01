import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
const { keepBest, readBests } = await import('./bests.ts');

test('a lower time and a higher score win, for each car', () => {
  assert.deepEqual(readBests('s15', 'full', 'dry'), {});
  assert.equal(keepBest('s15', 'time', 'full', 'dry', 500_000), true);
  assert.equal(keepBest('s15', 'time', 'full', 'dry', 500_001), false);
  assert.equal(keepBest('s15', 'time', 'full', 'dry', 499_999), true);
  assert.equal(keepBest('s15', 'drift', 'full', 'dry', 900), true);
  assert.equal(keepBest('s15', 'drift', 'full', 'dry', 899), false);
  assert.deepEqual(readBests('s15', 'full', 'dry'), { time: 499_999, drift: 900 });
  assert.deepEqual(readBests('s70', 'full', 'dry'), {});
});

test('a drift run without points is no best', () => assert.equal(keepBest('s70', 'drift', 'full', 'dry', 0), false));

test('rubbish and blocked storage are empty', () => {
  for (const text of ['{', '5', 'null', '{"s15":7}', '{"s15":{"time":"x","drift":-1}}']) {
    stored.set('genting_drift_bests', text);
    assert.deepEqual(readBests('s15', 'full', 'dry'), {}, text);
  }
  assert.equal(keepBest('s15', 'time', 'full', 'dry', 5), true, 'and can be written over');
  const { localStorage } = globalThis;
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(readBests('s15', 'full', 'dry'), {});
  assert.doesNotThrow(() => keepBest('s15', 'time', 'full', 'dry', 5));
  globalThis.localStorage = localStorage;
});

test('each route has bests of its own, and one never wipes out another', () => {
  stored.clear();
  keepBest('s15', 'time', 'full', 'dry', 500_000);
  assert.equal(keepBest('s15', 'time', 'downhill', 'dry', 200_000), true);
  assert.equal(keepBest('s15', 'time', 'half', 'dry', 300_000), true);
  assert.deepEqual(['full', 'half', 'sprint', 'downhill'].map(route => readBests('s15', route, 'dry').time), [500_000, 300_000, undefined, 200_000]);
});

test('a wet best and a dry one leave each other alone, and those from before the rain are dry', () => {
  stored.set('genting_drift_bests', '{"s15":{"time":500000,"time@half":300000}}');
  assert.equal(keepBest('s15', 'time', 'full', 'wet', 600_000), true, 'slower than the dry best');
  assert.equal(keepBest('s15', 'time', 'full', 'wet', 610_000), false);
  assert.deepEqual(['full', 'half'].flatMap(route => ['dry', 'wet'].map(road => readBests('s15', route, road).time)), [500_000, 600_000, 300_000, undefined]);
});
