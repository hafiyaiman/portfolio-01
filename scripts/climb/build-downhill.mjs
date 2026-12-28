// Works out where the way down runs beside the climb, and how far above or below it. Run: node --experimental-strip-types scripts/climb/build-downhill.mjs
// The game's climb is one road with a way on each side. Where the mapped carriageways part, this opens the ground between them.
import fs from 'node:fs/promises';
import { CatmullRomCurve3, Vector3 } from 'three';
import { CLIMB_POINTS, CLIMB_SPACING as STEP } from '../../components/game/environment/climbRoute.mjs';
import { climbFrame, climbLegs } from '../../components/game/environment/climb.ts';
import { PLAZA_REACH, SPLIT, WALL } from '../../components/game/environment/toll.ts';
import { nearestLoopPoint, ROAD_WIDTH } from '../../components/game/environment/track.ts';
import { islandGround } from './entrance.mjs';
import { readMap, readSurvey } from './sources.mjs';

/** Middle to middle of two carriageways that share one wall. */
const TOGETHER = 2 * SPLIT;
/** Ground narrower than this between them is only the wall. The widest that fits beside a road which is built as one. */
const LEAST = 2.2, MOST = 26;
/** Metres the way down may swing aside per metre, how steep the ground between the ways gets, and how fast their heights may part. */
const SWING = 0.2, BANK = 0.7, PART = 0.05, STEEPEST = 0.15;
/** From the climb's centreline to the outer edge of the way down where only the wall lies between. */
const EDGE = ROAD_WIDTH / 2 + SPLIT;

const [{ down, places }, surveyAt] = await Promise.all([readMap(), readSurvey()]);
const count = CLIMB_POINTS.length, frames = CLIMB_POINTS.map((_, i) => climbFrame(i * STEP));

