import test from 'node:test';
import assert from 'node:assert/strict';
import { closeReply, originAllowed, RateLimit, takeSeat } from './roomRules.ts';

const seats = count => Array.from({ length: count }, (_, slot) => ({ slot, token: `token-${slot}`, name: 'Ali', build: '1' }));

test('the lowest free seat is taken', () => {
  assert.deepEqual(takeSeat([], 'new'), { slot: 0, replaces: false });
  assert.deepEqual(takeSeat(seats(8).filter(({ slot }) => slot !== 3), 'new'), { slot: 3, replaces: false });
});

test('a ninth player finds the room full, a reload does not', () => {
  assert.equal(takeSeat(seats(8), 'new'), null);
  assert.deepEqual(takeSeat(seats(8), 'token-5'), { slot: 5, replaces: true });
});

test('packets held back by a stall are accepted, a flood is not', () => {
  const honest = new RateLimit();
  for (let i = 0; i < 100; i++) assert.ok(honest.take(i * 67));
  for (let i = 0; i < 150; i++) assert.ok(honest.take(17_000), `${i}`);
  const flood = new RateLimit();
  let closedAt = null;
  for (let t = 0; t < 10_000 && closedAt === null; t += 10) if (!flood.take(t)) closedAt = t;
  assert.ok(closedAt !== null && closedAt <= 6000, `${closedAt}`);
});

test('profiles have a small allowance of their own', () => {
  const limit = new RateLimit(1, 20);
  for (let i = 0; i < 20; i++) assert.ok(limit.take(0));
  assert.equal(limit.take(0), false);
  assert.ok(limit.take(1000));
});

test('only listed pages may connect; programs send no origin', () => {
  const list = 'https://example.com, http://localhost:3000';
  assert.ok(originAllowed('https://example.com', list));
  assert.ok(originAllowed('http://localhost:3000', list));
  assert.ok(originAllowed(null, list));
  for (const bad of ['https://example.com.evil.net', 'http://example.com', 'null', '', 'http://localhost']) assert.equal(originAllowed(bad, list), false, bad);
});

test('closing is answered with a code that may be sent', () => {
  assert.equal(closeReply(1005), 1000);
  assert.equal(closeReply(1006), 1000);
  assert.equal(closeReply(1000), 1000);
  assert.equal(closeReply(4004), 4004);
  assert.equal(closeReply(1001), 1000);
});
