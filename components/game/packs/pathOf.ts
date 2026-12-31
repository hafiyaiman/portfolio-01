import { since } from "../multiplayer/serverClock.ts";
import type { Flight } from "./packMessages.ts";
import { PACK } from "./packRules.ts";

/** Metres along the loop, and to the left of the middle of the road. */
export type RoadPlace = { metres: number; across: number };
/** `height` is in metres above the road; ROOF stands for the roof of any car. */
export type PathPlace = RoadPlace & { height: number; /** Share of the jump on the roof. */ jumped: number };

export const ROOF = 1.45;
/** Only both ends of a long way are drawn: this long after the start, this long before the end, and this many metres each. */
const SETS_OFF = 500, ARRIVES = 1000, SEEN = 60;
/** How long the jump on a roof takes. */
export const LEAPS = 300;
/** Until it jumps it stays this far from the middle of a car, which is behind its bumper. */
const CLOSE = 3.2;
/** Where one waits for a paused driver. */
const BESIDE = { back: 1.5, aside: 2.2 };
/** Coming back: metres it runs, and how long it runs and then sits. */
const BACK = { metres: 40, runs: 800, sits: 400 };

const blend = (a: number, b: number, share: number) => a + (b - a) * share;
const clamped = (share: number) => Math.min(1, Math.max(0, share));
/** Fast at first, and slower when it is near. */
const nearing = (share: number) => 1 - (1 - clamped(share)) ** 1.6;
/** Share of the jump, with so many ms left. */
const jump = (left: number) => clamped(1 - left / LEAPS);
/** How far above the straight way the bow of a jump is. */
export const bow = (jumped: number) => 0.7 * Math.sin(Math.PI * jumped);
const onWay = (a: RoadPlace, b: RoadPlace, share: number, jumped = 0): PathPlace => ({ metres: blend(a.metres, b.metres, share), across: blend(a.across, b.across, share), height: jumped && ROOF * jumped + bow(jumped), jumped });

/** The place it runs to: a car, or behind its bumper before the jump. It comes from `way` * -1 and never turns back. */
const heels = (car: RoadPlace, way: number, gap: number, jumped: number): RoadPlace => ({ ...car, metres: car.metres - way * Math.min(CLOSE, Math.abs(gap)) * (1 - jumped) });

/** Where a monkey or a durian is, the same in every game. Null while nobody sees it. */
export function pathOf({ pack, used, lands }: Flight, from: RoadPlace, to: RoadPlace | null, now: number): PathPlace | null {
  const age = since(now, used), whole = pack === "durian" ? PACK.durian : PACK.arrives, begins = clamped(age / SETS_OFF);
  // It found nobody, and runs off to look for a tin elsewhere.
  if (!to) return age < SETS_OFF ? onWay(from, { ...from, metres: from.metres + SEEN }, begins) : null;
  const left = lands === null ? null : since(lands, now), gap = to.metres - from.metres, way = gap < 0 ? -1 : 1;
  const waited = left === null || age + left > whole + 1;
  if (waited && (left === null ? age >= SETS_OFF : left > 0 || age >= SETS_OFF)) {
    const beside = { metres: to.metres - way * BESIDE.back, across: to.across + (to.across > 0 ? -1 : 1) * BESIDE.aside };
    return left === null ? onWay(beside, beside, 0) : onWay(beside, to, clamped(1 - left / ARRIVES), pack === "monyet" ? jump(left) : 0);
  }
  const jumped = pack === "monyet" && left !== null ? jump(left) : 0, goal = pack === "monyet" ? heels(to, way, gap, jumped) : to;
  if (Math.abs(gap) <= 2 * SEEN && left !== null) return onWay(from, goal, nearing(age / whole), jumped);
  const far = way * Math.min(SEEN, Math.abs(gap));
  if (age < SETS_OFF) return onWay(from, { ...from, metres: from.metres + far }, begins);
  if (left === null || left > ARRIVES) return null;
  return onWay({ ...to, metres: to.metres - far }, goal, nearing(1 - left / ARRIVES), jumped);
}

/** The monkey on its way back to who sent it, `age` ms after it got there. `ahead` is the side it comes from: 1 or -1. */
export function backOf(from: RoadPlace, ahead: number, age: number): PathPlace | null {
  if (age < 0 || age >= BACK.runs + BACK.sits) return null;
  const jumped = jump(BACK.runs - age);
  return onWay({ ...from, metres: from.metres + ahead * BACK.metres }, heels(from, -ahead, BACK.metres, jumped), nearing(age / BACK.runs), jumped);
}

/** A durian this far to the side of a car rolls past it. Nearer, it comes no farther than this to the middle of the car. */
const PAST = 1.6, BUMPER = 2.9;
/** After it met or missed the car: how long it is seen, and how fast it goes, along the road and aside. */
const ONWARD = { lasts: 1100, rolls: 30, falls: 9, aside: 3.2, hops: 1.5 };

/** The same place, but in front of the bumper of the car it is about to meet. */
export function atBumper(place: PathPlace, car: RoadPlace, way: number): PathPlace {
  if (Math.abs(place.across - car.across) >= PAST || (car.metres - place.metres) * way >= BUMPER) return place;
  return { ...place, metres: car.metres - way * BUMPER };
}

/** A durian `age` ms after it got to a car, on its side of the road `across`. One that hit bounces off, and one that missed rolls on. */
export function onwardOf(car: RoadPlace, across: number, way: number, hit: boolean, age: number): PathPlace | null {
  if (age < 0 || age >= ONWARD.lasts) return null;
  const seconds = age / 1000;
  if (!hit) return { metres: car.metres + way * ONWARD.rolls * seconds, across, height: 0, jumped: 0 };
  // Two hops, the second one lower.
  const height = seconds < 0.6 ? ONWARD.hops * Math.sin(Math.PI * seconds / 0.6) : 0.35 * ONWARD.hops * Math.sin(Math.PI * clamped((seconds - 0.6) / 0.4));
  return { metres: car.metres - way * (BUMPER + ONWARD.falls * seconds), across: across + (across > 0 ? -1 : 1) * ONWARD.aside * seconds, height, jumped: 0 };
}
