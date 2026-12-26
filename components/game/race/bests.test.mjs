import test from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
const { keepBest, readBests } = await import('./bests.ts');

test('a lower time and a higher score win, for each car', () => {
  assert.deepEqual(readBests('s15'), {});
  assert.equal(keepBest('s15', 'time', 500_000), true);
  assert.equal(keepBest('s15', 'time', 500_001), false);
  assert.equal(keepBest('s15', 'time', 499_999), true);
  assert.equal(keepBest('s15', 'drift', 900), true);
  assert.equal(keepBest('s15', 'drift', 899), false);
  assert.deepEqual(readBests('s15'), { time: 499_999, drift: 900 });
  assert.deepEqual(readBests('s70'), {});
});

test('a drift run without points is no best', () => assert.equal(keepBest('s70', 'drift', 0), false));

test('rubbish and blocked storage are empty', () => {
  for (const text of ['{', '5', 'null', '{"s15":7}', '{"s15":{"time":"x","drift":-1}}']) {
    stored.set('genting_drift_bests', text);
    assert.deepEqual(readBests('s15'), {}, text);
  }
  assert.equal(keepBest('s15', 'time', 5), true, 'and can be written over');
  const { localStorage } = globalThis;
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(readBests('s15'), {});
  assert.doesNotThrow(() => keepBest('s15', 'time', 5));
  globalThis.localStorage = localStorage;
});
