import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// pacing.ts imports './quality' without an extension, as the store does.
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === './quality' ? './quality.ts' : specifier, context);
  },
});
const { limitOnPhone, AdaptiveResolution, AutoQuality, FrameClock, FrameLimiter, LongestGap, RefreshEstimate, targetFrameMs } = await import('./pacing.ts');

const FAST = 10, SLOW = 40, TARGET = 1000 / 60;
const push = (controller, count, ms, ...rest) => {
  let last;
  for (let i = 0; i < count; i++) last = controller.push(ms, ...rest);
  return last;
};
const rendered = (limit, hz, seconds = 1, jitter = () => 0) => {
  const limiter = new FrameLimiter(limit);
  let count = 0;
  for (let i = 0; i < hz * seconds; i++) if (limiter.shouldRender(5000 + i * 1000 / hz + jitter(i))) count++;
  return count;
};

test('the target follows low limits and is 60 FPS for everything else', () => {
  assert.equal(targetFrameMs(30), 1000 / 30);
  assert.equal(targetFrameMs(45), 1000 / 45);
  for (const limit of ['display', 60, 90, 120, 'unlimited']) assert.equal(targetFrameMs(limit), 1000 / 60);
});
test('the target is never shorter than one refresh of the display', () => {
  assert.equal(targetFrameMs('display', 20), 20);
  assert.equal(targetFrameMs(120, 20), 20);
  assert.equal(targetFrameMs(30, 20), 1000 / 30);
  assert.equal(targetFrameMs('display', 1000 / 144), 1000 / 60);
  assert.equal(targetFrameMs('display', 80), 1000 / 30, 'a stalled start is not a 12 Hz display');
});
test('the refresh estimate ignores loading stalls and follows a display that slows down', () => {
  const estimate = new RefreshEstimate();
  let now = 0;
  const run = (count, ms) => { for (let i = 0; i < count; i++) estimate.tick(now += ms(i)); };
  assert.equal(estimate.ms, 0);
  run(15, () => 90);
  run(60, i => (i % 5 ? 16.7 : 60));
  assert.ok(Math.abs(estimate.ms - 16.7) < 0.1);
  // Battery saver switched on: measured again during the next pause.
  estimate.restart();
  assert.ok(Math.abs(estimate.ms - 16.7) < 0.1, 'the old value holds until a new one is measured');
  run(30, () => 33.3);
  assert.ok(Math.abs(estimate.ms - 33.3) < 0.1);
});
test('the refresh estimate leaves out waits in which a scene was drawn', () => {
  const estimate = new RefreshEstimate();
  let now = 0;
  // A paused scene that still redraws at 33 ms on a 60 Hz display.
  for (let i = 0; i < 100; i++) estimate.skip(now += 33.3);
  assert.equal(estimate.ms, 0);
  for (let i = 0; i < 40; i++) {
    estimate.tick(now += 16.7);
    estimate.skip(now += 33.3);
  }
  assert.ok(Math.abs(estimate.ms - 16.7) < 0.1);
});
test('Auto and resolution hold on slow displays with a fast machine, and still drop on a slow one', () => {
  const play = (hz, renderMs, limit = 'display') => {
    const refresh = 1000 / hz, estimate = new RefreshEstimate(), gaps = new LongestGap(), limiter = new FrameLimiter(limit);
    const adaptive = new AdaptiveResolution(90, 0), auto = new AutoQuality('medium', 0);
    let now = 0, level = 'medium';
    for (let i = 0; i < 60 * hz; i++) {
      const loading = i < 40, jitter = i % 2 ? 0.15 : -0.15;
      if (loading) estimate.tick(now + jitter);
      gaps.tick(now + jitter);
      const render = limiter.shouldRender(now + jitter);
      if (render && !loading) {
        adaptive.targetMs = auto.targetMs = targetFrameMs(limit, estimate.ms);
        const ms = gaps.take();
        adaptive.push(ms);
        level = auto.push(ms, adaptive.atMinimum);
      }
      now += refresh * (render && !loading ? Math.max(1, Math.ceil(renderMs / refresh)) : 1);
    }
    return { level, scale: adaptive.scale };
  };
  for (const [hz, limit] of [[50, 'display'], [48, 'display'], [30, 'display'], [50, 60], [50, 120], [60, 'display'], [144, 'display']]) {
    const { level, scale } = play(hz, 2, limit);
    assert.ok(['medium', 'high', 'ultra'].includes(level), `${level} at ${hz} Hz, limit ${limit}`);
    assert.equal(scale, 90, `${hz} Hz, limit ${limit}`);
  }
  assert.equal(play(50, 55).level, 'potato');
  assert.equal(play(60, 40).level, 'potato');
});

