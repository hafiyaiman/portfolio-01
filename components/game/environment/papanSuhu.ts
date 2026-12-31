// The Papan Suhu: the big temperature screen above the open car park between Highlands Hotel and Genting Grand.
// Its place is Google Maps' "Big Screen (SUHU)". Its width and depth are measured from the air, its heights from photos with people in front of it. The car park follows the lines of OpenStreetMap, and between them what one sees from the air.
import { YARD_EDGE, yardAt, yardGround } from "./hotelDrive.ts";
import { BARRIERS, halfAt, resortFrame, type RoadName } from "./resortRoads.ts";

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
  return { level: yardGround(SCREEN_AT.x, SCREEN_AT.z) + PLAZA.level - BED, share: 1 - t * t * (3 - 2 * t) };
}

type Flat = { x: number; z: number };
type Line = readonly (readonly [u: number, v: number])[];
const placed = (line: Line): Flat[] => line.map(([u, v]) => yardAt(u, v));

/** Kerbs with a hedge on them, as lines with half their width: round the car park, open to the road past Genting Grand, and between the rows. */
export const ISLANDS = ([
  // Along the road at the hotel, round the west end, and along the road past the screen to the tip.
  [[[146.2, 2.6], [0, 0.3], [-3.4, 1.7], [-6.4, 3.9], [-9, 7], [-10.7, 10.6], [-11.3, 14.6], [-10.7, 26.6], [-10, 30.4], [-9.2, 33.8], [-7.3, 36.2], [-4.2, 37.5], [1, 37.54], [20, 37.54]], 0.9],
  [[[20, 37.54], [95, 37.54], [101.3, 39.5], [108.4, 43.7], [116.3, 51.5], [121.85, 61.55], [126.7, 70.9], [129.5, 75.4]], 0.6],
  // Between the openings to the road past Genting Grand.
  [[[145.6, 2.6], [145.2, 9.6]], 0.6], [[[145, 17], [144.7, 24.4], [145.4, 27.2]], 0.6], [[[147.4, 34.6], [149.1, 40], [150.35, 44.8]], 0.6], [[[151.5, 52.2], [151.7, 58.6], [151.3, 62.7]], 0.6], [[[150.3, 70.1], [149.1, 75.4]], 0.6],
  // Between the rows.
  [[[0, 17.9], [33, 18.7]], 0.6], [[[41, 18.9], [63.6, 19.44]], 0.6], [[[71, 19.61], [120.4, 20.81]], 0.6], [[[126.6, 20.96], [144.7, 21.4]], 0.6],
  [[[114.5, 40.65], [120.4, 40.5]], 0.6], [[[126.6, 40.39], [149, 39.9]], 0.6],
] as [Line, number][]).map(([line, half]) => ({ line: placed(line), half }));

/** Kerbs round a planted area, as closed outlines. */
export const GARDENS = ([
  // Between the two roads past Genting Grand.
  [[159.5, -9.6], [163.5, -10.2], [167, -9.4], [170, -5], [172, 0], [173.6, 9], [174, 20], [173.4, 34], [172, 45], [170.9, 51.6], [169.4, 55.6], [167.4, 57.8], [165.2, 58.2], [163.4, 57], [162, 54.2], [161, 50.4], [159.6, 44], [156.6, 32], [155, 23], [154, 14], [154.6, 6], [156.4, -2]],
  // From the link between them up to the junction at the post office.
  [[161.2, 65.3], [163.2, 64.6], [165.2, 64.7], [166.6, 65.7], [167.1, 67.4], [166.4, 70.4], [164, 74.6], [158.5, 83], [154.5, 88.2], [144.5, 96.9], [142, 97.4], [141.2, 95.9], [143.5, 93], [150, 87.6], [154, 82.6], [156.2, 78], [158.4, 71.4], [159.5, 67.4]],
  // The tip of the car park.
  [[129, 75.2], [149.2, 75.2], [149, 77], [144.6, 82.2], [138.8, 86.4], [135.4, 86.8], [133.2, 84.4], [131, 80]],
  // The corner between the hotel's road and the one past Genting Grand.
  [[112, 1.07], [116, -1], [122, -4], [130, -7.3], [139, -10], [145.5, -10.7], [148.2, -10], [149, -8], [148.4, -4], [147, -0.6], [145.6, 1.6]],
  // Beside the slanting aisle.
  [[106.4, 33.2], [109.4, 33.2], [109.4, 35.8]],
] as Line[]).map(outline => ({ outline: placed(outline) }));

