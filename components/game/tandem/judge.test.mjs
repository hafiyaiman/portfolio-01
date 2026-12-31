import assert from 'node:assert/strict';
import test from 'node:test';
import { between, closeness, PERFECT, slipOf, TandemJudge, sliding } from './judge.ts';
import { FINISH, gridSpot, lineAt, MARKS, placeOn, sideAt, START } from './tandemLine.ts';

const RAD = Math.PI / 180;
/** A car on the line, `left` metres beside it, sideways by `angle` degrees into the bends. */
function on(s, left, speed, angle, at, side = sideAt(s, 3, 6)) {
  const p = lineAt(s), sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  return { at, x: p.x + cos * left, z: p.z - sin * left, yaw: p.yaw + side * angle * RAD, vx: sin * speed, vz: cos * speed, wheels: 4 };
}
/** Drives both cars through a run. `chase` and `lead` say what a car does at a time in seconds and a place. */
function run({ lead = () => ({}), chase = () => ({}), speed = 13, packet = 66, offset = 20, goal, from = START } = {}) {
  const judge = new TandemJudge(0, goal);
  for (let t = 0; t < 40 && !judge.done; t += 0.001) {
    const ms = Math.round(t * 1000), s = from + speed * t;
    if (ms % packet === 0) { const w = { left: 0, angle: 35, ahead: 0, ...lead(t, s) }; judge.add(0, on(s + w.ahead, w.left, speed, w.angle, ms)); }
    if (ms % packet === offset) { const w = { left: 0, angle: 35, ahead: -0.8, ...chase(t, s) }; const c = on(s + w.ahead, w.left, speed, w.angle, ms); judge.add(1, c); }
  }
  return judge;
}
const door = (t, s) => ({ left: 2.3 * (sideAt(s, 3, 6) || 1), ahead: -0.8 });

test('the line leads from both start boxes over the finish', () => {
  for (const role of ['lead', 'chase']) { const { x, z } = gridSpot(role), at = placeOn(x, z); assert.ok(at.s < START && Math.abs(at.left) < 2, `${role} ${JSON.stringify(at)}`); }
  for (let s = START; s < FINISH; s += 1) { const p = lineAt(s), at = placeOn(p.x, p.z, s); assert.ok(Math.abs(at.s - s) < 0.3 && Math.abs(at.left) < 0.1, `${s}: ${JSON.stringify(at)}`); }
  assert.equal(MARKS.length, 4);
});

test('gaps are measured from body to body', () => {
  const a = { x: 0, z: 0, yaw: 0 };
  assert.ok(Math.abs(between(a, { x: 2.7, z: 0, yaw: 0 }).gap - 1) < 1e-6);
  assert.ok(Math.abs(between(a, { x: 0, z: -5.4, yaw: 0 }).gap - 1) < 1e-6);
  const deep = between(a, { x: 1.5, z: 0, yaw: 0 });
  assert.ok(Math.abs(deep.gap + 0.2) < 1e-6 && deep.nx < -0.99);
  assert.ok(closeness(a, { x: 2.3, z: 0, yaw: 0 }).close > 0.99);
  assert.ok(Math.abs(closeness(a, { x: 0, z: -5, yaw: 0 }).close - 0.5) < 0.01);
  assert.equal(closeness(a, { x: 6, z: 0, yaw: 0 }).close, 0);
});

test('sliding counts from ten degrees, on wheels that stand on the ground', () => {
  const car = (degrees, speed = 13, wheels = 4) => ({ x: 0, z: 0, yaw: degrees * RAD, vx: 0, vz: speed, wheels });
  assert.ok(Math.abs(slipOf(car(30)) - 30) < 1e-6);
  assert.deepEqual([5, 18, 40, 85].map(d => sliding(car(d))), [0, 1, 1, 0]);
  assert.equal(sliding(car(30, 5)), 0);
  assert.equal(sliding(car(30, 13, 2)), 0);
});

test('door to door and both sideways scores most of what is possible', () => {
  const { points, build, missing } = run({ chase: door });
  assert.ok(points > PERFECT * 0.6 && points < PERFECT * 1.3, `${points} of ${PERFECT}`);
  assert.ok(build > 2.5 && missing < 0.05);
});

test('the farther apart, the less', () => {
  const at = gap => run({ chase: (t, s) => ({ left: (1.7 + gap) / Math.cos(35 * RAD) * (sideAt(s, 3, 6) || 1), ahead: 0 }) }).points;
  const scores = [0.3, 1, 2, 3, 5].map(at);
  scores.forEach((p, i) => i && assert.ok(p < scores[i - 1] || p === 0, scores.join(' ')));
  assert.ok(scores[2] < scores[0] * 0.5);
  assert.ok(scores[4] < 5, scores.join(' '));
});

