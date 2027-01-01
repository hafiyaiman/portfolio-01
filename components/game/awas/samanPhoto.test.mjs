import test from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO, piecesFor } from './samanPhoto.ts';

test('the pieces of a picture fit on the canvas and keep its shape', () => {
  assert.deepEqual(piecesFor(1920, 1080), { across: 1, down: 1, wide: PHOTO.width, high: PHOTO.height });
  for (const [w, h] of [[633, 292], [292, 633], [1266, 585], [200, 120], [960, 720]]) {
    const { across, down, wide, high } = piecesFor(w, h);
    assert.ok(wide <= w && high <= h && across <= 3 && down <= 3, `${w}x${h}`);
    assert.ok(Math.abs(wide * across / (high * down) - 4 / 3) < 0.03, `${w}x${h}`);
  }
  const { across, wide } = piecesFor(633, 292);
  assert.ok(across * wide === PHOTO.width, 'a phone held sideways still gives the whole picture');
});
