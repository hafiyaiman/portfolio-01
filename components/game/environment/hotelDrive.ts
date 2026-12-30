// The paved yard at the Papan Suhu: the open car park between Highlands Hotel and Genting Grand with the roads round it, laid out after OpenStreetMap. The roads up to it are in resortLines.ts.
// track.ts reads this file, so it reads nothing from there.
import { CatmullRomCurve3, Vector3 } from "three";

/** Where the way up to it leaves the loop, in metres along that. */
export const DRIVE_FROM = 4556;

type Place = [x: number, z: number];
// The outer edge of the yard: past the screen, some 4 m outside the road in front of Genting Grand, back along the front of Highlands Hotel, and round the west end, where the ways up and down join it.
const EDGE: Place[] = [
  [805.5, -1606], [814, -1602], [841.5, -1573], [860, -1553], [872, -1539.5], [880, -1533], [889.5, -1528.5], [900, -1527.5], [913, -1530], [930, -1536], [942.4, -1540.9], [949.4, -1540.8], [955.5, -1541.2], [960.6, -1539.4],
  [963.2, -1534.6], [964.4, -1525.4], [964, -1513], [961.1, -1501], [956, -1488.3], [950.9, -1479.3], [944.3, -1467.5], [937.3, -1458.9], [929.3, -1451.3], [920.1, -1443.6], [911.6, -1438], [899.2, -1432.8], [888.1, -1429], [883.1, -1426.3],
  [880, -1423], [877, -1420.3], [872.6, -1419.7], [869, -1422], [866.7, -1427.4], [863.3, -1436.7], [860.5, -1444.4], [858.5, -1451], [858.9, -1456.3], [860.4, -1461.6], [860, -1467.5], [857.4, -1474.4], [851.9, -1483.1], [844.3, -1492.5],
  [827.5, -1509.5], [809.9, -1527.3], [792.3, -1545.1], [779.9, -1558.1], [776.4, -1564.5], [774.4, -1573], [773.5, -1578.8], [773.5, -1583.7], [774.7, -1588.1], [777, -1591.1], [780.6, -1593.2], [785.4, -1595.2], [789.8, -1597.5], [794.5, -1600.5],
  [798.9, -1603.8],
];
/** Places about a metre apart along the edge of the yard; ox, oz points away from it. */
export const YARD_EDGE = (() => {
  const round = new CatmullRomCurve3(EDGE.map(([x, z]) => new Vector3(x, 0, z)), true, "centripetal");
  round.arcLengthDivisions = 1200;
  const count = Math.round(round.getLength());
  return Array.from({ length: count }, (_, i) => { const { x, z } = round.getPointAt(i / count), t = round.getTangentAt(i / count); return { x, z, ox: t.z, oz: -t.x }; });
})();

const xs = YARD_EDGE.map(p => p.x), zs = YARD_EDGE.map(p => p.z), NEAR = 60;
const BOX = { x0: Math.min(...xs) - NEAR, x1: Math.max(...xs) + NEAR, z0: Math.min(...zs) - NEAR, z1: Math.max(...zs) + NEAR };
const isNear = (x: number, z: number) => x > BOX.x0 && x < BOX.x1 && z > BOX.z0 && z < BOX.z1;

/** Metres outside the asphalt of the yard; negative on it, Infinity when far away. */
export function outsideYard(x: number, z: number) {
  if (!isNear(x, z)) return Infinity;
  let best = Infinity, inside = false;
  for (let i = 0, a = YARD_EDGE[YARD_EDGE.length - 1]; i < YARD_EDGE.length; i++) {
    const b = YARD_EDGE[i], dx = b.x - a.x, dz = b.z - a.z, px = x - a.x, pz = z - a.z, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, (px - t * dx) ** 2 + (pz - t * dz) ** 2);
    if ((b.z > z) !== (a.z > z) && x < (a.x - b.x) * (z - b.z) / (a.z - b.z) + b.x) inside = !inside;
    a = b;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}
// The rows of the car park run along `u`, from north-west to south-east; `v` counts from the hedge beside the hotel towards the screen.
const YARD = { x: 785, z: -1566, ux: 0.7031, uz: 0.7111 };
export const yardAt = (u: number, v: number) => ({ x: YARD.x + YARD.ux * u + YARD.uz * v, z: YARD.z + YARD.uz * u - YARD.ux * v });
/** Height of the yard's plane. The land rises from the hotel to the screen, and a little towards Genting Grand. */
export function yardLevel(x: number, z: number) {
  const px = x - YARD.x, pz = z - YARD.z, u = px * YARD.ux + pz * YARD.uz, v = px * YARD.uz - pz * YARD.ux;
  return 468.6 + 0.02 * (u - 75) + 0.065 * (v - 17);
}
/** The same plane beside the yard, for what stands there. */
export const yardGround = yardLevel;
