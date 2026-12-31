// The meshes of the car park below the roof. Like the tunnels it has the light of its lamps in the colours, and places in metres for the grain of the concrete.
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import { BAY, baysOn, ceilingLevel, deckLevel, eastRampLevel, FLOOR_NUMBERS, floorLevel, FLOORS, INNER_WALLS, lampsOn, OUTER, parkingLamps, PILLAR, pillarsOn, SLAB, STOREY, stripLevel, wayOn, westRampLevel } from "./parkingFloors.ts";
import { picture, wear } from "./roofCircuitModels.ts";
import { alongRoof, PARKING_RAMP, ROOF_FOLDS, ROOF_OUTLINE } from "./roofDeck.ts";
import { type Point, RISE, STRIP, WEST_RAMP } from "./roofStrip.ts";
import { clip } from "./roofStripModels.ts";

type Corner = readonly [x: number, y: number, z: number];
type Rgb = readonly [number, number, number];
const ROAD: Rgb = [0.21, 0.205, 0.2], CONCRETE: Rgb = [0.42, 0.41, 0.385], CEILING: Rgb = [0.33, 0.325, 0.31], PLASTER: Rgb = [0.62, 0.61, 0.57], WHITE: Rgb = [0.6, 0.6, 0.56], YELLOW: Rgb = [0.7, 0.4, 0.02], BLACK: Rgb = [0.03, 0.032, 0.034], LIGHT: Rgb = [1, 0.97, 0.9];
/** Every floor has its own colour, on its pillars and its signs. */
export const FLOOR_COLORS: Record<number, string> = { 1: "#b3261e", 2: "#c77a0a", 3: "#1f7a4a", 4: "#1f5fa8", 5: "#6b3fa0" };
const BANDS: Record<number, Rgb> = { 1: [0.45, 0.02, 0.014], 2: [0.57, 0.19, 0.006], 3: [0.014, 0.19, 0.07], 4: [0.014, 0.115, 0.39], 5: [0.147, 0.05, 0.352] };
/** Walls start this high in the pattern of the tunnels, above its tiles, where it is bare concrete. */
const BARE = 2.85;

/** The lamps near a place, by squares of 8 m. */
const lampsNear = (() => {
  const squares = new Map<string, Corner[]>();
  for (const { x, y, z } of parkingLamps()) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const key = `${Math.floor(x / 8) + i}:${Math.floor(z / 8) + j}`;
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key)!.push([x, y, z]);
  }
  return (x: number, z: number) => squares.get(`${Math.floor(x / 8)}:${Math.floor(z / 8)}`) ?? [];
})();
/** Light at a place on a floor: concrete lets none through from the others. */
function shine([x, y, z]: Corner, low: number, high: number) {
  let sum = 0.2;
  for (const [lx, ly, lz] of lampsNear(x, z)) if (ly > low && ly < high) sum += 1.5 / (1 + ((lx - x) ** 2 + (ly - y) ** 2 + (lz - z) ** 2) / 7);
  return Math.min(1, sum);
}

