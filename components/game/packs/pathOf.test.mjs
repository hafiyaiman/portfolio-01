import test from 'node:test';
import assert from 'node:assert/strict';
import { atBumper, backOf, onwardOf, pathOf } from './pathOf.ts';
import { PACK } from './packRules.ts';

const T = 2 ** 32 - 700;   // The clock turns over on the way.
const clock = moment => moment % 2 ** 32;
const flight = (pack, more = {}) => ({ id: 1, pack, by: 0, to: 1, used: clock(T), lands: clock(T + (pack === 'durian' ? PACK.durian : PACK.arrives)), mark: null, ...more });
const from = { metres: 1000, across: -2 }, to = { metres: 4000, across: 3 };
const at = (one, ms, a = from, b = to) => pathOf(one, a, b, clock(T + ms));

for (const [pack, wait] of [['monyet', PACK.arrives], ['durian', PACK.durian]]) {
  test(`${pack}: it begins at the sender and ends at the target when it lands`, () => {
    const first = at(flight(pack), 0), last = at(flight(pack), wait);
    assert.deepEqual([first.metres, first.across], [1000, -2]);
    assert.ok(Math.abs(last.metres - 4000) < 1e-6 && Math.abs(last.across - 3) < 1e-6, JSON.stringify(last));
  });

  test(`${pack}: of a long way only both ends are drawn, 60 m each`, () => {
    let drawn = 0;
    for (let ms = 0; ms <= wait; ms += 10) {
      const place = at(flight(pack), ms);
      if (ms < 500) assert.ok(place.metres >= 1000 && place.metres <= 1060, `${ms} ms: ${place?.metres}`);
      else if (ms > wait - 1000) assert.ok(place.metres >= 3940 && place.metres <= 4000, `${ms} ms: ${place?.metres}`);
      else if (ms > 500 && ms < wait - 1000) assert.equal(place, null, `${ms} ms`);
      drawn += place ? 1 : 0;
    }
    assert.ok(drawn >= 145);
    assert.ok(Math.abs(at(flight(pack), 499).metres - 1060) < 1);
    assert.ok(Math.abs(at(flight(pack), wait - 999).metres - 3940) < 1);
  });

  test(`${pack}: a near target is reached without going past it, also behind the leader`, () => {
    for (const metres of [1020, 1000.5, 990, 700]) {
      const low = Math.min(1000, metres), high = Math.max(1000, metres);
      for (let ms = 0; ms <= wait; ms += 10) {
        const place = at(flight(pack), ms, from, { metres, across: 0 });
        if (place) assert.ok(place.metres >= low - 1e-6 && place.metres <= high + 1e-6, `${metres} m, ${ms} ms: ${place.metres}`);
      }
      assert.ok(Math.abs(at(flight(pack), wait, from, { metres, across: 0 }).metres - metres) < 1e-6);
    }
  });

  test(`${pack}: it waits beside a paused target, and comes from there afterwards`, () => {
    const waiting = flight(pack, { lands: null });
    for (const ms of [600, 5000, 60_000]) {
      const place = at(waiting, ms);
      assert.ok(Math.abs(place.metres - 4000) < 8 && Math.abs(place.across) < 4.5, JSON.stringify(place));
      assert.ok(Math.hypot(place.metres - 4000, place.across - 3) > 1.5, 'beside it, not in it');
      assert.deepEqual(at(waiting, ms + 500), place, 'it stands still');
    }
    const later = flight(pack, { lands: clock(T + 61_000) }), begins = at(later, 60_000), wait_ = at(waiting, 59_000);
    assert.ok(Math.hypot(begins.metres - wait_.metres, begins.across - wait_.across) < 0.1, 'no jump');
    assert.ok(Math.abs(at(later, 61_000).metres - 4000) < 1e-6);
  });
}

test('the monkey jumps on the roof, the durian stays down', () => {
  assert.ok(at(flight('monyet'), 1499).height > 1.2);
  assert.ok(at(flight('monyet'), 1100).height < 0.1);
  for (let ms = 0; ms < 2500; ms += 20) assert.ok((at(flight('durian'), ms)?.height ?? 0) < 0.6);
});

test('a monkey without a target runs off, and nothing is seen until it is back', () => {
  const alone = flight('monyet', { to: null });
  assert.equal(pathOf(alone, from, null, clock(T + 100)).metres > 1000, true);
  assert.equal(pathOf(alone, from, null, clock(T + 900)), null);
});

test('the monkey comes back to its sender from where the target is, and is gone after a second', () => {
  for (const ahead of [1, -1]) {
    const start = backOf(from, ahead, 0), end = backOf(from, ahead, 799);
    assert.ok((start.metres - 1000) * ahead > 10, `${start.metres}`);
    assert.ok(Math.abs(end.metres - 1000) < 0.5 && end.height > 1);
    assert.equal(backOf(from, ahead, 1200), null);
  }
});

test('until it jumps the monkey stays behind the bumper, on its way there and back', () => {
  for (const metres of [4000, 1030, 970, 700]) for (let ms = 600; ms <= 1500; ms += 10) {
    const place = at(flight('monyet'), ms, from, { metres, across: 0 });
    if (place && place.jumped === 0) assert.ok(Math.abs(place.metres - metres) > 3, `${metres} m, ${ms} ms: ${place.metres}`);
  }
  for (let age = 0; age < 1200; age += 10) {
    const place = backOf(from, 1, age);
    if (place.jumped === 0) assert.ok(place.metres - from.metres > 3, `${age} ms: ${place.metres}`);
  }
});

test('a durian that missed rolls on past the car on its own side, one that hit bounces off the bumper', () => {
  for (const way of [1, -1]) {
    const car = { metres: 1000, across: 3 }, on = (hit, age) => onwardOf(car, -1, way, hit, age);
    assert.ok(Math.abs(on(false, 0).metres - 1000) < 0.01 && on(false, 0).across === -1);
    for (let age = 0; age < 900; age += 50) assert.equal(on(false, age).across, -1, 'it keeps to its side');
    assert.ok((on(false, 900).metres - 1000) * way > 20);
    assert.ok(Math.abs(on(true, 0).metres - 1000) >= 2.8, 'not in the car');
    let highest = 0;
    for (let age = 0; age < 900; age += 20) {
      assert.ok((on(true, age).metres - 1000) * way <= -2.8);
      highest = Math.max(highest, on(true, age).height);
    }
    assert.ok(highest > 0.8 && highest < 2.5);
    assert.equal(on(true, 5000), null);
    assert.equal(on(false, 5000), null);
  }
});

test('a durian stays behind the bumper of the car it will hit', () => {
  for (const metres of [4000, 1030, 970, 700]) for (let ms = 0; ms <= 2500; ms += 10) {
    const target = { metres, across: 1 }, place = at(flight('durian'), ms, from, target);
    if (place && ms > 1500) assert.ok(Math.abs(atBumper(place, target, metres < 1000 ? -1 : 1).metres - metres) >= 2.8, `${metres} m, ${ms} ms`);
  }
  assert.equal(atBumper({ metres: 999, across: -3, height: 0, jumped: 0 }, { metres: 1000, across: 1 }, 1).metres, 999, 'beside the car it rolls on');
});
