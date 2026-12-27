// The Papan Suhu: the big temperature screen above the open car park between Highlands Hotel and Genting Grand.
// Its place is Google Maps' "Big Screen (SUHU)"; the way it looks and the rows of the car park are by eye, from a photo taken there and from above.
import { yardAt } from "./hotelDrive.ts";

/** Foot of the screen's middle. It looks a little west of south, over the road and the car park. */
export const SCREEN_AT = { x: 884.5, z: -1540.5, facing: 184 * Math.PI / 180 };
/** The screen, in metres: its width, the heights of its edges, and the same for the board with the numbers on top. */
export const SCREEN = { width: 16, bottom: 3.4, top: 9.4, board: { width: 6.4, bottom: 9.7, top: 12.3 }, front: 0.5 };

/** Kerbs with a hedge on them that part the rows and the roads, as lines with half their width. */
export const ISLANDS = ([
  // Beside the road along the hotel, with a gap in front of its porch.
  [[[8, 3.4], [66, 3.4]], 0.9], [[[78, 3.4], [134, 3.4]], 0.9],
  // Between the two middle rows.
  [[[15, 17.6], [66, 17.6]], 0.6], [[[78, 17.6], [137, 17.6]], 0.6],
  // Below the road past the screen, and round the corner where the tents stand.
  [[[14, 35.4], [92, 35.4]], 0.8], [[[106, 43], [112, 47], [120, 54.5], [126, 64], [131, 73]], 0.8], [[[109, 34.8], [137, 34.8]], 0.5],
] as [number[][], number][]).map(([line, half]) => ({ line: line.map(([u, v]) => yardAt(u, v)), half }));

/** Sheds of cloth over the food stalls in the east corner: middle and size along the rows and across. */
export const TENTS = [{ u: 133, v: 55.5, long: 14, deep: 5, colors: 2 }, { u: 136, v: 63.5, long: 11, deep: 4.4, colors: 1 }];

export const BAY = 2.6;
/** Rows of bays: how far they lie from the hotel's hedge, the way a parked car looks, and where they are broken. */
const ROWS: { v: number; way: 1 | -1; from: number; to: number; gap?: [number, number] }[] = [
  { v: 14.5, way: 1, from: 15, to: 137, gap: [64, 80] },
  { v: 20.7, way: -1, from: 15, to: 137, gap: [64, 80] },
  { v: 31.5, way: 1, from: 15, to: 137, gap: [92, 108] },
  { v: 37.9, way: -1, from: 109, to: 137 },
  { v: 49.2, way: 1, from: 121.5, to: 137 },
];
/** Middles of the parking bays, and the way a parked car looks. All of them are free for players. */
export const BAYS = ROWS.flatMap(({ v, way, from, to, gap = [0, 0] }) => {
  const away = yardAt(0, way), base = yardAt(0, 0), ax = away.x - base.x, az = away.z - base.z;
  return Array.from({ length: Math.floor((to - from) / BAY) }, (_, i) => from + (i + 0.5) * BAY).filter(u => u + BAY / 2 <= gap[0] || u - BAY / 2 >= gap[1]).map(u => ({ ...yardAt(u, v), ax, az }));
});

export const PICTURES = 3;
const EACH_MS = 8000;
/** Which picture shows, the same for everyone. */
export const pictureAt = (now: number, still: boolean) => still ? 0 : Math.floor(now / EACH_MS) % PICTURES;
