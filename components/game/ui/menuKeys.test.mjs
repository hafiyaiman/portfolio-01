import test from 'node:test';
import assert from 'node:assert/strict';

class Button { }
class Field { blur() { document.activeElement = document.body; } }
let pads = [], frames = [];
Object.assign(globalThis, {
  HTMLElement: Button, HTMLInputElement: Field, HTMLButtonElement: Button,
  window: Object.assign(new EventTarget(), { location: { search: '', href: 'https://example.com/game' } }),
  document: Object.assign(new EventTarget(), { hidden: false, activeElement: null, body: {}, hasFocus: () => true }),
  localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
  requestAnimationFrame: call => frames.push(call), cancelAnimationFrame() {},
});
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const { listenToMenu, menuKey } = await import('./menuKeys.ts');
const { drivingInput, listenToKeys } = await import('../physics/useDrivingInput.ts');
const { pollGamepad } = await import('../physics/useGamepad.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useRoomStore } = await import('../multiplayer/useRoomStore.ts');
const { useEmoteWheel } = await import('./emoteWheel.ts');

const key = (name, more = {}) => menuKey({ key: name, repeat: false, inField: false, modified: false, ...more });
const paused = () => useGameStore.getState().paused;
const resume = () => useGameStore.getState().setPaused(false);
const root = { getAttribute: () => null, contains: () => true, querySelector: () => null, querySelectorAll: () => [] };
const press = (code, name) => { const event = Object.assign(new Event('keydown', { cancelable: true }), { code, key: name, repeat: false }); window.dispatchEvent(event); return event; };

test('what each key does', () => {
  for (const [name, way] of [['ArrowUp', 'up'], ['w', 'up'], ['W', 'up'], ['ArrowDown', 'down'], ['s', 'down'], ['ArrowLeft', 'left'], ['a', 'left'], ['ArrowRight', 'right'], ['d', 'right']])
    assert.deepEqual(key(name), { do: 'go', way }, name);
  for (const [name, by] of [['q', -1], ['PageUp', -1], ['e', 1], ['PageDown', 1]]) assert.deepEqual(key(name), { do: 'page', by }, name);
  assert.deepEqual(key('Escape'), { do: 'back' });
  assert.deepEqual(key('R'), { do: 'recover' });
  assert.equal(key('Enter'), null, 'the button hears it itself');
  assert.equal(key('x'), null);
});

test('a held Enter does not press what comes next, and Ctrl+R still reloads', () => {
  assert.deepEqual(key('Enter', { repeat: true }), { do: 'swallow' });
  assert.deepEqual(key('Escape', { repeat: true }), { do: 'swallow' });
  assert.deepEqual(key('ArrowDown', { repeat: true }), { do: 'go', way: 'down' });
  for (const name of ['r', 'a', 'ArrowLeft', 'Enter']) assert.equal(key(name, { modified: true }), null, name);
});

test('letters belong to the text in a field', () => {
  for (const name of ['j', 'w', 'q', 'r', 'a', 'ArrowLeft', 'ArrowRight', 'Enter', 'PageUp']) assert.equal(key(name, { inField: true }), null, name);
  assert.deepEqual(key('ArrowUp', { inField: true }), { do: 'go', way: 'up' });
  assert.deepEqual(key('Escape', { inField: true }), { do: 'back' });
});

for (const [order, first] of [['the menu', true], ['the road', false]]) {
  test(`one Escape closes the menu and does not open it again, when ${order} listens first`, () => {
    useGameStore.setState({ paused: true });
    const menu = () => listenToMenu(() => root, () => ({ back: resume })), stop = first ? [menu(), listenToKeys()] : [listenToKeys(), menu()];
    press('Escape', 'Escape');
    assert.equal(paused(), false);
    stop.forEach(end => end());
  });

  test(`one press of Start does the same, when ${order} listens first`, () => {
    frames = [];
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    pads = [{ id: 'Pad', index: 0, connected: true, axes: [0, 0, 0, 0], buttons }];
    useGameStore.setState({ paused: true });
    const menu = () => listenToMenu(() => root, () => ({ back: resume })), stop = first ? [menu(), pollGamepad()] : [pollGamepad(), menu()];
    let now = 0;
    const frame = () => { const due = frames; frames = []; now += 16; due.forEach(call => call(now)); };
    const hold = down => { buttons[9].pressed = down; for (let i = 0; i < 4; i++) frame(); };
    hold(false);
    hold(true);
    hold(false);
    assert.equal(paused(), false);
    stop.forEach(end => end());
    pads = [];
  });
}

test('a menu that is not on the screen hears nothing', () => {
  let backs = 0;
  const stop = listenToMenu(() => null, () => ({ back: () => backs++ }));
  press('Escape', 'Escape');
  assert.equal(backs, 0);
  stop();
});

test('the right stick selects an emote without using A or B for driving', t => {
  frames = [];
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  pads = [{ id: 'Pad', index: 0, connected: true, axes, buttons }];
  useGameStore.setState({ paused: false, loading: false });
  useRoomStore.setState({ status: 'joined', emotes: true });
  const stop = pollGamepad();
  t.after(() => {
    stop();
    frames = [];
    pads = [];
    useRoomStore.setState({ status: 'solo', emotes: false });
  });

  let now = 0;
  const frame = () => { const due = frames; frames = []; now += 16; due.forEach(call => call(now)); };
  frame();
  buttons[11].pressed = true;
  frame();
  assert.deepEqual({ ...useEmoteWheel.getState() }, { open: true, choice: null });
  buttons[11].pressed = false;
  axes[2] = Math.sin(Math.PI / 5);
  axes[3] = -Math.cos(Math.PI / 5);
  frame();
  assert.equal(useEmoteWheel.getState().choice, 'fuyoh');
  buttons[0].pressed = true;
  frame();
  assert.equal(drivingInput.controllerHandbrake, false);
  buttons[0].pressed = false;
  buttons[1].pressed = true;
  frame();
  assert.equal(useEmoteWheel.getState().open, false);
  frame();
  assert.equal(drivingInput.controllerHandbrake, false);
});

test('left and right turn the value of the row, and a click on its arrows counts as the row', () => {
  const clicks = [], turn = by => ({ click: () => clicks.push(by) }), row = {};
  const label = Object.assign(new Button(), { closest: what => (what === '[data-stepper]' ? row : null), focus() {} });
  Object.assign(row, { querySelector: what => (what === '[data-item]' ? label : what === '[data-turn="1"]' ? turn(1) : turn(-1)) });
  const arrow = Object.assign(new Button(), { closest: label.closest });
  const stop = listenToMenu(() => ({ ...root, querySelectorAll: () => [label] }), () => ({}));
  for (const at of [label, arrow]) { document.activeElement = at; press('ArrowRight', 'ArrowRight'); press('KeyA', 'a'); }
  assert.deepEqual(clicks, [1, -1, 1, -1]);
  stop();
});

test('Tab stops at the full leaderboard and goes on to the buttons below it', () => {
  const item = kind => Object.assign(new Button(), { kind, focus() { document.activeElement = this; } });
  const above = item('button'), list = item('[tabindex="0"]'), below = item('button');
  const menu = { ...root, getAttribute: () => 'true', querySelectorAll: selector => [above, list, below].filter(({ kind }) => selector.includes(kind)) };
  const stop = listenToMenu(() => menu, () => ({}));
  list.focus();
  assert.equal(press('Tab', 'Tab').defaultPrevented, false, 'the browser goes on by itself');
  below.focus();
  press('Tab', 'Tab');
  assert.equal(document.activeElement, above);
  stop();
  document.activeElement = null;
});
