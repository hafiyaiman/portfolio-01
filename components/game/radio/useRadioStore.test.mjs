import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { STATIONS } from './stations.ts';
const stored = new Map();
globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
const { closeDial, holdDial, touchStation, radioLine, loadRadio, pickStation, turnRadio, useRadioStore } = await import('./useRadioStore.ts');
const state = () => useRadioStore.getState();

test('it is off until somebody turns it on', () => {
  loadRadio();
  assert.equal(state().station, null);
});

test('turning goes round every station and off', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = STATIONS.map(() => { turnRadio(1); return state().station; });
  assert.deepEqual(seen, STATIONS.map(({ id }) => id));
  turnRadio(1);
  assert.equal(state().station, null);
  turnRadio(-1);
  assert.equal(state().station, STATIONS.at(-1).id);
  closeDial();
});

test('the dial shows while turning, and goes by itself', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  turnRadio(1);
  assert.equal(state().dial, true);
  t.mock.timers.tick(2000);
  turnRadio(1);
  t.mock.timers.tick(2000);
  assert.equal(state().dial, true, 'counted from the last turn');
  t.mock.timers.tick(1000);
  assert.equal(state().dial, false);
});

test('the dial stays while the keyboard is in it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  turnRadio(1); holdDial(); touchStation('kl');
  t.mock.timers.tick(60_000);
  assert.equal(state().dial, true);
  closeDial(); turnRadio(1);
  t.mock.timers.tick(2500);
  assert.equal(state().dial, false);
});

test('the dial says why nothing is heard', () => {
  const game = { muted: false, volume: 0.6 };
  assert.match(radioLine({ signal: 'on', volume: 0.5 }, game), /Live/);
  assert.match(radioLine({ signal: 'lost', volume: 0.5 }, game), /No signal/);
  assert.match(radioLine({ signal: 'off', volume: 0 }, game), /radio volume/);
  assert.match(radioLine({ signal: 'off', volume: 0.5 }, { ...game, volume: 0 }), /game's sound/);
  assert.match(radioLine({ signal: 'off', volume: 0.5 }, { ...game, muted: true }), /game's sound/);
});

test('station and volume are remembered, and nonsense is not', () => {
  pickStation('traxx');
  state().setVolume(0.3);
  useRadioStore.setState({ station: null, volume: 1 });
  loadRadio();
  assert.deepEqual([state().station, state().volume], ['traxx', 0.3]);
  for (const text of ['{', '{"station":"pirate","volume":"loud"}', 'null']) {
    stored.set('genting_drift_radio', text);
    useRadioStore.setState({ station: null, volume: 0.5 });
    loadRadio();
    assert.deepEqual([state().station, state().volume], [null, 0.5]);
  }
});

test('every station has a name, a logo and a secure address of its own', () => {
  assert.equal(new Set(STATIONS.map(({ id }) => id)).size, STATIONS.length);
  assert.equal(new Set(STATIONS.map(({ stream }) => stream)).size, STATIONS.length);
  for (const { id, name, short, plays, stream } of STATIONS) {
    for (const file of [id, `${id}-color`]) assert.ok(existsSync(new URL(`../../../public/radio/${file}.webp`, import.meta.url)), file);
    assert.ok(name && plays && short.length <= 8, name);
    assert.match(stream, /^https:\/\//);
  }
});
