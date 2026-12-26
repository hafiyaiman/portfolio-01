import test from 'node:test';
import assert from 'node:assert/strict';
import { closeReply, Headcount, isDailyLimit, originAllowed, RateLimit, takeSeat } from './roomRules.ts';

const seats = count => Array.from({ length: count }, (_, slot) => ({ slot, token: `token-${slot}`, name: 'Ali', build: '1' }));

test('the lowest free seat is taken', () => {
  assert.deepEqual(takeSeat([], 'new'), { slot: 0, replaces: false });
  assert.deepEqual(takeSeat(seats(8).filter(({ slot }) => slot !== 3), 'new'), { slot: 3, replaces: false });
});

test('a ninth player finds the room full, a reload does not', () => {
  assert.equal(takeSeat(seats(8), 'new'), null);
  assert.deepEqual(takeSeat(seats(8), 'token-5'), { slot: 5, replaces: true });
});

test('a held seat waits for its own player and nobody else', () => {
  const held = [{ slot: 2, token: 'racer' }], some = seats(8).filter(({ slot }) => slot !== 2);
  assert.deepEqual(takeSeat(some, 'racer', held), { slot: 2, replaces: false });
  assert.equal(takeSeat(some, 'new', held), null);
  assert.deepEqual(takeSeat([], 'racer', held), { slot: 2, replaces: false });
  assert.deepEqual(takeSeat(seats(2), 'new', held), { slot: 3, replaces: false });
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

test('the server is full once every place is taken, across all rooms', () => {
  const people = new Headcount(10);
  assert.ok(people.enter('a', 8));
  assert.ok(people.enter('b', 2));
  assert.equal(people.enter('b', 3), false);
  assert.equal(people.enter('c', 1), false);
  assert.deepEqual(people.rooms, { a: 8, b: 2 }, 'a refusal changes nothing');
  people.report('a', 7);
  assert.ok(people.enter('c', 1));
  people.report('c', 0);
  assert.deepEqual(people.rooms, { a: 7, b: 2 });
});

test('a recount frees places of rooms that ended unseen, but keeps newer news', () => {
  const people = new Headcount(10, { a: 8, b: 2 });
  assert.deepEqual(people.others('b'), { a: 8 });
  const asked = people.now;
  people.correct('a', asked, 0);
  assert.ok(people.enter('b', 3));
  people.report('d', 4);
  people.correct('d', asked, 0);
  assert.equal(people.rooms.d, 4, 'the room reported since it was asked');
});

test('the free daily limit is told apart from other failures', () => {
  assert.ok(isDailyLimit(new Error('Exceeded allowed volume of requests in Durable Objects free tier.')));
  assert.ok(isDailyLimit(new Error('Exceeded allowed duration in Durable Objects free tier.')));
  assert.equal(isDailyLimit(new Error('Network connection lost.')), false);
  assert.equal(isDailyLimit(undefined), false);
});

test('closing is answered with a code that may be sent', () => {
  assert.equal(closeReply(1005), 1000);
  assert.equal(closeReply(1006), 1000);
  assert.equal(closeReply(1000), 1000);
  assert.equal(closeReply(4004), 4004);
  assert.equal(closeReply(1001), 1000);
});

test('a held seat that someone else sits in is not given twice', () => {
  assert.deepEqual(takeSeat(seats(3), 'racer', [{ slot: 1, token: 'racer' }]), { slot: 3, replaces: false });
});