test('a frame limit averages out on displays it does not divide', () => {
  assert.ok(Math.abs(rendered(60, 144) - 60) <= 1);
  assert.equal(rendered('display', 144), 144);
  assert.equal(rendered('unlimited', 144), 144);
  for (const [limit, hz] of [[30, 144], [45, 60], [60, 75], [90, 144], [120, 165], [120, 240]])
    assert.ok(Math.abs(rendered(limit, hz, 10) - limit * 10) <= 1, `${limit} at ${hz} Hz`);
});
test('a limit at or above the display rate renders every callback despite jitter', () => {
  assert.equal(rendered(60, 60, 10, i => (i % 2 ? 0.45 : -0.45)), 600);
  assert.equal(rendered(120, 60, 10), 600);
});
test('a long gap is not repaid with a burst of extra frames', () => {
  const limiter = new FrameLimiter(30);
  assert.equal(limiter.shouldRender(0), true);
  assert.equal(limiter.shouldRender(10_000), true);
  assert.equal(limiter.shouldRender(10_007), false);
  assert.equal(limiter.shouldRender(10_014), false);
});

test('adaptive resolution stays between 60% of the maximum and the maximum', () => {
  for (const max of [100, 90, 75]) {
    const adaptive = new AdaptiveResolution(max, TARGET);
    assert.equal(push(adaptive, 29, SLOW), max);
    assert.equal(push(adaptive, 1, SLOW), max - 10);
    assert.equal(adaptive.atMinimum, false);
    assert.equal(push(adaptive, 3000, SLOW), max * 0.6);
    assert.equal(adaptive.atMinimum, true);
    assert.equal(push(adaptive, 119, FAST), max * 0.6);
    assert.equal(push(adaptive, 1, FAST), max * 0.6 + 5);
    assert.equal(push(adaptive, 6000, FAST), max);
  }
});
test('adaptive resolution needs four fast windows in a row and ignores a few slow frames', () => {
  const adaptive = new AdaptiveResolution(100, TARGET);
  push(adaptive, 30, SLOW);
  for (let i = 0; i < 20; i++) {
    push(adaptive, 90, FAST);
    push(adaptive, 30, TARGET * 1.1);
  }
  assert.equal(adaptive.push(FAST), 90);
  const steady = new AdaptiveResolution(100, TARGET);
  for (let i = 0; i < 100; i++) {
    push(steady, 27, FAST);
    push(steady, 3, SLOW);
  }
  assert.equal(steady.push(FAST), 100);
});

test('Auto goes down after two slow windows, only at the minimum scale', () => {
  assert.equal(push(new AutoQuality('high', TARGET), 5000, SLOW, false), 'high');
  const auto = new AutoQuality('high', TARGET);
  assert.equal(push(auto, 239, SLOW, true), 'high');
  assert.equal(push(auto, 1, SLOW, true), 'medium');
  assert.equal(push(auto, 5000, SLOW, true), 'potato');
});
test('Auto goes up after ten fast windows but never back to a level it dropped', () => {
  const auto = new AutoQuality('medium', TARGET);
  assert.equal(push(auto, 1199, FAST, false), 'medium');
  assert.equal(push(auto, 1, FAST, false), 'high');
  assert.equal(push(auto, 240, SLOW, true), 'medium');
  assert.equal(push(auto, 20_000, FAST, false), 'medium');
  assert.equal(push(new AutoQuality('low', TARGET), 20_000, FAST, false), 'ultra');
});
test('Auto does not flip between levels on alternating input', () => {
  for (const block of [1, 60, 120, 240, 600]) {
    const auto = new AutoQuality('medium', TARGET);
    let level = 'medium', changes = 0;
    for (let i = 0; i < 5000; i++) {
      const next = auto.push(Math.floor(i / block) % 2 ? SLOW : FAST, true);
      if (next !== level) changes++;
      level = next;
    }
    assert.ok(changes <= 2, `${changes} changes with blocks of ${block}`);
  }
});

