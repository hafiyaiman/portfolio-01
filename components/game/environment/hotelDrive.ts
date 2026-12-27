// The ramp from the loop at KM 17.7 up to Highlands Hotel and Genting Grand, and the paved yard at its top: the open car park with the roads round it, laid out after OpenStreetMap.
// track.ts reads this file, so it reads nothing from there.
import { CatmullRomCurve3, Vector3 } from "three";

/** Metres from the middle of the drive to its edge. */
export const DRIVE_HALF = 4.75;
/** Where it leaves the loop, in metres along that. */
export const DRIVE_FROM = 4556;

type Place = [x: number, z: number];
const curveOf = (path: Place[], closed: boolean) => {
  const curve = new CatmullRomCurve3(path.map(([x, z]) => new Vector3(x, 0, z)), closed, "centripetal");
  curve.arcLengthDivisions = 1200;
  return curve;
};

// The real ramp is a pair of one-way lanes. This one is a single road between them, with bends a little wider. It ends inside the yard.
const PATH: Place[] = [
  [736.5, -1517.8], [730.5, -1529], [724.5, -1542], [719, -1557], [715, -1575], [714, -1595], [715, -1612], [718, -1630], [724, -1648], [735, -1664], [750, -1678], [766, -1689], [782, -1694.5],
  [797, -1691], [804, -1679], [799, -1665.5], [785, -1656], [770, -1647], [758, -1638], [753, -1626], [758, -1614], [769, -1608.5], [781, -1608.5], [791, -1605], [801, -1594],
];
const curve = curveOf(PATH, false);
/** Metres from the middle of the loop's road to the end in the yard. */
export const DRIVE_LENGTH = curve.getLength();
const COUNT = Math.round(DRIVE_LENGTH), line = Array.from({ length: COUNT + 1 }, (_, i) => curve.getPointAt(i / COUNT));

/** Place on the middle of the drive, the way it runs and the way to its left, as `right` of the other roads. */
export function driveFrame(s: number) {
  const at = Math.max(0, Math.min(COUNT, s / DRIVE_LENGTH * COUNT)), i = Math.min(COUNT - 1, Math.floor(at)), t = at - i, a = line[i], b = line[i + 1];
  const before = line[Math.max(0, i - 1)], after = line[Math.min(COUNT, i + 2)];
  const tx0 = (b.x - before.x) * (1 - t) + (after.x - a.x) * t, tz0 = (b.z - before.z) * (1 - t) + (after.z - a.z) * t, long = Math.hypot(tx0, tz0), tx = tx0 / long, tz = tz0 / long;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx, tz, rx: tz, rz: -tx };
}

// The outer edge of the yard: past the screen, round the entrance of Genting Grand, and back along the front of Highlands Hotel,
// which stands some 6 m nearer in the game's scenery than on the map.
const EDGE: Place[] = [
  [803, -1609], [814, -1602], [841.5, -1573], [860, -1553], [872, -1539.5], [880, -1533], [889.5, -1528.5], [900, -1527.5], [913, -1530], [930, -1536], [943, -1540], [951, -1537], [954, -1528], [953.5, -1513],
  [940, -1490.5], [917, -1477], [903, -1467], [894, -1453], [885, -1447], [875, -1447.5],
  [870.8, -1456.8], [865.1, -1468.0], [859.3, -1479.2], [854.3, -1488.2], [846.6, -1497.6], [824.3, -1520.5], [796.4, -1549.2], [784.1, -1562.3],
  [775, -1574], [775, -1585], [780, -1596], [791, -1606],
];
/** Places about a metre apart along the edge of the yard; ox, oz points away from it. */
export const YARD_EDGE = (() => {
  const round = curveOf(EDGE, true), count = Math.round(round.getLength());
  return Array.from({ length: count }, (_, i) => { const { x, z } = round.getPointAt(i / count), t = round.getTangentAt(i / count); return { x, z, ox: t.z, oz: -t.x }; });
})();

const all = [...line, ...YARD_EDGE], xs = all.map(p => p.x), zs = all.map(p => p.z), NEAR = 60;
const BOX = { x0: Math.min(...xs) - NEAR, x1: Math.max(...xs) + NEAR, z0: Math.min(...zs) - NEAR, z1: Math.max(...zs) + NEAR };
const isNear = (x: number, z: number) => x > BOX.x0 && x < BOX.x1 && z > BOX.z0 && z < BOX.z1;

/** Nearest place on the middle of the drive. */
function nearest(x: number, z: number) {
  let best = Infinity, s = 0;
  for (let i = 0; i < COUNT; i++) {
    const a = line[i], dx = line[i + 1].x - a.x, dz = line[i + 1].z - a.z, px = x - a.x, pz = z - a.z, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz)));
    const found = (px - t * dx) ** 2 + (pz - t * dz) ** 2;
    if (found < best) { best = found; s = (i + t) / COUNT * DRIVE_LENGTH; }
  }
  return { s, away: Math.sqrt(best) };
}