test('no points on grip, with one car on grip, or in front of the leader', () => {
  assert.equal(run({ lead: () => ({ angle: 3 }), chase: (t, s) => ({ ...door(t, s), angle: 3 }) }).points, 0);
  assert.equal(run({ chase: (t, s) => ({ ...door(t, s), angle: 3 }) }).points, 0);
  assert.equal(run({ chase: (t, s) => ({ ...door(t, s), ahead: 3.2 }) }).points, 0);
});

test('leaning on the other car the whole way earns next to nothing', () => {
  const leaning = run({ chase: (t, s) => ({ left: 1.6 * (sideAt(s, 3, 6) || 1), ahead: 0 }) }).points, clean = run({ chase: door }).points;
  assert.ok(leaning < clean * 0.12, `${leaning} against ${clean}`);
  const tapping = run({ chase: (t, s) => ({ left: (t % 1 < 0.5 ? 1.6 : 1.9) * (sideAt(s, 3, 6) || 1), ahead: 0 }) }).points;
  assert.ok(tapping < clean * 0.6, `${tapping} against ${clean}`);
});

test('circling beside the track earns nothing, and the run ends by itself', () => {
  const judge = new TandemJudge(0), middle = { x: 909, z: -1602 };
  for (let ms = 0; ms < 70_000; ms += 66) for (const who of [0, 1]) {
    const a = ms / 1000 * 1.2 + who * 0.4, r = 8;
    judge.add(who, { at: ms + who * 20, x: middle.x + Math.sin(a) * r, z: middle.z + Math.cos(a) * r, yaw: a + Math.PI / 2 + 0.6, vx: Math.cos(a) * 9.6, vz: -Math.sin(a) * 9.6, wheels: 4 });
  }
  assert.equal(judge.points, 0);
  assert.ok(judge.done);
});

test('a spin takes the build-up, not the points', () => {
  let before = 0, after = null;
  const judge = new TandemJudge(0);
  for (let ms = 0; ms < 20_000 && !judge.done; ms += 50) {
    const s = START + 13 * ms / 1000, spun = s > 60 && s < 66;
    if (s < 60) before = judge.points;
    judge.add(0, on(s, 0, 13, 35, ms));
    judge.add(1, on(s - 0.8, 2.3 * (sideAt(s, 3, 6) || 1), 13, spun ? 120 : 35, ms + 1));
    if (s > 66 && after === null) { after = judge.build; assert.ok(judge.points >= before); }
  }
  assert.ok(before > 0 && after < 1.3, `${before} ${after}`);
});

test('two browsers get the same score from the same packets in another order', () => {
  const packets = [];
  for (let ms = 0; ms < 20_000; ms += 1) {
    const s = START + 13 * ms / 1000;
    if (ms % 66 === 0) packets.push([ms, 0, on(s, 0, 13, 35, ms)]);
    if (ms % 66 === 31) packets.push([ms, 1, on(s - 0.8, 2.4 * (sideAt(s, 3, 6) || 1), 13, 30, ms)]);
  }
  const score = late => { const judge = new TandemJudge(0); for (const [, who, car] of packets.map(p => [p[0] + (p[1] === late ? 140 : 0), p[1], p[2]]).sort((a, b) => a[0] - b[0])) judge.add(who, car); return judge.points; };
  assert.ok(score(0) > 500);
  assert.equal(score(0), score(1));
});

test('missing packets cost no points and are counted', () => {
  const judge = new TandemJudge(0);
  for (let ms = 0; ms < 20_000; ms += 50) {
    const s = START + 13 * ms / 1000;
    judge.add(0, on(s, 0, 13, 35, ms));
    if (ms < 6000 || ms > 7000) judge.add(1, on(s - 0.8, 2.3 * (sideAt(s, 3, 6) || 1), 13, 35, ms + 1));
  }
  assert.ok(judge.missing > 0.02 && judge.missing < 0.12, `${judge.missing}`);
  assert.ok(judge.points > PERFECT * 0.4);
});

test('a mark counts once', () => {
  const judge = run({ lead: (t, s) => { const mark = MARKS.find(m => s > m.from - 6 && s < m.to + 6); return mark ? { left: (mark.low + mark.high) / 2 + (mark.end === 'tail' ? 1.2 : -1.2) * Math.sign(sideAt(s, 3, 6)) } : {}; }, chase: door });
  assert.ok(judge.marks.size <= MARKS.length);
});
