import test from 'node:test';
import assert from 'node:assert/strict';
import { roadSurfaceHeightAt } from '../environment/track.ts';
import { FINISH_METRES, finishOf, LOOP_LINE, LOOP_METRES } from '../multiplayer/raceRoutes.ts';
import { car, dt, open, tidy } from '../physics/climbDriver.mjs';
import { RaceRun } from '../race/raceRun.ts';
import { levelledCar } from './levelled.ts';
import { loopFrame } from './loopPlace.ts';
import { SpinOut } from './packDrive.ts';
import { PACK } from './packRules.ts';

tidy(test);
const world = await open(FINISH_METRES, FINISH_METRES + LOOP_METRES), SPIN = PACK.spin / 1000, SETTLES = 0.3;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Puts a car on the road and spins it. `turned` is how far it already stands across the road. */
function spinAt(metres, across, speed, { turned = 0, from = 0, each } = {}) {
  const driver = car(world, FINISH_METRES + metres, 1, speed, levelledCar('s15')), { body } = driver, spin = new SpinOut();
  const { right, tangent } = loopFrame(driver.position.x, driver.position.z), at = driver.position.addScaledVector(right, across);
  // The road leans in bends.
  body.setTranslation(at.setY(roadSurfaceHeightAt(at.x, at.z) + driver.vehicle.spec.cgHeight + 0.25), true);
  if (turned) body.setRotation({ x: 0, y: Math.sin((Math.atan2(tangent.x, tangent.z) + turned) / 2), z: 0, w: Math.cos((Math.atan2(tangent.x, tangent.z) + turned) / 2) }, true);
  const angle = () => { const { x, z } = driver.forward, road = loopFrame(driver.position.x, driver.position.z).tangent; return Math.atan2(x, z) - Math.atan2(road.x, road.z); };
  let before = angle(), whole = 0, upright = 1, widest = 0, steps = 0;
  // It drops onto its springs first, and goes straight along the road.
  driver.push = () => {
    const { tangent: t } = loopFrame(driver.position.x, driver.position.z), { y } = body.linvel(), w = body.angvel();
    body.setLinvel({ x: t.x * speed, y, z: t.z * speed }, true);
    body.setAngvel({ x: w.x, y: -wrap(angle()) / dt / 4, z: w.z }, true);
  };
  if (!turned) for (let i = 0; i < SETTLES / dt; i++) driver.step({});
  before = angle();
  // Counted from the way of the road.
  if (!turned) whole = wrap(before);
  for (let time = from * SPIN; time < SPIN + 0.05; time += dt) {
    const guided = spin.on(body, time < SPIN ? time / SPIN : null);
    if (guided) steps++;
    driver.push = guided ? () => spin.guide(body, dt) : null;
    driver.step({});
    const now = angle();
    whole += wrap(now - before);
    before = now;
    upright = Math.min(upright, driver.up.y);
    widest = Math.max(widest, Math.abs(loopFrame(driver.position.x, driver.position.z).across));
    each?.(driver, time);
  }
  const seen = { end: loopFrame(driver.position.x, driver.position.z), turned: whole, upright, widest, speed: driver.vehicle.speed, facing: Math.abs(wrap(before)), strayed: driver.strayedAt, spinning: spin.on(body, null), steps };
  driver.remove();
  return seen;
}

for (const part of [0, 1, 2, 3]) test(`a spin at any place of the loop ends on the road, the right way round (${part + 1} of 4)`, () => {
  let worst = { widest: 0 };
  for (let metres = part * 50; metres < LOOP_METRES; metres += 200) for (const across of [-4, 0, 4]) {
    const { end, upright, turned, speed, widest, facing, strayed } = spinAt(metres, across, 30);
    if (widest > worst.widest) worst = { widest, metres, across };
    assert.ok(Math.abs(end.across) < 4.5 && upright > 0.9 && Math.abs(turned - 2 * Math.PI) < 0.2 && Math.abs(speed - 10) < 1.5 && facing < 0.2 && strayed === null, `${metres} m, ${across}: ${JSON.stringify({ across: end.across, upright, turned, speed, facing })}`);
  }
  console.log(`widest ${JSON.stringify(worst)}`);
});

test('standing still, the car turns on the spot, and the driver has control after 2 s', () => {
  let from = null, away = 0;
  const { turned, spinning, steps } = spinAt(1200, 0, 0, { each: ({ position }) => { from ??= position; away = Math.max(away, Math.hypot(position.x - from.x, position.z - from.z)); } });
  assert.ok(Math.abs(turned - 2 * Math.PI) < 0.2 && away < 0.5, `${turned}, ${away} m`);
  assert.equal(spinning, false);
  assert.ok(Math.abs(steps * dt - 2) < 0.05, `${steps * dt} s`);
});

test('a car that slid sideways, or drove the wrong way, also ends the right way round', () => {
  for (const turned of [-2.9, -0.6, 0.6, 2.9]) for (const speed of [0, 25]) {
    const seen = spinAt(1200, 0, speed, { turned });
    assert.ok(seen.facing < 0.2 && seen.upright > 0.85 && Math.abs(seen.end.across) < 4.5, `${turned}, ${speed} m/s: ${JSON.stringify(seen)}`);
  }
});

test('a car goes on round the way it already slid, and otherwise always to the left', () => {
  for (const [turned, way] of [[-0.8, -1], [0.8, 1], [-0.1, 1]]) assert.equal(Math.sign(spinAt(1200, 0, 25, { turned }).turned), way, `${turned}`);
});

test('a car near the edge is led back to 4 m', () => {
  for (const across of [-5.3, 5.3]) assert.ok(Math.abs(spinAt(1200, across, 25).end.across) < 4.5);
});

test('news that comes a little late still gives one whole turn, very late news none', () => {
  const late = spinAt(1200, 0, 30, { from: 0.15 }), old = spinAt(1200, 0, 30, { from: 0.8 });
  assert.ok(Math.abs(late.turned - 2 * Math.PI) < 0.2 && late.facing < 0.2 && !late.spinning, JSON.stringify(late));
  assert.ok(Math.abs(old.turned) < 0.3 && old.steps === 0);
});

test('a car put back on the road stops spinning, and the next spin works', () => {
  const driver = car(world, FINISH_METRES + 1200, 1, 20, levelledCar('s15')), spin = new SpinOut();
  assert.equal(spin.on(driver.body, 0), true);
  spin.stop();
  assert.equal(spin.on(driver.body, 0.2), false, 'the rest of this one is over');
  spin.on(driver.body, null);
  assert.equal(spin.on(driver.body, 0), true);
});

test('a spin across the finish line still finishes the race, at the right time', () => {
  for (const before of [5, 20, 35]) {
    const run = new RaceRun('pack', 'loop'), start = LOOP_LINE - before;
    run.farthest = finishOf('loop') - before - 12;
    let crossed = null, i = 0;
    const line = LOOP_LINE;
    spinAt(start - 9, 0, 30, { each: (driver, time) => {
      const { metres } = loopFrame(driver.position.x, driver.position.z);
      if (crossed === null && metres >= line) crossed = time * 1000;
      if (i++ % 12 === 0) run.follow(FINISH_METRES + metres, driver.vehicle.speed, 60_000 + time * 1000);
    } });
    assert.ok(run.time !== null && Math.abs(run.time - 60_000 - crossed) < 60, `${before} m: ${run.time} and ${crossed}`);
  }
});
