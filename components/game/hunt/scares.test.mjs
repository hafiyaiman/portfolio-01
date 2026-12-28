import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numbers, play, road } from './drivers.mjs';
import { Hunter } from './hunter.ts';
import { NIGHT_IDS, NIGHTS } from './nights.ts';
import { Scares } from './scares.ts';

/** What came in seeds 1 to 60 of a good driver. Each pair of night and switch is played once, by the first test that asks. */
const played = new Map();
function scared(night, gentle = false) {
  const key = `${night} ${gentle}`;
  if (!played.has(key)) {
    const all = { phantoms: {}, knocks: 0, breaths: 0, blackouts: 0, late: [], early: [] };
    for (let seed = 1; seed <= 60; seed++) {
      const scares = new Scares(road, numbers(seed * 13 + 1), NIGHTS[night], gentle);
      let phantom = null, count = 0;
      play('good', seed, chance => new Hunter(road, chance, NIGHTS[night]), (dt, me, hunter) => {
        scares.step(dt, me, hunter);
        const came = scares.phantom && scares.phantom !== phantom, now = scares.knocks + scares.breaths + scares.blackouts, more = came || now > count;
        phantom = scares.phantom;
        count = now;
        if (came) all.phantoms[phantom.phase] = (all.phantoms[phantom.phase] ?? 0) + 1;
        const where = { seed, at: me.at, calm: hunter.calm, phase: phantom?.phase };
        if (!hunter.shown && hunter.calm < 1.6 && (more || (phantom && phantom.lights !== 'off'))) all.late.push(where);
        if (hunter.jumps === 0 && (phantom || now)) all.early.push(where);
      });
      all.knocks += scares.knocks;
      all.breaths += scares.breaths;
      all.blackouts += scares.blackouts;
    }
    played.set(key, all);
  }
  return played.get(key);
}
const inAll = ({ phantoms, knocks, breaths, blackouts }) => Object.values(phantoms).reduce((sum, count) => sum + count, knocks + breaths + blackouts);

test('the last 1.6 s before a visit are left alone', () => {
  for (const night of NIGHT_IDS) assert.deepEqual(scared(night).late.slice(0, 3), [], `night ${night}`);
});

test('the first visit comes out of silence', () => {
  for (const night of NIGHT_IDS) assert.deepEqual(scared(night).early.slice(0, 3), [], `night ${night}`);
});

test('the first night has fewer scares and no blackout', () => {
  assert.equal(scared(1).blackouts, 0);
  assert.ok(scared(2).blackouts > 0);
  assert.ok(inAll(scared(1)) < inAll(scared(2)), `${inAll(scared(1))} and ${inAll(scared(2))}`);
});

test('gentle leaves out the hard ones', () => {
  for (const night of NIGHT_IDS) {
    const { phantoms, knocks, breaths, blackouts } = scared(night, true);
    assert.deepEqual([phantoms.mirror, phantoms.block, knocks, blackouts], [undefined, undefined, 0, 0], `night ${night}`);
    assert.ok(phantoms.eyes > 0 && breaths > 0, `night ${night}: ${phantoms.eyes} eyes, ${breaths} breaths`);
  }
});
