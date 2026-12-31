// The levels of the car park below its roof. It has split levels, as many car parks do: the deck in front and the strip behind it lie half a storey apart, and short ramps lead to and fro between them, from the bottom to the top.
// Cars drive in on the lowest strip, take the east ramp up to a deck, cross it, take the west ramp up to the strip behind it, and so on up to the roof.
// The strip, both ramps on the roof and the many levels are seen in a photo from September 2023. The inside is invented.
import { outsideBuilding, PARKING_RAMP, ROOF_OUTLINE, roofLevel } from "./roofDeck.ts";
import { type Point, RAMP_LONG, RISE, STRIP, WEST_RAMP } from "./roofStrip.ts";

/** Floors below the roof, metres from one to the next, and how thick they are. Floor 1 lies just below the roof. Of floor 5, at the lower entrance, there is only the strip. */
export const FLOORS = 5, STOREY = 2 * RISE, SLAB = 0.35;
export const FLOOR_NUMBERS = [1, 2, 3, 4, 5] as const;

const LONG = PARKING_RAMP.top - PARKING_RAMP.foot, EASE = 3;
/** How much of its climb an east ramp has made at a place: straight, with both ends rounded off. */
export function climbed(x: number) {
  const d = Math.max(0, Math.min(LONG, x - PARKING_RAMP.foot)), slope = 1 / (LONG - EASE);
  return d < EASE ? slope * d * d / 2 / EASE : d > LONG - EASE ? 1 - slope * (LONG - d) ** 2 / 2 / EASE : slope * (d - EASE / 2);
}
const toBox = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) => Math.max(x0 - x, x - x1, z0 - z, z - z1);
/** Metres outside the shaft of the east ramps, and outside that of the west ramps; negative in them. */
export const outsideShaft = (x: number, z: number) => toBox(x, z, PARKING_RAMP.foot, PARKING_RAMP.top, PARKING_RAMP.z - PARKING_RAMP.half, PARKING_RAMP.z + PARKING_RAMP.half);
export const outsideWest = (x: number, z: number) => toBox(x, z, WEST_RAMP.from, WEST_RAMP.to, WEST_RAMP.top, WEST_RAMP.foot);
/** Which half of the building a place is in. */
export const isStrip = (x: number, z: number) => z < STRIP.front && x < STRIP.east;

/** Heights of the parts of a floor. The deck of floor 0 is the roof. */
export const deckLevel = (floor: number, x: number, z: number) => roofLevel(x, z) - STOREY * floor;
export const stripLevel = (floor: number, x: number, z: number) => deckLevel(floor, x, z) + RISE;
/** From the deck of a floor up to its strip, and from its strip up to the deck of the next. */
export const westRampLevel = (floor: number, x: number, z: number) => deckLevel(floor, x, z) + RISE * Math.max(0, Math.min(1, (WEST_RAMP.foot - z) / RAMP_LONG));
export function eastRampLevel(floor: number, x: number, z: number) {
  // Straight from end to end, although the deck beside it slopes only part of the way.
  const from = stripLevel(floor, PARKING_RAMP.foot, z);
  return from + (deckLevel(floor - 1, PARKING_RAMP.top, z) - from) * climbed(x);
}
/** Height of what cars drive on at a place of a floor, or NaN where it has nothing. */
export function floorLevel(floor: number, x: number, z: number) {
  if (outsideShaft(x, z) < 0) return floor ? eastRampLevel(floor, x, z) : NaN;
  if (!isStrip(x, z)) return floor < FLOORS ? deckLevel(floor, x, z) : NaN;
  return floor < FLOORS && outsideWest(x, z) < 0 ? westRampLevel(floor, x, z) : stripLevel(floor, x, z);
}

