import test from 'node:test';
import assert from 'node:assert/strict';
import { SlideReader } from './slideReader.ts';

const rad = Math.PI / 180;
/** A steady slide, in degrees. */
function drive(reader, { slide, speed, way = 0, seconds, hz = 60 }, look = () => {}) {
  for (let i = 0; i < Math.round(seconds * hz); i++) look(reader.step({ nose: way + slide * rad, vx: Math.sin(way) * speed, vy: 0, vz: Math.cos(way) * speed, grounded: 4 }, 1 / hz));
}

test('a slide fills the drift, and it fades slowly', () => {
  const reader = new SlideReader();
  drive(reader, { slide: 35, speed: 20, seconds: 2 });
  assert.ok(reader.now.drift > 0.98 && reader.now.lasted > 1.2);
  drive(reader, { slide: 0, speed: 20, seconds: 0.35 });
  assert.ok(reader.now.drift > 0.4 && reader.now.drift < 0.8);
});

test('left and right mirror each other, and the camera takes the flank that shows', () => {
  const a = new SlideReader(), b = new SlideReader();
  drive(a, { slide: 30, speed: 20, seconds: 1 });
  drive(b, { slide: -30, speed: 20, seconds: 1 });
  assert.deepEqual([a.now.side, b.now.side], [-1, 1]);
  assert.ok(Math.abs(a.now.drift - b.now.drift) < 1e-9 && Math.abs(a.now.slide + b.now.slide) < 1e-9);
});

test('a standing or nudged car keeps the way of its nose', () => {
  const reader = new SlideReader();
  reader.clear(0.5);
  for (let i = 0; i < 120; i++) reader.step({ nose: 0.5, vx: Math.sin(i * 7), vy: 0, vz: Math.cos(i * 5), grounded: 4 }, 1 / 60);
  assert.ok(Math.abs(reader.now.way - 0.5) < 1e-6 && reader.now.drift === 0);
});

test('in reverse the way is that of the nose', () => {
  const reader = new SlideReader();
  for (let i = 0; i < 240; i++) reader.step({ nose: 0, vx: 0, vy: 0, vz: -i / 30, grounded: 4 }, 1 / 60);
  assert.ok(Math.abs(reader.now.way) < 1e-6 && reader.now.slide === 0 && reader.now.drift === 0);
});

test('a full spin stays finite, below 90 degrees, and keeps the way the car goes', () => {
  const reader = new SlideReader();
  for (let i = 0; i < 360; i++) {
    const { slide, way } = reader.step({ nose: i * Math.PI / 60, vx: 0, vy: 0, vz: 20, grounded: 4 }, 1 / 60);
    assert.ok(Math.abs(slide) <= Math.PI / 2 + 1e-9 && Math.abs(way) < 1e-6, `${slide} ${way}`);
  }
});

test('a hard change of side knocks once, a slow one never', () => {
  const count = gap => {
    const reader = new SlideReader();
    let knocks = 0;
    drive(reader, { slide: 25, speed: 20, seconds: 1 });
    if (gap) drive(reader, { slide: 0, speed: 20, seconds: gap });
    drive(reader, { slide: -25, speed: 20, seconds: 1 }, now => { if (now.knock) knocks++; });
    return knocks;
  };
  assert.deepEqual([count(0), count(1.5)], [1, 0]);
});

test('hard cornering without a slide counts a little, and never as a drift', () => {
  const reader = new SlideReader();
  for (let i = 0, way = 0; i < 180; i++) {
    way += 9 / 20 / 60;
    reader.step({ nose: way, vx: Math.sin(way) * 20, vy: 0, vz: Math.cos(way) * 20, grounded: 4 }, 1 / 60);
  }
  assert.ok(reader.now.cornering > 0.35 && reader.now.cornering <= 0.4 && reader.now.drift === 0);
  assert.equal(reader.now.side, -1, 'the side of a slide through the same bend');
});

test('a frame of no time changes nothing, and a very long one does no harm', () => {
  const reader = new SlideReader();
  drive(reader, { slide: 30, speed: 20, seconds: 1 });
  const before = { ...reader.now };
  assert.deepEqual({ ...reader.step({ nose: 2, vx: 5, vy: 9, vz: -20, grounded: 4 }, 0) }, before);
  for (const value of Object.values(reader.step({ nose: 2, vx: 5, vy: 9, vz: -20, grounded: 4 }, 30))) assert.ok(Number.isFinite(value));
});

test('it knows how steep the way is, and keeps that at a stand', () => {
  const reader = new SlideReader();
  for (let i = 0; i < 240; i++) reader.step({ nose: 0, vx: 0, vy: 2, vz: 20, grounded: 4 }, 1 / 60);
  assert.ok(Math.abs(reader.now.slope - 0.1) < 0.005);
  for (let i = 0; i < 240; i++) reader.step({ nose: 0, vx: 0, vy: 0, vz: 0, grounded: 4 }, 1 / 60);
  assert.ok(Math.abs(reader.now.slope - 0.1) < 0.005);
});
