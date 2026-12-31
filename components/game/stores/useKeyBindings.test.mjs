import test from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map();
globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) };

const { actionForCode, codesForAction, DEFAULT_KEY_BINDINGS, formatKeyCode, mergeBindings, swapKeyBinding } = await import('./useKeyBindings.ts');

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

test('a key the player chose before there were packs stays theirs, and the pack gets a free one', () => {
  const { usePack, ...before } = DEFAULT_KEY_BINDINGS;
  assert.equal(usePack, 'KeyG');
  assert.equal(mergeBindings(before).usePack, 'KeyG');
  const merged = mergeBindings({ ...before, horn: 'KeyG', recover: 'KeyT' });
  assert.deepEqual([merged.horn, merged.recover, merged.usePack], ['KeyG', 'KeyT', 'KeyY']);
  assert.equal(new Set(Object.values(merged)).size, Object.keys(DEFAULT_KEY_BINDINGS).length);
});

test('J, K and N answer races: none is given out, and whoever drives with one keeps it', () => {
  const { usePack, ...before } = DEFAULT_KEY_BINDINGS;
  // Every other letter is taken, so that the pack would come to K.
  const taken = mergeBindings({ ...before, horn: usePack, recover: 'KeyT', lookBack: 'KeyY', highBeam: 'KeyU', radioNext: 'KeyI', radioPrev: 'KeyO', toggleCamera: 'KeyP' });
  assert.equal(taken.usePack, 'KeyL');
  for (const code of ['KeyJ', 'KeyK', 'KeyN']) {
    const merged = mergeBindings({ ...DEFAULT_KEY_BINDINGS, horn: code });
    assert.deepEqual([merged.horn, actionForCode(merged, code)], [code, 'horn']);
  }
});
