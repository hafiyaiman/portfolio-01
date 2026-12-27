import { Vector3 } from "three";
import { billboardHeight, FRAME, pictureWidth, posterHeight, type BillboardPlace, type BillboardPlan } from "./billboards.ts";
import { box, join, tube } from "./cableCarModels.ts";

const STEEL = "#8f9794", PALE = "#b9bfbc", DARK = "#33383a", CONCRETE = "#8d8b84";
/** Metres that the pictures stand in front of the sheets behind them, and the back of those. */
const FACE = 0.02, SHEET = -0.16, BACK = -0.34;
/** Metres from the pictures to the lamps in front of them, and down to them. */
const LAMP = { out: 1.5, down: 0.45 };

/** Where the lamps in front of a billboard hang, to the reader's right. */
export function lampsOf({ width, kind }: BillboardPlan) {
  if (kind === "screen") return [];
  const count = Math.max(2, Math.round(width / 2.7));
  return Array.from({ length: count }, (_, i) => width * ((i + 0.5) / count - 0.5));
}

/** An upright of two flanges and a web. */
const beam = (x: number, z: number, from: number, to: number, size: number) => [
  box(x - size / 2, from, z - size / 2, x + size / 2, to, z - size / 2 + 0.03, STEEL),
  box(x - size / 2, from, z + size / 2 - 0.03, x + size / 2, to, z + size / 2, STEEL),
  box(x - 0.02, from, z - size / 2, x + 0.02, to, z + size / 2, STEEL),
];

