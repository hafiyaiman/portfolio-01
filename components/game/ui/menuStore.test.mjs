import test from 'node:test';
import assert from 'node:assert/strict';
import { backScreen, closeScreens, led, openScreen, useMenu } from './menuStore.ts';

const stack = () => useMenu.getState().stack;
test.beforeEach(closeScreens);

test('Back goes to the screen before, and says when there is none', () => {
  openScreen('race');
  openScreen('leaderboard');
  assert.deepEqual(stack(), ['race', 'leaderboard']);
  assert.equal(backScreen(), true);
  assert.deepEqual(stack(), ['race']);
  assert.equal(backScreen(), true);
  assert.equal(backScreen(), false);
});

test('the open screen is not opened twice, and one below is gone back to', () => {
  openScreen('race');
  openScreen('race');
  assert.deepEqual(stack(), ['race']);
  openScreen('leaderboard');
  openScreen('race');
  assert.deepEqual(stack(), ['race'], 'Race and Leaderboard lead to each other without end');
});

test('Back finds the button that led away, but a menu that was closed begins at its first one', () => {
  led('restart');
  openScreen('restart');
  backScreen();
  assert.equal(useMenu.getState().used, 'restart');
  openScreen('restart');
  closeScreens();
  assert.equal(useMenu.getState().used, null, 'Enter after the next pause must not restart again');
});