export type ParkingPlace = { floor: number; ramp: boolean; /** Height of what lies under the car. */ level: number };
/** What a car at a place in the building stands on, or null on the roof and outside. It may have sunk in by `sunk`; a camera has not, as it hangs right below the next floor. */
export function parkingAt(x: number, y: number, z: number, sunk = 0.9): ParkingPlace | null {
  if (outsideBuilding(x, z) > 0) return null;
  const roof = floorLevel(0, x, z), ramp = outsideShaft(x, z) < 0 || outsideWest(x, z) < 0;
  if (y > roof - SLAB) return null;
  let lowest: ParkingPlace | null = null;
  for (const floor of FLOOR_NUMBERS) {
    const level = floorLevel(floor, x, z);
    if (Number.isNaN(level)) continue;
    lowest = { floor, ramp, level };
    if (y > level - sunk) return y < level + (Number.isNaN(roof) && floor === 1 ? 2.5 : STOREY) ? lowest : null;
  }
  return lowest && y > lowest.level - 6 ? lowest : null;
}
/** Whether a floor, a ramp or the roof is above a place in the building. */
export function isIndoors(x: number, y: number, z: number) {
  if (outsideBuilding(x, z) >= 0) return false;
  const roof = floorLevel(0, x, z);
  return y < (Number.isNaN(roof) ? floorLevel(1, x, z) : roof) - SLAB;
}
/** Whether a place lies in the concrete between two floors, or within `gap` metres of it. */
export function inSlab(x: number, y: number, z: number, gap: number) {
  for (let floor = 0; floor <= FLOORS; floor++) {
    const level = floorLevel(floor, x, z);
    if (y > level - SLAB - gap && y < level + gap) return true;
  }
  return false;
}

/** A line with its corners rounded off: x, z, and the radius there. */
function rounded(corners: readonly (readonly [x: number, z: number, radius?: number])[]): Point[] {
  return corners.flatMap(([x, z, radius], i): Point[] => {
    if (!radius) return [[x, z]];
    const unit = ([px, pz]: readonly [number, number, number?]) => { const long = Math.hypot(px - x, pz - z); return [(px - x) / long, (pz - z) / long]; };
    const a = unit(corners[i - 1]), b = unit(corners[i + 1]), half = Math.acos(a[0] * b[0] + a[1] * b[1]) / 2, cut = radius / Math.tan(half), long = radius / Math.sin(half), m = Math.hypot(a[0] + b[0], a[1] + b[1]);
    const c = [x + (a[0] + b[0]) / m * long, z + (a[1] + b[1]) / m * long], from = Math.atan2(z + a[1] * cut - c[1], x + a[0] * cut - c[0]);
    let turn = Math.atan2(z + b[1] * cut - c[1], x + b[0] * cut - c[0]) - from;
    turn -= Math.round(turn / 2 / Math.PI) * 2 * Math.PI;
    return Array.from({ length: 9 }, (_, k): Point => [c[0] + Math.cos(from + turn * k / 8) * radius, c[1] + Math.sin(from + turn * k / 8) * radius]);
  });
}
const WEST = (WEST_RAMP.from + WEST_RAMP.to) / 2, AISLE = -1624.6;
/** The way over the lowest floor, from the entrance to the foot of the east ramp. */
export const WAY_IN = rounded([[851.4, -1666.8], [856, -1665.6, 9], [901, PARKING_RAMP.z, 12], [PARKING_RAMP.foot, PARKING_RAMP.z]]);
/** The way over every other floor: from the top of the east ramp along the deck, up the west ramp, and along the strip to the foot of the next. */
export const WAY_ROUND = rounded([[PARKING_RAMP.top, PARKING_RAMP.z], [966, PARKING_RAMP.z, 6.6], [966, AISLE, 6.6], [WEST, AISLE, 6], [WEST, -1657.9, 5.8], [903.3, PARKING_RAMP.z, 10], [PARKING_RAMP.foot, PARKING_RAMP.z]]);
export const wayOn = (floor: number) => floor === FLOORS ? WAY_IN : WAY_ROUND;

const toSegment = (x: number, z: number, [ax, az]: Point, [bx, bz]: Point) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - t * dx, z - az - t * dz); };
/** Metres to the middle of the way that every car takes over a floor. */
export const fromWay = (floor: number, x: number, z: number) => wayOn(floor).slice(1).reduce((best, b, i) => Math.min(best, toSegment(x, z, wayOn(floor)[i], b)), Infinity);

