// The line of a tandem run over the roof circuit, from the start boxes to the run-off behind the finish. The only file of the mode that reads the layout.
import { BENDS, CIRCUIT_FINISH, circuitAt, CIRCUIT_LENGTH, CIRCUIT_START, CLIPS, START_BOXES, ZONE_BAND, ZONES } from "../environment/circuitLayout.ts";
import type { Spot } from "../environment/parkingSpot.ts";

/** Counted up when the line, its marks or the recorded drivers change. Two players need the same one, and best scores belong to it. */
export const LAYOUT_VERSION = 1;

/** Metres along the run: 0 is the first bend, the start line lies before it. */
export const START = CIRCUIT_START - CIRCUIT_LENGTH, FINISH = CIRCUIT_FINISH, FROM = START - 24, TO = FINISH + 22;
const STEP = 0.25, COUNT = Math.round((TO - FROM) / STEP) + 1;

export type LinePlace = { s: number; x: number; z: number; /** Direction, as atan2(x, z). */ yaw: number; /** 1 / radius, positive to the left. */ curve: number; /** Half the width of the track. */ half: number };
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

const LINE: readonly LinePlace[] = (() => {
  const straight = (s: number, from: number) => { const p = circuitAt(from), far = s - from; return { ...p, x: p.x + p.tx * far, z: p.z + p.tz * far, turn: 0 }; };
  // The cars start and stop straight on, where the lap has its lane back to the start.
  const raw = Array.from({ length: COUNT }, (_, i) => { const s = FROM + i * STEP; return s < START ? straight(s, START) : s > FINISH ? straight(s, FINISH) : circuitAt(s); });
  const curve = raw.map((p, i) => p.turn ? -p.turn / BENDS.find(b => FROM + i * STEP <= b.to + 0.5)!.radius : 0), wide = 10;
  let yaw = Math.atan2(raw[0].tx, raw[0].tz);
  return raw.map((p, i) => {
    yaw += wrap(Math.atan2(p.tx, p.tz) - yaw);
    let sum = 0, count = 0;
    for (let k = Math.max(0, i - wide); k <= Math.min(COUNT - 1, i + wide); k++) { sum += curve[k]; count++; }
    return { s: FROM + i * STEP, x: p.x, z: p.z, yaw, curve: sum / count, half: p.half };
  });
})();

export function lineAt(s: number): LinePlace {
  const at = clamp((s - FROM) / STEP, 0, COUNT - 1), i = Math.min(COUNT - 2, Math.floor(at)), t = at - i, a = LINE[i], b = LINE[i + 1], mix = (p: number, q: number) => p + (q - p) * t;
  return { s, x: mix(a.x, b.x), z: mix(a.z, b.z), yaw: mix(a.yaw, b.yaw), curve: mix(a.curve, b.curve), half: mix(a.half, b.half) };
}

/** How far along the run a place is, and its metres to the left of the line. With `near`, only that part of the line is searched: legs of the track lie side by side. */
export function placeOn(x: number, z: number, near?: number) {
  const reach = 8, low = near === undefined ? 0 : Math.max(0, Math.floor((clamp(near, FROM, TO) - reach - FROM) / STEP)), high = near === undefined ? COUNT - 1 : Math.min(COUNT - 1, Math.ceil((clamp(near, FROM, TO) + reach - FROM) / STEP));
  let best = low, least = Infinity;
  for (let i = low; i <= high; i++) { const far = (LINE[i].x - x) ** 2 + (LINE[i].z - z) ** 2; if (far < least) { least = far; best = i; } }
  const p = LINE[best], dx = x - p.x, dz = z - p.z, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  return { s: p.s + dx * sin + dz * cos, left: dx * cos - dz * sin, half: p.half };
}

/** The bends with their direction, 1 to the left. */
export const TURNS = BENDS.map(({ from, to, radius, turn }) => ({ from, to, radius, left: -turn }));
/** Which way a car should be sideways, from -1 to 1. It changes over between the bends, from `lead` metres before each one. */
export function sideAt(s: number, lead: number, over: number) {
  let side = 0;
  for (const { from, left } of TURNS) side += (left - side) * smooth((s - from + lead) / over);
  return side * (1 - smooth((s - TURNS[TURNS.length - 1].to) / 8));
}

/** Zones for the tail of the leading car and clips for its nose, by metres to the left of the line. */
export type Mark = { from: number; to: number; low: number; high: number; end: "tail" | "nose" };
export const MARKS: readonly Mark[] = [
  ...ZONES.map(({ from, to, side }): Mark => { const { half } = circuitAt((from + to) / 2), [a, b] = ZONE_BAND.map(inside => -side * (half - inside)); return { from, to, low: Math.min(a, b), high: Math.max(a, b), end: "tail" }; }),
  ...CLIPS.map(({ s, side }): Mark => { const { half } = circuitAt(s), a = -side * (half - 1.6), b = -side * (half + 0.8); return { from: s - 4, to: s + 4, low: Math.min(a, b), high: Math.max(a, b), end: "nose" }; }),
];

export type Role = "lead" | "chase";
export const gridSpot = (role: Role): Spot => { const { x, z, tx, tz } = START_BOXES[role]; return { x, z, yaw: Math.atan2(tx, tz), roof: true }; };
