import { ROAD_LENGTH, roadFrame } from "../environment/track.ts";

/** Metres between two places of the table, and how far ahead a driver looks. From the highest speed it takes about that much to brake for the tightest bend. */
const STEP = 10, AHEAD = 300, FASTEST = 60;
/** Pull in m/s2 of a bend taken with care, and of the braking before it. A levelled car holds twice as much, so Turbo leaves room even on spilled tea. */
const HOLD = 9, BRAKE = 6;

let table: number[] | null = null;
/** The square of the safe speed at every place of the table. */
function makeTable() {
  const count = Math.round(ROAD_LENGTH / STEP), headings = Array.from({ length: count }, (_, i) => roadFrame(i / count).tangent);
  const bends = headings.map((a, i) => {
    const b = headings[(i + 1) % count], turned = Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z));
    return HOLD * STEP / Math.max(turned, 1e-3);
  });
  return bends.map((_, i) => Math.min(FASTEST ** 2, ...Array.from({ length: AHEAD / STEP + 1 }, (_, ahead) => bends[(i + ahead) % count] + 2 * BRAKE * ahead * STEP)));
}

/** The speed in m/s at a place of the loop from which a good driver can still brake for every bend ahead, on a road with this share of its dry grip. */
export function safeSpeed(loopMetres: number, grip = 1): number {
  table ??= makeTable();
  const at = ((loopMetres / ROAD_LENGTH % 1) + 1) % 1 * table.length, i = Math.floor(at), part = at - i, count = table.length;
  return Math.sqrt(grip * (table[i % count] * (1 - part) + table[(i + 1) % count] * part));
}