/** Walls inside: between the halves, and beside the ramps. */
const [LEFT, RIGHT] = [PARKING_RAMP.z - PARKING_RAMP.half, PARKING_RAMP.z + PARKING_RAMP.half];
export type InnerWall = { a: Point; b: Point; kind: "split" | "west" | "shaft" };
export const INNER_WALLS: readonly InnerWall[] = [
  { a: [871.2, STRIP.front], b: [WEST_RAMP.from, STRIP.front], kind: "split" }, { a: [WEST_RAMP.to, STRIP.front], b: [STRIP.east, STRIP.front], kind: "split" },
  { a: [STRIP.east, STRIP.front], b: [STRIP.east, RIGHT], kind: "split" }, { a: [STRIP.east, LEFT], b: [STRIP.east, -1642.3], kind: "split" },
  { a: [WEST_RAMP.from, WEST_RAMP.foot], b: [WEST_RAMP.from, WEST_RAMP.top], kind: "west" }, { a: [WEST_RAMP.to, WEST_RAMP.foot], b: [WEST_RAMP.to, WEST_RAMP.top], kind: "west" },
  { a: [PARKING_RAMP.foot, LEFT], b: [PARKING_RAMP.top, LEFT], kind: "shaft" }, { a: [PARKING_RAMP.foot, RIGHT], b: [PARKING_RAMP.top, RIGHT], kind: "shaft" },
];
export const fromInnerWalls = (x: number, z: number) => INNER_WALLS.reduce((best, { a, b }) => Math.min(best, toSegment(x, z, a, b)), Infinity);

/** A bay: its middle, and the direction in which its open end lies. */
export type Bay = { x: number; z: number; ox: number; oz: number };
export const BAY = { wide: 2.6, long: 5 };
/** Rows of bays: where the closed ends of the first and the last lie, and the direction of the open ones. */
type Row = { from: Point; to: Point; open: Point };
const BACK = [0.8519, 0.5236] as const, SIDE = [-0.8028, -0.5963] as const;
const DECK_ROWS: readonly Row[] = [
  ...[-1616, -1599].flatMap(z => [-1, 1].map((o): Row => ({ from: [879, z], to: [984, z], open: [0, o] }))),
  { from: [882, -1579], to: [955, -1579], open: [0, -1] }, { from: [970, -1642.7], to: [989, -1642.7], open: [0, 1] },
];
const STRIP_ROWS: readonly Row[] = [
  // Along the wall in front, along the outer wall behind, and beside the entrance.
  { from: [WEST_RAMP.to + 0.6 - 7.8, -1630.4], to: [938, -1630.4], open: [0, -1] },
  { from: [857.25 - BACK[1] * 0.6, -1675.78 + BACK[0] * 0.6], to: [914.4 - BACK[1] * 0.6, -1640.65 + BACK[0] * 0.6], open: [-BACK[1], BACK[0]] },
  { from: [867.37 - SIDE[1] * 0.6, -1643.63 + SIDE[0] * 0.6], to: [846.53 - SIDE[1] * 0.6, -1659.11 + SIDE[0] * 0.6], open: [-SIDE[1], SIDE[0]] },
];
/** Metres outside a rectangle at a place, turned as a bay is. */
const outsideOf = ({ x, z, ox, oz }: Bay, px: number, pz: number, wide: number, long: number) => Math.hypot(Math.max(0, Math.abs((px - x) * oz - (pz - z) * ox) - wide), Math.max(0, Math.abs((px - x) * ox + (pz - z) * oz) - long));
const lay = (floor: number, rows: readonly Row[]) => rows.reduce<Bay[]>((found, { from, to, open: [ox, oz] }) => {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]), dx = (to[0] - from[0]) / long, dz = (to[1] - from[1]) / long;
  for (let s = BAY.wide / 2; s < long; s += BAY.wide) {
    const at = (across: number, deep: number): Point => [from[0] + dx * (s + across * BAY.wide / 2) + ox * BAY.long * deep, from[1] + dz * (s + across * BAY.wide / 2) + oz * BAY.long * deep], [x, z] = at(0, 0.5);
    const corners = [-1, 0, 1].flatMap(i => [0, 0.5, 1].map(k => at(i, k)));
    if (corners.every(([px, pz]) => outsideBuilding(px, pz) < -0.5 && fromInnerWalls(px, pz) > 0.35 && outsideWest(px, pz) > 0.35 && outsideShaft(px, pz) > 0.35 && fromWay(floor, px, pz) > 2.6 && found.every(other => outsideOf(other, px, pz, BAY.wide / 2 - 0.05, BAY.long / 2 - 0.05) > 0))) found.push({ x, z, ox, oz });
  }
  return found;
}, []);
const UPPER = lay(1, [...DECK_ROWS, ...STRIP_ROWS]), LOWEST = lay(FLOORS, STRIP_ROWS);
export const baysOn = (floor: number): readonly Bay[] => floor === FLOORS ? LOWEST : UPPER;

