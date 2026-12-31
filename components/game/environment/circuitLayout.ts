// The drift circuit on the roof car park, laid out for two cars door to door: where its line runs, and where the barriers, tyres, cones and paint of it stand. Invented, in the manner of professional drift courses: a run-up for two, one long bowl in which the car behind can close in, a change of direction, and a last bend to the finish. A narrow lane leads back to the start. The bays of the car park stay as they are below it.
import { resortFrame, roadLength } from "./resortRoads.ts";
import { outsideRoof, PARKING_RAMP, roofLevel } from "./roofDeck.ts";
import { STRIP, WEST_RAMP } from "./roofStrip.ts";

type Point = readonly [x: number, z: number];
export type CircuitPlace = { s: number; x: number; z: number; tx: number; tz: number; rx: number; rz: number; /** 1 in a right-hand bend, -1 in a left-hand one, 0 on a straight. */ turn: number; corner: number; /** Metres from here to either edge line. */ half: number };
/** Something that stands on the deck, and the way it looks. */
export type Standing = { x: number; z: number; tx: number; tz: number; red: boolean };

/** Corners of the lap in the direction of travel, each with its radius in metres. The first two make up one bend, the bowl, because no corner here can turn by 180 degrees or more. The last two are the lane back to the start. */
const CORNERS: readonly (readonly [x: number, z: number, radius: number])[] = [
  [875.4, -1621.5, 19], [910.3, -1563.5, 19], [935.2, -1610.3, 16], [978.4, -1596.3, 16], [978.4, -1634.5, 5.5], [965, -1621.5, 8],
];
/** The corners that make up each bend for drifting. */
const PARTS = [[0, 1], [2], [3]] as const;
/** Where the start line crosses the run-up. */
const START_X = 957;
/** Half the width between the edge lines: two cars side by side, both sideways, in the bends for drifting, two cars straight on the run-up, and one lane on the way back to the start. */
export const CIRCUIT_HALF = 6, BOWL_HALF = 6.25, RUN_UP_HALF = 5, LANE_HALF = 3;
export const BARRIER = { long: 2, wide: 0.5, high: 0.95 }, TYRES = { radius: 0.34, high: 0.84 };
/** From the edge line to tyres and cones. */
const TYRES_AT = 1.5, CONE_AT = 0.4;
/** Barriers stand close to the edge line, and farther out where cars run wide. */
const BARRIER_NEAR = 1.2, BARRIER_FAR = 3.5;
const STEP = 0.25;

const ease = (from: number, to: number, t: number) => { t = Math.max(0, Math.min(1, t)); return from + (to - from) * t * t * (3 - 2 * t); };

