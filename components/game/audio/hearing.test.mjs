import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { ENGINE, hear, HORN, loudness, slideNoise } from './hearing.ts';

const ear = { position: new Vector3(0, 0, 0), rotation: new Quaternion() }, STILL = [0, 0, 0];
const at = (x, z, velocity = STILL) => ({ position: new Vector3(x, 0, z), velocity: new Vector3(...velocity) });
const heard = (car, own = STILL, from = ear) => hear(from, own, car, new Vector3());

test('sound fades with distance and ends without a step', () => {
  for (const kind of [ENGINE, HORN]) {
    assert.equal(loudness(kind.full * 0.2, kind) > 0.99, true);
    let last = Infinity;
    for (let d = kind.full; d < kind.range; d += 5) { const now = loudness(d, kind); assert.ok(now < last); last = now; }
    assert.ok(last < 0.01);
    assert.equal(loudness(kind.range + 1, kind), 0);
  }
  assert.ok(loudness(120, HORN) > loudness(120, ENGINE) * 2, 'a horn carries farther');
});

test('a car is heard from its side of the picture', () => {
  // The camera looks along -z.
  assert.ok(heard(at(30, 0)).pan > 0.7);
  assert.ok(heard(at(-30, 0)).pan < -0.7);
  assert.ok(Math.abs(heard(at(0, -30)).pan) < 0.01);
  const turned = { ...ear, rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI) };
  assert.ok(heard(at(30, 0), STILL, turned).pan < -0.7);
  assert.ok(Math.abs(heard(at(1, 0)).pan) < 0.2);
  assert.equal(heard(at(0, 0)).pitch, 1);
});

test('the pitch rises while a car comes closer and drops behind it', () => {
  assert.ok(heard(at(0, -50, [0, 0, 30])).pitch > 1.05);
  assert.ok(heard(at(0, 50, [0, 0, 30])).pitch < 0.95);
  assert.equal(heard(at(0, -50, [0, 0, -30]), [0, 0, -30]).pitch, 1, 'side by side at one speed');
  assert.ok(heard(at(0, -50, [0, 0, 900])).pitch <= 1.25);
});

test('tires are heard in a slide or a burnout only', () => {
  assert.equal(slideNoise(0.5, 1, 4), 0);
  assert.equal(slideNoise(-9, 0, 4), 1);
  assert.ok(slideNoise(0, 14, 4) > 0.5);
  assert.equal(slideNoise(9, 14, 1), 0, 'in the air');
});
