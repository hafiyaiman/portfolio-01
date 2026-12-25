import test from 'node:test';
import assert from 'node:assert/strict';
import { canFillScreen, fillScreen, leaveScreen, mayFill } from './fillScreen.ts';

function phone({ fullscreen = true, lock = true, refuse = false } = {}) {
  const calls = [];
  const document = {
    fullscreenElement: null, fullscreenEnabled: fullscreen,
    documentElement: fullscreen ? { requestFullscreen: async () => { calls.push('fullscreen'); if (refuse) throw new TypeError('no'); document.fullscreenElement = {}; } } : {},
    exitFullscreen: async () => { calls.push('exit'); document.fullscreenElement = null; },
  };
  const orientation = lock ? { lock: async way => { calls.push(way); if (!document.fullscreenElement) throw new Error('not fullscreen'); } } : {};
  Object.assign(globalThis, { document, screen: { orientation } });
  return calls;
}
const target = found => ({ closest: () => (found ? {} : null) });

test('fullscreen comes first, since phones only turn the screen of a fullscreen page', async () => {
  const calls = phone();
  await fillScreen();
  assert.deepEqual(calls, ['fullscreen', 'landscape']);
  await fillScreen();
  assert.deepEqual(calls, ['fullscreen', 'landscape', 'landscape'], 'already fullscreen');
});

test('a phone that cannot or may not is left alone', async () => {
  let calls = phone({ fullscreen: false, lock: false });
  assert.equal(canFillScreen(), false);
  await fillScreen();
  assert.deepEqual(calls, []);
  phone({ lock: false });
  await fillScreen();
  calls = phone({ refuse: true });
  await fillScreen();
  assert.deepEqual(calls, ['fullscreen']);
});

test('leaving the game gives the screen back', async () => {
  const calls = phone();
  await leaveScreen();
  assert.deepEqual(calls, []);
  await fillScreen();
  await leaveScreen();
  assert.equal(calls.at(-1), 'exit');
});

test('typing and links are not interrupted', () => {
  assert.equal(mayFill(target(true)), false);
  assert.equal(mayFill(target(false)), true);
  assert.equal(mayFill(null), true);
});
