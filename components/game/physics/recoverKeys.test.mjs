import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough browser for the two input listeners.
const win = Object.assign(new EventTarget(), { dispatchEvent: event => EventTarget.prototype.dispatchEvent.call(win, event) });
let frame = null, pad = null;
globalThis.window = win;
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
globalThis.HTMLElement = class {};
globalThis.HTMLButtonElement = class {};
win.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.requestAnimationFrame = callback => { frame = callback; return 1; };
globalThis.cancelAnimationFrame = () => { frame = null; };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });

const { useGameStore } = await import('../stores/useGameStore.ts');
const { useTransmissionSettings } = await import('../stores/useTransmissionSettings.ts');
const { drivingInput, listenToKeys } = await import('./useDrivingInput.ts');
const { pollGamepad } = await import('./useGamepad.ts');
const { closeDial, useRadioStore } = await import('../radio/useRadioStore.ts');
const first = (await import('../radio/stations.ts')).STATIONS[0].id;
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

test('E and Q turn the radio while driving, and not in the menu', () => {
  const stop = listenToKeys(), station = () => useRadioStore.getState().station;
  key('keydown', 'KeyE');
  assert.equal(station(), first);
  key('keydown', 'KeyQ');
  assert.equal(station(), null);
  useGameStore.setState({ paused: true });
  key('keydown', 'KeyE');
  assert.equal(station(), null);
  useGameStore.setState({ paused: false });
  closeDial();
  stop();
});

test('Space let go over a button still lets go of the handbrake', () => {
  const stop = listenToKeys(), button = new HTMLButtonElement();
  key('keydown', 'Space');
  assert.equal(drivingInput.handbrake, true);
  win.dispatchEvent(Object.defineProperty(Object.assign(new Event('keyup', { cancelable: true }), { code: 'Space' }), 'target', { value: button }));
  assert.equal(drivingInput.handbrake, false);
  stop();
});

test('B looks back while held and a pause clears the hold', () => {
  const stop = listenToKeys();
  try {
    key('keydown', 'KeyB');
    assert.equal(drivingInput.lookBack, true);
    key('keyup', 'KeyB');
    assert.equal(drivingInput.lookBack, false);
    key('keydown', 'KeyB');
    key('keydown', 'Escape');
    assert.equal(store().paused, true);
    assert.equal(drivingInput.lookBack, false);
    useGameStore.setState({ paused: false });
    win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyB', repeat: true }));
    assert.equal(drivingInput.lookBack, false);
  } finally {
    useGameStore.setState({ paused: false });
    stop();
  }
});

test('shift keys request one gear per press in Manual only', () => {
  const stop = listenToKeys();
  try {
    key('keydown', 'KeyX');
    assert.equal(drivingInput.shift, 0);
    useTransmissionSettings.setState({ manual: true });
    key('keydown', 'KeyX');
    assert.equal(drivingInput.shift, 1);
    drivingInput.shift = 0;
    win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyX', repeat: true }));
    assert.equal(drivingInput.shift, 0);
    key('keydown', 'KeyZ');
    assert.equal(drivingInput.shift, -1);
    key('keydown', 'Escape');
    assert.equal(drivingInput.shift, 0);
  } finally {
    useGameStore.setState({ paused: false });
    useTransmissionSettings.setState({ manual: false });
    stop();
  }
});

test('the controller face buttons shift in Manual and the bumper still sets the handbrake', () => {
  const press = (...buttons) => {
    pad = { id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), value: Number(buttons.includes(i)) })) };
    frame(1e6);
  };
  const stop = pollGamepad();
  try {
    press(0);
    assert.equal(drivingInput.controllerHandbrake, true);
    assert.equal(drivingInput.shift, 0);
    useTransmissionSettings.setState({ manual: true });
    press();
    press(0);
    assert.equal(drivingInput.shift, 1);
    assert.equal(drivingInput.controllerHandbrake, false);
    drivingInput.shift = 0;
    press(0);
    assert.equal(drivingInput.shift, 0);
    press(1, 5);
    assert.equal(drivingInput.shift, -1);
    assert.equal(drivingInput.controllerHandbrake, true);
  } finally {
    useTransmissionSettings.setState({ manual: false });
    pad = null;
    stop();
  }
});

test('X on the gamepad turns the radio once per press and is no handbrake', () => {
  const press = down => { pad = { id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down && i === 2, value: Number(down && i === 2) })) }; frame(1e6); };
  const stop = pollGamepad();
  press(false); press(true); press(true);
  assert.deepEqual([useRadioStore.getState().station, drivingInput.controllerHandbrake], [first, false]);
  closeDial();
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

test('nothing pauses the game before the road is first there', () => {
  win.location = { search: '' };
  const stop = listenToKeys(), stopPad = pollGamepad();
  try {
    useGameStore.setState({ paused: false, loading: true });
    key('keydown', 'Escape');
    assert.equal(store().paused, false, 'Escape');
    win.dispatchEvent(new Event('blur'));
    assert.equal(store().paused, false, 'another window');
    pad = { connected: true, id: 'Pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 9, value: 0 })) };
    frame(1e6);
    assert.equal(store().paused, false, 'controller');
    useGameStore.setState({ loading: false });
    win.dispatchEvent(new Event('blur'));
    assert.equal(store().paused, true, 'as before once it is there');
  } finally {
    pad = null;
    useGameStore.setState({ paused: false, loading: false });
    stopPad();
    stop();
  }
});
