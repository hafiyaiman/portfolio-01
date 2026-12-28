import type { RainStep } from "./weather.ts";

const MINUTE = 60_000, QUARTER = 15 * MINUTE;
/** Millimetres an hour below which nobody notices rain, and from which it cannot look heavier. */
const LEAST = 0.1, HEAVY = 8;
/** Minutes in which about two thirds of the way to a wet and to a dry road pass. */
const WETTING = 5, DRYING = 25;
/** Below this a road counts as dry, or it would never dry. */
const DRY = 0.004;
/** The wetness is worked out anew this often. */
const TICK = 5000;

/** How heavy rain looks, 0 to 1. */
export const rainOf = (mmPerHour: number) => (mmPerHour < LEAST ? 0 : Math.min(1, Math.sqrt(mmPerHour / HEAVY)));

/** Rain and thunder at an instant, both 0 to 1. Each quarter of an hour flows into the next. Outside the steps it is dry. */
export function rainAt(steps: RainStep[], now: number): { rain: number; storm: number } {
  const i = steps.findIndex(({ at }) => at > now);
  if (i < 0 || steps[i].at - now > QUARTER) return { rain: 0, storm: 0 };
  const here = steps[i], share = (now - (here.at - QUARTER / 2)) / QUARTER, near = steps[share < 0 ? i - 1 : i + 1];
  const other = near && Math.abs(near.at - here.at) === QUARTER ? near : here;
  const between = (of: (step: RainStep) => number) => of(here) + (of(other) - of(here)) * Math.abs(share);
  return { rain: between(({ mm }) => rainOf(mm * 4)), storm: between(({ storm }) => (storm ? 1 : 0)) };
}

let last = { steps: null as RainStep[] | null, tick: NaN, wet: 0 };

/** How wet the road is, 0 to 1: worked out from the rain alone, so that everybody who knows the same rain has the same road. */
export function wetnessAt(steps: RainStep[], now: number): number {
  if (!steps.length) return 0;
  const tick = Math.floor(now / TICK);
  if (last.steps === steps && last.tick === tick) return last.wet;
  const until = Math.min(tick * TICK, steps[steps.length - 1].at + 5 * DRYING * MINUTE);
  let wet = 0;
  for (let at = steps[0].at - QUARTER; at < until; at += MINUTE) {
    const { rain } = rainAt(steps, at), target = rain ? Math.min(1, 0.2 + rain) : 0;
    wet += (target - wet) * (1 - Math.exp(-Math.min(MINUTE, until - at) / MINUTE / (target > wet ? WETTING : DRYING)));
  }
  if (wet < DRY) wet = 0;
  last = { steps, tick, wet };
  return wet;
}
