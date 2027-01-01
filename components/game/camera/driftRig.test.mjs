import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { DriftRig } from './driftRig.ts';
import { SlideReader } from './slideReader.ts';

const rad = Math.PI / 180;
class Drive {
  reader = new SlideReader(); rig = new DriftRig(); car = new Vector3(); frames = [];
  constructor(style, { still = false, hz = 60 } = {}) { Object.assign(this, { style, still, hz }); this.reader.clear(0); this.rig.place(style, this.car, this.reader.now); }
  go({ slide = 0, speed = 20, seconds, dt = 1 / this.hz, climb = 0 }) {
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      this.car.z += speed * dt; this.car.y += climb * dt;
      const now = this.reader.step({ nose: slide * rad, vx: 0, vy: climb, vz: speed, grounded: 4 }, dt), { position, roll, fov, look } = this.rig.step(this.style, this.car, now, this.still, dt);
      this.frames.push({ at: position.clone().sub(this.car), look: look.clone().sub(this.car), roll, fov });
    }
    return this;
  }
  get last() { return this.frames.at(-1); }
}
/** How far round from straight behind, in degrees. */
const round = ({ at }) => Math.atan2(at.x, -at.z) / rad;
const flat = ({ at }) => Math.hypot(at.x, at.z);

test('calm driving is level, straight behind, at 65 degrees', () => {
  const { last } = new Drive('chase').go({ speed: 15, seconds: 3 });
  assert.ok(Math.abs(last.roll) < 1e-3 && Math.abs(last.fov - 65) < 0.01 && Math.abs(last.at.x) < 0.1 && last.at.z < -7);
});

test('a fast drift opens to 85 and never more', () => {
  const { frames, last } = new Drive('chase').go({ slide: 35, speed: 35, seconds: 4 });
  assert.ok(last.fov > 84, `${last.fov}`);
  assert.ok(frames.every(({ fov }) => fov <= 85 + 1e-6));
});

test('a slide shows the side', () => {
  for (const [style, view] of [['chase', 45], ['sideways', 85], ['low', 50]]) for (const way of [1, -1]) {
    const { last } = new Drive(style).go({ slide: 35 * way, speed: 15, seconds: 5 });
    // The tail points to -slide round, measured the same way as the camera.
    assert.ok(Math.abs(Math.abs(round(last) + 35 * way) - view) < 3, `${style}: ${round(last)}`);
    assert.ok(round(last) * way > 0, 'on the side that the nose points to');
  }
});

test('left and right slides mirror each other', () => {
  for (const style of ['chase', 'sideways', 'low', 'orbit']) {
    const a = new Drive(style).go({ slide: 30, speed: 15, seconds: 4 }).last, b = new Drive(style).go({ slide: -30, speed: 15, seconds: 4 }).last;
    assert.ok(Math.abs(a.at.x + b.at.x) < 1e-6 && Math.abs(a.at.y - b.at.y) < 1e-6 && Math.abs(a.at.z - b.at.z) < 1e-6, style);
  }
});

test('a change of side never jumps nor goes through the car', () => {
  for (const style of ['chase', 'sideways', 'low']) {
    const { frames } = new Drive(style).go({ slide: 35, seconds: 3 }).go({ slide: -35, seconds: 3 });
    frames.forEach((frame, i) => {
      if (i) assert.ok(frame.at.distanceTo(frames[i - 1].at) < 0.6, `${style} moved ${frame.at.distanceTo(frames[i - 1].at)}`);
      assert.ok(flat(frame) >= 4.5 && frame.at.z < 0, style);
    });
    assert.ok(round(frames[179]) * round(frames.at(-1)) < 0, 'it ends on the other side');
  }
});

test('30, 60 and 144 frames a second look alike', () => {
  const [a, b, c] = [30, 60, 144].map(hz => new Drive('sideways', { hz }).go({ slide: 30, speed: 15, seconds: 1 }).last.at);
  assert.ok(a.distanceTo(b) < 0.15 && b.distanceTo(c) < 0.15, `${a.distanceTo(b)} ${b.distanceTo(c)}`);
});

test('a long frame and a frame of no time do no harm', () => {
  const drive = new Drive('chase').go({ slide: 30, seconds: 1 });
  drive.go({ slide: -30, seconds: 5, dt: 5 });
  assert.ok(flat(drive.last) > 3 && flat(drive.last) < 12);
  const before = drive.rig.pose.position.clone(), { fov } = drive.rig.pose;
  drive.rig.step('chase', drive.car, drive.reader.now, false, 0);
  assert.ok(before.equals(drive.rig.pose.position) && drive.rig.pose.fov === fov);
});

test('orbit goes right round in a long drift and comes back', () => {
  const drive = new Drive('orbit').go({ slide: 30, speed: 15, seconds: 1.2 });
  assert.ok(Math.abs(round(drive.last)) < 25, 'not at once');
  drive.go({ slide: 30, speed: 15, seconds: 12.8 });
  let turned = 0;
  drive.frames.forEach((frame, i) => { if (i) turned += Math.atan2(Math.sin((round(frame) - round(drive.frames[i - 1])) * rad), Math.cos((round(frame) - round(drive.frames[i - 1])) * rad)) / rad; });
  assert.ok(Math.abs(turned) > 360, `${turned}`);
  assert.ok(drive.frames.every(frame => flat(frame) > 6));
  drive.go({ speed: 15, seconds: 4 });
  assert.ok(Math.abs(drive.last.at.x) < 0.5 && drive.last.at.z < 0, `${drive.last.at.x}`);
});

test('less motion: no roll, shake, orbit or wider lens, half the angle', () => {
  const calm = new Drive('orbit', { still: true }).go({ slide: 35, speed: 35, seconds: 6 }), chase = new Drive('chase', { still: true }).go({ slide: 35, speed: 35, seconds: 6 });
  assert.ok(Math.abs(round(calm.last) - round(chase.last)) < 1e-6);
  for (const { roll, fov } of calm.frames) assert.ok(roll === 0 && Math.abs(fov - 65) < 1e-9);
  const full = round(new Drive('sideways').go({ slide: 35, speed: 15, seconds: 6 }).last), half = round(new Drive('sideways', { still: true }).go({ slide: 35, speed: 15, seconds: 6 }).last);
  assert.ok(Math.abs(half / full - 0.5) < 0.02);
  const [a, b] = chase.frames.slice(-2);
  assert.ok(a.at.distanceTo(b.at) < 1e-3, 'it does not shake');
});

test('a fast car shakes the camera by at most 3 cm', () => {
  const shaken = new Drive('low').go({ speed: 40, seconds: 6 }).frames.slice(-120), calm = new Drive('low', { still: true }).go({ speed: 40, seconds: 6 }).last.at;
  const most = Math.max(...shaken.map(({ at }) => at.distanceTo(calm)));
  assert.ok(most > 0.002 && most <= 0.031, `${most}`);
});

test('uphill it stands as high over the road as on level ground', () => {
  const level = new Drive('low').go({ speed: 15, seconds: 5 }).last.at, up = new Drive('low').go({ speed: 15, climb: 1.5, seconds: 5 }).last.at;
  assert.ok(Math.abs(up.y - up.z * 0.1 - level.y) < 0.05, `${up.y} ${level.y}`);
});

test('taking over starts where the camera is', () => {
  const drive = new Drive('chase'), from = new Vector3(3, 2, -9);
  drive.rig.takeOver(from, drive.car, drive.reader.now, 58);
  drive.go({ speed: 0, seconds: 1 / 60 });
  assert.ok(drive.last.at.distanceTo(from) < 0.5 && Math.abs(drive.last.fov - 58) < 1);
});