/** The footpath from the crossing over the hotel's road to the one across the car park, through the garden at that corner and the hedge. Its kerbs stop cars. */
export const FOOTPATH = placed([[122.2, 3.1], [124.8, 3.1], [124.8, -4.95], [122.2, -3.95]]);

/** The paved island in front of Highlands Hotel, between the lane along that and the roads from Genting Grand: a triangle with round corners. */
export const PAVED_ISLAND = placed([[144.6, -24.9], [144.2, -24.4], [144, -23.8], [144, -23.2], [144.3, -22.6], [144.8, -22.3], [153.3, -18.3], [154, -18.1], [154.6, -18.3], [155.1, -18.7], [155.4, -19.2], [155.4, -19.9], [153.8, -28.4], [153.6, -28.9], [153.2, -29.4], [152.7, -29.6], [152.1, -29.6], [151.5, -29.4]]);

type Hand = 1 | -1;
/** Metres from the asphalt of a lane to the face of a wall beside it, behind the kerb, and half the thickness of a wall. */
export const BEHIND_KERB = 0.42, WALL_HALF = 0.2;
/** A line beside a small road from one place along it to another, `out` metres outside its asphalt. */
function beside(road: RoadName, side: Hand, from: number, to: number, out = BEHIND_KERB): Flat[] {
  const count = Math.max(1, Math.ceil(Math.abs(to - from) / 1.4));
  return Array.from({ length: count + 1 }, (_, i) => { const s = from + (to - from) * i / count, { x, z, rx, rz } = resortFrame(road, s), reach = side * (halfAt(road, s, side) + out); return { x: x + rx * reach, z: z + rz * reach }; });
}
/** A line outside the edge of the yard, between the places nearest to two others. */
function besideYard(a: Flat, b: Flat): Flat[] {
  const nearest = (p: Flat) => YARD_EDGE.reduce((best, q, i) => Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(YARD_EDGE[best].x - p.x, YARD_EDGE[best].z - p.z) ? i : best, 0), from = nearest(a), to = nearest(b), way = Math.sign(to - from);
  return Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => { const { x, z, ox, oz } = YARD_EDGE[from + i * way]; return { x: x + ox * BEHIND_KERB, z: z + oz * BEHIND_KERB }; });
}

/** Planted beds between the lanes of the hill, held by low walls: closed outlines behind the kerbs. `back` counts the places at the end where the bed runs out into the land. */
export const BEDS: { name: "lilies" | "conifers" | "bank"; outline: Flat[]; back: number }[] = [
  // Between the way up and the way down, from the car park round the bend below the landing pad to the service lane.
  { name: "lilies", outline: [...beside("up", -1, 144.5, 67), ...beside("down", -1, 92.5, 15), ...besideYard({ x: 788, z: -1597 }, { x: 802.5, z: -1605.5 })], back: 0 },
  // Inside the hairpin of the way down.
  { name: "conifers", outline: [...beside("down", 1, 24, 88)], back: 1 },
  // Between the lower ends of both, down to where they part.
  { name: "bank", outline: [...beside("up", -1, 5, 59), ...beside("down", -1, 109, 166.5), ...beside("hill", -1, 106.8, 108.8)], back: 0 },
];

/** The middle of the narrow strip between the way in from the main road and the way out to it, from where they part to the main road. */
export const PARTING_LINE: Flat[] = Array.from({ length: 26 }, (_, i) => { const s = 10 + i * 2, { x, z, rx, rz } = resortFrame("rampOut", s), out = halfAt("rampOut", s, -1) + 0.82; return { x: x - rx * out, z: z - rz * out }; });
/** The kerb on it, that holds a hedge: a closed outline with a blunt end towards the main road. */
export const DIVIDER = (() => {
  const side = (way: Hand) => PARTING_LINE.slice(3, 24).map((p, i, line) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], long = Math.hypot(b.x - a.x, b.z - a.z), half = i ? Math.min(0.62, 0.38 + (line.length - 1 - i) * 0.12) : 0.3;
    return { x: p.x - (b.z - a.z) / long * half * way, z: p.z + (b.x - a.x) / long * half * way };
  });
  return [...side(1), ...side(-1).reverse()];
})();

