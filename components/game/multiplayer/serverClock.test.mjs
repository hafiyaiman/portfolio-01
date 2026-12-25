import test from 'node:test';
import assert from 'node:assert/strict';
import { ServerClock, since } from './serverClock.ts';

const OFFSET = 1_000_000;
const ping = (clock, at, out, back, offset = OFFSET) => clock.addSample(at, at + out + back, (at + out + offset) % 2 ** 32);

test('since survives the wrap and keeps fractions', () => {
  assert.equal(since(5, 2 ** 32 - 5), 10);
  assert.equal(since(2 ** 32 - 5, 5), -10);
  assert.equal(since(100.25, 100), 0.25);
});

test('the shortest round trip sets the clock', () => {
  const clock = new ServerClock();
  assert.equal(clock.ready, false);
  ping(clock, 0, 80, 20);
  assert.ok(clock.ready);
  ping(clock, 200, 20, 20);
  ping(clock, 400, 90, 20);
  assert.equal(clock.rtt, 40);
  clock.now(1000);
  assert.ok(Math.abs(clock.now(5000) - (5000 + OFFSET)) < 1e-6);
});

test('a better sample moves the clock gently and never backwards', () => {
  const clock = new ServerClock();
  ping(clock, 0, 50, 20);
  let last = clock.now(1000);
  ping(clock, 1000, 20, 20);
  for (let at = 1000 + 1000 / 144; at < 3000; at += 1000 / 144) {
    const now = clock.now(at), step = since(now, last);
    assert.ok(step > 0 && Math.abs(step - 1000 / 144) * 0.02 < 0.01, `step ${step}`);
    last = now;
  }
  assert.ok(Math.abs(since(last, 3000 + OFFSET)) < 8);
});

test('time that stood still during sleep is noticed', () => {
  const clock = new ServerClock();
  for (let i = 0; i < 8; i++) ping(clock, i * 200, 15, 15);
  clock.now(2000);
  for (let i = 0; i < 5; i++) ping(clock, 2100 + i * 200, 40, 30, OFFSET + 600_000);
  assert.ok(Math.abs(since(clock.now(3200), 3200 + OFFSET + 600_000)) <= 35);
});

test('reset forgets everything', () => {
  const clock = new ServerClock();
  ping(clock, 0, 10, 10);
  clock.reset();
  assert.equal(clock.ready, false);
});

test('the clock wraps', () => {
  const clock = new ServerClock(), offset = 2 ** 32 - 1500;
  ping(clock, 0, 10, 10, offset);
  ping(clock, 2000, 10, 10, offset);
  const now = clock.now(3000);
  assert.ok(now >= 0 && now < 2 ** 32 && Math.abs(now - 1500) < 1e-6);
});
