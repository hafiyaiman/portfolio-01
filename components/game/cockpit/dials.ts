/** Where a dial begins and ends, and from where on it is red. */
export type Dial = { from: number; to: number; red?: number };
export const DIALS = {
  speed: { from: 0, to: 260 },
  /** As on the real one. `red` comes from the engine. */
  revs: { from: 0, to: 9000 },
  boost: { from: -1, to: 2, red: 1.5 },
} satisfies Record<string, Dial>;

/** From the low end, lower left, clockwise over the top to lower right. */
const SWEEP = 1.5 * Math.PI;
/** How far a needle that points up at rest is turned, in radians. Clockwise is negative. */
export function needleTurn({ from, to }: Dial, value: number) {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from) || 0));
  return SWEEP * (0.5 - share);
}

export const gearName = (gear: number) => gear === -1 ? "R" : gear === 0 ? "N" : String(gear);

/** A real wheel turns 15 times as far as the front wheels. Keys would make that a blur. */
const RATIO = 3;
export const wheelTurn = (steer: number) => steer * RATIO;

export const LAMPS = ["handbrake", "highBeam"] as const;
/** One bit for each lamp that is on. */
export const lampsOf = (car: Record<typeof LAMPS[number], boolean>) => LAMPS.reduce((bits, lamp, i) => car[lamp] ? bits | 1 << i : bits, 0);
