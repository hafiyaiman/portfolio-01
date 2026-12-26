// Places the towers of the two cable cars: components/game/environment/cableCarLines.mjs.
// The lines come from OpenStreetMap; how high each tower has to be follows from what lies under the ropes.
// Run after the world cells and the forest: node --experimental-strip-types scripts/build-cable-cars.mjs [--check]
import fs from 'node:fs/promises';
import { CABIN_REACH, GAUGE, sagAt } from '../components/game/environment/cableCar.ts';
import { fromLatLon } from './climb/sources.mjs';
import { readGround } from './climb/ground.mjs';
import { readTreeTops, visitBuilt } from './scenery/cableObstacles.mjs';
import { outsideRoads } from './scenery/towns.mjs';
import { PLACES } from './scenery/cableCarPlaces.mjs';

const OUTPUT = 'components/game/environment/cableCarLines.mjs';
/** Free height under a cabin, in metres, over what stands there. */
const FREE = { ground: 5, Pavement: 7, tree: 1, built: 3 };
/** Half the width that cabins sweep, with room to swing. */
const SWEEP = GAUGE / 2 + 1.6;
const LOWEST = 13, HIGHEST = 62, PIECE = 4;

const { lines } = JSON.parse(await fs.readFile('scripts/data/cable-cars.json', 'utf8')), trees = await readTreeTops(), ground = await readGround();
const result = [];
for (const { name, points } of lines) {
  const places = PLACES[name];
  if (process.env.TRY) places.moved = { ...places.moved, ...JSON.parse(process.env.TRY)[name] };
  let at = points.map(fromLatLon).map(([x, z]) => ({ x, z }));
  if (places.reversed) at.reverse();
  at = at.map((p, i) => {
    const { along = 0, aside = 0, least = LOWEST } = places.moved[i] ?? {}, a = at[Math.max(0, i - 1)], b = at[Math.min(at.length - 1, i + 1)], long = Math.hypot(b.x - a.x, b.z - a.z);
    const dx = (b.x - a.x) / long, dz = (b.z - a.z) / long;
    return { x: p.x + dx * along + dz * aside, z: p.z + dz * along - dx * aside, least, station: places.stations[i] };
  });
  const spans = at.slice(1).map((b, i) => {
    const a = at[i], length = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(length / PIECE);
    return { a: i, b: i + 1, length, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length, x: a.x, z: a.z, need: new Float64Array(n + 1).fill(-Infinity), why: Array(n + 1) };
  });
  const put = (x, y, z, reach, why) => {
    for (const s of spans) {
      const along = (x - s.x) * s.dx + (z - s.z) * s.dz, aside = Math.abs((x - s.x) * s.dz - (z - s.z) * s.dx);
      if (along < 0 || along > s.length || aside > SWEEP + reach) continue;
      const k = Math.round(along / s.length * (s.need.length - 1)), end = [s.a, s.b].some((i, e) => at[i].station && Math.abs(along - e * s.length) < at[i].station.clear);
      if (!end && y > s.need[k]) { s.need[k] = y; s.why[k] = why; }
    }
  };
  const feet = at.map(() => []), near = (x0, z0, x1, z1) => spans.some(s => {
    const b = at[s.b];
    return x1 > Math.min(s.x, b.x) - 8 && x0 < Math.max(s.x, b.x) + 8 && z1 > Math.min(s.z, b.z) - 8 && z0 < Math.max(s.z, b.z) + 8;
  });
  await visitBuilt(near, (node, x, y, z) => {
    if (node === 'Terrain_0') { put(x, y + FREE.ground, z, 0, 'ground'); at.forEach((p, i) => { if (Math.hypot(p.x - x, p.z - z) < 4) feet[i].push(y); }); }
    else put(x, y + (FREE[node] ?? FREE.built), z, 0, node);
  }, 3);
  // Only the tall middle of a crown counts. Clearing the outer leaves of about ten wide trees would take a tower of 75 m.
  for (const [x, z, radius, top] of trees) put(x, top + FREE.tree, z, Math.min(radius, 2.5), 'tree');
  const foot = at.map((p, i) => feet[i].length ? Math.min(...feet[i]) : ground.heightAt(p.x, p.z));
  const rope = at.map((p, i) => p.station?.rope ?? foot[i] + p.least), fixed = at.map(p => p.station?.rope !== undefined);
  // Raise the towers beside every place that is too low until nothing is.
  for (let round = 0; round < 4000; round++) {
    let worst = 0.02, where = null;
    for (const s of spans) s.need.forEach((need, k) => {
      const t = k / (s.need.length - 1), low = need + CABIN_REACH - (rope[s.a] * (1 - t) + rope[s.b] * t - sagAt(s.length, t));
      if (low > worst && !(fixed[s.a] && fixed[s.b])) { worst = low; where = { s, t }; }
    });
    if (!where) break;
    const { s, t } = where, a = fixed[s.a] ? 0 : 1 - t, b = fixed[s.b] ? 0 : t, sum = a * a + b * b;
    if (sum < 0.0025) throw new Error(`${name}: nothing can lift the rope beside station ${s.a}, ${s.why[Math.round(t * (s.need.length - 1))]} is ${worst.toFixed(1)} m too high at ${(t * s.length).toFixed(0)} m`);
    const share = (1 - t) * a + t * b;
    rope[s.a] += worst * a / share; rope[s.b] += worst * b / share;
  }
  at.forEach((p, i) => {
    const high = rope[i] - foot[i], away = outsideRoads([p.x, p.z]);
    const why = [i - 1, i].filter(k => spans[k]).map(k => { const s = spans[k]; let tight = Infinity, what = ''; s.need.forEach((need, j) => { const t = j / (s.need.length - 1), gap = rope[s.a] * (1 - t) + rope[s.b] * t - sagAt(s.length, t) - CABIN_REACH - need; if (gap < tight) { tight = gap; what = `${s.why[j]}@${(t * s.length).toFixed(0)}`; } }); return `${what} ${tight.toFixed(1)}`; });
    console.log(name, i, `(${p.x.toFixed(0)}, ${p.z.toFixed(0)})`, p.station ? 'station' : 'tower', `foot ${foot[i].toFixed(1)} high ${high.toFixed(1)} road ${away.toFixed(1)}`, why.join(' | '));
    if (!p.station && (high > HIGHEST || away < 2.5)) console.log('   ^^^ too high or too close to a road');
  });
  const round = v => Math.round(v * 100) / 100;
  result.push({ name, stops: at.map((p, i) => ({ x: round(p.x), z: round(p.z), foot: round(foot[i]), rope: round(rope[i]), ...(p.station && { station: true }) })) });
}
const text = `// Made by scripts/build-cable-cars.mjs from OpenStreetMap data (ODbL).\n/** @type {import('./cableCar').CableLine[]} */\nexport const CABLE_LINES = [\n${result.map(({ name, stops }) => `  { name: ${JSON.stringify(name)}, stops: [\n${stops.map(s => `    ${JSON.stringify(s)},`).join('\n')}\n  ] },`).join('\n')}\n];\n`;
if (process.argv.includes('--check')) { if ((await fs.readFile(OUTPUT, 'utf8')).replaceAll('\r\n', '\n') !== text) throw new Error('The cable car lines are out of date'); }
else await fs.writeFile(OUTPUT, text);
