import { since } from "../multiplayer/serverClock.ts";
import type { Flight, PackView } from "./packMessages.ts";
import { PACK } from "./packRules.ts";

export type Warning = { flight: number; pack: Flight["pack"]; /** Grid place of who sent it. */ by: number; lands: number; /** Share of its time that has passed. After a pause it is less than the whole that is left. */ share: number };

const LASTS: Record<Flight["pack"], number> = { kabus: PACK.arrives, monyet: PACK.arrives, durian: PACK.durian };

/** What is on its way to a driver, from the moment it is used until it lands. Null while it waits for the end of a pause. Of two, the one that lands first. */
export function warningOf(view: Pick<PackView, "flights">, own: number, now: number): Warning | null {
  let next: Warning | null = null, soonest = Infinity;
  for (const { id, pack, by, to, lands } of view.flights) {
    if (to !== own || lands === null) continue;
    const left = since(lands, now);
    if (left <= 0 || left >= soonest) continue;
    soonest = left;
    next = { flight: id, pack, by, lands, share: Math.max(0, 1 - left / LASTS[pack]) };
  }
  return next;
}

/** The same for one warning, and another when it was put off. */
export const warningKey = (warning: Warning | null) => (warning ? `${warning.flight} ${warning.lands}` : "");
