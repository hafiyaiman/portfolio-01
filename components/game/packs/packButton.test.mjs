import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough browser for the keys and the controller.
let frame = null, time = 1e6;
const store = { getItem: () => null, setItem() {} };
class HTMLElement extends EventTarget { constructor(tagName) { super(); this.tagName = tagName; } }
class HTMLButtonElement extends HTMLElement {}
Object.assign(globalThis, {
  HTMLElement, HTMLButtonElement, history: { state: null, replaceState() {} }, localStorage: store, sessionStorage: store,
  window: Object.assign(new EventTarget(), { location: { href: 'http://localhost:3000/game', hostname: 'localhost', search: '' }, localStorage: store, sessionStorage: store }),
  document: Object.assign(new EventTarget(), { hidden: false }),
  requestAnimationFrame: callback => { frame = callback; return 1; }, cancelAnimationFrame: () => { frame = null; },
});
const pad = { id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => [pad] } });

process.env.NEXT_PUBLIC_GENTING_ROOMS_URL = 'wss://rooms.test/';
const { joinRoom, leaveRoom, net, serverClock } = await import('../multiplayer/connection.ts');
const { useGameStore } = await import('../stores/useGameStore.ts');
const { useRaceStore } = await import('../race/useRaceStore.ts');
const { drivingInput, listenToKeys } = await import('../physics/useDrivingInput.ts');
const { pollGamepad } = await import('../physics/useGamepad.ts');
const { useKeyBindings } = await import('../stores/useKeyBindings.ts');
const { useTransmissionSettings } = await import('../stores/useTransmissionSettings.ts');
const { shiftsByHand } = await import('../physics/gears.ts');
const { receivePacks } = await import('./usePackStore.ts');

let socket;
net.now = () => 0;
net.open = () => (socket = { readyState: 0, bufferedAmount: 0, sent: [], send(data) { if (typeof data === 'string') this.sent.push(JSON.parse(data)); }, close() {} });
/** How often the room heard that this player uses a pack. */
const spent = () => socket.sent.filter(({ t }) => t === 'race-pack-use').length;
const racer = { grid: 0, slot: 0, name: 'Aina', progress: 60, points: 0, time: null, outcome: 'racing' };
/** In a pack race, with a Turbo in the hand. */
function racing() {
  useRaceStore.setState({ race: { id: 7, kind: 'pack', route: 'loop', road: 'dry', phase: 'racing', by: 'Aina', closes: 0, go: 0, racers: [racer] }, own: 0 });
  receivePacks({ race: 7, order: [0], held: ['turbo'], aim: [null], taken: [], shields: [], spills: [], flights: [], effects: [], news: [] });
}
const press = (code, target = window, more = {}) => {
  const event = Object.assign(new Event('keydown', { cancelable: true }), { code, repeat: false, ...more });
  Object.defineProperty(event, 'target', { value: target });
  window.dispatchEvent(event);
};
let stops = [];
test.beforeEach(t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  useGameStore.setState({ paused: false });
  joinRoom('abcdefghjkmn');
  socket.readyState = 1;
  socket.onopen();
  socket.onmessage({ data: JSON.stringify({ t: 'welcome', slot: 0, players: [], race: null }) });
  for (const button of pad.buttons) button.pressed = false;
  stops = [listenToKeys(), pollGamepad()];
});
test.afterEach(() => { stops.forEach(stop => stop()); useRaceStore.setState({ race: null, own: null }); receivePacks(null); leaveRoom(); });
const step = () => frame(time += 16);

test('G and Enter use the pack, once for each press', () => {
  racing();
  for (const code of ['KeyG', 'Enter', 'NumpadEnter']) press(code);
  assert.equal(spent(), 3);
  press('KeyG', window, { repeat: true });
  press('KeyG', window, { ctrlKey: true });
  assert.equal(spent(), 3);
});

test('they do nothing while a menu is open, in a field, on a button, or outside a pack race', () => {
  racing();
  useGameStore.setState({ paused: true });
  press('KeyG'); press('Enter');
  useGameStore.setState({ paused: false });
  press('KeyG', new HTMLElement('INPUT')); press('Enter', new HTMLElement('TEXTAREA'));
  press('Enter', new HTMLButtonElement('BUTTON'));
  useRaceStore.setState(({ race }) => ({ race: { ...race, kind: 'time' } }));
  press('KeyG'); press('Enter');
  assert.equal(spent(), 0);
});

test('RB uses a pack in a pack race and is the handbrake otherwise', () => {
  pad.buttons[5].pressed = true;
  step();
  assert.deepEqual([drivingInput.controllerHandbrake, spent()], [true, 0]);
  pad.buttons[5].pressed = false;
  step();
  racing();
  pad.buttons[5].pressed = true;
  step(); step();
  assert.deepEqual([drivingInput.controllerHandbrake, spent()], [false, 1], 'once for each press');
  pad.buttons[0].pressed = true;
  step();
  assert.equal(drivingInput.controllerHandbrake, true, 'A still is the handbrake');
});

test('the controller shakes for a warning and harder for a hit, and nothing overdue follows a pause', () => {
  const sent = [], strongest = seconds => {
    sent.length = 0;
    for (const until = time + seconds * 1000; time < until;) frame(time += 40);
    return Math.max(0, ...sent);
  };
  pad.vibrationActuator = { effects: ['trigger-rumble'], playEffect: (_, { strongMagnitude }) => { sent.push(strongMagnitude); } };
  racing();
  const view = { race: 7, order: [0, 1], held: [null, null], aim: [null, null], taken: [], shields: [], spills: [], flights: [], effects: [], news: [] };
  const clock = serverClock.now(0), hit = id => [{ id, at: clock, what: 'hit', pack: 'durian', by: 1, to: 0 }];
  receivePacks(view);
  assert.equal(strongest(1), 0);
  receivePacks({ ...view, flights: [{ id: 1, pack: 'durian', by: 1, to: 0, used: clock, lands: clock + 2500, mark: null }] });
  const warned = strongest(1);
  assert.ok(warned > 0.4, `${warned}`);
  receivePacks({ ...view, news: hit(2) });
  assert.ok(strongest(1) > warned);
  assert.equal(strongest(1), 0);
  useGameStore.setState({ paused: true });
  receivePacks({ ...view, news: hit(3) });
  strongest(1);
  assert.equal(sent.length, 0);
  useGameStore.setState({ paused: false });
  assert.equal(strongest(1), 0);
  delete pad.vibrationActuator;
});

test('the key for packs can be chosen, and Enter bound to something else uses none', () => {
  racing();
  useKeyBindings.getState().bindKey('usePack', 'KeyT');
  press('KeyG');
  assert.equal(spent(), 0);
  press('KeyT'); press('Enter');
  assert.equal(spent(), 2);
  useKeyBindings.getState().bindKey('radioNext', 'Enter');
  press('Enter');
  assert.equal(spent(), 2);
  useKeyBindings.getState().resetKeyBindings();
});

test('with Manual chosen a pack race still shifts by itself: RB uses the pack and A stays the handbrake', () => {
  useTransmissionSettings.setState({ manual: true });
  assert.equal(shiftsByHand(), true);
  racing();
  assert.equal(shiftsByHand(), false);
  step();
  pad.buttons[5].pressed = true; step();
  pad.buttons[0].pressed = true; step();
  press('KeyX');
  assert.deepEqual([spent(), drivingInput.controllerHandbrake, drivingInput.shift], [1, true, 0]);
  useTransmissionSettings.setState({ manual: false });
});
