import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { routeFrame } from '../environment/route.ts';
import { SlideReader } from './slideReader.ts';
import { ReplayDirector } from './roadsideShots.ts';

const seeded = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Drives along the road and notes every frame. */
function film({ seconds = 120, speed = 20, free = () => 1, lost = false, still = false, from = 15000, seed = 7 } = {}) {
  const director = new ReplayDirector(seeded(seed)), reader = new SlideReader(), frames = [];
  for (let i = 0; i < seconds * 30; i++) {
    const distance = from + i * speed / 30, { point, tangent } = routeFrame(distance);
    const slide = reader.step({ nose: Math.atan2(tangent.x, tangent.z), vx: tangent.x * speed, vy: tangent.y * speed, vz: tangent.z * speed, grounded: 4 }, 1 / 30);
    const { position, fov, look } = director.step(point, slide, lost ? null : distance, 1, (a, b) => free(a, b, distance), still, 1 / 30);
    frames.push({ at: position.clone(), look: look.clone(), car: point.clone(), fov, cut: director.cut, ...director.shot, distance });
  }
  return frames;
}
const shotsOf = frames => frames.reduce((shots, frame) => { if (frame.cut) shots.push([]); shots.at(-1).push(frame); return shots; }, []);
/** Across the road, with the side of `right` positive, and up from it. */
function beside(at, near) {
  let best = null;
  for (let d = near - 20; d < near + 140; d += 0.5) {
    const { point, right } = routeFrame(d), away = Math.hypot(at.x - point.x, at.z - point.z);
    if (!best || away < best.away) best = { away, aside: (at.x - point.x) * right.x + (at.z - point.z) * right.z, up: at.y - point.y };
  }
  return best;
}

test('shots last 3.5 to 9 seconds while the car is in sight', () => {
  for (const speed of [8, 20, 42]) {
    const shots = shotsOf(film({ speed })).slice(0, -1);
    assert.ok(shots.length > 10 && new Set(shots.map(([{ kind }]) => kind)).size === 2);
    for (const shot of shots) assert.ok(shot.length >= 3.5 * 30 - 1 && shot.length <= 9 * 30 + 1, `${shot[0].kind} ${shot.length / 30} s at ${speed}`);
  }
});

test('roadside places stand still, beside the road and above it', () => {
  const shots = shotsOf(film()).filter(([{ kind }]) => kind === 'roadside');
  assert.ok(shots.length > 5);
  for (const shot of shots) {
    assert.ok(shot.every(({ at }) => at.equals(shot[0].at)));
    const { aside, up } = beside(shot[0].at, shot[0].distance);
    assert.ok(Math.abs(aside) > 7 && Math.abs(aside) < 9 && up > 1.5 && up < 4.5, `${aside} ${up}`);
  }
});

test('no place that cannot see the car, and never three in a row on one side', () => {
  const sides = shotsOf(film()).filter(([{ kind }]) => kind === 'roadside').map(([{ side }]) => side);
  sides.forEach((side, i) => { if (i > 1) assert.ok(side !== sides[i - 1] || side !== sides[i - 2]); });
  // Only what stands on the side of `right` is seen.
  const free = (car, to, distance) => beside(to, distance).aside > 0 ? 1 : 0.5;
  const shots = shotsOf(film({ free, seconds: 60 }));
  assert.ok(shots.some(([{ kind }]) => kind === 'roadside'));
  for (const [{ kind, side }] of shots) assert.ok(kind === 'tracking' || side === 1);
});

test('a hidden car ends the shot', () => {
  let hides = false;
  const director = new ReplayDirector(seeded(7)), reader = new SlideReader();
  let since = 0, seen = false;
  for (let i = 0; i < 1800; i++) {
    const { point, tangent } = routeFrame(15000 + i * 20 / 30), slide = reader.step({ nose: 0, vx: tangent.x * 20, vy: 0, vz: tangent.z * 20, grounded: 4 }, 1 / 30);
    director.step(point, slide, 15000 + i * 20 / 30, 1, () => hides ? 0.5 : 1, false, 1 / 30);
    if (hides) { since += 1 / 30; if (director.cut) { seen = true; break; } assert.ok(since < 0.5); }
    else if (director.shot.kind === 'roadside') hides = true;
  }
  assert.ok(seen);
});

test('off the route it stays beside the car', () => {
  for (const { kind, at, car } of film({ lost: true, seconds: 30 })) assert.ok(kind === 'tracking' && at.distanceTo(car) < 12);
});

test('the lens stays between 20 and 85 degrees and the car near the middle', () => {
  for (const { fov, at, look, car } of film({ speed: 35 })) {
    assert.ok(fov >= 20 - 1e-6 && fov <= 85 + 1e-6);
    const off = look.clone().sub(at).angleTo(car.clone().setY(car.y + 0.7).sub(at)) * 180 / Math.PI;
    assert.ok(off < 0.35 * fov, `${off} of ${fov}`);
  }
});

test('less motion: one shot without cuts', () => {
  const frames = film({ still: true, seconds: 40 });
  assert.ok(frames.slice(1).every(({ cut, kind, fov }) => !cut && kind === 'tracking' && fov === 65));
});