function trace(): CircuitPlace[] {
  const n = CORNERS.length, places: Omit<CircuitPlace, "s" | "half">[] = [];
  const unit = (a: readonly number[], b: readonly number[]) => { const long = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / long, (b[1] - a[1]) / long, long] as const; };
  const bends = CORNERS.map((c, i) => {
    const [ax, az] = unit(CORNERS[(i + n - 1) % n], c), [bx, bz] = unit(c, CORNERS[(i + 1) % n]), cross = ax * bz - az * bx, angle = Math.acos(ax * bx + az * bz);
    return { c, ax, az, bx, bz, turn: Math.sign(cross), angle, cut: c[2] * Math.tan(angle / 2) };
  });
  const add = (x: number, z: number, tx: number, tz: number, turn: number, corner: number) => places.push({ x, z, tx, tz, rx: -tz, rz: tx, turn, corner });
  bends.forEach(({ c: [x, z, radius], ax, az, bx, bz, turn, angle, cut }, i) => {
    const sx = x - ax * cut, sz = z - az * cut, cx = sx - az * turn * radius, cz = sz + ax * turn * radius, arc = Math.ceil(angle * radius / STEP);
    for (let k = 0; k < arc; k++) {
      const a = turn * angle * k / arc, cos = Math.cos(a), sin = Math.sin(a), tx = ax * cos - az * sin, tz = ax * sin + az * cos;
      add(cx + tz * turn * radius, cz - tx * turn * radius, tx, tz, turn, i);
    }
    const next = bends[(i + 1) % n], long = unit([x, z], next.c)[2] - cut - next.cut, count = Math.ceil(long / STEP);
    if (long <= 0) throw new Error(`Corners ${i} and ${i + 1} of the roof circuit overlap`);
    for (let k = 0; k < count; k++) add(x + bx * (cut + long * k / count), z + bz * (cut + long * k / count), bx, bz, 0, -1);
  });
  let s = 0;
  return places.map((place, i) => { if (i) s += Math.hypot(place.x - places[i - 1].x, place.z - places[i - 1].z); return { ...place, s, half: CIRCUIT_HALF }; });
}
export const CIRCUIT: readonly CircuitPlace[] = (() => {
  const line = trace(), end = line[line.length - 1], long = end.s + Math.hypot(line[0].x - end.x, line[0].z - end.z);
  const from = (corner: number) => line.find(p => p.corner === corner)!.s, to = (corner: number) => line.findLast(p => p.corner === corner)!.s;
  const bowl = to(1), second = from(2), finish = to(3) + 1.5, join = from(5) - 1;
  const half = (s: number) => s <= bowl ? BOWL_HALF : s <= second ? ease(BOWL_HALF, CIRCUIT_HALF, (s - bowl) / (second - bowl)) : s <= finish ? CIRCUIT_HALF
    : s < join ? ease(CIRCUIT_HALF, LANE_HALF, (s - finish) / 8) : s < long - 14 ? ease(LANE_HALF, RUN_UP_HALF, (s - join) / 6) : ease(RUN_UP_HALF, BOWL_HALF, (s - long + 14) / 14);
  return line.map(p => ({ ...p, half: half(p.s) }));
})();
const last = CIRCUIT[CIRCUIT.length - 1];
export const CIRCUIT_LENGTH = last.s + Math.hypot(CIRCUIT[0].x - last.x, CIRCUIT[0].z - last.z);
/** The place on the lap at a distance along it, which may run over its end. */
export function circuitAt(s: number): CircuitPlace {
  s = (s % CIRCUIT_LENGTH + CIRCUIT_LENGTH) % CIRCUIT_LENGTH;
  let low = 0, high = CIRCUIT.length - 1;
  while (low < high) { const mid = (low + high + 1) >> 1; if (CIRCUIT[mid].s <= s) low = mid; else high = mid - 1; }
  const a = CIRCUIT[low], b = CIRCUIT[(low + 1) % CIRCUIT.length], t = (s - a.s) / ((low + 1 < CIRCUIT.length ? b.s : CIRCUIT_LENGTH) - a.s), mix = (p: number, q: number) => p + (q - p) * t;
  const long = Math.hypot(mix(a.tx, b.tx), mix(a.tz, b.tz)), tx = mix(a.tx, b.tx) / long, tz = mix(a.tz, b.tz) / long;
  return { ...a, s, half: mix(a.half, b.half), x: mix(a.x, b.x), z: mix(a.z, b.z), tx, tz, rx: -tz, rz: tx };
}
/** Metres to the middle of the track, and to its edge lines, negative between them. */
export const fromCircuit = (x: number, z: number) => CIRCUIT.reduce((best, p) => Math.min(best, Math.hypot(p.x - x, p.z - z)), Infinity);
export const outsideTrack = (x: number, z: number) => CIRCUIT.reduce((best, p) => Math.min(best, Math.hypot(p.x - x, p.z - z) - p.half), Infinity);
/** The start line on the run-up, and the metres from it to the first bend. */
const lineAt = CIRCUIT.find(p => p.corner < 0 && p.tx < -0.99 && p.x <= START_X)!;
export const CIRCUIT_START = lineAt.s, RUN_UP = CIRCUIT_LENGTH - CIRCUIT_START;
/** The three ways onto the roof stay open: this far ahead of their ends, and this far beside the lane. */
const GATE = { ahead: 11, beside: 1.6 };
const gates = [...(["roofWest", "roofEast"] as const).map(name => ({ ...resortFrame(name, roadLength(name)), half: name === "roofEast" ? 5.5 : 4 })), { x: PARKING_RAMP.top, z: PARKING_RAMP.z, tx: 1, tz: 0, rx: 0, rz: 1, half: PARKING_RAMP.half }];
export const inGate = (x: number, z: number) => gates.some(g => { const dx = x - g.x, dz = z - g.z, along = dx * g.tx + dz * g.tz; return along > -3 && along < GATE.ahead && Math.abs(dx * g.rx + dz * g.rz) < g.half + GATE.beside; })
  // The service lane from the west entrance to the west ramp.
  || z < STRIP.front + 6 && x > WEST_RAMP.from - 1 && x < WEST_RAMP.to - 1.5;

