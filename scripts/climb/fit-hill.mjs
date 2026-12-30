// Heights of the roads between the main road and the car park of the Papan Suhu, for HEIGHTS in resortRoads.ts. No map has them, so they are the most even ones
// that meet the main road, the yard and each other, with slopes a car can take on the finished surface. Run again after a line of these roads or the yard's edge moves:
// node --experimental-strip-types scripts/climb/fit-hill.mjs
import { outsideYard, yardLevel } from '../../components/game/environment/hotelDrive.ts';
import { ease, halfAt, halfOf, HILL_ROADS, outsideOf, profile, resortFrame, resortPlaces, roadLength, weightOf } from '../../components/game/environment/resortRoads.ts';
import { leaving } from '../../components/game/environment/sideRoads.ts';
import { nearestLoopPoint, ROAD_LENGTH, roadFrame } from '../../components/game/environment/track.ts';

const EVERY = 4;
/** Steepest slope along the middle, a lane's half width aside and along the kerbs where it is wider, metres a car can sit askew across half a metre, and between the ways up and down where they run side by side. */
const STEEP = 0.1588, STEEP_SIDE = 0.1975, STEEP_EDGE = 0.245, ASKEW = 0.077, ASKEW_EDGE = 0.098, APART = 1.46, BESIDE = 9.5;
/** Up to here from the main road's middle a road keeps the height of that. */
const SHARED = 8.6;
/** The land behind the hotel, where the service lane begins. */
const YARD_BEHIND = 448;

const roads = {};
let size = 0;
for (const name of HILL_ROADS) {
  const length = roadLength(name), count = Math.round(length), knots = Math.round(length / EVERY) + 1;
  roads[name] = { length, count, knots, from: size, shares: Array.from({ length: knots }, (_, k) => profile(Array.from({ length: knots }, (_, i) => +(i === k)), count)) };
  size += knots;
}
// A height is a row: what each unknown counts in it, and in the last place what is known.
const row = () => new Float64Array(size + 1);
const add = (to, other, share) => { for (let i = 0; i <= size; i++) to[i] += other[i] * share; return to; };
const known = value => { const out = row(); out[size] = value; return out; };
const minus = (a, b) => add(a.slice(), b, -1);

function own(name, s) {
  const { length, count, knots, from, shares } = roads[name], at = Math.min(count - 1e-9, Math.max(0, s / length * count)), i = Math.floor(at), out = row();
  for (let k = 0; k < knots; k++) out[from + k] = shares[k][i] + (shares[k][i + 1] - shares[k][i]) * (at - i);
  return out;
}
/** The finished surface on the asphalt of these roads, as sideRoads.ts and track.ts make it. */
function surface(x, z) {
  const out = row(), yard = outsideYard(x, z), flat = known(yardLevel(x, z));
  if (yard <= 0) return flat;
  let weights = 0;
  for (const place of resortPlaces(x, z)) if (roads[place.name]) { const weight = weightOf(place); add(out, own(place.name, place.s), weight); weights += weight; }
  const share = yard === Infinity ? 1 : ease(yard / leaving(x)), side = add(flat.map(v => v * (1 - share)), out, share / weights);
  const loop = nearestLoopPoint(x, z), free = ease((loop.away - 6) / 7);
  return free === 1 ? side : add(known(roadFrame(loop.distance / ROAD_LENGTH).point.y * (1 - free)), side, free);
}
const beside = (name, s, o) => { const { x, z, rx, rz } = resortFrame(name, s); return { x: x + rx * o, z: z + rz * o }; };

