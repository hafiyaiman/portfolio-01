import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { play, road } from './drivers.mjs';
import { Hunter, touches } from './hunter.ts';
import { NIGHT_IDS, NIGHTS } from './nights.ts';

const DT = 1 / 60;
const recorded = JSON.parse(readFileSync(new URL('./night2.recorded.json', import.meta.url), 'utf8'));

const near = (actual, expected, where) => {
  if (typeof expected === 'number') return assert.ok(Math.abs(actual - expected) <= 1e-3, `${where}: ${actual} is not ${expected}`);
  if (typeof expected !== 'object') return assert.equal(actual, expected, where);
  assert.deepEqual(Object.keys(actual), Object.keys(expected), where);
  for (const key in expected) near(actual[key], expected[key], `${where}.${key}`);
};

test('the second night is the hunt as it was', () => {
  for (const newHunter of [chance => new Hunter(road, chance, NIGHTS[2]), chance => new Hunter(road, chance)])
    for (const [name, runs] of Object.entries(recorded)) runs.forEach((run, i) => {
      const steps = [];
      let count = 0;
      const result = play(name, i + 1, newHunter, (_, __, { phase, at, aside, jumps }) => { if (++count % 300 === 0) steps.push([phase, at, aside, jumps]); });
      near({ ...result, steps }, run, `${name} ${i + 1}`);
    });
});

test('the high beam works only in front and within 60 m', () => {
  const flash = (ahead, facing = 1) => {
    const hunter = new Hunter(road);
    Object.assign(hunter, { phase: 'parked', at: 10_000 + ahead });
    const hit = hunter.flash({ at: 10_000, aside: 0, speed: 20, facing });
    assert.equal(hunter.shown, !hit);
    return hit;
  };
  assert.equal(flash(59), true);
  assert.equal(flash(61), false);
  assert.equal(flash(-20), false);
  assert.equal(flash(59, -1), false);
});

test('a change of lanes after the horn is a miss, and standing still is no way out', () => {
  const caught = (night, speed, dodges) => {
    const hunter = new Hunter(road, () => 0.5, NIGHTS[night]), me = { at: 10_000, aside: 0, speed, facing: 1 };
    Object.assign(hunter, { phase: 'lunge', at: me.at - 23, speed, wait: 6 });
    let touched = false;
    for (let t = 0; t < 30 && hunter.phase === 'lunge'; t += DT) {
      me.at += me.speed * DT;
      if (dodges && hunter.committed) me.aside = Math.max(-3.4, me.aside - 2.6 * DT);
      hunter.step(DT, me);
      touched ||= touches(hunter.aside - me.aside, 0, hunter.at - me.at);
    }
    assert.notEqual(hunter.phase, 'lunge');
    return touched;
  };
  for (const night of NIGHT_IDS) {
    assert.equal(caught(night, 20, true), false, `night ${night}, changes lanes`);
    assert.equal(caught(night, 0, false), true, `night ${night}, stands`);
  }
});

/** Over 60 runs of the good driver: how long every hidden phase after the first lasted, the first ones, and the passes that came straight back. */
const visits = night => {
  const firsts = [], waits = [];
  let back = 0;
  for (let seed = 1; seed <= 60; seed++) {
    let was = 'hidden', hid = 0, first = true, passed = false;
    play('good', seed, chance => new Hunter(road, chance, NIGHTS[night]), (dt, me, hunter) => {
      if (hunter.phase === 'hidden') {
        if (was !== 'hidden') passed = was === 'past' && hunter.at - me.at > 60;
        else hid += dt;
      } else if (was === 'hidden') {
        // The step that brings it back was still waited for.
        const waited = hid + dt;
        (first ? firsts : waits).push(waited);
        if (passed && hunter.phase === 'stalk' && Math.abs(me.at - hunter.at - 45) < 1 && Math.abs(waited - 2.4) <= 2 / 60) back++;
        first = passed = false;
        hid = 0;
      }
      was = hunter.phase;
    });
  }
  return { firsts, waits, back };
};
/** The runs are played once, inside the first test that asks, so that a fault in them fails only those tests. */
let played;
const allVisits = () => played ??= Object.fromEntries(NIGHT_IDS.map(night => [night, visits(night)]));

test('nights 1 and 3 never come back sooner than 2.4 s', () => {
  const seen = allVisits();
  for (const night of NIGHT_IDS) for (const first of seen[night].firsts) assert.ok(Math.abs(first - 9) <= DT, `night ${night}: first after ${first}`);
  for (const night of [1, 3]) {
    assert.ok(seen[night].waits.length > 0);
    assert.ok(Math.min(...seen[night].waits) >= 2.4 - DT, `night ${night}: ${Math.min(...seen[night].waits)}`);
  }
});

test('only the third night comes straight back', () => {
  const seen = allVisits();
  assert.equal(seen[1].back, 0);
  assert.equal(seen[2].back, 0);
  assert.ok(seen[3].back > 20, `${seen[3].back}`);
});