/** Metres along the drive at the place nearest to this one, and how far its middle is. */
export const nearestOnDrive = (x: number, z: number) => nearest(x, z);

/** Metres outside the asphalt of the yard, negative on it. */
export function outsideYard(x: number, z: number) {
  let best = Infinity, inside = false;
  for (let i = 0, a = YARD_EDGE[YARD_EDGE.length - 1]; i < YARD_EDGE.length; i++) {
    const b = YARD_EDGE[i], dx = b.x - a.x, dz = b.z - a.z, px = x - a.x, pz = z - a.z, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, (px - t * dx) ** 2 + (pz - t * dz) ** 2);
    if ((b.z > z) !== (a.z > z) && x < (a.x - b.x) * (z - b.z) / (a.z - b.z) + b.x) inside = !inside;
    a = b;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}
/** Metres outside the asphalt of the drive without the yard, or Infinity when far away. */
export const outsideLane = (x: number, z: number) => isNear(x, z) ? nearest(x, z).away - DRIVE_HALF : Infinity;
/** Metres outside the asphalt of drive and yard; negative on it, Infinity when far away. */
export const outsideDrive = (x: number, z: number) => isNear(x, z) ? Math.min(outsideLane(x, z), outsideYard(x, z)) : Infinity;

// The rows of the car park run along `u`, from north-west to south-east; `v` counts from the hedge beside the hotel towards the screen.
const YARD = { x: 785, z: -1566, ux: 0.7031, uz: 0.7111 };
export const yardAt = (u: number, v: number) => ({ x: YARD.x + YARD.ux * u + YARD.uz * v, z: YARD.z + YARD.uz * u - YARD.ux * v });
/** Height of the yard's plane. The land rises from the hotel to the screen, and a little towards Genting Grand. */
export function yardLevel(x: number, z: number) {
  const px = x - YARD.x, pz = z - YARD.z, u = px * YARD.ux + pz * YARD.uz, v = px * YARD.uz - pz * YARD.ux;
  return 468.6 + 0.02 * (u - 75) + 0.065 * (v - 17);
}

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// It first falls with the loop, whose asphalt it shares for 45 m, then climbs evenly up to the yard.
const FOOT = 422.2, FALL = -0.045, ROUND = { from: 30, to: 62, top: 22 };
const MOUTH = (() => { let i = 0; while (outsideYard(line[i].x, line[i].z) > 0) i++; return i / COUNT * DRIVE_LENGTH; })();
const HEIGHTS = (() => {
  const top = yardLevel(driveFrame(MOUTH).x, driveFrame(MOUTH).z), STEP = 0.5;
  const share = (s: number) => ease((s - ROUND.from) / (ROUND.to - ROUND.from)) * (1 - ease((s - MOUTH + ROUND.top) / ROUND.top));
  let own = 0, rest = FOOT;
  for (let s = STEP / 2; s < MOUTH; s += STEP) { own += share(s) * STEP; if (s < ROUND.to) rest += FALL * (1 - share(s)) * STEP; }
  const grade = (top - rest) / own, heights = [FOOT];
  for (let s = STEP / 2; s < DRIVE_LENGTH + STEP; s += STEP) heights.push(heights[heights.length - 1] + (share(s) * grade + (s < ROUND.to ? FALL * (1 - share(s)) : 0)) * STEP);
  return (s: number) => { const at = Math.max(0, Math.min(heights.length - 1.001, s / STEP)), i = Math.floor(at); return heights[i] + (heights[i + 1] - heights[i]) * (at - i); };
})();

/** Height of drive and yard at a place beside them. */
function ownLevel(x: number, z: number, { s, away }: { s: number; away: number }, yard: number) {
  const flat = yardLevel(x, z);
  if (yard <= 0) return flat;
  const lane = Math.max(0, away - DRIVE_HALF), drive = flat + (HEIGHTS(s) - flat) * ease(yard / 16);
  return drive + (flat - drive) * lane ** 3 / (lane ** 3 + yard ** 3);
}
/** The same for places where the loop has nothing to say, or NaN far away. */
export const driveLevel = (x: number, z: number) => isNear(x, z) ? ownLevel(x, z, nearest(x, z), outsideYard(x, z)) : NaN;

/** Height of the surface at a place, from what the loop alone would give; `loopAway` is how far its middle is. On the loop's own asphalt nothing changes. */
export function levelDrive(x: number, z: number, road: number, loopAway: (x: number, z: number) => number) {
  if (!isNear(x, z)) return road;
  const yard = outsideYard(x, z), lane = nearest(x, z), beside = Math.max(0, Math.min(yard, lane.away - DRIVE_HALF));
  if (beside > 30) return road;
  const share = Math.min(ease((loopAway(x, z) - 6 - beside) / 7), 1 - ease((beside - 18) / 12));
  if (!share) return road;
  const own = ownLevel(x, z, lane, yard);
  return share === 1 || !Number.isFinite(road) ? own : road + (own - road) * share;
}