class Concrete {
  positions: number[] = []; normals: number[] = []; uvs: number[] = []; colors: number[] = [];
  /** A flat face with its corners in order. The light is that between two heights, or full. */
  face(corners: readonly Corner[], normal: Corner, uvs: readonly (readonly number[])[], color: Rgb, storey?: readonly [number, number]) {
    const light = corners.map(p => storey ? shine(p, ...storey) : 1);
    for (let i = 2; i < corners.length; i++) for (const k of [0, i - 1, i]) {
      this.positions.push(...corners[k]); this.normals.push(...normal); this.uvs.push(...uvs[k]); this.colors.push(...color.map(v => v * light[k]));
    }
  }
  /** An upright strip along a line, between two heights that may change along it. */
  wall([ax, az]: Point, [bx, bz]: Point, n: Point, low: (x: number, z: number) => number, high: (x: number, z: number) => number, color: Rgb, storey?: readonly [number, number]) {
    const long = Math.hypot(bx - ax, bz - az), count = Math.max(1, Math.ceil(long / 2.6));
    for (let i = 0; i < count; i++) {
      const [s, e] = [i, i + 1].map(k => { const x = ax + (bx - ax) * k / count, z = az + (bz - az) * k / count; return { x, z, s: long * k / count + ax + az, low: low(x, z), high: high(x, z) }; });
      if (Math.max(s.high - s.low, e.high - e.low) < 1e-3) continue;
      this.face([[s.x, s.low, s.z], [e.x, e.low, e.z], [e.x, e.high, e.z], [s.x, s.high, s.z]], [n[0], 0, n[1]], [[s.s, BARE], [e.s, BARE], [e.s, BARE + e.high - e.low], [s.s, BARE + s.high - s.low]], color, storey);
    }
  }
  /** A wall with a thickness: both faces, the top, and both ends. */
  slab(a: Point, b: Point, thick: number, low: (x: number, z: number) => number, high: (x: number, z: number) => number, color: Rgb, storey?: readonly [number, number]) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / long, dz = (b[1] - a[1]) / long, n: Point = [-dz, dx], h = thick / 2, off = ([x, z]: Point, k: number): Point => [x + n[0] * h * k, z + n[1] * h * k];
    this.wall(off(a, 1), off(b, 1), n, low, high, color, storey);
    this.wall(off(a, -1), off(b, -1), [-n[0], -n[1]], low, high, color, storey);
    this.wall(off(a, -1), off(a, 1), [-dx, -dz], low, high, color, storey);
    this.wall(off(b, -1), off(b, 1), [dx, dz], low, high, color, storey);
    const count = Math.max(1, Math.ceil(long / 2.6)), at = (t: number, k: number): Corner => { const [x, z] = off([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], k); return [x, high(x, z), z]; };
    for (let i = 0; i < count; i++) { const ring = [at(i / count, 1), at((i + 1) / count, 1), at((i + 1) / count, -1), at(i / count, -1)]; this.face(ring, [0, 1, 0], ring.map(([x, , z]) => [x, z]), color, storey); }
  }
  geometry() {
    const made = new BufferGeometry();
    made.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    made.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    made.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    made.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    return made;
  }
}

