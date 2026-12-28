/** One flash falls in each of these stretches of time, early enough that the next is never nearer than SPARE. */
const EVERY = 17_000, SPARE = 5400;
const LONGEST = 800, RISE = 0.18;
/** For so long thunder is told as beginning. */
const TOLD = 1500;

/** The same on every device for one stretch, 0 to 1. */
function chance(stretch: number, which: number) {
  let mixed = Math.imul(stretch ^ Math.imul(which, 0x9e3779b1), 0x85ebca6b);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 0xc2b2ae35);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 2 ** 32;
}

const flashOf = (stretch: number) => ({
  from: stretch * EVERY + chance(stretch, 1) * (EVERY - SPARE),
  lasts: 320 + chance(stretch, 2) * (LONGEST - 320),
  strength: 0.5 + 0.5 * chance(stretch, 3),
  azimuth: chance(stretch, 4) * 2 * Math.PI,
  /** Seconds until it is heard. */
  far: 1 + 8 * chance(stretch, 5),
});

/** The lightning at a time of the server's clock, so that friends see the same. `light` is 0 to 1. `still`: the player asked for less motion. */
export function flashAt(now: number, storm: number, still = false): { light: number; azimuth: number } {
  const { from, lasts, strength, azimuth } = flashOf(Math.floor(now / EVERY)), passed = (now - from) / lasts;
  if (still || storm <= 0 || passed <= 0 || passed >= 1) return { light: 0, azimuth };
  return { light: Math.min(1, storm) * strength * (passed < RISE ? passed / RISE : ((1 - passed) / (1 - RISE)) ** 1.6), azimuth };
}

/** The thunder that begins now, `far` seconds after its flash. */
export function thunderAt(now: number): { id: number; at: number; far: number } | null {
  let last: { id: number; at: number; far: number } | null = null;
  const stretch = Math.floor(now / EVERY);
  for (const id of [stretch - 1, stretch]) {
    const { from, far } = flashOf(id), at = from + far * 1000;
    if (at <= now && at > now - TOLD && at > (last?.at ?? 0)) last = { id, at, far };
  }
  return last;
}
