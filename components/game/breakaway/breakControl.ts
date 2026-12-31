import type { BufferGeometry, Material } from "three";
import { create } from "zustand";
import { isBesideRoads, nearestRoute } from "../environment/route.ts";
import { isHunting } from "../hunt/huntControl.ts";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore.ts";
import { showFall } from "../physics/crashJokes.ts";
import { activeRun } from "../race/raceRun.ts";
import { isRacing } from "../race/useRaceStore.ts";
import { inTandem } from "../tandem/tandemControl.ts";
import { Vector3 } from "three";
import type { Point } from "./cut.ts";
import type { Gap } from "./findBreak.ts";

/** A part of the real divider that came off. Its corners count from `at`. */
export type Piece = { geometry: BufferGeometry; material: Material | Material[]; at: Point; size: number };

/** The drawn and the solid divider. StreamedWorld puts its own functions here while it runs. */
export const worldGap = { open: (gap: Gap): Piece[] => { void gap; return []; }, mend: () => {} };

/** `slot` is its place among those that are drawn. */
export type Memorial = Point & { id: number; slot: number; yaw: number; car: string; kmh: number };
/** The newest ones stay until the game is closed. */
export const MOST_MEMORIALS = 5;
export const useMemorials = create<{ all: Memorial[] }>(() => ({ all: [] }));

type Fall = { gap: Gap; pieces: Piece[]; car: string; seconds: number; still: number };
/** The car's way through a divider, until it is back on a road. `count` goes up with each one. */
export const breakaway: { current: Fall | null; count: number } = { current: null, count: 0 };

/** The button comes when the car has lain still for this long, or fallen for this long. */
const STILL_FOR = 1, LONGEST = 8, STILL = 0.8;
/** A car this long after the break, on its wheels on a road, drives on. */
const SURVIVED = 2;
/** From the foot of the divider towards the road, on the strip beside the pavement. */
const BESIDE = 0.42;

/** Only alone and driving freely: nobody may cut a corner in a race, and friends see the same road. */
export const mayBreak = () => !inRoom(useRoomStore.getState().status) && !activeRun.current && !isRacing() && !inTandem() && !isHunting();

export function startBreak(gap: Gap, car: string) {
  breakaway.current = { gap, car, pieces: worldGap.open(gap), seconds: 0, still: 0 };
  breakaway.count++;
}

/** Once per physics step of a fall. `wheels` is how many stand on something. */
export function stepFall(at: Point, speed: number, wheels: number, upright: number, dt: number) {
  const fall = breakaway.current;
  if (!fall) return;
  fall.seconds += dt;
  fall.still = speed < STILL ? fall.still + dt : 0;
  if (fall.seconds > SURVIVED && wheels >= 3 && upright > 0.7 && !isBesideRoads(at.x, at.z, -0.3) && Math.abs(nearestRoute(new Vector3(at.x, at.y, at.z)).point.y - at.y) < 2) return endBreak(false);
  showFall(fall.still > STILL_FOR || fall.seconds > LONGEST);
}

/** The car is on a road again. `remember` puts up a memorial. */
export function endBreak(remember: boolean) {
  const fall = breakaway.current;
  if (!fall) return;
  breakaway.current = null;
  showFall(false);
  worldGap.mend();
  if (remember) useMemorials.setState(({ all }) => ({ all: withMemorial(all, memorialOf(fall.gap, fall.car, breakaway.count)) }));
}

/** It looks at who comes along the road. */
export function memorialOf({ at, out, along, speed }: Gap, car: string, id: number): Omit<Memorial, "slot"> {
  return { id, x: at.x - out.x * BESIDE, y: at.y, z: at.z - out.z * BESIDE, yaw: Math.atan2(-along.x * 0.85 - out.x * 0.53, -along.z * 0.85 - out.z * 0.53), car, kmh: Math.round(speed * 3.6) };
}

/** The newest last. One that would stand in another takes its place. */
export function withMemorial(all: Memorial[], next: Omit<Memorial, "slot">): Memorial[] {
  const stay = all.filter(({ x, y, z }) => Math.hypot(x - next.x, y - next.y, z - next.z) > 1.6).slice(1 - MOST_MEMORIALS);
  let slot = 0;
  while (stay.some(one => one.slot === slot)) slot++;
  return [...stay, { ...next, slot }];
}