/** Walls beside the lanes, in metres along a road: `out` from its asphalt, more where a footway lies before it, `high` above it, and what grows on or behind it. `laid`: that footway belongs to the landing pad. */
export const WALLS = ([
  { road: "down", side: 1, from: 6, to: 22.5, out: BEHIND_KERB, high: 0.6, plants: "hedge" },
  { road: "down", side: 1, from: 89.5, to: 94.8, out: BEHIND_KERB, high: 0.6, plants: "none" },
  { road: "service", side: -1, from: 3, to: 41.5, out: BEHIND_KERB, high: 0.6, plants: "none" },
  { road: "service", side: 1, from: 3, to: 41, out: 2.1, high: 0.95, plants: "conifers" },
  { road: "down", side: 1, from: 110, to: 160, out: 2.1, high: 0.95, plants: "conifers" },
  { road: "hill", side: 1, from: 5, to: 106, out: 2.1, high: 0.8, plants: "none" },
  { road: "hill", side: -1, from: 5, to: 30, out: BEHIND_KERB, high: 0.6, plants: "conifers" },
  { road: "hill", side: -1, from: 30, to: 84, out: BEHIND_KERB, high: 0.6, plants: "bushes" },
  { road: "rampOut", side: 1, from: 6, to: 37, out: BEHIND_KERB, high: 0.45, plants: "conifers" },
  { road: "rampOut", side: 1, from: 38, to: 58, out: 2.1, high: 0.7, plants: "hedge" },
  { road: "up", side: 1, from: 9.4, to: 80, out: BEHIND_KERB, high: 0.6, plants: "bushes" },
  { road: "up", side: 1, from: 82, to: 100, out: 2.8, high: 0.7, plants: "hedge" },
  { road: "up", side: 1, from: 100, to: 118, out: 2.8, high: 0.7, plants: "hedge", laid: true },
  { road: "roofWest", side: 1, from: 13, to: 36, out: BEHIND_KERB, high: 0.75, plants: "hedge", white: true },
  { road: "roofEast", side: 1, from: 12, to: 36.5, out: BEHIND_KERB, high: 0.55, plants: "none", white: true },
  { road: "roofEast", side: -1, from: 12, to: 36.5, out: BEHIND_KERB, high: 0.55, plants: "none", white: true },
] as { road: RoadName; side: Hand; from: number; to: number; out: number; high: number; plants: "none" | "hedge" | "bushes" | "conifers"; white?: true; laid?: true }[]).map(wall => ({ ...wall, line: beside(wall.road, wall.side, wall.from, wall.to, wall.out + WALL_HALF) }));

/** Narrow islands between the lanes in and out of the car park on the roof: metres along the road, metres from its middle to the island's, and half its width. From `tip` on it is a plinth so low that cars roll over it: no place is free beside a high one in lanes this narrow. */
export const GATE_ISLANDS = ([
  { road: "roofWest", tip: 10, from: 28, to: 36.6, aside: -0.75, half: 0.42 },
  { road: "roofEast", tip: 9, from: 9, to: 39.8, aside: 0.4, half: 0.55 },
] as { road: RoadName; tip: number; from: number; to: number; aside: number; half: number }[]).map(island => {
  const { road, from, to, aside, half } = island, at = (s: number, a: number) => { const { x, z, rx, rz } = resortFrame(road, s); return { x: x + rx * (aside + a), z: z + rz * (aside + a) }; }, long = to - from, count = Math.ceil(long / 3);
  const side = (a: number) => Array.from({ length: count + 1 }, (_, i) => at(from + half + (long - half) * i / count, a));
  // Its end towards the drivers is round.
  const nose = Array.from({ length: 5 }, (_, i) => { const angle = Math.PI * (i + 1) / 6; return at(from + half - Math.sin(angle) * half, -Math.cos(angle) * half); });
  return { ...island, outline: [...side(half).reverse(), ...nose.reverse(), ...side(-half)] };
});

/** Half the depth of the barriers that close three roads, and their lines from kerb to kerb. */
export const GATE_HALF = 0.2;
export const GATES = (Object.entries(BARRIERS) as [RoadName, number][]).map(([road, s]) => ({ road, s, line: [-1, 1].map(side => beside(road, side as Hand, s, s, 0.2)[0]) }));

const OUTLINES = [...GARDENS.map(({ outline }) => outline), PAVED_ISLAND, DIVIDER, ...BEDS.map(({ outline }) => outline), ...GATE_ISLANDS.map(({ outline }) => outline)].map(outline => ({ outline, ...boxOf(outline, 0) }));
const LINES = [...ISLANDS, ...WALLS.map(({ line }) => ({ line, half: WALL_HALF })), ...GATES.map(({ line }) => ({ line, half: GATE_HALF }))].map(({ line, half }) => ({ line, half, ...boxOf(line, half) }));
/** The smallest upright box of the map round some places. */
function boxOf(places: readonly Flat[], more: number) {
  const xs = places.map(p => p.x), zs = places.map(p => p.z);
  return { x0: Math.min(...xs) - more, x1: Math.max(...xs) + more, z0: Math.min(...zs) - more, z1: Math.max(...zs) + more };
}
type Box = ReturnType<typeof boxOf>;
const toBox = (x: number, z: number, { x0, x1, z0, z1 }: Box) => Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));

