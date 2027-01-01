// What divides the two ways of the climb, by the runs that wallRuns() of climb/road.mjs reads from the table: walls of rubble, hedges on them, low planters, strips with shrubs, and the posts of steel rails.
// All of it lies inside the wall that cars run into, which is 0.6 m wide and 1.4 m high. road.mjs draws concrete and the beams of the rails.
import { Vector3 } from 'three';
import { wallTypeAt } from '../climb/road.mjs';
import { CONCRETE, CORES, LONG, putCore, putHedgeOn, putStrip, putWall, SEAM, sectionsOf, STONE, TURF, weathered } from './edges.mjs';
import { hash } from './signs.mjs';

/** Half the width of every wall, its foot under the road, and the longest piece of a core. No divider ever breaks. */
const HALF = 0.28, FOOT = -0.1, CORE_PIECE = 6;
/** Height of each wall above the road, and of the hedge or the shrubs on it: `low` to `high` from one shrub to the next. */
const WALLS = {
  stone: { top: 0.85 },
  hedge: { top: 0.5, half: 0.27, low: 1.3, high: 1.3, core: 0.1, coreHigh: 1 },
  planter: { top: 0.45, half: 0.25, low: 0.66, high: 0.8, core: 0.06, coreHigh: 0.55 },
  strip: { top: 0.15, half: 0.2, low: 0.76, high: 0.8, core: 0.08, coreHigh: 0.5 },
};
/** Metres between two shrubs of their own height, half the width of the turf between the kerbs of a strip, and the length of a kerb block. */
const SHRUB = 1.1, BED = 0.19, BLOCK = LONG / 2;
/** Posts of a steel rail: metres between them, from one end to the first, and that a lamp keeps free. */
const POSTS = { gap: 3, first: 0.3, free: 0.4 };
const STEEL = [0.72, 0.75, 0.75], UP = new Vector3(0, 1, 0);

/** Metres that the pole of a twin lamp goes on below the 0.6 m of a concrete wall, by what it stands on. */
const LOW = { hedge: 0.1, planter: 0.15, strip: 0.45, rail: 0.45 };
export const poleBelow = (d, way) => LOW[wallTypeAt(d, way)] ?? 0;

/** Kerb blocks of concrete, each of its own tone. */
const kerbTint = seed => { const plain = weathered(CONCRETE, seed); return (s, high, middle = s) => plain(s, high).map(v => v * (0.78 + 0.5 * hash(Math.floor(middle / BLOCK), seed, 979))); };

/** Draws every run but those of concrete, closed at both ends, with plain cores in `flat`. `lamps` are the twin lamps of the climb: on a rail each stands on a footing of its own. */
export function buildDividers(mesh, flat, runs, lamps = []) {
  for (const { type, way, from, to, places } of runs) {
    const seed = Math.round(from) + (way === 'up' ? 20011 : 70001);
    if (type === 'rail') putPosts(mesh, places, lamps.filter(({ d, twin }) => d > from && d < to && (way === 'down') === (twin.arms?.length === 1 && twin.arms[0] < 0)));
    if (!(type in WALLS)) continue;
    const { top, half, low, high, core, coreHigh } = WALLS[type], isStrip = type === 'strip', profile = [[-HALF, FOOT], [-HALF, SEAM], [-HALF, top], [HALF, top], [HALF, SEAM], [HALF, FOOT]];
    putWall(mesh, places, profile, isStrip ? { tile: 'concrete', tint: kerbTint(seed), piece: BLOCK, blocks: true } : { tile: 'rubble', tint: weathered(STONE, seed), piece: LONG });
    putCore(flat, places, profile, isStrip ? CORES.concrete : CORES.stone, { piece: CORE_PIECE });
    if (isStrip) putStrip(mesh, places, [[-BED, top + 0.005], [BED, top + 0.005]], 'turf', () => TURF, LONG);
    if (!half) continue;
    const line = sectionsOf(places, { piece: SHRUB });
    putHedgeOn(mesh, flat, line, { base: top, half, high: i => low + (high - low) * hash(i, seed, 977), core, coreHigh, piece: CORE_PIECE, seed });
  }
}

/** One row of posts between the two beams of a rail, and the footings of the lamps in it. */
function putPosts(mesh, places, lamps) {
  for (const { p, twin: { right, tangent } } of lamps) mesh.box({ origin: p, x: right, z: tangent }, [-0.18, 0.18], [FOOT, 0.17], [-0.18, 0.18], 'concrete', CONCRETE, { skip: 'bottom' });
  const line = sectionsOf(places), long = line.at(-1).s - 2 * POSTS.first, count = Math.ceil(long / POSTS.gap);
  for (let k = 0; k <= count; k++) {
    const s = POSTS.first + long * k / count, i = Math.max(1, line.findIndex(section => section.s >= s)), [a, b] = [line[i - 1], line[i]], t = (s - a.s) / (b.s - a.s), at = key => a[key] + (b[key] - a[key]) * t;
    const origin = new Vector3(at('x'), at('y'), at('z')), x = new Vector3(at('ox'), 0, at('oz')).normalize();
    if (lamps.some(({ p }) => Math.hypot(p.x - origin.x, p.z - origin.z) < POSTS.free)) continue;
    mesh.box({ origin, x, z: x.clone().cross(UP) }, [-0.19, 0.19], [FOOT, 0.7], [-0.05, 0.05], 'metal', STEEL, { skip: 'bottom' });
  }
}
