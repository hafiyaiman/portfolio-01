import test from 'node:test';
import assert from 'node:assert/strict';
import { flashAt, thunderAt } from './lightning.ts';

const HOUR = 3_600_000, START = Date.UTC(2026, 11, 28, 9), STEP = 20;
/** Every flash of an hour: when it began and ended, its peaks and where it was. */
function flashes(storm = 1) {
  const found = [];
  let now = null, before = 0, rising = false;
  for (let at = START; at < START + HOUR; at += STEP) {
    const { light, azimuth } = flashAt(at, storm);
    assert.ok(light >= 0 && light <= 1);
    if (light > 0 && !now) { found.push(now = { from: at, peaks: 0, most: 0, azimuth }); rising = true; }
    if (now) {
      if (rising && light < before) { now.peaks++; rising = false; } else if (light > before) rising = true;
      now.most = Math.max(now.most, light);
      if (light > 0) assert.equal(azimuth, now.azimuth, 'a flash stays where it is');
      else { now.to = at; now = null; }
    }
    before = light;
  }
  return found;
}

test('flashes are rare, short, and rise and fall once', () => {
  const all = flashes(), gaps = all.slice(1).map(({ from }, i) => from - all[i].from);
  assert.ok(Math.min(...gaps) >= 5000, `${Math.min(...gaps)}`);
  const mean = HOUR / all.length / 1000;
  assert.ok(mean >= 12 && mean <= 25, `${mean}`);
  for (const { from, to, peaks, most } of all) {
    assert.ok(to - from >= 280 && to - from <= 820, `${to - from}`);
    assert.equal(peaks, 1);
    assert.ok(most > 0.3);
  }
  assert.ok(new Set(all.map(({ azimuth }) => Math.floor(azimuth / (Math.PI / 2)))).size === 4, 'all round');
});

test('without a storm there are none, and a weaker one is dimmer', () => {
  assert.equal(flashes(0).length, 0);
  assert.ok(Math.max(...flashes(0.5).map(({ most }) => most)) < Math.max(...flashes(1).map(({ most }) => most)));
});

test('who asks for less motion sees no flash', () => {
  for (let at = START; at < START + 120_000; at += STEP) assert.equal(flashAt(at, 1, true).light, 0);
});

test('thunder follows each flash once, by one to nine seconds', () => {
  const seen = flashes().slice(0, -2), heard = new Map();
  for (let at = START; at < START + HOUR; at += STEP) { const clap = thunderAt(at); if (clap && !heard.has(clap.id)) heard.set(clap.id, { ...clap, told: at }); }
  const claps = [...heard.values()].filter(({ at }) => at > START + 10_000);
  for (const { at, told, far } of claps) {
    assert.ok(told - at < STEP * 2, 'told as it begins');
    assert.ok(far >= 1 && far <= 9);
    if (at < seen.at(-1).from) assert.ok(seen.some(({ from }) => Math.abs(at - from - far * 1000) <= STEP), 'it has a flash');
  }
  assert.ok(Math.abs(claps.length - seen.length) <= 3);
  assert.equal(thunderAt(claps[0].at + 4000)?.id === claps[0].id, false, 'and it is not told for ever');
});