test('one 5 second frame changes neither controller and restarts its window', () => {
  const adaptive = new AdaptiveResolution(100, TARGET);
  push(adaptive, 29, SLOW);
  assert.equal(adaptive.push(5000), 100);
  assert.equal(push(adaptive, 29, SLOW), 100);
  assert.equal(push(adaptive, 1, SLOW), 90);

  const auto = new AutoQuality('high', TARGET);
  push(auto, 239, SLOW, true);
  assert.equal(auto.push(5000, true), 'high');
  assert.equal(push(auto, 119, SLOW, true), 'high');
  assert.equal(push(auto, 1, SLOW, true), 'medium');
});

test('the frame clock starts near zero and then follows real time', () => {
  const clock = new FrameClock();
  let elapsed = clock.next(80_000, 0);
  assert.equal(elapsed, 1 / 60);
  elapsed = clock.next(80_007, elapsed);
  assert.ok(Math.abs(elapsed - (1 / 60 + 0.007)) < 1e-9);
  // Slow but steady rendering must not slow the game down.
  elapsed = clock.next(80_207, elapsed);
  assert.ok(Math.abs(elapsed - (1 / 60 + 0.207)) < 1e-9);
});
test('resuming after 10 seconds hidden advances one normal frame', () => {
  const clock = new FrameClock();
  const before = clock.next(1016, clock.next(1000, 0));
  assert.ok(Math.abs(clock.next(11_016, before) - before - 1 / 60) < 1e-9);
  // React Three Fiber zeroes its elapsed time when the loop mode changes.
  assert.equal(new FrameClock().next(21_000, 0), 1 / 60);
});
test('simulated time agrees at every frame limit', () => {
  const run = limit => {
    const limiter = new FrameLimiter(limit), clock = new FrameClock();
    let elapsed = 0;
    for (let i = 0; i <= 144 * 6; i++) {
      const now = i * 1000 / 144;
      if (limiter.shouldRender(now)) elapsed = clock.next(now, elapsed);
    }
    return elapsed;
  };
  const reference = run('unlimited');
  for (const limit of [30, 45, 60, 90, 120]) assert.ok(Math.abs(run(limit) - reference) / reference < 0.01, `${limit}`);
});

test('frames skipped by the limiter do not look like slow rendering', () => {
  const judge = (limit, hz, renderMs) => {
    const limiter = new FrameLimiter(limit), gaps = new LongestGap(), refresh = 1000 / hz;
    const adaptive = new AdaptiveResolution(100, targetFrameMs(limit));
    let now = 0;
    for (let i = 0; i < 3000; i++) {
      gaps.tick(now);
      const render = limiter.shouldRender(now);
      if (render) {
        const ms = gaps.take();
        if (ms > 0) adaptive.push(ms);
      }
      now += refresh * (render ? Math.max(1, Math.ceil(renderMs / refresh)) : 1);
    }
    return adaptive.scale;
  };
  for (const [limit, hz] of [[30, 144], [45, 60], [45, 144], [60, 75], [60, 144], ['display', 60]])
    assert.equal(judge(limit, hz, 5), 100, `${limit} at ${hz} Hz`);
  assert.equal(judge(60, 144, 25), 60);
  assert.equal(judge(45, 60, 30), 60);
});

test('Potato on a phone stops at 60, unless the player chose a number', () => {
  assert.equal(limitOnPhone('display', true), 60);
  assert.equal(limitOnPhone('display', false), 'display');
  for (const limit of [30, 45, 120, 'unlimited']) assert.equal(limitOnPhone(limit, true), limit);
});
