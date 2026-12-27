import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
const { keepBest, readBests } = await import('./bests.ts');

test('a lower time and a higher score win, for each car', () => {
  assert.deepEqual(readBests('s15', 'full'), {});
  assert.equal(keepBest('s15', 'time', 'full', 500_000), true);
  assert.equal(keepBest('s15', 'time', 'full', 500_001), false);
  assert.equal(keepBest('s15', 'time', 'full', 499_999), true);
  assert.equal(keepBest('s15', 'drift', 'full', 900), true);
  assert.equal(keepBest('s15', 'drift', 'full', 899), false);
  assert.deepEqual(readBests('s15', 'full'), { time: 499_999, drift: 900 });
  assert.deepEqual(readBests('s70', 'full'), {});
});

test('a drift run without points is no best', () => assert.equal(keepBest('s70', 'drift', 'full', 0), false));

test('rubbish and blocked storage are empty', () => {
  for (const text of ['{', '5', 'null', '{"s15":7}', '{"s15":{"time":"x","drift":-1}}']) {
    stored.set('genting_drift_bests', text);
    assert.deepEqual(readBests('s15', 'full'), {}, text);
  }
  assert.equal(keepBest('s15', 'time', 'full', 5), true, 'and can be written over');
  const { localStorage } = globalThis;
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(readBests('s15', 'full'), {});
  assert.doesNotThrow(() => keepBest('s15', 'time', 'full', 5));
  globalThis.localStorage = localStorage;
});

test('each route has bests of its own, and one never wipes out another', () => {
  stored.clear();
  keepBest('s15', 'time', 'full', 500_000);
  assert.equal(keepBest('s15', 'time', 'downhill', 200_000), true);
  assert.equal(keepBest('s15', 'time', 'half', 300_000), true);
  assert.deepEqual(['full', 'half', 'sprint', 'downhill'].map(route => readBests('s15', route).time), [500_000, 300_000, undefined, 200_000]);
});
