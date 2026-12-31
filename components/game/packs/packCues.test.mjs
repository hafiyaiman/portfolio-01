import test from 'node:test';
import assert from 'node:assert/strict';
import { PACK } from './packRules.ts';
import { PackCues } from './packCues.ts';
import { PackShake } from './packShake.ts';

const viewWith = more => ({ race: 7, order: [0, 1], held: [null, null], aim: [null, null], taken: [], shields: [], spills: [], flights: [], effects: [], news: [], ...more });
const NOW = 5000, calm = { view: viewWith({}), own: 0, opened: 0, bumps: 0, hard: 0 };
/** What is heard when this comes, after a moment in which nothing happened. */
const heard = (more, seen = {}, now = NOW) => {
  const cues = new PackCues();
  cues.next(calm, now - 16);
  return cues.next({ ...calm, view: viewWith(more), ...seen }, now);
};
const sounds = (...args) => heard(...args).map(({ sound }) => sound);
const news = (what, pack, by, to, at = NOW) => ({ news: [{ id: 1, at, what, pack, by, to }] });

test('each thing that happens to this driver has its sound', () => {
  assert.deepEqual(sounds({}, { opened: 1 }), ['lid']);
  assert.deepEqual(sounds({ shields: [{ grid: 0, until: NOW + PACK.payung }] }), ['umbrella']);
  assert.deepEqual(sounds({ effects: [{ grid: 0, what: 'turbo', from: NOW, until: NOW + 2000 }] }), ['whoosh']);
  assert.deepEqual(sounds({ spills: [{ id: 3, by: 0, at: [0, 0, 0], from: NOW, until: NOW + 20_000 }] }), ['splash']);
  assert.deepEqual(['kabus', 'monyet', 'durian'].map(pack => sounds({ flights: [{ id: 4, pack, by: 0, to: 1, used: NOW, lands: NOW + 1500, mark: null }] })[0]), ['mist', 'chatter', 'roll']);
  assert.deepEqual(['teh', 'kabus', 'durian'].map(pack => sounds(news('hit', pack, 1, 0))[0]), ['splash', 'mist', 'thump']);
  assert.deepEqual(sounds(news('stole', 'turbo', 1, 0)), ['chatter']);
  assert.deepEqual(sounds(news('stole', 'turbo', 0, 1)), ['lid'], 'the monkey is back');
  assert.deepEqual(sounds(news('blocked', 'durian', 1, 0)), ['blocked']);
  assert.deepEqual(sounds({}, { bumps: 1, hard: 0.5 }), ['bump']);
});

test('what happens to others makes no sound here', () => {
  assert.deepEqual(sounds({
    shields: [{ grid: 1, until: NOW + PACK.payung }], effects: [{ grid: 1, what: 'turbo', from: NOW, until: NOW + 2000 }], spills: [{ id: 3, by: 1, at: [0, 0, 0], from: NOW, until: NOW + 20_000 }],
    flights: [{ id: 4, pack: 'durian', by: 1, to: 0, used: NOW, lands: NOW + 2500, mark: null }], ...news('hit', 'durian', 1, 2),
  }), []);
});

test('each is heard once, and nothing late or twice', () => {
  const cues = new PackCues(), told = { ...calm, view: viewWith(news('hit', 'durian', 1, 0)) };
  cues.next(calm, NOW - 16);
  assert.equal(cues.next(told, NOW).length, 1);
  assert.equal(cues.next(told, NOW + 16).length, 0);
  assert.deepEqual(sounds(news('hit', 'durian', 1, 0, NOW - 2000)), [], 'a page that was hidden');
  assert.deepEqual(new PackCues().next(told, NOW), [], 'what was there before is over');
  assert.deepEqual(sounds({}, { bumps: 1, hard: 0.05 }), [], 'cars that only touch');
});

test('the next race is heard too, although its numbers begin again', () => {
  const cues = new PackCues(), first = { ...calm, view: viewWith(news('hit', 'durian', 1, 0)) };
  cues.next(calm, NOW);
  assert.equal(cues.next(first, NOW).length, 1);
  cues.next({ ...calm, view: null }, NOW + 100);
  cues.next({ ...calm, view: { ...viewWith({}), race: 8 } }, NOW + 200);
  assert.equal(cues.next({ ...calm, view: { ...viewWith(news('hit', 'durian', 1, 0, NOW + 300)), race: 8 } }, NOW + 300).length, 1);
});

const WARNING = { flight: 1, pack: 'durian', by: 1, lands: NOW + 2500, share: 0 };
/** The shake in steps of 35 ms, as strengths. */
const felt = (shake, cues, warning, seconds) => Array.from({ length: Math.round(seconds / 0.035) }, (_, i) => shake.step(0.035, i ? [] : cues, warning));

test('the hands feel a warning as two knocks, once', () => {
  const shake = new PackShake(), all = felt(shake, [], WARNING, 2);
  assert.ok(Math.max(...all) >= 0.5);
  assert.equal(all.filter((now, i) => now > 0 && !(all[i - 1] > 0)).length, 2);
  assert.equal(Math.max(...felt(shake, [], { ...WARNING, share: 0.9 }, 1)), 0, 'the same warning');
  assert.ok(Math.max(...felt(shake, [], { ...WARNING, lands: NOW + 9000 }, 1)) > 0, 'after a pause it warns again');
});

test('a hit is felt harder than a warning, and what this driver does to others is not felt', () => {
  const strongest = cues => Math.max(...felt(new PackShake(), cues, null, 1));
  const warning = Math.max(...felt(new PackShake(), [], WARNING, 1));
  assert.ok(strongest(heard(news('hit', 'durian', 1, 0))) > warning);
  for (const pack of ['teh', 'kabus']) assert.ok(strongest(heard(news('hit', pack, 1, 0))) > 0, pack);
  assert.ok(strongest(heard({}, { bumps: 1, hard: 1 })) > strongest(heard({}, { bumps: 1, hard: 0.3 })));
  assert.equal(strongest(heard({}, { opened: 1 })), 0);
  assert.equal(strongest(heard({ flights: [{ id: 4, pack: 'durian', by: 0, to: 1, used: NOW, lands: NOW + 2500, mark: null }] })), 0);
  const shake = new PackShake();
  felt(shake, heard(news('hit', 'durian', 1, 0)), null, 1.5);
  assert.equal(shake.step(0.035, [], null), 0, 'it ends');
});