/** Metres from a line between two places. */
function toSegment(x: number, z: number, a: Flat, b: Flat) {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}
/** Metres to the nearest hedge, garden, island, wall, bed or barrier of the car park and the roads up to it, negative inside. The lamps of the car park stand in its hedges. */
export function outsideSolids(x: number, z: number) {
  let best = Infinity;
  // What lies farther away than the nearest so far is not looked at.
  for (const item of LINES) if (toBox(x, z, item) < Math.max(1e-9, best)) for (let i = 1; i < item.line.length; i++) best = Math.min(best, toSegment(x, z, item.line[i - 1], item.line[i]) - item.half);
  for (const item of OUTLINES) {
    if (toBox(x, z, item) > Math.max(0, best)) continue;
    const { outline } = item;
    let away = Infinity, inside = false;
    outline.forEach((b, i) => {
      const a = outline.at(i - 1)!;
      away = Math.min(away, toSegment(x, z, a, b));
      if (b.z > z !== a.z > z && x < (a.x - b.x) * (z - b.z) / (a.z - b.z) + b.x) inside = !inside;
    });
    best = Math.min(best, inside ? -away : away);
  }
  return best;
}
const turn = (a: Flat, b: Flat, c: Flat) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const cross = (a: Flat, b: Flat, c: Flat, d: Flat) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
const reaches = (a: Flat, b: Flat, { x0, x1, z0, z1 }: Box) => Math.max(a.x, b.x) >= x0 && Math.min(a.x, b.x) <= x1 && Math.max(a.z, b.z) >= z0 && Math.min(a.z, b.z) <= z1;
/** What parts lanes or rows of bays. Outer walls and barriers do not: a car beyond one still belongs to its road. */
const HEDGES = LINES.slice(0, ISLANDS.length), PARTING = OUTLINES.slice(0, OUTLINES.length - GATE_ISLANDS.length);
/** Whether no hedge, garden, island or bed lies on the straight line between two places. */
export const sameSide = (a: Flat, b: Flat) => !HEDGES.some(item => reaches(a, b, item) && item.line.some((p, i) => i > 0 && cross(a, b, item.line[i - 1], p))) && !PARTING.some(item => reaches(a, b, item) && item.outline.some((p, i, outline) => cross(a, b, outline.at(i - 1)!, p)));

export const BAY = 2.6;
/** Rows of bays, by the middles of the first and the last: the side a parked car looks to, and where they are broken for the lanes across and the footpath. */
const LANES = [[33, 41], [64, 70.6], [121, 126]] as const;
const ROWS: { way: 1 | -1; from: readonly [number, number]; to: readonly [number, number] }[] = [
  { way: -1, from: [2, 4.1], to: [145, 6.8] },
  { way: 1, from: [2, 14.58], to: [145, 18.04] },
  { way: -1, from: [0, 21.3], to: [145, 24.8] },
  { way: 1, from: [-6.6, 33.8], to: [92.4, 34.21] },
  { way: 1, from: [112.4, 36.95], to: [148, 36.5] },
  { way: -1, from: [126, 43.75], to: [150, 43.25] },
  { way: 1, from: [127, 56.5], to: [151, 56.5] },
  { way: 1, from: [129.4, 72], to: [149.6, 72] },
];
/** Metres that stay free between a bay and a hedge. */
const FREE = 0.3;
/** Middles of the parking bays, and the way a parked car looks. All of them are free for players. */
export const BAYS = ROWS.flatMap(({ way, from: [u0, v0], to: [u1, v1] }) => {
  const long = Math.hypot(u1 - u0, v1 - v0), du = (u1 - u0) / long, dv = (v1 - v0) / long, base = yardAt(0, 0), ahead = yardAt(-dv * way, du * way), ax = ahead.x - base.x, az = ahead.z - base.z;
  const stops = [u0, ...LANES.filter(([from, to]) => from > u0 && to < u1).flat(), u1];
  return Array.from({ length: stops.length / 2 }, (_, k) => [stops[k * 2], stops[k * 2 + 1]]).flatMap(([from, to]) => Array.from({ length: Math.floor((to - from) / du / BAY) }, (_, i) => {
    const s = (from - u0) / du + (i + 0.5) * BAY;
    return { ...yardAt(u0 + du * s, v0 + dv * s), ax, az };
  }));
}).filter(({ x, z, ax, az }) => [-2.4, 0, 2.4].every(a => [-BAY / 2, BAY / 2].every(b => outsideSolids(x + ax * a - az * b, z + az * a + ax * b) >= FREE)));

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
