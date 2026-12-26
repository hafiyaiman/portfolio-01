import { CLIMB_POINTS, CLIMB_SPACING } from "./climbRoute.mjs";
import { DOWN_BAND, DOWN_DROP } from "./downRoute.mjs";

/** The "Genting Highlands Entry" plaza: OpenStreetMap node 346190916, in metres from Genting Sempah along the climb. */
export const TOLL = { lat: 3.3628387, lon: 101.7750598, distance: 2924.45, fee: "RM5.00" };

/** Across the road, + is the left of a driver going up. */
export type TollLane = { from: number; to: number; wide: boolean };
const WIDE = 5.4, CAR = 3.2, CAR_LANES = 7;
export const ISLAND = 1.7;
/** Ends of the islands along the road, from the toll. */
export const ISLANDS = { from: -9.5, to: 8 };
/** Where the barrier arms stand along the road, from the toll. */
export const ARMS = 3;

/** Left to right, all for cars going up: two wide lanes, then seven for cars. The road's centreline runs through the fifth of those,
 * which leaves room for the way down beside them without bends too tight to drive. */
export const TOLL_LANES: TollLane[] = (() => {
  const lanes: TollLane[] = [];
  let from = CAR / 2 + 4 * (CAR + ISLAND) + 2 * (WIDE + ISLAND);
  for (const wide of [true, true, ...Array<boolean>(CAR_LANES).fill(false)]) {
    const to = from - (wide ? WIDE : CAR);
    lanes.push({ from, to, wide });
    from = to - ISLAND;
  }
  return lanes;
})();
/** Pavement beside the outer lanes, for the kerb that carries their arms. */
const OUTER = 1.1;
/** Across the road at the plaza: the edges of the toll's part, the wall that divides it from the way down, and that road's middle and outer edge. */
export const PLAZA = { left: TOLL_LANES[0].from + OUTER, right: TOLL_LANES.at(-1)!.to - OUTER, median: -13.2, down: -18.05, downEdge: -24 };
export const MEDIAN_HALF = 0.3;

const ROAD_HALF = 6, LANE_MIDDLE = 1.75;
const END = (CLIMB_POINTS.length - 1) * CLIMB_SPACING;
/** From Sempah to the loop a wall divides the climb, with two lanes on either side of it. This is the pavement that adds on each side,
 * and also where the dashes between two lanes run, measured from the wall. */
export const SPLIT = 4.1;
// It opens from the first to the second distance from Sempah and closes from the third to the fourth.
const SPLITTING = [30, 75, END - 290, END - 230];
/** The wall, in metres from Sempah, and the middles of the gaps in it where cars can turn round. The third is mapped before the toll; the others are estimates, where only the wall lies between the ways. */
export const WALL = { from: 80, to: END - 270, gaps: [470, 1437, 2745, 4700, 7500, 8900, 9900, 11500], gap: 14 };
/** Middle of a car's lane from the wall: the one farther from it, for driving on the left. */
const DRIVE = 5.7;
// The road widens from the first to the second distance and narrows from the third to the fourth.
const WIDENING = [-72, -18, 20, 110];
export const PLAZA_REACH = { from: TOLL.distance + WIDENING[0], to: TOLL.distance + WIDENING[3] };

const ease = (t: number) => { const s = Math.min(1, Math.max(0, t)); return s * s * (3 - 2 * s); };

/** How far the plaza has opened at a distance from Sempah: 0 on the plain road, 1 beside the booths. */
export function plazaOpen(distance: number) {
  const at = distance - TOLL.distance, [a, b, c, d] = WIDENING;
  return at < b ? ease((at - a) / (b - a)) : at > c ? ease((d - at) / (d - c)) : 1;
}

/** How far the two ways lie apart: 0 at both ends of the climb, where they share one road, 1 along the wall. */
export function splitAt(distance: number) {
  const [a, b, c, d] = SPLITTING;
  return Math.min(ease((distance - a) / (b - a)), ease((d - distance) / (d - c)));
}

/** A value given for every point of the climb, without corners between them. */
function smoothly(values: readonly number[], distance: number) {
  const last = values.length - 1, at = Math.min(last, Math.max(0, distance / CLIMB_SPACING)), i = Math.min(last - 1, Math.floor(at)), t = at - i;
  const [a, b, c, d] = [values[Math.max(0, i - 1)], values[i], values[i + 1], values[Math.min(last, i + 2)]];
  if (!b && !c) return 0;
  return b + t * ((c - a) / 2 + t * (a - 2.5 * b + 2 * c - d / 2 + t * ((d - a) / 2 + 1.5 * (b - c))));
}

/** Metres of open ground between the two ways, as mapped: 0 where only the wall lies between them. */
export const bandAt = (distance: number) => Math.max(0, smoothly(DOWN_BAND, distance)) * (1 - plazaOpen(distance));

/** Metres the way down lies below the way up; negative where it lies above. */
export const dropAt = (distance: number) => smoothly(DOWN_DROP, distance) * (1 - plazaOpen(distance));

