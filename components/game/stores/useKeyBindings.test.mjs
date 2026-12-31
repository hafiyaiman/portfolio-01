import test from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map();
globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) };

const { actionForCode, codesForAction, DEFAULT_KEY_BINDINGS, formatKeyCode, swapKeyBinding } = await import('./useKeyBindings.ts');

test('default arrow aliases still work unless explicitly bound elsewhere', () => {
  assert.equal(actionForCode(DEFAULT_KEY_BINDINGS, 'ArrowUp'), 'throttle');
  assert.deepEqual(codesForAction(DEFAULT_KEY_BINDINGS, 'throttle'), ['KeyW', 'ArrowUp']);
  const { bindings } = swapKeyBinding(DEFAULT_KEY_BINDINGS, 'handbrake', 'ArrowUp');
  assert.equal(actionForCode(bindings, 'ArrowUp'), 'handbrake');
  assert.deepEqual(codesForAction(bindings, 'throttle'), ['KeyW']);
});

test('binding a key already used by another action swaps them cleanly', () => {
  const { bindings, swappedWith } = swapKeyBinding(DEFAULT_KEY_BINDINGS, 'shiftUp', 'KeyZ');
  assert.equal(swappedWith, 'shiftDown');
  assert.equal(bindings.shiftUp, 'KeyZ');
  assert.equal(bindings.shiftDown, 'KeyX');
});

test('key codes format into short readable labels', () => {
  assert.equal(formatKeyCode('KeyW'), 'W');
  assert.equal(formatKeyCode('Space'), 'Space');
  assert.equal(formatKeyCode('ArrowLeft'), '←');
  assert.equal(formatKeyCode('ShiftLeft'), 'L Shift');
});
