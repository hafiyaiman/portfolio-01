// The temporary drift circuit on the roof car park: where its line runs, and where the barriers, tyres, cones and paint of it stand. Invented, in the manner of Malaysian car park drift days: the bays of the car park stay as they are below it.
import { resortFrame, roadLength } from "./resortRoads.ts";
import { outsideRoof, PARKING_RAMP, roofLevel } from "./roofDeck.ts";
import { STRIP, WEST_RAMP } from "./roofStrip.ts";

type Point = readonly [x: number, z: number];
export type CircuitPlace = { s: number; x: number; z: number; tx: number; tz: number; rx: number; rz: number; /** 1 in a right-hand bend, -1 in a left-hand one, 0 on a straight. */ turn: number; corner: number; /** Metres from here to either edge line. */ half: number };
/** Something that stands on the deck, and the way it looks. */
export type Standing = { x: number; z: number; tx: number; tz: number; red: boolean };

/** Corners of the lap in the direction of travel, each with its radius in metres. The first four are for drifting. The last two lead back to the start. */
const CORNERS: readonly (readonly [x: number, z: number, radius: number])[] = [
  [887, -1581, 15], [887, -1620, 13], [908, -1620.5, 13], [923, -1601, 11], [936, -1621, 12], [986, -1621, 7], [988, -1605.4, 7],
];
const DRIFTED = 4;
/** Half the width between the edge lines: two cars side by side, both sideways, on the part for drifting, and one lane on the way back to the start and at the beginning of the run-up. */
export const CIRCUIT_HALF = 6.25, LANE_HALF = 3;
export const BARRIER = { long: 2, wide: 0.5, high: 0.95 }, TYRES = { radius: 0.34, high: 0.84 };
/** From the edge line to barriers, tyres and cones. */
const BARRIER_AT = 1.2, TYRES_AT = 0.75, CONE_AT = 0.4;
const STEP = 0.25;

/** The run-up starts as one lane and is wide before the first bend; behind the finish it narrows again. */
const halfAt = (x: number) => { const t = Math.max(0, Math.min(1, (956 - x) / 14)); return LANE_HALF + (CIRCUIT_HALF - LANE_HALF) * t * t * (3 - 2 * t); };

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
  return places.map((place, i) => { if (i) s += Math.hypot(place.x - places[i - 1].x, place.z - places[i - 1].z); return { ...place, s, half: halfAt(place.x) }; });
}
export const CIRCUIT: readonly CircuitPlace[] = trace();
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
/** The start line at the top of the run-up, and the finish behind the last bend. */
const runUp = CIRCUIT.filter(p => p.corner < 0 && p.tx < -0.9);
export const CIRCUIT_START = runUp[0].s + 6, RUN_UP = runUp[runUp.length - 1].s - CIRCUIT_START;
/** The three ways onto the roof stay open: this far ahead of their ends, and this far beside the lane. */
const GATE = { ahead: 11, beside: 1.6 };
const gates = [...(["roofWest", "roofEast"] as const).map(name => ({ ...resortFrame(name, roadLength(name)), half: name === "roofEast" ? 5.5 : 4 })), { x: PARKING_RAMP.top, z: PARKING_RAMP.z, tx: 1, tz: 0, rx: 0, rz: 1, half: PARKING_RAMP.half }];
export const inGate = (x: number, z: number) => gates.some(g => { const dx = x - g.x, dz = z - g.z, along = dx * g.tx + dz * g.tz; return along > -3 && along < GATE.ahead && Math.abs(dx * g.rx + dz * g.rz) < g.half + GATE.beside; })
  // The service lane from the west entrance to the west ramp.
  || z < STRIP.front + 6 && x > WEST_RAMP.from - 1 && x < WEST_RAMP.to - 1.5;

