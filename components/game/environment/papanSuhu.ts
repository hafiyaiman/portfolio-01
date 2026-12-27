// The Papan Suhu: the big temperature screen above the open car park between Highlands Hotel and Genting Grand.
// Its place is Google Maps' "Big Screen (SUHU)". Its width and depth are measured from the air, its heights from photos with people in front of it; the rows of the car park are by eye.
import { driveLevel, yardAt } from "./hotelDrive.ts";

/** Foot of the screen's middle. It looks a little west of south, over the road and the car park. */
export const SCREEN_AT = { x: 884.5, z: -1540.5, facing: 184 * Math.PI / 180 };
/** The level plaza at its foot: its height, half its width, and how far it reaches behind and in front of the screen. */
export const PLAZA = { level: -0.35, side: 11, back: -3, front: 8.5 };
/** The lit picture, in metres from the foot: its width and the heights of its edges, with the line of running text along its bottom. Round it the grey frame, and on top the box with the numbers. */
export const SCREEN = {
  width: 15.2, bottom: 3.85, top: 11.35, front: 0.5, ticker: 0.42,
  frame: { width: 16.1, bottom: 2.15, top: 11.7, back: -2 },
  board: { width: 2.8, bottom: 11.7, top: 13.15 },
};

/** Metres the land runs out into the plaza's level, and what lies between the two under the paving. */
const EASE = 5, BED = 0.12, MARGIN = 6;
/** The height the land takes below the plaza and how much of it counts at a place: 1 under the paving, 0 away from it. */
export function terraceAt(x: number, z: number) {
  const dx = x - SCREEN_AT.x, dz = z - SCREEN_AT.z, fx = Math.sin(SCREEN_AT.facing), fz = -Math.cos(SCREEN_AT.facing), a = dx * fz - dz * fx, b = dx * fx + dz * fz;
  const past = Math.hypot(Math.max(0, Math.abs(a) - PLAZA.side - MARGIN), Math.max(0, PLAZA.back - MARGIN - b, b - PLAZA.front - 1.5)), t = Math.min(1, past / EASE);
  return { level: driveLevel(SCREEN_AT.x, SCREEN_AT.z) + PLAZA.level - BED, share: 1 - t * t * (3 - 2 * t) };
}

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

/** Metres a second at which the text below the picture runs to the left. */
const RUN = 1.4;
/** How far the text has run, as a share of its strip of `length` metres. It stands still for who wants less motion. */
export const tickerAt = (now: number, length: number, still: boolean) => still ? 0 : now / 1000 * RUN % length / length;

const SEGMENTS: Record<string, string> = { "0": "1111110", "1": "0110000", "2": "1101101", "3": "1111001", "4": "0110011", "5": "1011011", "6": "1011111", "7": "1110000", "8": "1111111", "9": "1111011", C: "1001110", "-": "0000001" };
/** Which bars of a seven-segment digit burn: top, upper right, lower right, bottom, lower left, upper left, middle. */
export const segmentsOf = (symbol: string) => Array.from(SEGMENTS[symbol] ?? "0000000", bar => bar === "1");