export const PILLAR = 0.55;
const isClear = ([x, z]: Point) => outsideBuilding(x, z) < -0.8 && outsideShaft(x, z) > 0.3 && outsideWest(x, z) > 0.3 && Math.min(fromWay(1, x, z), fromWay(FLOORS, x, z)) > 3
  && [...UPPER, ...LOWEST].every(bay => outsideOf(bay, x, z, BAY.wide / 2 - 0.3, BAY.long / 2 - 0.3) > 0.1);
/** They stand one above the other: between the rows of bays, along the split, beside the shaft, and at the mouths of the bays by the entrance. */
const PILLAR_LINE: readonly Point[] = [
  ...[[-1616, 879, 984], [-1599, 879, 984], [-1579, 882, 956]].flatMap(([z, from, to]) => Array.from({ length: Math.floor((to - from) / 7.8) + 1 }, (_, i): Point => [from + i * 7.8, z])),
  ...Array.from({ length: 8 }, (_, i): Point => [WEST_RAMP.to + 0.6 + i * 7.8, STRIP.front]),
  ...[943.5, 951.5].map((x): Point => [x, RIGHT + 0.62]),
  ...[1, 2, 3].map((k): Point => [867.37 - SIDE[1] * 6.1 + SIDE[0] * 7.8 * k, -1643.63 + SIDE[0] * 6.1 + SIDE[1] * 7.8 * k]),
];
export const PILLARS = PILLAR_LINE.filter(isClear);
export const pillarsOn = (floor: number) => floor === FLOORS ? PILLARS.filter(([x, z]) => z <= STRIP.front && x < STRIP.east) : PILLARS;

/** Tubes of light under the ceiling, along the aisles and the ways. */
const LAMPS: readonly Point[] = [
  ...[AISLE, -1607.5, -1590.5].flatMap(z => Array.from({ length: 11 }, (_, i): Point => [877 + i * 10.6, z])),
  ...[[960, -1636], [975, -1634], [987, -1634]] as Point[],
  ...[[855, -1665.5], [863, -1660.8], [871, -1655.8], [862, -1654], [879.5, -1650.6], [888, -1645.5], [897, -1640.5], [906, -1637.5], [915.5, -1637.5], [925, -1637.5], [934.5, -1637.5]] as Point[],
  // Over the ramps.
  [WEST, -1638], [943.5, PARKING_RAMP.z], [951.5, PARKING_RAMP.z],
];
/** Height of the ceiling over a place of a floor. NaN where the last ramp lies open. */
export const ceilingLevel = (floor: number, x: number, z: number) => floorLevel(floor - 1, x, z) - SLAB;
export const lampsOn = (floor: number) => LAMPS.filter(([x, z]) => outsideBuilding(x, z) < -1 && !Number.isNaN(floorLevel(floor, x, z)) && !Number.isNaN(ceilingLevel(floor, x, z)));
/** Every lamp of the building as the street lamps are listed, for what is lit by those. */
export const parkingLamps = () => FLOOR_NUMBERS.flatMap(floor => lampsOn(floor).map(([x, z]) => ({ x, y: ceilingLevel(floor, x, z) - 0.12, z })));

