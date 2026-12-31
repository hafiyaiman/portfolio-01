import assert from 'node:assert/strict';
import test from 'node:test';
import { outsideCircuitSolids } from '../environment/circuitLayout.ts';
import { outsideRoof } from '../environment/roofDeck.ts';
import { Chaser } from './chaser.ts';
import { between, HALF, PERFECT, slipOf, TandemJudge } from './judge.ts';
import { Leader } from './leader.ts';
import { LEVELS } from './levels.ts';
import { Nudge } from './nudge.ts';
import { FINISH, gridSpot, lineAt, placeOn, START, TURNS } from './tandemLine.ts';

const dt = 1 / 120;
const seen = (c, at) => ({ at, x: c.x, z: c.z, yaw: c.yaw, vx: c.vx, vz: c.vz, wheels: 4 });
/** Metres from the body of a car to the nearest solid or the edge of the deck. */
const room = c => Math.min(...[-1, 0, 1].flatMap(a => [-1, 1].map(b => { const x = c.x + Math.sin(c.yaw) * a * HALF.long + Math.cos(c.yaw) * b * HALF.wide, z = c.z + Math.cos(c.yaw) * a * HALF.long - Math.sin(c.yaw) * b * HALF.wide; return Math.min(outsideCircuitSolids(x, z), -outsideRoof(x, z)); })));
const away = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0 };

for (const level of LEVELS) test(`${level} in front stays on the track, sideways in every bend, and stops on the deck`, () => {
  for (let i = 0; i < 12; i++) {
    const car = new Leader(level, gridSpot('lead'), i / 12);
    let wide = -Infinity, free = Infinity, sideways = 0, bends = 0, t = 0;
    // The player keeps close behind it.
    for (; t < 45; t += dt) {
      const p = lineAt(car.s - 6);
      car.step(dt, { ...away, x: p.x, z: p.z });
      free = Math.min(free, room(car));
      if (car.s > 0 && car.s < FINISH) { wide = Math.max(wide, Math.abs(car.left) - lineAt(car.s).half); if (TURNS.some(b => car.s > b.from + 6 && car.s < b.to - 5)) { bends++; if (Math.abs(slipOf(car)) > 14) sideways++; } }
      if (car.s > FINISH && car.speed < 0.6) break;
    }
    assert.ok(wide < -1.2, `run ${i}: ${wide} m from the edge line`);
    assert.ok(free > 0.3, `run ${i}: ${free} m from something solid`);
    assert.ok(sideways / bends > 0.95, `run ${i}: ${sideways / bends}`);
    assert.ok(t < 32, `run ${i} took ${t} s`);
  }
});

test('the harder the driver behind, the nearer it stays to a good leader', () => {
  const gaps = LEVELS.map(level => {
    const all = [];
    for (let i = 0; i < 6; i++) {
      const lead = new Leader('pro', gridSpot('lead'), i / 6), chase = new Chaser(level, gridSpot('chase'), START - 2), judge = new TandemJudge(0), ofLead = new Nudge(), ofChase = new Nudge();
      let deepest = 0, free = Infinity;
      for (let k = 0; !judge.done && k < 60 / dt; k++) {
        const a = seen(lead, k * dt * 1000), b = seen(chase, k * dt * 1000 + 1);
        lead.step(dt, b); chase.step(dt, a);
        // Touching doors push both, as in the game.
        const p = ofLead.step(lead, chase, dt, () => false), q = ofChase.step(chase, lead, dt, () => false);
        if (p) lead.push(p.x, p.z);
        if (q) chase.push(q.x, q.z);
        if (k % 8 === 0) { judge.add(0, a); judge.add(1, b); }
        const { gap } = between(lead, chase);
        if (lead.s > 5 && lead.s < FINISH) all.push(gap);
        deepest = Math.min(deepest, gap); free = Math.min(free, room(chase));
      }
      assert.ok(judge.points > 0 && judge.points < PERFECT * 1.4);
      assert.ok(deepest > -0.35, `${level} ${i}: ${deepest} m into the leader`);
      assert.ok(free > 0.2, `${level} ${i}: ${free} m from something solid`);
    }
    return all.sort((a, b) => a - b)[all.length >> 1];
  });
  assert.ok(gaps[0] > gaps[1] && gaps[1] > gaps[2] && gaps[2] < 1.2, gaps.join(' '));
});

test('a player who stands still or brakes hard on the line is not run over', () => {
  for (const level of LEVELS) for (const stopAt of [-20, 30, 60, 98, 130]) {
    const lead = new Leader('street', gridSpot('lead')), chase = new Chaser(level, gridSpot('chase'), START - 2);
    let deepest = 0, speed = null;
    for (let t = 0; t < 25; t += dt) {
      if (lead.s < stopAt && speed === null) lead.step(dt, chase);
      else {
        const was = speed ?? lead.speed, way = Math.atan2(lead.vx, lead.vz);
        speed = Math.max(0, was - 9 * dt);
        if (speed) { lead.vx = Math.sin(way) * speed; lead.vz = Math.cos(way) * speed; lead.x += lead.vx * dt; lead.z += lead.vz * dt; }
      }
      chase.step(dt, { x: lead.x, z: lead.z, yaw: lead.yaw, vx: speed === 0 ? 0 : lead.vx, vz: speed === 0 ? 0 : lead.vz });
      deepest = Math.min(deepest, between(lead, chase).gap);
    }
    assert.ok(deepest > -0.7, `${level} at ${stopAt}: ${deepest} m deep`);
    assert.ok(room(chase) > 0, `${level} at ${stopAt}`);
  }
});

test('when all is over both stand, and stay on the deck', () => {
  for (const level of LEVELS) {
    const lead = new Leader(level, gridSpot('lead')), chase = new Chaser(level, gridSpot('chase'), START - 2);
    for (let t = 0; t < 60; t += dt) { lead.step(dt, chase); chase.step(dt, lead); }
    assert.equal(lead.speed + chase.speed, 0);
    assert.ok(Math.min(room(lead), room(chase)) > 1, `${level}: ${room(lead)} ${room(chase)}`);
  }
});

test('both start where the boxes are painted', () => {
  for (const [role, car] of [['lead', new Leader('pro', gridSpot('lead'))], ['chase', new Chaser('pro', gridSpot('chase'), START - 2)]]) { const { x, z } = gridSpot(role); assert.deepEqual([car.x, car.z, car.speed], [x, z, 0]); assert.ok(Math.abs(placeOn(x, z).s - car.s) < 1e-9); }
});
