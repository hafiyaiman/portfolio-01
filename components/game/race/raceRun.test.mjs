import test from 'node:test';
import assert from 'node:assert/strict';
import { FINISH_METRES } from '../multiplayer/raceMessages.ts';
import { RaceRun } from './raceRun.ts';

const near = (a, b, by = 0.5) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);

test('driving up finishes once', () => {
  const run = new RaceRun('time', 'full', 60);
  let at = 60, elapsed = 0;
  while (at < FINISH_METRES + 50) { at += 7; elapsed += 100; run.follow(at, 70, elapsed); }
  near(run.time, (FINISH_METRES - 60) / 70 * 1000);
  const { time } = run;
  run.follow(at + 7, 70, elapsed + 5000);
  assert.equal(run.time, time);
  assert.equal(run.farthest, FINISH_METRES);
});

test('the time is that of the line, not of the look after it', () => {
  const run = new RaceRun('time', 'full', FINISH_METRES - 20);
  run.follow(FINISH_METRES + 3.5, 35, 200_000);
  near(run.time, 199_900, 0.01);
});

test('a jump ahead is missed road until the car is back', () => {
  const run = new RaceRun('time', 'full', 60);
  run.follow(100, 20, 1000);
  run.follow(161, 20, 1100);
  assert.deepEqual([run.missed, run.farthest], [true, 100]);
  run.follow(FINISH_METRES + 1, 20, 1200);
  assert.equal(run.time, null);
  run.follow(150, 20, 1300);
  assert.deepEqual([run.missed, run.farthest], [false, 150]);
});

test('driving back down changes nothing', () => {
  const run = new RaceRun('time', 'full', 60);
  run.follow(100, 20, 1000);
  run.follow(70, 20, 1100);
  assert.deepEqual([run.missed, run.farthest], [false, 100]);
});

test('points count from Go to the finish', () => {
  const run = new RaceRun('drift', 'full', FINISH_METRES - 30);
  run.follow(FINISH_METRES - 30, 0, -500);
  run.slide(10, 1);
  assert.equal(run.points, 0);
  run.follow(FINISH_METRES - 20, 10, 100);
  run.slide(10, 1);
  assert.equal(run.points, 10);
  run.follow(FINISH_METRES + 1, 10, 200_000);
  run.slide(10, 1);
  assert.equal(run.points, 10);
});

test('circling in one place pays for 30 m', () => {
  const run = new RaceRun('drift', 'full', 60);
  run.follow(60, 10, 1);
  for (let i = 0; i < 2000; i++) run.slide(1, 0.1);
  near(run.points, 300, 0.01);
});

test('sliding up new road pays for all of it, also on a wide line', () => {
  for (const wide of [1, 1.4]) {
    const run = new RaceRun('drift', 'full', 60);
    let earned = 0;
    for (let at = 60, i = 0; at < 1000; i++) {
      if (i % 12 === 0) run.follow(at, 20, 1 + i * 8);
      at += 0.17;
      earned += 1.7 * wide;
      run.slide(1.7 * wide, 0.17 * wide);
    }
    near(run.points, earned, 0.01);
  }
});

test('road that was missed pays nothing', () => {
  const run = new RaceRun('drift', 'full', 60);
  run.follow(500, 20, 100);
  run.slide(50, 1);
  assert.equal(run.points, 0);
});

test('a time attack has no points', () => {
  const run = new RaceRun('time', 'full', 60);
  run.follow(61, 20, 100);
  run.slide(50, 1);
  assert.equal(run.points, 0);
});

test('a run counts under the easiest mode used between Go and the finish', () => {
  const run = new RaceRun('time', 'full', FINISH_METRES - 30);
  run.noteMode('arcade');
  run.follow(FINISH_METRES - 30, 0, -500);
  run.noteMode('arcade');
  assert.equal(run.mode, null, 'not before Go');
  run.follow(FINISH_METRES - 20, 10, 100);
  const seen = ['pro', 'sport', 'arcade', 'pro'].map(mode => { run.noteMode(mode); return run.mode; });
  assert.deepEqual(seen, ['pro', 'sport', 'arcade', 'arcade']);
  const after = new RaceRun('time', 'full', FINISH_METRES - 30);
  after.follow(FINISH_METRES - 20, 10, 100);
  after.noteMode('pro');
  after.follow(FINISH_METRES + 1, 10, 200_000);
  after.noteMode('arcade');
  assert.equal(after.mode, 'pro', 'not after the finish');
});

test('wrong way depends on actual travel, clears before regaining lost progress and resets on recovery', () => {
  for (const route of ['full', 'descent', 'loop']) {
    const run = new RaceRun('time', route);
    const { distance, direction } = run.place;
    const drive = (d, elapsed = 1000) => run.follow(distance + direction * d, 10, elapsed);
    drive(20, -100);
    drive(0);
    drive(20);
    drive(15);
    assert.equal(run.wrongWay, false);
    drive(10);
    assert.equal(run.wrongWay, true);
    drive(13);
    assert.equal(run.wrongWay, false);
    drive(0);
    assert.equal(run.wrongWay, true);
    run.resetDirection();
    assert.equal(run.wrongWay, false);
  }
});

test('crossing the loop join in either direction keeps the warning consistent', () => {
  const run = new RaceRun('pack', 'loop', 60 + 10106.39 - 1010);
  run.follow(FINISH_METRES + 10106.39 - 5, 10, 1000);
  run.follow(FINISH_METRES + 5, 10, 2000);
  assert.equal(run.wrongWay, false);
  run.follow(FINISH_METRES + 10106.39 - 5, 10, 3000);
  assert.equal(run.wrongWay, true);
});
