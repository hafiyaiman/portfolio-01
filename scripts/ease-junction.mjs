// At KM 19.2 the GPS file follows the thin lines of a junction: a hook to the left and nearly a U-turn to the right within 40 m. In videos of
// the drive the road goes straight on there. This lays one wide bend through the junction. A route that has it says so and is left alone.
// Run once after level-loop.mjs: node --experimental-strip-types scripts/ease-junction.mjs, then everything from build-route.mjs down in components/game/README.md
import fs from 'node:fs/promises';
import { CubicBezierCurve, Vector2 } from 'three';
import { ROUTE_INFO, ROUTE_POINTS } from '../components/game/environment/gentingRoute.mjs';
import { readGround } from './climb/ground.mjs';

const route = 'components/game/environment/gentingRoute.mjs';
/** The last point before the junction and the first one after it that stay. */
const FROM = [1599.4, -1433], TO = [1602, -1301.5];
/** The pavement stays this far above the ground beside it. */
const CLEAR = 0.2, ASIDE = 7.5;
if (ROUTE_INFO.eased) { console.log('already eased'); process.exit(); }

const nearest = ([x, z]) => ROUTE_POINTS.reduce((best, p, i) => { const away = Math.hypot(p[0] - x, p[2] - z); return away < best.away ? { i, away } : best; }, { i: 0, away: Infinity }).i;
const from = nearest(FROM), to = nearest(TO), at = i => new Vector2(ROUTE_POINTS[i][0], ROUTE_POINTS[i][2]);
const a = at(from), b = at(to), before = a.clone().sub(at(from - 2)).normalize(), after = at(to + 2).sub(b).normalize(), reach = a.distanceTo(b) * 0.36;
const curve = new CubicBezierCurve(a, a.clone().addScaledVector(before, reach), b.clone().addScaledVector(after, -reach), b);
const count = Math.round(curve.getLength() / 10), { heightAt } = await readGround();
const low = ROUTE_POINTS[from][1], high = ROUTE_POINTS[to][1];
const need = Array.from({ length: count + 1 }, (_, i) => {
  const p = curve.getPointAt(i / count), t = curve.getTangentAt(i / count);
  return Math.max(...[-5, 0, 5].flatMap(s => [-1, -0.5, 0, 0.5, 1].map(o => heightAt(p.x + t.x * s + t.y * o * ASIDE, p.y + t.y * s - t.x * o * ASIDE)))) + CLEAR;
});
const points = Array.from({ length: count - 1 }, (_, k) => {
  const i = k + 1, p = curve.getPointAt(i / count), plain = low + (high - low) * i / count;
  return [p.x, Math.max(plain, need[i], (need[i - 1] + need[i + 1]) / 2), p.y].map(v => Number(v.toFixed(3)));
});
const rows = [...ROUTE_POINTS.slice(0, from + 1), ...points, ...ROUTE_POINTS.slice(to)];
const lengthOf = line => line.reduce((sum, [x, , z], i) => { const [p, , q] = line.at(i - 1); return sum + Math.hypot(x - p, z - q); }, 0);
const text = await fs.readFile(route, 'utf8'), head = text.slice(0, text.indexOf('export const ROUTE_POINTS'));
const info = { ...ROUTE_INFO, lengthMeters: Math.round(ROUTE_INFO.lengthMeters + lengthOf(rows) - lengthOf(ROUTE_POINTS)), eased: true };
await fs.writeFile(route, `${head.slice(0, head.indexOf('export const ROUTE_INFO'))}export const ROUTE_INFO = ${JSON.stringify(info, null, 2)};\nexport const ROUTE_POINTS = ${JSON.stringify(rows)};\n`);
console.log(`points ${from}-${to}: ${to - from - 1} became ${points.length}; ${ROUTE_INFO.lengthMeters} -> ${info.lengthMeters} m`);
