import { useRaceStore } from "../race/useRaceStore.ts";
import { lastBump } from "./bumpControl.ts";
import { openings } from "./packControl.ts";
import type { Senses } from "./packCues.ts";
import { ownPacks } from "./usePackStore.ts";
import { warningOf, type Warning } from "./warning.ts";

/** What the sounds and the controller listen to. */
export function senses(): Senses {
  const { count: bumps, hard } = lastBump();
  return { view: ownPacks(), own: useRaceStore.getState().own, opened: openings.count, bumps, hard };
}

/** What is on its way to this player. */
export function ownWarning(now: number): Warning | null {
  const view = ownPacks(), { own } = useRaceStore.getState();
  return view && own !== null ? warningOf(view, own, now) : null;
}
