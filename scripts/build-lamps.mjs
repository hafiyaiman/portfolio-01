// Writes public/maps/genting/scenery/lamps.json: the heads of the street lamps that burn at night, where build-world-cells.mjs puts the lamps.
// Lamps burn at the toll, the lay-bys, the towns, the Papan Suhu and the resort. In the forest between them some stretches stay dark.
// Usage: node --experimental-strip-types scripts/build-lamps.mjs
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Vector3 } from 'three';
import { CLIMB_LENGTH } from '../components/game/environment/climb.ts';
import { START_POINTS } from '../components/game/environment/route.ts';
import { LAYBYS, PLAZA_REACH } from '../components/game/environment/toll.ts';
import { papanSuhuPlace } from '../components/game/environment/track.ts';
import { parkingLamps } from '../components/game/environment/parkingFloors.ts';
import { tunnelLamps } from './climb/tunnels.mjs';
import { readGround } from './climb/ground.mjs';
import { planRoute } from './scenery/climbRoadside.mjs';
import { buildPapanSuhu } from './scenery/papanSuhu.mjs';
import { Mesh, putTwinLamp } from './scenery/roadside.mjs';
import { buildToll } from './scenery/toll.mjs';

/** Metres of dark road, and of road with lamps after it. */
const DARK = 260, BRIGHT = 420;
/** Whether the lamps at a distance along the climb burn. */
export function burns(d) {
  if (d < 900 || d > CLIMB_LENGTH - 500 || Math.abs(d - START_POINTS.gohtong.distance) < 1300) return true;
  if (d > PLAZA_REACH.from - 150 && d < PLAZA_REACH.to + 150) return true;
  if (LAYBYS.some(({ from, to }) => d > from - 60 && d < to + 60)) return true;
  return d % (DARK + BRIGHT) > DARK;
}

const NOWHERE = new Proxy({}, { get: () => ({ u0: 0, v0: 0, u1: 0, v1: 0 }) });

/** planLights(ground) -> { heads, glows, floods }: one light for each post, one glow for each of its arms, and the white lamps under the roof of the toll, as x, y, z. */
export async function planLights(ground) {
  const { loop, climb } = await planRoute(ground), lamps = [], twins = new Mesh(NOWHERE);
  for (const { d, p, inward, twin } of [...climb.lamps, ...loop.lamps.map(lamp => ({ ...lamp, d: null }))]) {
    if (d !== null && !burns(d)) continue;
    if (twin) { putTwinLamp(twins, p.clone().setY(p.y + 0.6), twin.right, twin.tangent, twin.arms); continue; }
    const head = p.clone().addScaledVector(inward, 0.7).setY(loop.course.top(p.x, p.z) + 9);
    lamps.push({ p: head, arms: [head] });
  }
  const toll = buildToll(NOWHERE);
  lamps.push(...twins.lamps, ...toll.lamps, ...buildPapanSuhu(NOWHERE, ground.heightAt).lamps);
  // Lamps in the tunnels and in the car park light the cars. The walls have their light painted on.
  lamps.push(...[...tunnelLamps(), ...parkingLamps()].map(({ x, y, z }) => ({ p: new Vector3(x, y, z), arms: [] })));
  // The Papan Suhu lights the ground in front of it.
  const { origin, front } = papanSuhuPlace(), screen = origin.clone().addScaledVector(front, 7).setY(origin.y + 6);
  lamps.push({ p: screen, arms: [] });
  // A post with one arm lights its own way only.
  const middle = ({ p, arms }) => arms.length === 1 ? arms[0] : p, flat = points => points.flatMap(p => p.toArray().map(v => Math.round(v * 10) / 10));
  return { heads: flat(lamps.map(middle)), glows: flat(lamps.flatMap(({ arms }) => arms)), floods: flat(toll.floods) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lights = await planLights(await readGround());
  await fs.writeFile(new URL('../public/maps/genting/scenery/lamps.json', import.meta.url), JSON.stringify(lights));
  console.log(`${lights.heads.length / 3} lamps burn, with ${lights.glows.length / 3} heads`);
}