/** Metres the surface at `across` lies below the way up: level on both ways, a slope on the ground between them. */
export function fallAt(distance: number, across: number) {
  if (across > 0) return 0;
  const drop = dropAt(distance);
  if (!drop) return 0;
  const top = medianAt(distance) - MEDIAN_HALF, foot = top - bandAt(distance) + 2 * MEDIAN_HALF;
  return across >= top ? 0 : across <= foot ? drop : drop * (top - across) / (top - foot);
}

/** Places beside the climb where cars can stop, measured from aerial photos of the road: `side` (1 is the left of a driver going up), metres from Sempah
 * where the pavement starts to open and has closed again, metres it adds, and the length of each end. Cars park across the one with `bays`, the mapped car park. */
export const LAYBYS: readonly { side: 1 | -1; from: number; to: number; depth: number; ends: number; bays?: boolean }[] = [
  { side: 1, from: 715, to: 865, depth: 6, ends: 35 },
  { side: 1, from: 1605, to: 1745, depth: 5.5, ends: 30 },
  { side: -1, from: 3335, to: 3412, depth: 11, ends: 28 },
  { side: 1, from: 4200, to: 4268, depth: 11, ends: 26 },
  { side: 1, from: 5090, to: 5150, depth: 9, ends: 20 },
  { side: -1, from: 7815, to: 7925, depth: 7, ends: 22 },
  { side: 1, from: 9190, to: 9340, depth: 13, ends: 28, bays: true },
  { side: 1, from: 9995, to: 10105, depth: 6, ends: 28 },
  { side: 1, from: 12395, to: 12532, depth: 8.5, ends: 35 },
];

/** Metres of pavement a lay-by adds beside the outer lane. */
export function laybyAt(distance: number, side: number) {
  for (const { side: own, from, to, depth, ends } of LAYBYS)
    if (own * side > 0 && distance > from && distance < to) return depth * Math.min(ease((distance - from) / ends), ease((to - distance) / ends));
  return 0;
}

/** Metres of pavement added on one side of the climb (1 is the left of a driver going up), to a road 12 m wide. The ground between the ways counts as pavement. */
export function plazaExtra(distance: number, side: number) {
  const plain = SPLIT * splitAt(distance);
  return plain + ((side > 0 ? PLAZA.left : -PLAZA.downEdge) - ROAD_HALF - plain) * plazaOpen(distance) + (side > 0 ? 0 : bandAt(distance)) + laybyAt(distance, side);
}

/** Whether the dividing wall stands at a distance from Sempah. */
export const hasWall = (distance: number) => distance >= WALL.from && distance <= WALL.to && WALL.gaps.every(at => Math.abs(distance - at) >= WALL.gap / 2);

/** The part of the wall that belongs to the toll, with blocks of its own, in metres from the toll. */
export const MEDIAN = { from: -61, to: 92 };
/** Middle of the wall beside the way up, across the road. The way down has a wall of its own where ground lies between them, at lowerWallAt. */
export const medianAt = (distance: number) => PLAZA.median * plazaOpen(distance);

export const lowerWallAt = (distance: number) => medianAt(distance) - bandAt(distance);
/** Narrower ground than this has one wall only. */
export const TWO_WALLS = 0.7;

/** Between the two lanes of the way down. */
export const downAt = (distance: number) => { const open = plazaOpen(distance); return PLAZA.down * open - SPLIT * splitAt(distance) * (1 - open) - bandAt(distance); };

/** Where a car belongs across the road: in the outer lane on its own side of the wall, and through the plaza along the centreline. */
export function drivingOffset(distance: number, direction: 1 | -1) {
  const open = plazaOpen(distance), aside = DRIVE * splitAt(distance);
  // The lanes of the plaza are straight while the road beneath them bends to the right on both sides of the booths.
  const at = Math.abs(distance - TOLL.distance), straight = 0.004 * Math.min(at, 14) ** 2 * ease((40 - at) / 26);
  return direction > 0 ? aside * (1 - open) + straight : -aside * (1 - open) + (PLAZA.down - LANE_MIDDLE) * open - bandAt(distance);
}

/** Barrier arms: where each is hinged across the road, which way it reaches (1 is left), and its lane. */
export const TOLL_ARMS = TOLL_LANES.flatMap(({ from, to, wide }, lane) => {
  const length = wide ? (from - to) / 2 - 0.15 : from - to - 0.2;
  const right = { lane, hinge: to - 0.3, reach: 1, length: length + 0.3 };
  return wide ? [{ lane, hinge: from + 0.3, reach: -1, length: length + 0.3 }, right] : [right];
});

/** Whether the barriers of a lane open for a car going up: `along` metres past the arms, `across` the road, `speed` along it (uphill positive). */
export function opensFor({ from, to }: TollLane, along: number, across: number, speed: number) {
  if (speed < -1 || across > from + 1 || across < to - 1) return false;
  return along < 5 && -along < Math.max(16, speed * 1.3);
}

/** Whether a car drove up through one of the lanes between two readings of its place past the arms. Jumping past them does not count. */
export function paidToll(before: number, now: number, across: number) {
  return before < 0 && now >= 0 && now - before < 12 && across < PLAZA.left && across > PLAZA.right;
}
