/** The wipers go by themselves, as with a rain sensor. Times are in seconds. */
export type Wipers = {
  /** Since the present stroke began, and how long one takes. */
  time: number; stroke: number;
  /** Until the next one. */
  pause: number;
  /** The stroke before: how long before the present one it began, and how long it took. */
  before: number; beforeStroke: number;
};
/** The glass has not been wiped at all. */
export const LONG_AGO = 1000;
/** Less rain than this needs no wiping. */
const LEAST = 0.02;

export const newWipers = (): Wipers => ({ time: LONG_AGO * 2, stroke: 1.5, pause: 0, before: LONG_AGO * 2, beforeStroke: 1.5 });
const paceIn = (rain: number) => rain < 0.25 ? { stroke: 1.5, pause: 3.5 - 8 * rain } : { stroke: rain < 0.6 ? 1.5 : 1.05, pause: 0 };

/** `rain` is what falls on the glass, 0 to 1. A stroke that has begun is always finished. */
export function stepWipers(wipers: Wipers, rain: number, dt: number) {
  wipers.time += dt;
  if (rain < LEAST || wipers.time < wipers.stroke + wipers.pause) return;
  const fresh = wipers.time >= LONG_AGO * 2;
  Object.assign(wipers, { before: fresh ? LONG_AGO * 2 : wipers.time, beforeStroke: wipers.stroke, time: 0, ...paceIn(rain) });
}

/** How far up the blades are, from 0 where they park to 1. */
export const wiperAt = ({ time, stroke }: Wipers) => time >= stroke ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * time / stroke);

/** How long ago a blade passed a place `way` up its stroke, 0 to 1. The shader in windscreen.ts does the same. */
export function sinceWiped({ time, stroke, before, beforeStroke }: Wipers, way: number) {
  const up = Math.acos(1 - 2 * way) / (2 * Math.PI);
  if (time >= stroke * (1 - up)) return time - stroke * (1 - up);
  return time >= stroke * up ? time - stroke * up : time + before - beforeStroke * (1 - up);
}

/** Which way water goes on the windscreen: 1 down, as at rest, to -1 up, as the air pushes it from about 50 km/h on. */
export const airFlow = (kmh: number) => Math.max(-1, Math.min(1, (50 - Math.abs(kmh)) / 20));
