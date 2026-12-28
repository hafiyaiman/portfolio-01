import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Scene } from './scene.ts';

// pacing.ts imports './quality' without an extension.
registerHooks({ resolve: (specifier, context, next) => next(specifier === './quality' ? './quality.ts' : specifier, context) });
const { FrameClock } = await import('../graphics/pacing.ts');

const sky = (more = {}) => () => ({ cloud: 0, rain: 0, wet: 0, storm: 0, haze: 0, mist: 0, ...more });
const rain = sky({ cloud: 1, rain: 1, wet: 1, mist: 0.5 });
const TOP = 429, FOOT = -593;
const START = 5000;

test('the first look is right at once, and later weather arrives over about a minute', () => {
  const scene = new Scene();
  scene.follow(sky(), START, 'a');
  assert.equal(scene.at(TOP).rain, 0);
  let last = 0, there = null;
  for (let t = 0; t < 120; t += 0.1) {
    scene.follow(rain, START + 1000 * (t + 0.1), 'a');
    const { rain: now } = scene.at(TOP);
    assert.ok(now >= last && now - last < 0.01, 'no jump');
    if (now > 0.95) there ??= t;
    last = now;
  }
  assert.ok(there >= 60 && there <= 90, `${there} s`);
});

test('a choice, or a race that begins, counts at once', () => {
  const scene = new Scene();
  scene.follow(sky(), START, 'a');
  scene.follow(rain, START + 16, 'b');
  assert.deepEqual(scene.at(TOP), rain());
  scene.follow(sky({ mist: null }), START + 32, 'c');
  assert.equal(scene.at(TOP).mist, null);
});

test('a slow frame is no jump, but after a long sleep the weather is that of now', () => {
  const scene = new Scene();
  scene.follow(sky(), START, 'a');
  scene.follow(rain, START + 4000, 'a');
  assert.ok(scene.at(TOP).rain < 0.1);
  // A hidden page draws nothing for an hour. The frame clock calls its next frame a short one; the weather must not.
  const clock = new FrameClock(), hour = START + 3_600_000;
  clock.next(START + 4000, 0);
  assert.ok(clock.next(hour, 1) - 1 < 0.02);
  scene.follow(rain, hour, 'a');
  assert.equal(scene.at(TOP).rain, 1);
});

test('kabus lies where it is, not where the car was', () => {
  const scene = new Scene();
  scene.follow(height => ({ ...sky()(), mist: height > 0 ? 0.9 : 0 }), START, 'a');
  assert.ok(scene.at(TOP).mist === 0.9 && scene.at(FOOT).mist === 0);
  assert.ok(scene.at(0).mist > 0.2 && scene.at(0).mist < 0.9);
});
