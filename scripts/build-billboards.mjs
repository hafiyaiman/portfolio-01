// Writes components/game/environment/billboardPlaces.mjs: height, turn and feet of the billboards planned in billboards.ts, on the ground of the world.
// Run build-plants.mjs and build-climb-forest.mjs after it: plants keep clear of the boards and of the view on them.
// Usage: node --experimental-strip-types scripts/build-billboards.mjs
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { bandAt, plazaExtra } from '../components/game/environment/toll.ts';
import { climbSurfaceAt, CLIMB_LENGTH } from '../components/game/environment/climb.ts';
import { readerAt, routeFrame } from '../components/game/environment/route.ts';
import { ROAD_WIDTH } from '../components/game/environment/track.ts';
import { readGround } from './climb/ground.mjs';

const OUTPUT = new URL('../components/game/environment/billboardPlaces.mjs', import.meta.url);
/** Metres above the road, above the ground in front of it, and above the road under a gantry. */
const ABOVE_ROAD = 3.1, ABOVE_GROUND = 1.8, HEADROOM = 5.7;
/** Behind the pictures: the posts, and the feet of the braces. */
export const POST_ROW = -0.55, BRACE_ROW = -2;
/** Metres that a leg of the gantry stands beyond the pavement. */
const BESIDE = 1.7;
const cm = value => Math.round(value * 100) / 100 + 0;

/** placeBillboards(plans, heightAt) -> places, as billboards.ts describes them. */
export function placeBillboards(plans, heightAt) {
  return plans.map(plan => {
    const { at, across, look, width, kind = 'posts', raise = 0 } = plan;
    const { point, right, tangent } = routeFrame(at), x = point.x + right.x * across, z = point.z + right.z * across, eye = readerAt(plan, look).point, road = plan.down ? readerAt(plan, 0).point.y : point.y;
    const turn = kind === 'gantry' ? Math.atan2(-tangent.x, -tangent.z) : Math.atan2(eye.x - x, eye.z - z), c = Math.cos(turn), s = Math.sin(turn);
    const between = across < 0 && at < CLIMB_LENGTH && -across < bandAt(at);
    const land = (a, b) => { const px = x + c * a + s * b, pz = z - s * a + c * b; return between || kind === 'gantry' && a > 0 ? climbSurfaceAt(at, px, pz) : heightAt(px, pz); };
    if (kind === 'gantry') {
      // Its left leg stands behind the rail, its right one between the ways.
      const left = across - (ROAD_WIDTH / 2 + plazaExtra(at, 1) + BESIDE), far = across + bandAt(at) / 2, y = point.y + HEADROOM;
      return { x: cm(x), y: cm(y), z: cm(z), turn: Math.round(turn * 1e4) / 1e4, feet: [left, far].map(a => [cm(a), cm(land(a, 0) - y), 0]) };
    }
    let high = -Infinity;
    for (let a = -width / 2; a <= width / 2 + 0.01; a += width / 8) for (const b of [0, 1]) high = Math.max(high, land(a, b));
    const y = Math.max(road + ABOVE_ROAD, high + ABOVE_GROUND) + raise, spread = width * 0.36, columns = width > 10 ? [-spread, 0, spread] : [-spread, spread];
    const rows = kind === 'screen' || between ? [POST_ROW] : [POST_ROW, BRACE_ROW];
    return { x: cm(x), y: cm(y), z: cm(z), turn: Math.round(turn * 1e4) / 1e4, feet: rows.flatMap(b => columns.map(a => [cm(a), cm(land(a, b) - y), b])) };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // billboards.ts imports the file that this script writes.
  await fs.access(OUTPUT).catch(() => fs.writeFile(OUTPUT, 'export const BILLBOARD_PLACES = [];\n'));
  const { BILLBOARDS } = await import('../components/game/environment/billboards.ts');
  const places = placeBillboards(BILLBOARDS, (await readGround()).heightAt);
  await fs.writeFile(OUTPUT, `// Made by scripts/build-billboards.mjs.\n/** @type {import('./billboards').BillboardPlace[]} */\nexport const BILLBOARD_PLACES = [\n${places.map(place => `  ${JSON.stringify(place)},\n`).join('')}];\n`);
  places.forEach((place, i) => console.log(BILLBOARDS[i].at, BILLBOARDS[i].posters.join(' + '), 'legs', place.feet.map(foot => -foot[1]).join(' ')));
}
