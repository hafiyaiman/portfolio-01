import type { StartPoint } from "../environment/route";
import { leaveRace, startRace } from "../race/raceControl.ts";
import { useRaceStore, type RaceScreenView } from "../race/useRaceStore.ts";
import { START_ORDER, useGameStore } from "../stores/useGameStore.ts";

export type PauseButton = "resume" | "join" | "race" | "car" | "restart" | "restart-race" | "recover" | "leave" | "friends" | "settings" | "home" | "hunt-again" | "hunt-leave" | "tandem-again" | "tandem-leave";

/** What can be done from pause. The first one leads. `solo`: the race is driven alone. */
export function pauseButtons({ view, solo, hunted = false, tandem = null }: { view: RaceScreenView | null; solo: boolean; hunted?: boolean; /** Who drives beside the player. */ tandem?: "computer" | "friend" | null }): PauseButton[] {
  if (hunted) return ["resume", "hunt-again", "recover", "hunt-leave", "settings", "home"];
  if (tandem) return tandem === "computer" ? ["resume", "tandem-again", "recover", "tandem-leave", "settings", "home"] : ["resume", "recover", "tandem-leave", "friends", "settings", "home"];
  // A result counts for the car the race began in.
  // In a room a new start would be unfair, and alone there are no friends to look for.
  if (view === "racing" || view === "waiting") return solo ? ["resume", "restart-race", "recover", "leave", "settings"] : ["resume", "recover", "leave", "friends", "settings"];
  return [...(view === "asking" ? ["join" as const] : []), "resume", "car", "race", "restart", "recover", "friends", "settings", "home"];
}

export const turnStart = (start: StartPoint, by: 1 | -1) => START_ORDER[(START_ORDER.indexOf(start) + by + START_ORDER.length) % START_ORDER.length];

/** Begins a new run there and drives on. */
export function restartAt(start: StartPoint) {
  useGameStore.getState().setStartPoint(start);
  useGameStore.getState().reset();
}

/** The same race once more, driven alone. */
export function restartRace() {
  const { race } = useRaceStore.getState();
  if (!race) return;
  leaveRace();
  startRace(race.kind, race.route, race.road);
}
