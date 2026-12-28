import test from 'node:test';
import assert from 'node:assert/strict';
import { rainMix, thunderMix } from './rainMix.ts';
import { wetWords } from '../physics/roadGrip.ts';

test('fine weather is exactly silent', () => {
  for (const speed of [0, 60, 200]) for (const roof of [0, 1]) {
    const { patter, roar, tyres } = rainMix({ rain: 0, wet: 0, speed, roof });
    assert.deepEqual([patter, roar, tyres], [0, 0, 0]);
  }
});

test('more rain is louder, and a roof keeps the drops off and muffles the rest', () => {
  let before = rainMix({ rain: 0.05, wet: 1, speed: 0, roof: 0 });
  for (const rain of [0.2, 0.5, 0.85, 1]) {
    const mix = rainMix({ rain, wet: 1, speed: 0, roof: 0 });
    assert.ok(mix.patter > before.patter && mix.roar > before.roar && mix.patter + mix.roar <= 1, `${rain}`);
    before = mix;
  }
  const under = rainMix({ rain: 1, wet: 1, speed: 0, roof: 1 });
  assert.ok(under.cutoff < 900 && before.cutoff > 8000);
  assert.ok(under.patter < before.patter / 3 && under.roar > 0);
});

test('tyres hiss on water once the car moves', () => {
  assert.equal(rainMix({ rain: 1, wet: 1, speed: 0, roof: 0 }).tyres, 0);
  assert.equal(rainMix({ rain: 0, wet: 0, speed: 100, roof: 0 }).tyres, 0);
  const at = (wet, speed) => rainMix({ rain: 0, wet, speed, roof: 0 }).tyres;
  assert.ok(at(1, 50) > 0 && at(1, 120) > at(1, 50) && at(1, 120) > at(0.5, 120));
  assert.equal(rainMix({ rain: 1, wet: 1, speed: 100, roof: 1 }).tyres, 0);
});

test('the driving screen says so only when the road takes grip away', () => {
  assert.equal(wetWords(1), '');
  assert.equal(wetWords(0.99), '');
  assert.equal(wetWords(0.9), ', wet road');
});

test('thunder from further away is quieter, duller and longer, and a roof dampens it', () => {
  for (let far = 2; far <= 9; far++) {
    const near = thunderMix(far - 1, 1, 0), away = thunderMix(far, 1, 0);
    assert.ok(away.loud < near.loud && away.cutoff < near.cutoff && away.seconds > near.seconds, `${far}`);
  }
  assert.ok(thunderMix(9, 1, 0).loud > 0.1);
  assert.ok(thunderMix(1, 1, 1).loud < 0.5 * thunderMix(1, 1, 0).loud);
  assert.equal(thunderMix(1, 0, 0).loud, 0, 'no storm, no thunder');
});