/** A place beside the track: `offset` metres from its middle. */
const beside = (p: CircuitPlace, offset: number): Point => [p.x + p.rx * offset, p.z + p.rz * offset];
/** The bends for drifting. */
export const BENDS = PARTS.map((corners, bend) => {
  const part = CIRCUIT.filter(p => (corners as readonly number[]).includes(p.corner)), first = part[0];
  return { bend, turn: first.turn, from: first.s, to: part[part.length - 1].s, radius: CORNERS[corners[0]][2] };
});
const [BOWL, SWITCH, LAST] = BENDS;
/** Metres from the edge line to the barriers outside a bend. At the switch they also shield the run-up behind them. */
const barrierAt = (bend: number, s: number) => bend === 0 ? ease(BARRIER_NEAR, BARRIER_FAR, (s - 4) / 14) : bend === 2 ? ease(BARRIER_NEAR, BARRIER_FAR, (s - LAST.from - 13) / 10) : BARRIER_NEAR;

/** What a good run fills: bands along the outside edge for the tail of the car, and places at the inside for its nose. `side` is 1 to the right of the line. Paint and scores both read them. */
export const ZONES = [
  { from: 16, to: 46, side: -BOWL.turn }, { from: LAST.from + 8, to: LAST.from + 24, side: -LAST.turn },
] as const;
/** A zone lies between these distances from the edge line. */
export const ZONE_BAND = [0.3, 2.4] as const;
export const CLIPS = [{ s: BOWL.to - 14, side: BOWL.turn }, { s: (SWITCH.from + SWITCH.to) / 2 + 1, side: SWITCH.turn }] as const;

/** Where the two cars of a tandem run stand, facing along the run-up: the one that leads on the right, with its nose at the line, the other 9 m behind it and to the left, on the inside of the first bend. */
const box = (back: number, aside: number) => ({ x: lineAt.x - lineAt.tx * back + lineAt.rx * aside, z: lineAt.z - lineAt.tz * back + lineAt.rz * aside, tx: lineAt.tx, tz: lineAt.tz });
export const START_BOXES = { lead: box(2.8, 1.5), chase: box(11.8, -1.5) } as const;
const nearBox = (x: number, z: number) => Object.values(START_BOXES).some(b => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.tx + dz * b.tz) < 4.5 && Math.abs(dz * b.tx - dx * b.tz) < 2.2; });

export const CIRCUIT_FINISH = LAST.to + 1;
/** On the deck itself, `more` metres from its edge and from the strip. */
const isMainDeck = (x: number, z: number, more: number) => outsideRoof(x, z) < -more && (x > STRIP.east || z > STRIP.front + more);

/** Plastic barriers filled with water, end to end round the outside of every bend, and a short row that shields the start boxes from a car that cuts inside the last one. */
export const BARRIERS_ON_ROOF: readonly Standing[] = [...BENDS.flatMap(({ bend, turn, from, to }) => {
  const ring: Point[] = [], found: Standing[] = [];
  for (let s = from - 4; s <= to + 4; s += STEP) { const p = circuitAt(s); ring.push(beside(p, -turn * (p.half + barrierAt(bend, s)))); }
  let a = ring[0], k = 0;
  for (const b of ring) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < BARRIER.long + 0.04) continue;
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    if (!inGate(x, z) && outsideTrack(x, z) > BARRIER_NEAR - 0.35 && isMainDeck(x, z, 0.7)) found.push({ x, z, tx: (b[0] - a[0]) / long, tz: (b[1] - a[1]) / long, red: k % 2 === 0 });
    a = b; k++;
  }
  return found;
}), ...[0, 1, 2, 3].map(i => ({ x: 956.2 + i * (BARRIER.long + 0.04), z: -1614.7, tx: 1, tz: 0, red: i % 2 === 0 }))];