/** A place beside the track: `offset` metres from its middle. */
const beside = (p: CircuitPlace, offset: number): Point => [p.x + p.rx * offset, p.z + p.rz * offset];
/** Every stretch of the lap that bends one way, with `more` metres of the straights at its ends. */
export const BENDS = CORNERS.slice(0, DRIFTED).map((_, corner) => {
  const part = CIRCUIT.filter(p => p.corner === corner);
  return { corner, turn: part[0].turn, from: part[0].s, to: part[part.length - 1].s, radius: CORNERS[corner][2] };
});

export const CIRCUIT_FINISH = CIRCUIT.filter(p => p.corner === DRIFTED).at(-1)!.s + 1;
/** On the deck itself, `more` metres from its edge and from the strip. */
const isMainDeck = (x: number, z: number, more: number) => outsideRoof(x, z) < -more && (x > STRIP.east || z > STRIP.front + more);

/** Plastic barriers filled with water, end to end round the outside of every bend. */
export const BARRIERS_ON_ROOF: readonly Standing[] = BENDS.flatMap(({ turn, from, to }) => {
  const ring: Point[] = [], found: Standing[] = [];
  for (let s = from - 4; s <= to + 4; s += STEP) { const p = circuitAt(s); ring.push(beside(p, -turn * (p.half + BARRIER_AT))); }
  let a = ring[0], k = 0;
  for (const b of ring) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < BARRIER.long + 0.04) continue;
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    if (!inGate(x, z) && outsideTrack(x, z) > BARRIER_AT - 0.35 && isMainDeck(x, z, 0.7)) found.push({ x, z, tx: (b[0] - a[0]) / long, tz: (b[1] - a[1]) / long, red: k % 2 === 0 });
    a = b; k++;
  }
  return found;
});

/** Stacks of old tyres at the inside of the bends, where the nose of a car should pass. */
export const TYRE_STACKS: readonly Standing[] = BENDS.flatMap(({ turn, from, to }) => [-1, 0, 1].map(k => {
  const p = circuitAt((from + to) / 2 + k * 1.6), [x, z] = beside(p, turn * (p.half + TYRES_AT));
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
    if (inGate(x, z) || outsideTrack(x, z) < CONE_AT - 0.15 || !isMainDeck(x, z, 0.6) || outsideCircuitSolids(x, z) < 0.45 || found.some(([a, b]) => Math.hypot(a - x, b - z) < apart)) return;
    found.push([x, z]);
  };
  for (const { turn, from, to } of BENDS) for (let s = from - 1; s <= to + 1; s += 0.5) put(circuitAt(s), turn, 1.5);
  for (let s = 0; s < CIRCUIT_LENGTH; s += 1) for (const side of [-1, 1]) if (!circuitAt(s).turn || circuitAt(s).corner >= DRIFTED) put(circuitAt(s), side, 4);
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
  // Zones that the tail should fill, along the outside of the bends, and a kerb in red and white at the tyres.
  for (const { turn, from, to } of BENDS) {
    const mid = (from + to) / 2, half = Math.min(7, (to - from) / 2 - 0.5), a = -turn * (CIRCUIT_HALF - 2.4), b = -turn * (CIRCUIT_HALF - 0.4);
    for (const edge of [a, b]) strip(mid - half, mid + half, edge - 0.06, edge + 0.06, "white");
    for (let s = mid - half; s < mid + half - 0.9; s += 1.4) {
      const p = circuitAt(s), q = circuitAt(s + 0.9), wide = 0.16;
      paint.push({ corners: [beside(p, a), beside(circuitAt(s + wide), a), beside(circuitAt(s + 0.9 + wide), b), beside(q, b)], color: "red" });
    }
    for (let i = 0; i < 8; i++) strip(mid - 4 + i, mid - 3 + i, turn * (CIRCUIT_HALF - 0.6), turn * (CIRCUIT_HALF - 0.12), i % 2 ? "white" : "red");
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
  for (const s of [CIRCUIT_START + 6, CIRCUIT_START + 30, CIRCUIT_START + 60, CIRCUIT_FINISH + 24, ...BENDS.map(({ to }) => to + 2.5)]) {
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
