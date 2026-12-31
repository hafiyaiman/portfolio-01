import { since } from "../multiplayer/serverClock.ts";
import type { PackView } from "./packMessages.ts";
import { PACK } from "./packRules.ts";

/** So long a pack takes to open and to be gone. */
const OPENS_MS = 300;
/** So long a touch counts that the server has not answered. */
const ANSWER_MS = 1000;

/** How far a pack on the road has opened: 0 is closed, 1 is gone. `opened`: when this player touched it. */
export function boxPhase(taken: PackView["taken"][number] | null, opened: number | null, now: number): number {
  if (taken && since(now, taken.back) >= 0) return 0;
  const touched = opened !== null && since(now, opened) >= 0 && since(now, opened) < (taken ? PACK.boxBack + ANSWER_MS : ANSWER_MS) ? since(now, opened) : null;
  const passed = Math.max(taken ? PACK.boxBack - since(taken.back, now) : -1, touched ?? -1);
  return Math.min(1, Math.max(0, passed / OPENS_MS));
}
