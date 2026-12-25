import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough browser for the two input listeners.
const win = Object.assign(new EventTarget(), { dispatchEvent: event => EventTarget.prototype.dispatchEvent.call(win, event) });
let frame = null, pad = null;
globalThis.window = win;
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
globalThis.HTMLElement = class {};
globalThis.HTMLButtonElement = class {};
globalThis.requestAnimationFrame = callback => { frame = callback; return 1; };
globalThis.cancelAnimationFrame = () => { frame = null; };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });

const { useGameStore } = await import('../stores/useGameStore.ts');
const { drivingInput, listenToKeys } = await import('./useDrivingInput.ts');
const { pollGamepad } = await import('./useGamepad.ts');
const store = () => useGameStore.getState();
const key = (type, code) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat: false }));

test('R recovers the car where it is and keeps the run', () => {
  const stop = listenToKeys();
  useGameStore.setState({ score: 700 });
  const { resetId, softResetId } = store();
  key('keydown', 'KeyW');
  key('keydown', 'KeyR');
  assert.deepEqual([store().resetId, store().softResetId, store().score, store().paused], [resetId, softResetId + 1, 700, false]);
  assert.equal(drivingInput.throttle, false);
  stop();
});

test('Back on the gamepad does the same, once per press', () => {
  const button = pressed => ({ pressed, value: Number(pressed) });
  const press = back => { pad = { id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => button(back && i === 8)) }; frame(1e6); };
  const stop = pollGamepad();
  useGameStore.setState({ score: 900 });
  const { resetId, softResetId } = store();
  press(false); press(true); press(true);
  assert.deepEqual([store().resetId, store().softResetId, store().score], [resetId, softResetId + 1, 900]);
  stop();
});

const typeKey = (type, code) => {
  const field = Object.assign(new HTMLElement(), { tagName: 'INPUT' });
  const event = Object.assign(new Event(type, { cancelable: true }), { code, repeat: false });
  Object.defineProperty(event, 'target', { value: field });
  win.dispatchEvent(event);
};

test('typing a name neither drives nor recovers the car', () => {
  const stop = listenToKeys();
  const { softResetId } = store();
  for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'Space']) typeKey('keydown', code);
  assert.deepEqual([drivingInput.throttle, drivingInput.brake, drivingInput.left, drivingInput.right, drivingInput.handbrake], Array(5).fill(false));
  assert.equal(store().softResetId, softResetId);
  stop();
});

test('a key held while a field takes focus is released', () => {
  const stop = listenToKeys();
  key('keydown', 'KeyW');
  assert.equal(drivingInput.throttle, true);
  typeKey('keyup', 'KeyW');
  assert.equal(drivingInput.throttle, false);
  stop();
});

test('losing the window pauses, except while measuring', () => {
  for (const [search, paused] of [['', true], ['?perf&room=x', false]]) {
    win.location = { search };
    useGameStore.setState({ paused: false });
    const stop = listenToKeys();
    key('keydown', 'KeyW');
    win.dispatchEvent(new Event('blur'));
    assert.equal(store().paused, paused, search);
    assert.equal(drivingInput.throttle, false);
    stop();
  }
  useGameStore.setState({ paused: false });
});
