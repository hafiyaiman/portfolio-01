import { useEffect } from "react";
import { carOf } from "../garage/cars.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { answersHunt, goAgain, leaveHunt, useHuntStore } from "../hunt/huntControl.ts";
import { acceptFriend, leaveTandem, onward, useTandemStore } from "../tandem/tandemControl.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { answerRace, closeResult, startRace, switchToS15 } from "./raceControl.ts";
import { useRaceStore, viewOf } from "./useRaceStore.ts";

/** This car would earn nothing in the race on the screen. */
export const needsS15 = () => useRaceStore.getState().race?.kind === "drift" && !carOf(useGarageStore.getState().build).drifts;

export const joinRace = () => answerRace(true, needsS15());

export function raceAgain() {
  const { race } = useRaceStore.getState();
  if (!race || startRace(race.kind, race.route, race.road) !== "needs-s15") return;
  switchToS15();
  startRace(race.kind, race.route, race.road);
}

/** J says yes to what a race or the end of a hunt asks, N says no. True when it was heard. */
export function raceKey(code: string): boolean {
  const hunted = useHuntStore.getState().view;
  const tandem = useTandemStore.getState().view;
  if ((code !== "KeyJ" && code !== "KeyN") || useGameStore.getState().paused) return false;
  const view = viewOf(useRaceStore.getState()), yes = code === "KeyJ";
  if (hunted === "caught" || hunted === "escaped") {
    if (answersHunt()) (yes ? goAgain : leaveHunt)();
  }
  else if (tandem === "result") (yes ? onward : () => leaveTandem())();
  else if (tandem === "invited") (yes ? acceptFriend : () => leaveTandem())();
  else if (tandem === "asking" && !yes) leaveTandem();
  else if (view === "asking") (yes ? joinRace : () => answerRace(false))();
  else if (view === "result") (yes ? raceAgain : closeResult)();
  else return false;
  return true;
}

export function onRaceKey(event: KeyboardEvent) {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement | null)?.tagName ?? "")) return;
  if (raceKey(event.code)) event.preventDefault();
}

export function useRaceKeys() {
  useEffect(() => {
    window.addEventListener("keydown", onRaceKey);
    return () => window.removeEventListener("keydown", onRaceKey);
  }, []);
}