function shape(line) {
  const spaced = points => { const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal'); curve.arcLengthDivisions = points.length * 12; return curve.getSpacedPoints(Math.round(curve.getLength() / 3)).map(p => [p.x, p.z]); };
  let points = spaced(line);
  for (let pass = 0; pass < 12; pass++) points = points.map((p, i) => !i || i === points.length - 1 ? p : [0, 1].map(k => (points[i - 1][k] + 2 * p[k] + points[i + 1][k]) / 4));
  return points;
}
const blur = (values, metres, step) => {
  const reach = Math.ceil(metres * 3 / step), last = values.length - 1;
  return values.map((_, i) => {
    let sum = 0, weights = 0;
    for (let k = -reach; k <= reach; k++) { const weight = Math.exp(-((k * step / metres) ** 2) / 2); sum += values[Math.min(last, Math.max(0, i + k))] * weight; weights += weight; }
    return sum / weights;
  });
};
/** The highest line below `values` that rises and falls no faster than `rate`. */
const ease = (values, rates) => {
  const low = [...values], rate = typeof rates === 'function' ? rates : () => rates;
  for (let i = 1; i < low.length; i++) low[i] = Math.min(low[i], low[i - 1] + rate(i));
  for (let i = low.length - 2; i >= 0; i--) low[i] = Math.min(low[i], low[i + 1] + rate(i));
  return low;
};
const limitGrade = (values, rate) => { const above = ease(values, rate), below = ease(values.map(v => -v), rate); return above.map((v, i) => (v - below[i]) / 2); };

// The way down has heights of its own: the survey under its own line, shaped like the climb's in build-route.mjs.
const line = shape(down), along = [0];
for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
const pace = along.at(-1) / (line.length - 1);
let level = blur(line.map(([x, z]) => surveyAt(x, z)), 90, pace);
for (let pass = 0; pass < 6; pass++) level = blur(limitGrade(level, 0.125 * pace), 35, pace);
// The same for the climb, so that both carry the same smoothing. Only their difference counts.
let own = blur(CLIMB_POINTS.map(([x, , z]) => surveyAt(x, z)), 90, STEP);
for (let pass = 0; pass < 6; pass++) own = blur(limitGrade(own, 0.105 * STEP), 35, STEP);

/** Where the way down crosses the line straight across the climb, on its right-hand side. */
const mapped = frames.map(({ point, right, tangent }) => {
  const on = ([x, z], axis) => (x - point.x) * axis.x + (z - point.z) * axis.z;
  let best = null;
  for (let i = 1; i < line.length; i++) {
    if (Math.abs(line[i][0] - point.x) + Math.abs(line[i][1] - point.z) > 260) continue;
    const a = on(line[i - 1], tangent), b = on(line[i], tangent);
    if (!(a >= 0 && b < 0)) continue;
    const t = a / (a - b), aside = -(on(line[i - 1], right) * (1 - t) + on(line[i], right) * t);
    if (aside > -3 && aside < 150 && (!best || aside < best.aside)) best = { aside, level: level[i - 1] * (1 - t) + level[i] * t };
  }
  return best;
});

const headings = frames.map(({ tangent }) => Math.atan2(tangent.x, tangent.z));
/** Radius of right-hand bends, where the way down runs on the inside. */
const inside = i => { let turn = 0; for (let k = -2; k <= 2; k++) { const a = headings[Math.max(0, i + k - 1)], b = headings[Math.min(count - 1, i + k + 1)]; turn = Math.max(turn, Math.atan2(Math.sin(a - b), Math.cos(a - b)) / (2 * STEP)); } return turn > 1e-4 ? 1 / turn : Infinity; };
const outlines = places.map(({ outline }) => outline);

const reasons = new Array(count).fill('');
let band = mapped.map((place, i) => {
  const d = i * STEP, { point, right, tangent } = frames[i];
  let most = MOST, why = 'most';
  const cap = (value, reason) => { if (value < most) { most = value; why = reason; } };
  // No bend of the way down gets much tighter than the climb's own tightest.
  cap(Math.min(0.72 * inside(i) - EDGE, inside(i) - SPLIT - 14.5), 'bend');
  for (const leg of climbLegs(point.x, point.z, 110)) if (Math.abs(leg.distance - d) > 60) { const p = climbFrame(leg.distance).point; if ((p.x - point.x) * right.x + (p.z - point.z) * right.z < 0) cap(leg.away - 2 * EDGE - 9, 'leg'); }
  cap(nearestLoopPoint(point.x, point.z).away - EDGE - 30, 'loop');
  for (const outline of outlines) for (const [x, z] of outline) {
    const ahead = (x - point.x) * tangent.x + (z - point.z) * tangent.z, aside = -((x - point.x) * right.x + (z - point.z) * right.z);
    if (Math.abs(ahead) < 14 && aside > 0 && aside < 70) cap(aside - EDGE - 7, 'building');
  }
  // The climb needs its single road at both ends.
  if (d < 110 || d > WALL.to - 60) cap(0, 'end');
  // At the toll the way down has a place of its own. Before it the road is already bent as tightly as it can be.
  if (d > PLAZA_REACH.from - 40 && d < PLAZA_REACH.from + 60) cap(0, 'toll');
  const wanted = place ? place.aside - TOGETHER : MOST;
  reasons[i] = wanted > most + 1 ? why : '';
  return Math.max(0, Math.min(wanted, most));
});
band = blur(ease(blur(band, 10, STEP).map((v, i) => Math.min(v, band[i])), SWING * STEP), 9, STEP).map(v => v < LEAST ? 0 : v);
// Slivers of ground shorter than 60 m would only look like a mistake.
for (let i = 0; i < count;) { let k = i; while (k < count && band[k] > 0) k++; if (k > i && ((k - i) * STEP < 60 || Math.max(...band.slice(i, k)) < 4)) band.fill(0, i, k); i = Math.max(k, i + 1); }
// From the wall the ground opens smoothly instead of starting LEAST wide.
band = blur(ease(band, SWING * STEP), 8, STEP).map(v => v < 0.05 ? 0 : v);
// The guardhouse at Genting Sempah stands on an island of its own, as wide as on the map.
band = band.map((v, i) => Math.max(v, islandGround(i * STEP)));

let drop = mapped.map((place, i) => place ? own[i] - place.level : NaN);
for (let i = 0; i < count; i++) if (Number.isNaN(drop[i])) { let a = i, b = i; while (a > 0 && Number.isNaN(drop[a])) a--; while (b < count - 1 && Number.isNaN(drop[b])) b++; const [u, v] = [drop[a], drop[b]].map((x, k, all) => Number.isNaN(x) ? all[1 - k] : x), t = b > a ? (i - a) / (b - a) : 0; drop[i] = u + (v - u) * t; }
const crossing = d => Math.min(...WALL.gaps.map(at => Math.abs(d - at))) - WALL.gap / 2 - 4;
const room = band.map((v, i) => Math.max(0, Math.min(BANK * (v - 1.4), 0.12 * crossing(i * STEP))));
// Less room than the least within reach of the rounding: afterwards nothing has to be cut off, which would leave a bump in the road.
const ROUND = 12, near = room.map((_, i) => Math.min(...room.slice(Math.max(0, i - Math.ceil(1.8 * ROUND / STEP)), i + Math.ceil(1.8 * ROUND / STEP) + 1)));
drop = drop.map((v, i) => Math.sign(v) * Math.min(Math.abs(v), near[i]));
// On the inside of a bend the way down is shorter than the climb, so there the same fall makes it steeper.
const rates = frames.map(({ point }, i) => {
  const side = k => { const f = frames[Math.min(count - 1, Math.max(0, k))], o = -(2 * SPLIT + band[Math.min(count - 1, Math.max(0, k))]) + SPLIT; return [f.point.x + f.right.x * o, f.point.z + f.right.z * o]; };
  const [a, b] = [side(i - 2), side(i + 2)], share = Math.hypot(a[0] - b[0], a[1] - b[1]) / (4 * STEP), rise = Math.abs(frames[Math.min(count - 1, i + 2)].point.y - frames[Math.max(0, i - 2)].point.y) / (4 * STEP);
  return STEP * Math.max(0.008, Math.min(PART, STEEPEST * share - rise));
});
const calm = rates.map((_, i) => Math.min(...rates.slice(Math.max(0, i - 4), i + 5)));
const above = ease(drop.map(v => Math.max(0, v)), i => calm[i]), under = ease(drop.map(v => Math.max(0, -v)), i => calm[i]);
drop = above.map((v, i) => v - under[i]);
drop = blur(drop, ROUND, STEP);
drop = drop.map(v => Math.abs(v) < 0.02 ? 0 : v);

const round = v => Number(v.toFixed(2)) + 0;
await fs.writeFile('components/game/environment/downRoute.mjs', `// Generated by scripts/climb/build-downhill.mjs from OpenStreetMap (ODbL) and Terrain Tiles heights. Do not edit.
// For every point of CLIMB_POINTS: metres of ground between the two ways, and metres the way down lies below the way up.
export const DOWN_BAND = ${JSON.stringify(band.map(round))};
export const DOWN_DROP = ${JSON.stringify(drop.map(round))};
`);
const share = test => (100 * band.filter((v, i) => test(v, drop[i])).length / count).toFixed(0);
console.log(`ways apart on ${share(v => v > 1)}% of the climb, more than 1 m lower on ${share((v, y) => y > 1)}%, higher on ${share((v, y) => y < -1)}%`);
for (let i = 0; i < count;) {
  let k = i; while (k < count && band[k] > 0) k++;
  if (k > i) { const at = band.slice(i, k), y = drop.slice(i, k), real = mapped.slice(i, k).map(m => m ? m.aside - TOGETHER : NaN), raw = mapped.slice(i, k).map((m, n) => m ? own[i + n] - m.level : NaN).filter(v => !Number.isNaN(v)); console.log(`${(i * STEP).toFixed(0)}-${(k * STEP).toFixed(0)} m: up to ${Math.max(...at).toFixed(1)} m of ground (map ${Math.max(...real.filter(v => !Number.isNaN(v))).toFixed(0)}), ${Math.max(...y).toFixed(1)} m lower, ${Math.max(...y.map(v => -v)).toFixed(1)} m higher (survey ${Math.min(...raw).toFixed(0)} to ${Math.max(...raw).toFixed(0)}) ${[...new Set(reasons.slice(i, k))].filter(Boolean)}`); }
  i = Math.max(k, i + 1);
}
let free = '', from = null; for (let i = 0; i <= count; i++) { const ok = i < count && band[i] === 0; if (ok && from === null) from = i; if (!ok && from !== null) { if ((i - from) * STEP > 50) free += ` ${(from * STEP).toFixed(0)}-${(i * STEP).toFixed(0)}`; from = null; } }
console.log('one wall:' + free);
