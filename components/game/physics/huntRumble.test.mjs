import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough browser for the controller.
let frame = null, time = 1e6, pad = null;
const sent = [], stored = new Map(), store = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
globalThis.history = { state: null, replaceState() {} };
globalThis.window = Object.assign(new EventTarget(), { location: { href: 'https://example.com/game', search: '' }, localStorage: store, sessionStorage: store });
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
globalThis.requestAnimationFrame = callback => { frame = callback; return 1; };
globalThis.cancelAnimationFrame = () => { frame = null; };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });
const PAD = {
  id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  vibrationActuator: { effects: ['trigger-rumble'], playEffect: (_, { strongMagnitude }) => { sent.push(strongMagnitude); } },
};

const { endHunt, hunt, leaveHunt, startHunt, useHuntStore } = await import('../hunt/huntControl.ts');
const { useControllerSettings } = await import('../stores/useControllerSettings.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { pollGamepad } = await import('./useGamepad.ts');

/** The strongest shake that reaches the controller in this time. */
const strongest = seconds => {
  sent.length = 0;
  for (const until = time + seconds * 1000; time < until;) frame(time += 40);
  return Math.max(0, ...sent);
};
const begin = () => {
  assert.equal(startHunt(1), true);
  hunt.hunter = {};
  useHuntStore.setState({ view: 'running' });
};
const beat = () => { hunt.beat = 1; hunt.beats++; };
let stop;
test.beforeEach(() => { pad = PAD; useControllerSettings.setState({ vibration: true }); useGameStore.setState({ paused: false }); stop = pollGamepad(); begin(); strongest(1); });
test.afterEach(() => { leaveHunt(); stop(); });

test('the heart and the crash reach the controller', () => {
  beat();
  assert.equal(strongest(0.05), 0.6);
  strongest(0.08);
  assert.equal(strongest(0.12), 0.6);
  assert.equal(strongest(1), 0);
  endHunt('caught');
  assert.equal(strongest(0.8), 1);
  assert.equal(Math.min(...sent), 1);
  strongest(0.2);
  assert.equal(strongest(1), 0);
});

test('nothing is sent in a pause, and nothing overdue follows it', () => {
  for (const [name, begins] of [
    ['a fresh beat', beat],
    ['a fresh knock', () => { hunt.knocks++; }],
    ['a crash 0.2 s old', () => { endHunt('caught'); assert.equal(strongest(0.2), 1); }],
  ]) {
    begins();
    useGameStore.setState({ paused: true });
    strongest(1);
    assert.equal(sent.length, 0, name);
    useGameStore.setState({ paused: false });
    assert.equal(strongest(1), 0, name);
    assert.ok(sent.length > 0, name);
  }
});

test('a new hunt does not feel the last one', () => {
  endHunt('caught');
  assert.equal(strongest(0.2), 1);
  begin();
  assert.equal(strongest(1), 0);
  hunt.knocks++;
  leaveHunt();
  beat();
  assert.equal(strongest(0.2), 0);
  begin();
  assert.equal(strongest(1), 0);
});

test('what came without vibration or without a controller is not felt later', () => {
  useControllerSettings.setState({ vibration: false });
  endHunt('caught');
  strongest(1);
  assert.equal(sent.length, 0);
  useControllerSettings.setState({ vibration: true });
  assert.equal(strongest(1), 0);
  begin();
  strongest(1);
  pad = null;
  endHunt('caught');
  strongest(1);
  pad = PAD;
  assert.equal(strongest(1), 0);
});
