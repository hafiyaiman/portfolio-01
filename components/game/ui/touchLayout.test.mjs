import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const kept = new Map([['genting-touch-layout', JSON.stringify({ state: { layout: { left: { x: 9, y: 'no' } }, opacity: 7 }, version: 0 })]]);
globalThis.localStorage = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) };
globalThis.window = { localStorage: globalThis.localStorage };
const { CONTROLS, OPACITY, SIZE, covered, inside, placeOf, readTouchLayout, turn } = await import('./touchLayout.ts');
const { useTouchLayout } = await import('../stores/useTouchLayout.ts');

const screen = { width: 800, height: 400 }, pad = { width: 80, height: 80 };
const all = place => Object.fromEntries(CONTROLS.map(id => [id, { ...place }]));

test('a button never leaves the screen, however large it is made', () => {
  assert.deepEqual(inside({ x: 2, y: -1, size: 1 }, pad, screen), { x: 0.95, y: 0.1, size: 1 });
  assert.deepEqual(inside({ x: 0.95, y: 0.1, size: 1.5 }, pad, screen), { x: 0.925, y: 0.15, size: 1.5 });
  assert.deepEqual(inside({ x: 0.5, y: 0.5, size: 1 }, pad, screen), { x: 0.5, y: 0.5, size: 1 });
});

test('size and opacity turn in steps and stop at their ends', () => {
  assert.equal(turn(1, 1, SIZE), 1.1);
  assert.equal(turn(1.1, 1, SIZE), 1.2);
  assert.equal(turn(SIZE.max, 1, SIZE), SIZE.max);
  assert.equal(turn(SIZE.min, -1, SIZE), SIZE.min);
  assert.equal(turn(OPACITY.min, -1, OPACITY), OPACITY.min);
  assert.ok(44 * SIZE.min >= 24, 'the smallest button can still be hit');
});

test('buttons that cover each other are named, neighbours are not', () => {
  const boxes = { brake: { left: 0, top: 0, right: 80, bottom: 80 }, throttle: { left: 40, top: 0, right: 120, bottom: 80 }, left: { left: 122, top: 0, right: 200, bottom: 80 } };
  assert.equal(covered('brake', boxes), 'throttle');
  assert.equal(covered('left', boxes), null);
});

test('what was saved is used only when it is whole', () => {
  const good = { layout: all({ x: 0.5, y: 0.5, size: 1.2 }), opacity: 0.6 };
  assert.deepEqual(readTouchLayout(good), good);
  const { horn, ...missing } = good.layout;
  assert.ok(horn);
  for (const bad of [null, 5, {}, { layout: missing }, { layout: { ...good.layout, horn: { x: NaN, y: 0, size: 1 } } }]) assert.deepEqual(readTouchLayout(bad), { layout: null, opacity: 1 });
  assert.deepEqual(readTouchLayout({ ...good, layout: { ...good.layout, horn: { x: 4, y: 0.5, size: 90 } } }).layout.horn, { x: 1, y: 0.5, size: SIZE.max });
  assert.deepEqual([useTouchLayout.getState().layout, useTouchLayout.getState().opacity], [null, 1], 'a broken save does not lose the buttons');
});

test('the usual places need no style, a place of its own is centred on its point', () => {
  assert.equal(placeOf('left', { layout: null, opacity: 1 }), undefined);
  assert.deepEqual(placeOf('left', { layout: null, opacity: 0.5 }), { opacity: 0.5 });
  const style = placeOf('left', { layout: all({ x: 0.25, y: 0.5, size: 1.2 }), opacity: 1 });
  assert.deepEqual([style.position, style.left, style.top, style.right, style.translate, style.scale], ['absolute', '25%', '50%', 'auto', '-50% -50%', 1.2]);
});

test('look back and the radio stand in one row with pause on every screen', () => {
  const css = readFileSync(new URL('./SimpleGameHUD.module.css', import.meta.url), 'utf8');
  for (const name of ['radio', 'lookBack']) for (const [, body] of css.matchAll(new RegExp(`\\.${name} \\{([^}]*)\\}`, 'g'))) assert.doesNotMatch(body, /top:/, name);
});

test('a layout saved before there were packs is kept, and its pack stands in the usual place', () => {
  const { pack, ...before } = all({ x: 0.5, y: 0.5, size: 1.2 });
  assert.ok(pack);
  const read = readTouchLayout({ layout: before, opacity: 1 });
  assert.deepEqual(read, { layout: before, opacity: 1 });
  assert.equal(placeOf('pack', read), undefined);
  assert.deepEqual(readTouchLayout({ layout: { ...before, pack: { x: 'no' } }, opacity: 1 }), { layout: before, opacity: 1 });
});

test('a layout saved before there was a camera button is kept', () => {
  const { camera, ...before } = all({ x: 0.5, y: 0.5, size: 1.2 });
  assert.ok(camera);
  assert.deepEqual(readTouchLayout({ layout: before, opacity: 1 }), { layout: before, opacity: 1 });
  assert.equal(placeOf('camera', { layout: before, opacity: 1 }), undefined);
});
