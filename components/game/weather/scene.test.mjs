import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from './scene.ts';

const noon = Date.UTC(2026, 11, 27, 5);
const sample = (humidity, lowCloud, visibility) => ({ temperature: 15, humidity, lowCloud, visibility });
const air = (...of) => ({ at: noon, top: sample(...of), foot: sample(50, 0, 20_000) });
const clear = air(55, 0, 20_000), cloud = air(99, 100, 500);

test('the first look is right at once, and later weather arrives over about a minute', () => {
  const scene = new Scene();
  scene.follow(clear, noon, 0.016);
  assert.ok(scene.kabusAt(429) < 0.05);
  scene.follow(cloud, noon, 0.1);
  assert.ok(scene.kabusAt(429) < 0.1, 'no jump');
  let last = scene.kabusAt(429);
  for (let t = 0; t < 60; t += 0.1) {
    scene.follow(cloud, noon, 0.1);
    assert.ok(scene.kabusAt(429) >= last && scene.kabusAt(429) - last < 0.01);
    last = scene.kabusAt(429);
  }
  assert.ok(last > 0.85, `${last} after a minute`);
});

test('a frame after a long sleep is no jump either', () => {
  const scene = new Scene();
  scene.follow(clear, noon, 0.016);
  scene.follow(cloud, noon, 3600);
  assert.ok(scene.kabusAt(429) < 0.1);
});

test('kabus lies on the top, not at Sempah', () => {
  const scene = new Scene();
  scene.follow(cloud, noon, 0.016);
  assert.ok(scene.kabusAt(429) > 0.9 && scene.kabusAt(-593) < 0.05);
  assert.ok(scene.kabusAt(0) > 0.2 && scene.kabusAt(0) < scene.kabusAt(429));
});