/** Everything of a billboard but its pictures and the glass of its lamps. The middle of the lower edge is at 0, the reader stands at +z. */
export function billboardGeometry(plan: BillboardPlan, { feet }: BillboardPlace) {
  const { width, kind = "posts", posters, row } = plan, high = billboardHeight(plan), half = width / 2, across = pictureWidth(plan), one = posterHeight(across), rim = half + FRAME, parts = [];
  // Sheets in steps, as folded steel is, with rails across them.
  const folds = Math.round(width / 0.6);
  for (let i = 0; i < folds; i++) { const x = -half + i * width / folds; parts.push(box(x, 0, i % 2 ? SHEET - 0.05 : SHEET, x + width / folds, high, 0, i % 2 ? STEEL : PALE)); }
  for (const s of [-1, 1]) parts.push(box(s < 0 ? -rim : half, -FRAME, SHEET - 0.06, s < 0 ? -half : rim, high + FRAME, 0.07, DARK));
  for (const y of [-FRAME, high]) parts.push(box(-half, y, SHEET - 0.06, half, y + FRAME, 0.07, DARK));
  for (let i = 1; i < posters.length; i++) {
    const x = i * across + (i - 1) * FRAME - half, y = i * one + (i - 1) * FRAME;
    parts.push(row ? box(x, 0, -0.05, x + FRAME, high, 0.07, DARK) : box(-half, y, -0.05, half, y + FRAME, 0.07, DARK));
  }
  const rails = Math.max(3, Math.round(high / 1.6));
  for (let i = 0; i <= rails; i++) { const y = 0.12 + (high - 0.24) * i / rails; parts.push(box(-half, y - 0.06, BACK, half, y + 0.06, SHEET - 0.05, STEEL)); }

  if (kind === "gantry") {
    // Two legs and a lattice of two beams behind the board.
    const [left, right] = feet, low = -0.05, top = 1.75, z0 = -1.35, z1 = -0.45;
    for (const [x, foot] of [left, right]) {
      parts.push(tube(new Vector3(x, foot - 0.8, (z0 + z1) / 2), new Vector3(x, top + 0.25, (z0 + z1) / 2), 0.27, 0.25, PALE, 14));
      parts.push(box(x - 0.55, foot - 1, (z0 + z1) / 2 - 0.55, x + 0.55, foot + 0.28, (z0 + z1) / 2 + 0.55, CONCRETE));
    }
    for (const z of [z0, z1]) {
      for (const y of [low, top]) parts.push(box(left[0], y - 0.09, z - 0.09, right[0], y + 0.09, z + 0.09, PALE));
      const bays = 9, step = (right[0] - left[0]) / bays;
      for (let i = 0; i < bays; i++) { const x = left[0] + i * step, up = i % 2 === 0; parts.push(tube(new Vector3(x, up ? low : top, z), new Vector3(x + step, up ? top : low, z), 0.05, 0.05, PALE, 6)); }
    }
    for (let i = 0; i <= 9; i++) for (const y of [low, top]) { const x = left[0] + (right[0] - left[0]) * i / 9; parts.push(box(x - 0.05, y - 0.05, z0, x + 0.05, y + 0.05, z1, PALE)); }
    for (const x of [-half * 0.7, 0, half * 0.7]) parts.push(box(x - 0.08, 0, z1, x + 0.08, high * 0.9, BACK, STEEL));
  } else {
    const rows = [...new Set(feet.map(foot => foot[2]))], front = feet.filter(foot => foot[2] === rows[0]), size = kind === "screen" ? 0.5 : 0.3;
    for (const [x, foot, z] of front) {
      if (kind === "screen") parts.push(tube(new Vector3(x, foot - 0.8, z - 0.1), new Vector3(x, high * 0.92, z - 0.1), size / 2, size / 2, PALE, 14));
      else parts.push(...beam(x, z, foot - 0.8, high, size));
      parts.push(box(x - 0.5, foot - 1, z - 0.5, x + 0.5, foot + 0.22, z + 0.5, CONCRETE));
    }
    // Braces from behind hold it against the wind.
    if (rows.length > 1) feet.filter(foot => foot[2] === rows[1]).forEach(([x, foot, z]) => {
      parts.push(...beam(x, z, foot - 0.8, high * 0.35, 0.2), tube(new Vector3(x, high * 0.35, z), new Vector3(x, high * 0.85, rows[0]), 0.07, 0.07, STEEL, 6));
      parts.push(box(x - 0.4, foot - 1, z - 0.4, x + 0.4, foot + 0.22, z + 0.4, CONCRETE));
      for (const y of [high * 0.05, high * 0.35]) parts.push(box(x - 0.05, y - 0.05, z, x + 0.05, y + 0.05, rows[0], STEEL));
    });
    for (let i = 1; i < front.length; i++) {
      const [a, footA, z] = front[i - 1], [b, footB] = front[i], low = Math.max(footA, footB) + 0.5;
      if (low < -1.4) for (const [from, to] of [[a, b], [b, a]]) parts.push(tube(new Vector3(from, low, z), new Vector3(to, -0.25, z), 0.045, 0.045, STEEL, 6));
    }
  }

  // A walkway of bars under the pictures, for whoever changes them, with its rail behind the lamps.
  if (kind !== "screen") {
    const y = -0.42;
    for (let i = 0; i < 6; i++) parts.push(box(-half, y, 0.1 + i * 0.12, half, y + 0.04, 0.16 + i * 0.12, STEEL));
    for (let x = -half + 0.05; x <= half; x += (width - 0.1) / 6) parts.push(box(x - 0.04, y - 0.1, BACK - 0.2, x + 0.04, y, 0.82, DARK));
    for (const x of lampsOf(plan)) {
      parts.push(tube(new Vector3(x, y, 0.75), new Vector3(x, -LAMP.down, LAMP.out), 0.035, 0.035, DARK, 6));
      parts.push(box(x - 0.24, -LAMP.down - 0.05, LAMP.out - 0.14, x + 0.24, -LAMP.down + 0.09, LAMP.out + 0.14, DARK));
    }
  }
  return join(parts);
}

/** The glass of the lamps, which shines up at the pictures. */
export function lampGeometry(plan: BillboardPlan) {
  const lamps = lampsOf(plan);
  return lamps.length ? join(lamps.map(x => box(x - 0.2, -LAMP.down + 0.09, LAMP.out - 0.11, x + 0.2, -LAMP.down + 0.11, LAMP.out + 0.11, "#ffffff"))) : null;
}

/** The middles of the pictures, to the reader's right and up: the first one on top, or on the left. */
export const postersAt = (plan: BillboardPlan) => plan.posters.map((_, i): readonly [x: number, y: number] => {
  const wide = pictureWidth(plan), high = posterHeight(wide);
  return plan.row ? [i * (wide + FRAME) + (wide - plan.width) / 2, high / 2] : [0, (plan.posters.length - 1 - i) * (high + FRAME) + high / 2];
});
export const POSTER_FACE = FACE;
