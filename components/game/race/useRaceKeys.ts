import { useEffect } from "react";
import { answersHunt, goAgain, leaveHunt, useHuntStore } from "../hunt/huntControl.ts";
import { acceptFriend, leaveTandem, onward, useTandemStore } from "../tandem/tandemControl.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { answerRace, closeResult, startFitted } from "./raceControl.ts";
import { canTurnOffer, turnOffer, useRaceStore, viewOf } from "./useRaceStore.ts";

export const joinRace = () => answerRace(true);

export function raceAgain() {
  const { race } = useRaceStore.getState();
  if (race) startFitted(race.kind, race.route, race.road, race.cls);
}

/** J says yes to what a race or the end of a hunt asks, N says no, and K turns to another car that may join. True when it was heard. */
export function raceKey(code: string): boolean {
  const hunted = useHuntStore.getState().view;
  const tandem = useTandemStore.getState().view;
  if (useGameStore.getState().paused) return false;
  if (code === "KeyK" && canTurnOffer(useRaceStore.getState())) {
    turnOffer(1);
    return true;
  }
  if (code !== "KeyJ" && code !== "KeyN") return false;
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