/** Stacks of old tyres behind the inside clips. None stand where a good entry cuts inside before a bend. */
export const TYRE_STACKS: readonly Standing[] = CLIPS.flatMap(({ s, side }) => [-1, 0, 1].map(k => {
  const p = circuitAt(s + k * 0.8), [x, z] = beside(p, side * (p.half + TYRES_AT));
  return { x, z, tx: p.tx, tz: p.tz, red: k === 0 };
}));

export const outsideCircuitSolids = (x: number, z: number) => Math.min(
  ...BARRIERS_ON_ROOF.map(b => { const dx = x - b.x, dz = z - b.z; return Math.hypot(Math.max(0, Math.abs(dx * b.tx + dz * b.tz) - BARRIER.long / 2), Math.max(0, Math.abs(dz * b.tx - dx * b.tz) - BARRIER.wide / 2)); }),
  ...TYRE_STACKS.map(t => Math.hypot(x - t.x, z - t.z) - TYRES.radius),
);

/** Cones close together round the inside of the bends, and farther apart along the straights. */
export const CONES: readonly Point[] = (() => {
  const found: Point[] = [];
  const put = (p: CircuitPlace, side: number, apart: number) => {
    const [x, z] = beside(p, side * (p.half + CONE_AT));
    if (inGate(x, z) || outsideTrack(x, z) < CONE_AT - 0.15 || !isMainDeck(x, z, 0.6) || outsideCircuitSolids(x, z) < 0.45 || nearBox(x, z) || found.some(([a, b]) => Math.hypot(a - x, b - z) < apart)) return;
    found.push([x, z]);
  };
  for (const { s, side } of CLIPS) for (let k = -6; k <= 6; k += 0.5) put(circuitAt(s + k), side, 1.5);
  // The outside of the bends has its barriers.
  for (let s = 0; s < CIRCUIT_LENGTH; s += 1) for (const side of [-1, 1]) if (!BENDS.some(b => s >= b.from && s <= b.to && -b.turn === side)) put(circuitAt(s), side, 4);
  return found;
})();

