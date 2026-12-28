// Where the entrance to Genting Highlands at Genting Sempah lies, after Street View: a guardhouse on an island between the two ways, and the name on a wall before a row of pines.
// Everything stands about 20 m farther up than the real things, because drivers start at 60 m and would have it behind them.
// Metres are from Sempah; across the road, + is the left of a driver going up. scripts/scenery/entrance.mjs builds it, graphics/entranceLights.ts lights it at night.
import { climbFrame, climbLegs, climbSurfaceAt } from "./climb.ts";
import { bandAt, SPLIT, splitAt } from "./toll.ts";
import { ROAD_WIDTH } from "./track.ts";

const smooth = (t: number) => { const s = Math.min(1, Math.max(0, t)); return s * s * (3 - 2 * s); };

/** The island takes the first metres of the dividing wall. `house` is the middle of the guardhouse, `wide` the ground between the ways: 12.4 m from middle to middle on the map. */
export const ISLAND = { from: 80, to: 108, house: 86, wide: 4.2 };

export function placeAt(d: number, across: number) {
  const { point, right } = climbFrame(d);
  return { x: point.x + right.x * across, z: point.z + right.z * across, y: point.y };
}
/** Metres from the centreline to the left edge of the pavement. */
const edgeAt = (d: number) => ROAD_WIDTH / 2 + SPLIT * splitAt(d);
export const besideRoad = (d: number, past: number) => placeAt(d, edgeAt(d) + past);

/** Lawn on the left, level with the road and rising a little: along the road it is full from the second to the third distance. `deep` metres from the pavement the hill begins, `fade` metres on it is the old hill. */
const LAWN = { along: [54, 64, 100, 110], flat: 3.7, deep: 13.5, fade: 10, rise: 0.08, shelf: 0.2 };
/** How far a place belongs to the lawn, and its height there. */
export function lawnAt(x: number, z: number) {
  const none = { share: 0, level: 0 }, start = climbFrame(82).point;
  if (Math.hypot(x - start.x, z - start.z) > 70) return none;
  const [leg] = climbLegs(x, z, 60);
  if (!leg) return none;
  const { point, right } = climbFrame(leg.distance), past = (x - point.x) * right.x + (z - point.z) * right.z - edgeAt(leg.distance), [a, b, c, d] = LAWN.along;
  if (past < 2.4) return none;
  const share = Math.min(smooth((leg.distance - a) / (b - a)), smooth((d - leg.distance) / (d - c))) * (1 - smooth((past - LAWN.deep) / LAWN.fade));
  return { share, level: climbSurfaceAt(leg.distance, x, z) - LAWN.shelf + LAWN.rise * Math.max(0, Math.min(past, LAWN.deep) - LAWN.flat) };
}

/** The guardhouse: half its walls across and along the road, and how high its floor, windows and eaves are. */
export const GUARDHOUSE = { half: [1.4, 1.6], floor: 0.36, sill: 1.35, head: 2.42, eaves: 3.12 } as const;
const flat = ({ x, z }: { x: number; z: number }, turn: number) => { const long = turn * Math.hypot(x, z); return { x: x / long, z: z / long }; };
const middle = -bandAt(ISLAND.house) / 2, { right, tangent } = climbFrame(ISLAND.house), at = placeAt(ISLAND.house, middle);
/** Its middle on the ground. `x` is to the right of a driver going up, `z` towards that driver. */
export const GUARDHOUSE_FRAME = { origin: { x: at.x, y: climbSurfaceAt(ISLAND.house, at.x, at.z), z: at.z }, x: flat(right, -1), z: flat(tangent, -1) };
export function guardhousePlace(x: number, y: number, z: number) {
  const { origin, x: across, z: along } = GUARDHOUSE_FRAME, dx = x - origin.x, dz = z - origin.z;
  return { x: dx * across.x + dz * across.z, y: y - origin.y, z: dx * along.x + dz * along.z };
}

/** The wall with the name: from its left end to its right one, as [metres from Sempah, metres from the pavement]. It is turned towards drivers going up, and hollow like the real one. */
const ENDS = [[73, 10.2], [87, 5.6]].map(([d, past]) => besideRoad(d, past)), HOLLOW = 0.7;
const [left, end] = ENDS, long = Math.hypot(end.x - left.x, end.z - left.z);
export const SIGN = {
  high: 2.5, deep: 0.7,
  /** Places along its face, left to right. */
  line(count = 9) {
    const { nx, nz } = SIGN.facing();
    return Array.from({ length: count }, (_, i) => { const t = i / (count - 1), back = HOLLOW * (1 - (2 * t - 1) ** 2); return { x: left.x + (end.x - left.x) * t - nx * back, z: left.z + (end.z - left.z) * t - nz * back, s: long * t }; });
  },
  // Its reader has the left end on the left.
  facing: () => ({ nx: -(end.z - left.z) / long, nz: (end.x - left.x) / long }),
  middle() { const { x, z } = SIGN.line(3)[1]; return { x, z, ...SIGN.facing() }; },
};
/** The same wall for its light: its left end, how long it is, how far it is hollow, and the height it stands on, which is the highest lawn along it. */
export const NAME_WALL = { x: left.x, z: left.z, long, hollow: HOLLOW, base: Math.max(...SIGN.line().map(({ x, z }) => lawnAt(x, z).level)) - 0.05, ...SIGN.facing() };
/** Metres along the wall from its left end, above its foot, and out of its face. */
export function nameWallPlace(x: number, y: number, z: number) {
  const { nx, nz } = NAME_WALL, dx = x - NAME_WALL.x, dz = z - NAME_WALL.z, along = dx * nz - dz * nx, t = Math.min(1, Math.max(0, along / long));
  return { along, up: y - NAME_WALL.base, out: dx * nx + dz * nz + HOLLOW * (1 - (2 * t - 1) ** 2) };
}