/** Cars that stand in the bays, the same for everybody. `model` counts through the five kinds. */
export type Parked = Bay & { floor: number; model: number; color: number; /** 1 with its nose to the wall, or -1. */ nose: 1 | -1 };
export const PARKED_MODELS = ["saga", "myvi", "axia", "x50", "s70"] as const;
/** Silver, white, black, grey, red, blue, dark green, beige: what stands in a Malaysian car park. */
export const PARKED_COLORS = ["#b9bcbd", "#e6e6e1", "#17181a", "#5b6064", "#8e1c1f", "#22406f", "#2e463a", "#a3957a"] as const;
const roll = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
export const PARKED: readonly Parked[] = FLOOR_NUMBERS.flatMap(floor => baysOn(floor).flatMap((bay, i): Parked[] => {
  // By their place, so that a bay more or less moves no other car.
  const a = Math.round(bay.x) + Math.round(bay.z) * 0.37;
  if (roll(a, floor) > (floor === FLOORS ? 0.5 : 0.46 - floor * 0.05)) return [];
  return [{ ...bay, floor, model: Math.floor(roll(a, floor + 10) * 5), color: Math.floor(roll(a, floor + 20) ** 1.5 * 8), nose: roll(i, floor + 30) < 0.8 ? 1 : -1 }];
}));
/** Half sizes of the block that a parked car is for others. */
export const PARKED_HALF = { x: 0.9, y: 0.68, z: 2.12 };

/** Height of the land outside the walls that stand free of the hill, from the roof there: corners by their number in the outline, then metres every 5 m. Everywhere else the hill reaches up to the roof. */
const LAND: Record<number, readonly number[]> = { 7: [-6.3, -8.9, -10.6, -12.1, -15], 8: [-17, -17, -17, -17], 9: [-14.7, -14.3, -13.9, -13.2, -12.8, -12.3, -11.6, -11, -10.8, -9.4, -6.9, -4.9, -2.5] };
/** The outer wall in pieces of some 2.5 m, each beside one half of the building. `open` ones have a parapet only, above the land. */
export type WallPiece = { a: Point; b: Point; floor: number; strip: boolean; open: boolean; portal: boolean };
export const OUTER: readonly WallPiece[] = FLOOR_NUMBERS.flatMap(floor => ROOF_OUTLINE.flatMap((a, i) => {
  const b = ROOF_OUTLINE[(i + 1) % ROOF_OUTLINE.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]), count = Math.max(1, Math.round(long / 2.5)), land = LAND[i];
  const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // It is cut where the halves meet.
  const cuts = [(STRIP.front - a[1]) / (b[1] - a[1]), (STRIP.east - a[0]) / (b[0] - a[0])].filter(t => t > 0 && t < 1 && isStrip(...at(t - 1e-3)) !== isStrip(...at(t + 1e-3)));
  const stops = [...Array.from({ length: count + 1 }, (_, k) => k / count), ...cuts].sort((p, q) => p - q);
  return stops.slice(1).flatMap((to, k): WallPiece[] => {
    const from = stops[k], [mx, mz] = at((from + to) / 2), strip = isStrip(mx, mz), portal = floor === FLOORS && Math.hypot(mx - 851.4, mz + 1666.8) < 4;
    if (to - from < 1e-4 || floor === FLOORS && !strip) return [];
    // Every fourth piece stays closed and carries the floor above.
    return [{ a: at(from), b: at(to), floor, strip, portal, open: !portal && k % 4 !== 3 && !!land && land[Math.min(land.length - 1, Math.floor((from + to) / 2 * land.length))] < -STOREY * floor + (strip ? RISE : 0) - 0.3 }];
  });
}));

/** Metres to the nearest wall, pillar or parked car on a floor. */
export function outsideParkingSolids(floor: number, x: number, z: number) {
  if (Number.isNaN(floorLevel(floor, x, z))) return -1;
  let room = Math.min(-outsideBuilding(x, z) - 0.4, fromInnerWalls(x, z) - 0.3);
  // Below the lowest west ramp stands a closed room.
  if (floor === FLOORS) room = Math.min(room, outsideWest(x, z) - 0.2);
  for (const [px, pz] of pillarsOn(floor)) room = Math.min(room, Math.hypot(Math.max(0, Math.abs(x - px) - PILLAR / 2), Math.max(0, Math.abs(z - pz) - PILLAR / 2)));
  for (const car of PARKED) if (car.floor === floor) room = Math.min(room, outsideOf(car, x, z, PARKED_HALF.x, PARKED_HALF.z));
  return room;
}