/** Rows that should be zero, with their weight, and rows that should stay between -most and most. */
const wishes = [], limits = [];
for (const name of HILL_ROADS) {
  const { length, count, from, knots } = roads[name];
  for (let s = 0; s < count; s += 1) {
    const step = minus(own(name, s + 1), own(name, s));
    wishes.push([step, 1]);
    if (s) wishes.push([minus(step, minus(own(name, s), own(name, s - 1))), 30]);
    const { x, z } = resortFrame(name, s), loop = nearestLoopPoint(x, z), yard = outsideYard(x, z);
    if (yard <= 0) wishes.push([minus(own(name, s), known(yardLevel(x, z))), 300]);
    if (loop.away < SHARED) wishes.push([minus(own(name, s), known(roadFrame(loop.distance / ROAD_LENGTH).point.y)), 300]);
  }
  for (let k = 1; k < knots - 1; k++) { const bend = row(); bend[from + k - 1] = bend[from + k + 1] = 1; bend[from + k] = -2; wishes.push([bend, 3]); }
  for (let s = 0; s < length - 1; s++) for (const [o, steep] of [[0.75 - halfAt(name, s, -1), STEEP_EDGE], [0.75 - halfOf(name), STEEP_SIDE], [0, STEEP], [halfOf(name) - 0.75, STEEP_SIDE], [halfAt(name, s, 1) - 0.75, STEEP_EDGE]]) {
    const a = beside(name, s, o), b = beside(name, s + 1, o);
    limits.push([minus(surface(b.x, b.z), surface(a.x, a.z)), steep * Math.max(0.7, Math.hypot(b.x - a.x, b.z - a.z))]);
    const l = beside(name, s, o - 0.5), r = beside(name, s, o + 0.5);
    limits.push([minus(surface(r.x, r.z), surface(l.x, l.z)), 2 * (steep === STEEP_EDGE ? ASKEW_EDGE : ASKEW)]);
  }
}
/** Where a lane meets a steeper one from the side, and in the hairpin, the four wheels of a car stand as nearly in one plane as can be. */
const CORNERS = [[766, -1625], [797, -1631]], WARPED = 0.3;
for (const [x, z] of CORNERS) for (let i = -6; i <= 6; i++) for (let k = -6; k <= 6; k++) for (let turn = 0; turn < 4; turn++) {
  const c = Math.cos(turn * Math.PI / 4), s = Math.sin(turn * Math.PI / 4), wheels = [[1.25, 0.75], [1.25, -0.75], [-1.25, 0.75], [-1.25, -0.75]].map(([u, v]) => ({ x: x + i * 1.5 + c * u - s * v, z: z + k * 1.5 + s * u + c * v }));
  if (wheels.some(p => resortPlaces(p.x, p.z).every(place => !roads[place.name] || outsideOf(place) > -0.2))) continue;
  const [a, b, d, e] = wheels.map(p => surface(p.x, p.z)), warp = minus(minus(a, b), minus(d, e));
  wishes.push([warp, 400]); limits.push([warp, WARPED]);
}
const lastOf = name => roadLength(name);
for (const [name, s, other] of [['rampIn', lastOf('rampIn'), 'hill'], ['rampOut', 0, 'hill'], ['up', 0, 'hill'], ['down', lastOf('down'), 'hill'], ['service', lastOf('service'), 'up']]) {
  const { x, z } = resortFrame(name, s);
  wishes.push([minus(own(name, s), own(other, resortPlaces(x, z).find(p => p.name === other).s)), 1000]);
}
let cross = { gap: Infinity };
for (let s = 0; s < lastOf('service'); s += 0.25) { const { x, z } = resortFrame('service', s), { away, s: at } = resortPlaces(x, z).find(p => p.name === 'down'); if (away < cross.gap) cross = { gap: away, s, at }; }
wishes.push([minus(own('service', cross.s), own('down', cross.at)), 1000], [minus(own('service', 0), known(YARD_BEHIND)), 0.2]);
for (let s = 0; s < lastOf('up'); s++) { const { x, z } = resortFrame('up', s), down = resortPlaces(x, z).find(p => p.name === 'down'); if (down?.away < BESIDE) limits.push([minus(own('up', s), own('down', down.s)), APART]); }

// Least squares within the limits: each limit that is passed pushes back, a little harder every round (the method of multipliers).
const PUSH = 3000, ROUNDS = 400, TRIES = 6;
const parts = r => Array.from(r.subarray(0, size), (share, i) => [i, share]).filter(([, share]) => share);
const goals = wishes.map(([r, weight]) => ({ parts: parts(r), weight, goal: -r[size] }));
const bounds = limits.map(([r, most]) => ({ parts: parts(r), low: -most - r[size], high: most - r[size], force: 0 }));
let heights = new Float64Array(size);
const sumOf = ({ parts }) => parts.reduce((sum, [i, share]) => sum + share * heights[i], 0);
const past = bound => { const v = sumOf(bound); return Math.max(bound.low - v, v - bound.high); };
function solve(rows) {
  const a = Array.from({ length: size }, () => new Float64Array(size + 1)), x = new Float64Array(size);
  for (const { parts, weight, goal } of rows) for (const [i, p] of parts) { a[i][size] += weight * p * goal; for (const [j, q] of parts) a[i][j] += weight * p * q; }
  for (let i = 0; i < size; i++) for (let k = i + 1; k < size; k++) { const f = a[k][i] / a[i][i]; if (f) for (let j = i; j <= size; j++) a[k][j] -= f * a[i][j]; }
  for (let i = size - 1; i >= 0; i--) { let sum = a[i][size]; for (let j = i + 1; j < size; j++) sum -= a[i][j] * x[j]; x[i] = sum / a[i][i]; }
  return x;
}
heights = solve(goals);
for (let round = 0; round < ROUNDS; round++) {
  const pushed = bound => { const v = sumOf(bound) + bound.force / PUSH; return v > bound.high ? bound.high : v < bound.low ? bound.low : null; };
  for (let k = 0; k < TRIES; k++) heights = solve([...goals, ...bounds.flatMap(bound => { const edge = pushed(bound); return edge === null ? [] : [{ parts: bound.parts, weight: PUSH, goal: edge - bound.force / PUSH }]; })]);
  for (const bound of bounds) { const edge = pushed(bound); bound.force = edge === null ? 0 : bound.force + PUSH * (sumOf(bound) - edge); }
}
for (const name of HILL_ROADS) {
  const { from, knots } = roads[name], own = Array.from(heights.slice(from, from + knots), v => +v.toFixed(2)), lines = [];
  for (let i = 0; i < knots; i += 28) lines.push(`    ${own.slice(i, i + 28).join(', ')},`);
  console.log(`  ${name}: [\n${lines.join('\n')}\n  ],`);
}
console.error(`Farthest past a limit: ${Math.max(...bounds.map(past)).toFixed(3)} m.`);
