import test from 'node:test';
import assert from 'node:assert/strict';
import { aimText, newsText, PACK_NAMES, placeText, warningText } from './packWords.ts';
import { PACK_IDS } from './packMessages.ts';

const NAMES = ['Aina', 'Ben', 'Chong'], names = grid => NAMES[grid];
const news = (what, pack, by, to) => ({ id: 1, at: 0, what, pack, by, to });
/** What the sender (Ben), the target (Aina) and a third driver (Chong) read. */
const seen = one => [1, 0, 2].map(own => newsText(one, own, names));

test('the sender, the target and a third driver each read their own words', () => {
  assert.deepEqual(seen(news('hit', 'durian', 1, 0)), ['Durian hit Aina', "Ben's Durian got you", null]);
  assert.deepEqual(seen(news('hit', 'teh', 1, 0)), ['Teh tarik hit Aina', "Ben's Teh tarik got you", null]);
  assert.deepEqual(seen(news('blocked', 'kabus', 1, 0)), ['Blocked!', 'Blocked!', null]);
  assert.deepEqual(seen(news('stole', 'turbo', 1, 0)), ["You have Aina's Turbo", 'Ben has your Turbo', null]);
  assert.deepEqual(seen(news('gone', 'kabus', 1, 0)), ['Aina is gone', null, null]);
  assert.deepEqual(seen(news('gone', 'turbo', 1, 0)), ['Monyet brought a Turbo', null, null], 'the pack it came for was used');
  assert.deepEqual(seen(news('gone', 'turbo', 1, null)), ['Monyet brought a Turbo', null, null]);
  assert.deepEqual(seen(news('dodged', 'durian', 1, 0)), ['Durian missed Aina', 'Dodged!', null]);
  assert.deepEqual(seen(news('late', 'turbo', 1, null)), ['Too late', null, null]);
  assert.deepEqual(seen(news('nobody', 'kabus', 1, null)), ['No one to hit', null, null]);
  assert.equal(newsText(news('hit', 'teh', 1, 1), 1, names), 'Your own Teh tarik got you');
});

test('beside the pack stands who would be hit, or nothing for a pack without a target', () => {
  assert.deepEqual(['turbo', 'payung', 'teh'].map(pack => aimText(pack, null, names)), [null, null, null]);
  assert.equal(aimText('kabus', 0, names), 'to Aina');
  assert.equal(aimText('durian', null, names), 'No one to hit');
  assert.equal(aimText('monyet', null, names), 'brings a Turbo');
  for (const id of PACK_IDS) assert.ok(PACK_NAMES[id]);
});

test('the place is that of the referee, behind those who have finished', () => {
  const racer = (grid, outcome) => ({ grid, outcome, time: outcome === 'finished' ? 1 : null });
  const racers = [racer(2, 'finished'), racer(0, 'racing'), racer(1, 'racing'), racer(3, 'out')];
  assert.equal(placeText([1, 0], racers, 0), '3 of 3');
  assert.equal(placeText([1, 0], racers, 1), '2 of 3');
  assert.equal(placeText([1, 0], racers, 2), null, 'finished: the result says it');
  assert.equal(placeText([], racers, 0), null);
  assert.equal(placeText([0], [racer(0, 'racing')], 0), null, 'alone');
});

test('a warning names the pack and who sent it', () => {
  assert.deepEqual(['kabus', 'monyet', 'durian'].map(pack => warningText({ pack, by: 1 }, names)), ['Kabus from Ben', 'Monyet from Ben', 'Durian from Ben']);
});