type Side = (p: Point) => number;
type Part = { strip: boolean; sides: Side[]; level: (floor: number, x: number, z: number) => number };
const before = (z: number): Side => p => p[1] - z, behind = (z: number): Side => p => z - p[1], right = (x: number): Side => p => p[0] - x, left = (x: number): Side => p => x - p[0];
const { foot: FOOT, top: TOP, z: MID, half: HALF } = PARKING_RAMP;
/** The parts of a floor but for the east ramp: the deck round the shaft, and the strip round the west ramp. */
const PARTS: readonly Part[] = [
  ...[[before(STRIP.front)], [behind(STRIP.front), right(TOP)], [behind(STRIP.front), right(FOOT), left(TOP), before(MID + HALF)], [right(FOOT), left(TOP), behind(MID - HALF)]].map(sides => ({ strip: false, sides, level: deckLevel })),
  ...[[left(WEST_RAMP.from)], [right(WEST_RAMP.from), left(WEST_RAMP.to), behind(WEST_RAMP.top)], [right(WEST_RAMP.to), left(STRIP.east)]].map(sides => ({ strip: true, sides: [behind(STRIP.front), ...sides], level: stripLevel })),
  { strip: true, sides: [behind(STRIP.front), right(WEST_RAMP.from), left(WEST_RAMP.to), before(WEST_RAMP.top)], level: westRampLevel },
];
/** The outline in pieces of at most 4 m, small enough for the light, cut to the parts and where the deck changes its slope. */
const PIECES: readonly { part: Part; ring: Point[] }[] = (() => {
  const found: { part: Part; ring: Point[] }[] = [], SIZE = 4;
  const area = (ring: Point[]) => Math.abs(ring.reduce((sum, p, k) => { const q = ring[(k + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const cut = (ring: Point[], sides: readonly Side[]) => sides.reduce((piece, side) => piece.length > 2 ? clip(piece, side) : [], ring);
  for (const face of ShapeUtils.triangulateShape(ROOF_OUTLINE.map(p => new Vector2(...p)), [])) for (const part of PARTS) {
    const ring = cut(face.map(i => ROOF_OUTLINE[i]), part.sides);
    if (ring.length < 3) continue;
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
    for (let i = Math.floor(Math.min(...xs) / SIZE); i * SIZE < Math.max(...xs); i++) for (let j = Math.floor(Math.min(...zs) / SIZE); j * SIZE < Math.max(...zs); j++) {
      let list = [cut(ring, [right(i * SIZE), left((i + 1) * SIZE), before(j * SIZE), behind((j + 1) * SIZE)])];
      for (const fold of ROOF_FOLDS) list = list.flatMap(piece => [cut(piece, [p => alongRoof(...p) - fold]), cut(piece, [p => fold - alongRoof(...p)])]);
      for (const piece of list) if (piece.length > 2 && area(piece) > 1e-4) found.push({ part, ring: piece });
    }
  }
  return found;
})();
type Level = (x: number, z: number) => number;
/** Between which heights the lamps of a storey hang, seen from its floor. */
const storey = (level: Level, x: number, z: number) => [level(x, z) + 1, level(x, z) + STOREY - SLAB + 0.1] as const;
/** The same on a ramp, which the lamps of both its ends reach. */
const onRamp = (level: Level, x: number, z: number) => [level(x, z) + 0.6, level(x, z) + STOREY + 0.4] as const;
/** On which hand of the outline the building lies: 1 on the left of its direction as x and z are drawn, or -1. */
const INWARD = Math.sign(ROOF_OUTLINE.reduce((sum, [ax, az], i) => { const [bx, bz] = ROOF_OUTLINE[(i + 1) % ROOF_OUTLINE.length]; return sum + ax * bz - bx * az; }, 0));
/** Guard walls stand this high. */
const GUARD = 0.95;

/** Everything of one floor: its deck and strip, the ramps up from both, walls, pillars, the ceiling above and the lamps. `drive` is what cars drive on, `solid` what stops them. */
export function parkingFloor(floor: number) {
  const drive = new Concrete(), solid = new Concrete(), seen = new Concrete(), lowest = floor === FLOORS;
  const deck: Level = (x, z) => deckLevel(floor, x, z), strip: Level = (x, z) => stripLevel(floor, x, z), west: Level = (x, z) => westRampLevel(floor, x, z), east: Level = (x, z) => eastRampLevel(floor, x, z);
  const over = (level: Level, by: number): Level => (x, z) => level(x, z) + by;
  for (const { part, ring } of PIECES) {
    if (lowest && !part.strip) continue;
    const [x, z] = ring[0], level: Level = lowest ? strip : (a, b) => part.level(floor, a, b);
    drive.face(ring.map(([a, b]): Corner => [a, level(a, b), b]), [0, 1, 0], ring, ROAD, storey(level, x, z));
    // The floor above is the ceiling. On the roof that is the deck of the world, or the raised strip.
    seen.face(ring.map(([a, b]): Corner => [a, part.level(floor - 1, a, b) - SLAB, b]), [0, -1, 0], ring, CEILING, storey((a, b) => part.level(floor, a, b), x, z));
  }
  const steps = 16;
  for (let i = 0; i < steps; i++) for (const [a, b] of [[-HALF, 0], [0, HALF]]) {
    const [x0, x1] = [i, i + 1].map(k => FOOT + (TOP - FOOT) * k / steps), ring: Point[] = [[x0, MID + a], [x1, MID + a], [x1, MID + b], [x0, MID + b]];
    drive.face(ring.map(([x, z]): Corner => [x, east(x, z), z]), [0, 1, 0], ring, ROAD, onRamp(east, x0, MID));
    if (!lowest) seen.face(ring.map(([x, z]): Corner => [x, east(x, z) - SLAB, z]), [0, -1, 0], ring, CEILING, onRamp((x, z) => eastRampLevel(floor + 1, x, z), x0, MID));
  }

  /** A wall inside, moved `aside` to its left. */
  const inner = ([ax, az]: Point, [bx, bz]: Point, aside: number, thick: number, low: Level, high: Level, light: readonly [number, number]) => {
    const long = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / long * aside, nz = (bx - ax) / long * aside;
    solid.slab([ax + nx, az + nz], [bx + nx, bz + nz], thick, low, high, CONCRETE, light);
  };
  const [stripLight, deckLight, eastLight, westLight] = [storey(strip, 905, MID), storey(deck, 905, -1628), onRamp(east, 947, MID), onRamp(west, WEST_RAMP.from, -1638)];
  // The deck above closes the lowest strip in front, and the wall of the strip on the roof the highest.
  const stripTop: Level = lowest ? (x, z) => deckLevel(floor - 1, x, z) - SLAB : over(strip, GUARD);
  for (const { a, b, kind } of INNER_WALLS) {
    if (kind === "split") {
      // Walls are listed with the strip on their right hand along z = front, and along x = east.
      const alongFront = a[1] === b[1], inward = alongFront ? -0.16 : 0.16;
      inner(a, b, inward, 0.3, over(strip, -SLAB), stripTop, storey(strip, ...a));
      if (!lowest) inner(a, b, -inward, 0.3, over(deck, -SLAB), over(deck, GUARD), storey(deck, ...a));
      if (floor === 1) inner(a, b, inward, 0.3, over(strip, STOREY - (RISE + SLAB)), over(strip, STOREY - SLAB), storey(strip, ...a));
    } else if (kind === "west") {
      if (lowest) inner(a, b, 0, 0.3, strip, over(strip, STOREY - SLAB), stripLight);
      else inner(a, b, 0, 0.3, over(west, -SLAB), over(strip, GUARD), westLight);
    } else {
      const side = Math.sign(a[1] - MID);
      if (!lowest) inner(a, b, side * 0.16, 0.3, over(deck, -SLAB), over(deck, GUARD), deckLight);
      inner([a[0] + 0.2, a[1]], b, -side * 0.12, 0.2, over(east, -SLAB), lowest ? (x, z) => Math.max(east(x, z) + GUARD, deckLevel(floor - 1, x, z) - SLAB) : over(east, GUARD), eastLight);
    }
  }
  // Below the lowest west ramp there is no way through: a room for pumps and cables.
  if (lowest) inner([WEST_RAMP.from, WEST_RAMP.top], [WEST_RAMP.to, WEST_RAMP.top], 0, 0.3, strip, over(strip, STOREY - SLAB), stripLight);
  if (lowest) inner([WEST_RAMP.from, WEST_RAMP.foot], [WEST_RAMP.to, WEST_RAMP.foot], 0, 0.3, strip, stripTop, stripLight);

  for (const { a, b, strip: isIn, open, portal } of OUTER.filter(piece => piece.floor === floor)) {
    const level = isIn ? strip : deck, ceiling = over(level, STOREY - SLAB);
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n: Point = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
    // The outline runs with the building on one hand all the way round.
    // Its outer face lies a little behind the front of the building in the world, so that the two do not flicker.
    const IN = 0.25 * INWARD, move = ([x, z]: Point): Point => [x + n[0] * IN, z + n[1] * IN], bright = storey(level, mx, mz);
    if (portal) { solid.slab(move(a), move(b), 0.34, over(ceiling, -0.1), over(ceiling, SLAB + 1.3), PLASTER, bright); continue; }
    solid.slab(move(a), move(b), 0.34, level, open ? over(level, 1) : ceiling, open ? CONCRETE : PLASTER, bright);
    if (open) seen.slab(move(a), move(b), 0.34, over(ceiling, -0.45), ceiling, CONCRETE, bright);
  }
  for (const [x, z] of pillarsOn(floor)) {
    // One in the split stands in the strip as well, which starts lower.
    const h = PILLAR / 2, ring: Point[] = [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]], onSplit = z === STRIP.front, base = lowest || !onSplit && z < STRIP.front && x < STRIP.east ? strip(x, z) : deck(x, z), top = base + STOREY - SLAB, bright = [base + 1, top + 0.1] as const;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % 4], n: Point = [[0, -1], [1, 0], [0, 1], [-1, 0]][i] as unknown as Point;
      for (const [from, to, color] of [[0, 0.3, YELLOW], [0.3, 0.6, BLACK], [0.6, 0.9, YELLOW], [0.9, 1.35, PLASTER], [1.35, 2.35, BANDS[floor]], [2.35, 9, PLASTER]] as [number, number, Rgb][]) solid.wall(a, b, n, () => base + from, () => Math.min(base + to, top), color, bright);
    });
  }
  // Beams from pillar to pillar.
  if (!lowest) for (const [z, from, to] of [[-1616, 874, 984], [-1599, 872, 984]]) for (let x = from; x < to; x += 5) {
    const low: Level = over(deck, STOREY - SLAB - 0.35), bright = storey(deck, x, z);
    seen.slab([x, z], [x + 5, z], 0.45, low, over(low, 0.35), CEILING, bright);
    const ring: Point[] = [[x, z - 0.225], [x + 5, z - 0.225], [x + 5, z + 0.225], [x, z + 0.225]];
    seen.face(ring.map(([a, b]): Corner => [a, low(a, b), b]), [0, -1, 0], ring, CEILING, bright);
  }
  for (const [x, z] of lampsOn(floor)) {
    const ring: Point[] = [[x - 0.7, z - 0.09], [x + 0.7, z - 0.09], [x + 0.7, z + 0.09], [x - 0.7, z + 0.09]], high = (p: Point) => ceilingLevel(floor, ...p), at = (p: Point, by: number): Corner => [p[0], high(p) - by, p[1]];
    seen.face(ring.map(p => at(p, 0.1)), [0, -1, 0], ring, LIGHT);
    ring.forEach((a, i) => { const b = ring[(i + 1) % 4]; seen.face([at(a, 0.1), at(b, 0.1), at(b, 0), at(a, 0)], [0, 0, 1], [a, b, b, a], LIGHT); });
  }

  // Paint: the lines of the bays, arrows on the way, and a bar before each ramp.
  const paint = new Concrete();
  const flat = (ring: Point[], color: Rgb) => { const [x, z] = ring[0], own: Level = (a, b) => floorLevel(floor, a, b); paint.face(ring.map(([a, b]): Corner => [a, own(a, b) + 0.02, b]), [0, 1, 0], ring, color, storey(own, x, z)); };
  const lines = new Set<string>();
  for (const { x, z, ox, oz } of baysOn(floor)) for (const side of [-1, 1]) {
    const at = (across: number, deep: number): Point => [x + oz * across + ox * deep, z - ox * across + oz * deep], [mx, mz] = at(side * BAY.wide / 2, 0), key = `${mx.toFixed(1)}:${mz.toFixed(1)}`;
    if (lines.has(key)) continue;
    lines.add(key);
    for (const [from, to] of [[-BAY.long / 2, 0], [0, BAY.long / 2]]) flat([at(side * BAY.wide / 2 - 0.05, from), at(side * BAY.wide / 2 + 0.05, from), at(side * BAY.wide / 2 + 0.05, to), at(side * BAY.wide / 2 - 0.05, to)], WHITE);
  }
  const way = wayOn(floor);
  let next = 5;
  for (let i = 1; i < way.length; i++) {
    const [ax, az] = way[i - 1], [bx, bz] = way[i], long = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / long, dz = (bz - az) / long;
    for (; next < long - 1.4; next += 13) {
      const at = (along: number, aside: number): Point => [ax + dx * (next + along) - dz * aside, az + dz * (next + along) + dx * aside];
      flat([at(-1.2, -0.09), at(0.3, -0.09), at(0.3, 0.09), at(-1.2, 0.09)], WHITE);
      flat([at(0.3, -0.42), at(1.3, 0), at(0.3, 0.42)], WHITE);
    }
    next = Math.max(1.3, next - long);
  }
  for (let i = 0; i < 12; i++) {
    const color = i % 2 ? BLACK : YELLOW, w = (HALF * 2 - 0.5) / 12, z = MID - HALF + 0.25 + i * w, x = WEST_RAMP.from + 0.35 + i * w;
    flat([[FOOT - 0.6, z], [FOOT - 0.15, z], [FOOT - 0.15, z + w], [FOOT - 0.6, z + w]], color);
    if (!lowest) flat([[x, STRIP.front + 0.15], [x + w, STRIP.front + 0.15], [x + w, STRIP.front + 0.6], [x, STRIP.front + 0.6]], color);
  }
  return { drive: drive.geometry(), solid: solid.geometry(), seen: seen.geometry(), paint: paint.geometry() };
}

/** Signs in one picture of 5 by 4 squares: the numbers of the floors on top, then a board in each row. */
const BOARDS = ["NAIK  UP", "BUMBUNG  ROOF", "PARKIR  PARKING"] as const;
export const signTexture = () => picture(1280, 1024, (draw, random) => {
  draw.textAlign = "center"; draw.textBaseline = "middle";
  for (const floor of FLOOR_NUMBERS) {
    draw.fillStyle = FLOOR_COLORS[floor]; draw.fillRect((floor - 1) * 256, 0, 256, 256);
    draw.fillStyle = "#f3f1ea"; draw.font = "bold 168px Arial, sans-serif"; draw.fillText(`P${floor}`, floor * 256 - 128, 138);
  }
  BOARDS.forEach((text, row) => {
    const y = 256 * (row + 1);
    draw.fillStyle = row === 2 ? "#1f5fa8" : "#14603c"; draw.fillRect(0, y, 1280, 256);
    draw.strokeStyle = "#f3f1ea"; draw.lineWidth = 9; draw.strokeRect(17, y + 17, 1246, 222);
    draw.fillStyle = "#f3f1ea"; draw.font = "bold 132px Arial, sans-serif"; draw.fillText(text, 720, y + 134, 1000);
    // An arrow up, or the white P on the way in.
    if (row === 2) { draw.fillRect(46, y + 46, 164, 164); draw.fillStyle = "#1f5fa8"; draw.font = "bold 150px Arial, sans-serif"; draw.fillText("P", 128, y + 136); }
    else { draw.beginPath(); draw.moveTo(128, y + 44); draw.lineTo(200, y + 128); draw.lineTo(152, y + 128); draw.lineTo(152, y + 212); draw.lineTo(104, y + 212); draw.lineTo(104, y + 128); draw.lineTo(56, y + 128); draw.fill(); }
  });
  wear(draw, random, 1280, 1024, 800, 90);
});

/** The numbers on the pillars of a floor and the boards over its ramp, and over the entrance on the lowest one. */
export function parkingSigns(floor: number) {
  const out = new Concrete();
  /** A board that faces `n`, its middle at a place. */
  const board = (x: number, y: number, z: number, n: Point, wide: number, high: number, [u, v, du, dv]: readonly [number, number, number, number], light = 0.95) => {
    const [rx, rz] = [n[1], -n[0]], at = (s: number, t: number): Corner => [x + rx * s * wide / 2, y + t * high / 2, z + rz * s * wide / 2], c: Rgb = [light, light, light];
    out.face([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], [n[0], 0, n[1]], [[u, 1 - v - dv], [u + du, 1 - v - dv], [u + du, 1 - v], [u, 1 - v]], c);
  };
  for (const [x, z] of pillarsOn(floor)) for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1]] as Point[]) {
    const d = PILLAR / 2 + 0.012, inStrip = floor === FLOORS || z < STRIP.front && x < STRIP.east, y = (inStrip ? stripLevel : deckLevel)(floor, x, z) + 1.85, light = shine([x + n[0] * 0.5, y, z + n[1] * 0.5], y - 0.85, y + 1.6);
    board(x + n[0] * d, y, z + n[1] * d, n, 0.5, 0.5, [(floor - 1) / 5, 0, 0.2, 0.25], light);
  }
  // Under the ceiling, before each ramp.
  const up = floor === 1 ? 0.5 : 0.25;
  board(FOOT - 0.4, stripLevel(floor - 1, FOOT, MID) - SLAB - 0.3, MID, [-1, 0], 3, 0.56, [0, up, 1, 0.25]);
  if (floor === FLOORS) {
    const gate = OUTER.filter(piece => piece.portal), a = gate[0].a, b = gate[gate.length - 1].b, long = Math.hypot(b[0] - a[0], b[1] - a[1]), n: Point = [(b[1] - a[1]) / long * INWARD, -(b[0] - a[0]) / long * INWARD], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    board(x + n[0] * 0.12, stripLevel(floor, x, z) + STOREY + 0.08, z + n[1] * 0.12, n, 4, 0.96, [0, 0.75, 1, 0.25]);
  } else board((WEST_RAMP.from + WEST_RAMP.to) / 2, deckLevel(floor - 1, WEST_RAMP.from, STRIP.front) - SLAB - 0.3, STRIP.front + 0.4, [0, 1], 3, 0.56, [0, 0.25, 1, 0.25]);
  return out.geometry();
}