/** One flat piece of paint: its four corners round, and its colour. */
export type Paint = { corners: readonly [Point, Point, Point, Point]; color: "yellow" | "white" | "red" | "black" };
export const CIRCUIT_PAINT: readonly Paint[] = (() => {
  const paint: Paint[] = [];
  /** A strip between two offsets from the middle, cut short enough to follow bends and the folds of the deck. */
  const strip = (from: number, to: number, a: number, b: number, color: Paint["color"]) => {
    const count = Math.max(1, Math.ceil((to - from) / 0.5));
    for (let i = 0; i < count; i++) {
      const p = circuitAt(from + (to - from) * i / count), q = circuitAt(from + (to - from) * (i + 1) / count);
      paint.push({ corners: [beside(p, a), beside(q, a), beside(q, b), beside(p, b)], color });
    }
  };
  const edge = (from: number, to: number, side: number) => {
    for (let i = 0; i < 4; i++) {
      const p = circuitAt(from + (to - from) * i / 4), q = circuitAt(from + (to - from) * (i + 1) / 4);
      paint.push({ corners: [beside(p, side * p.half - 0.07), beside(q, side * q.half - 0.07), beside(q, side * q.half + 0.07), beside(p, side * p.half + 0.07)], color: "yellow" });
    }
  };
  // Edges in yellow tape, in lengths with gaps between them.
  const lengths = Math.round(CIRCUIT_LENGTH / 2.5), each = CIRCUIT_LENGTH / lengths;
  for (let i = 0; i < lengths; i++) for (const side of [-1, 1]) edge(i * each, i * each + each * 0.8, side);
  // Zones that the tail should fill, along the outside of the bends, and a kerb in red and white at the inside clips.
  for (const { from, to, side } of ZONES) {
    const at = (s: number, inside: number) => { const p = circuitAt(s); return beside(p, side * (p.half - inside)); }, [near, far] = ZONE_BAND, piece = (s: number, e: number, a: number, b: number) =>
      paint.push({ corners: [at(s, a), at(e, a), at(e, b), at(s, b)], color: "white" });
    const count = Math.round((to - from) / 0.5), step = (to - from) / count;
    for (let i = 0; i < count; i++) for (const line of [near, far]) piece(from + i * step, from + (i + 1) * step, line - 0.06, line + 0.06);
    for (const end of [from, to - 0.12]) piece(end, end + 0.12, near, far);
    for (let s = from + 0.4; s < to - 1.5; s += 1.4) paint.push({ corners: [at(s, far), at(s + 0.5, far), at(s + 1.1, near), at(s + 0.6, near)], color: "red" });
  }
  for (const { s, side } of CLIPS) for (let i = 0; i < 8; i++) { const { half } = circuitAt(s); strip(s - 4 + i, s - 3 + i, side * (half - 0.6), side * (half - 0.12), i % 2 ? "white" : "red"); }
  // The boxes where the two cars of a run stand: open behind, with a bar before the nose.
  for (const { x, z, tx, tz } of Object.values(START_BOXES)) {
    const at = (along: number, aside: number): Point => [x + tx * along - tz * aside, z + tz * along + tx * aside];
    const bar = (a: number, b: number, c: number, d: number) => paint.push({ corners: [at(a, c), at(b, c), at(b, d), at(a, d)], color: "yellow" });
    bar(2.45, 2.6, -1.25, 1.25);
    for (const side of [-1.25, 1.13]) bar(-2.6, 2.45, side, side + 0.12);
  }
  // Chequered lines at the start and the finish, as wide as the track there.
  for (const at of [CIRCUIT_START, CIRCUIT_FINISH]) {
    const { half } = circuitAt(at), count = Math.round(half * 4), wide = half * 2 / count;
    for (let row = 0; row < 3; row++) for (let k = 0; k < count; k++) strip(at + row * 0.5, at + row * 0.5 + 0.5, -half + k * wide, -half + (k + 1) * wide, (row + k) % 2 ? "white" : "black");
  }
  // The strip covers the bays that the deck has there, so it gets its own.
  const bay = (x: number, z: number) => paint.push({ corners: [[x - 0.05, z - 2.3], [x + 0.05, z - 2.3], [x + 0.05, z + 2.3], [x - 0.05, z + 2.3]], color: "white" });
  for (let x = 892; x < 938; x += 2.6) bay(x, STRIP.front - 2.9);
  for (let x = 884; x < 903; x += 2.6) for (const z of [-1645, -1649.8]) bay(x, z);
  // Arrows on the way out of the bends and after the start.
  for (const s of [CIRCUIT_START + 6, CIRCUIT_START + 26, CIRCUIT_FINISH + 6, ...BENDS.map(({ to }) => to + 2.5)]) {
    if (circuitAt(s).turn || circuitAt(s + 3).turn) continue;
    strip(s, s + 1.8, -0.12, 0.12, "white");
    const neck = circuitAt(s + 1.8), tip = beside(circuitAt(s + 3), 0);
    paint.push({ corners: [beside(neck, -0.5), tip, beside(neck, 0.5), beside(neck, 0.5)], color: "white" });
  }
  return paint;
})();

/** Which way is up on the deck at a place. */
export function deckNormal(x: number, z: number): [number, number, number] {
  const dx = (roofLevel(x + 0.5, z) - roofLevel(x - 0.5, z)), dz = (roofLevel(x, z + 0.5) - roofLevel(x, z - 0.5)), long = Math.hypot(dx, 1, dz);
  return [-dx / long, 1 / long, -dz / long];
}
