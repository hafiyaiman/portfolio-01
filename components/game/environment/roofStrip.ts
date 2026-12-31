// The raised strip along the back of the roof car park, with the wall in front of it, after a photo of the real one from September 2023 taken from Highlands Hotel. A ramp for cars leads up to it at its west end. Beside its east end the ramp from the levels below comes up onto the deck; that is in parkingFloors.ts. Its places are read off that photo, so they may be some metres out; its height is judged by the cars beside it.
// It is half a storey higher than the deck, as in any car park with split levels, and every floor below has the same strip and the same ramp up to it.
import { outsideRoof, PARKING_RAMP, roofLevel } from "./roofDeck.ts";

export type Point = readonly [x: number, z: number];
/** Metres the strip lies above the deck, and the length of the ramp up to it. */
export const RISE = 1.8, RAMP_LONG = 16;
/** The line of the wall in front, and where the strip ends, above the mouth of the ramp from below. */
export const STRIP = { front: -1630, east: PARKING_RAMP.foot } as const;
/** The west ramp climbs away from the deck, between two walls beside the stair house. */
export const WEST_RAMP = { from: 873, to: 880, foot: STRIP.front, top: STRIP.front - RAMP_LONG };
/** The stair houses, one at each ramp: middle, and size along x and z. */
export const HOUSES = [{ x: 885.5, z: -1635.2, long: 6.5, deep: 5 }, { x: 987, z: -1641.7, long: 5, deep: 3.8 }] as const;

const share = (t: number) => { t = Math.max(0, Math.min(1, t)); return t; };
const onWestRamp = (x: number, z: number) => x > WEST_RAMP.from && x < WEST_RAMP.to && z > WEST_RAMP.top;
/** Metres that the strip and its ramp lie above the deck at a place, 0 beside them. */
export function raisedBy(x: number, z: number) {
  if (z >= STRIP.front || x >= STRIP.east || outsideRoof(x, z) > 0) return 0;
  if (onWestRamp(x, z)) return RISE * share((WEST_RAMP.foot - z) / RAMP_LONG);
  return RISE;
}
/** Height of what cars drive on: the deck, or the strip on it. */
export const roofSurface = (x: number, z: number) => roofLevel(x, z) + raisedBy(x, z);

/** Low walls of the strip: along its front, down beside the ramp, and across its east end. `hedge` ones carry plants. */
export type Wall = { a: Point; b: Point; hedge?: true; /** Over the mouth of the ramp from below: it starts this far above the deck. */ over?: number };
export const STRIP_WALLS: readonly Wall[] = [
  { a: [871, STRIP.front], b: [WEST_RAMP.from, STRIP.front], hedge: true },
  { a: [WEST_RAMP.to, STRIP.front], b: [STRIP.east, STRIP.front], hedge: true },
  { a: [STRIP.east, STRIP.front], b: [STRIP.east, PARKING_RAMP.z + PARKING_RAMP.half] },
  { a: [STRIP.east, PARKING_RAMP.z + PARKING_RAMP.half], b: [STRIP.east, PARKING_RAMP.z - PARKING_RAMP.half], over: RISE - 0.35 },
  { a: [STRIP.east, PARKING_RAMP.z - PARKING_RAMP.half], b: [STRIP.east, -1642.2] },
  { a: [WEST_RAMP.to, WEST_RAMP.top], b: [WEST_RAMP.to, STRIP.front] },
  { a: [WEST_RAMP.from, STRIP.front], b: [WEST_RAMP.from, WEST_RAMP.top] },
];

const toSegment = (x: number, z: number, [ax, az]: Point, [bx, bz]: Point) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - t * dx, z - az - t * dz); };
/** Metres to the nearest wall or house of the strip. */
export const outsideStripSolids = (x: number, z: number) => Math.min(...STRIP_WALLS.map(({ a, b }) => toSegment(x, z, a, b)),
  ...HOUSES.map(h => Math.hypot(Math.max(0, Math.abs(x - h.x) - h.long / 2), Math.max(0, Math.abs(z - h.z) - h.deep / 2))));
