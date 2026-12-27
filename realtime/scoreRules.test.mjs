import test from 'node:test';
import assert from 'node:assert/strict';
import { FINISH_METRES, START_METRES } from '../components/game/multiplayer/raceMessages.ts';
import { possible, soonest } from './scoreRules.ts';

test('the soonest a car can be somewhere grows all the way', () => {
  assert.equal(soonest(START_METRES), 0);
  let before = 0;
  for (let metres = START_METRES + 50; metres < FINISH_METRES; metres += 50) {
    const at = soonest(metres);
    // No faster than 200 m in 3.3 s anywhere: the cars reach 75 m/s at best.
    assert.ok(at > before && at - before > 50 / 62 * 1000 * 0.75, `${metres}`);
    before = at;
  }
  assert.equal(soonest(FINISH_METRES), 300_000);
});

const go = 1_000_000;
const from = (metres, seconds, points = 0) => ({ metres, points, at: go + seconds * 1000 });

test('an honest drive is possible, also with reports held up by the network', () => {
  let last = from(START_METRES, 0);
  for (let second = 2; second < 430; second += 2) {
    const next = from(START_METRES + second * 30, second);
    assert.ok(possible(last, next, go), `${second}`);
    last = next;
  }
  // 25 s of reports arrive together.
  assert.ok(possible(from(1000, 40), from(1100, 65), go));
  assert.ok(possible(from(1100, 65), from(1900, 65), go));
});

test('jumps, a head start and long silence are not', () => {
  assert.equal(possible(from(START_METRES, 0), from(2060, 20), go), false, 'too far for the time since Go');
  assert.equal(possible(from(1000, 200), from(3900, 201), go), false, 'a jump');
  assert.equal(possible(from(1000, 200), from(5300, 400), go), false, 'more than 4 km without a word');
});

test('points need road to slide on', () => {
  assert.ok(possible(from(1000, 100), from(2000, 160, 60_000), go));
  assert.equal(possible(from(1000, 100), from(1100, 160, 60_000), go), false);
  assert.equal(possible(from(1000, 100, 90_000), from(1010, 160, 97_000), go), false, 'many small steps add up to no more than the road gives');
});
