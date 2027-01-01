import { useRoomStore } from "../multiplayer/useRoomStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { closeScreens } from "../ui/menuStore.ts";
import { continueDriving, useStage } from "../ui/stage.ts";
import { answerRace } from "./raceControl.ts";
import { joinRace } from "./useRaceKeys.ts";
import { canTurnOffer, turnOffer, useRaceStore, viewOf } from "./useRaceStore.ts";

/** Joins the race that is asked about, and drives there. The answer goes out first, because the others wait for it. False when it cannot be given. */
export function joinFromMenu(): boolean {
  if (viewOf(useRaceStore.getState()) !== "asking" || useRoomStore.getState().status !== "joined") return false;
  joinRace();
  closeScreens();
  if (useStage.getState().stage === "drive") useGameStore.getState().setPaused(false);
  else continueDriving();
  return true;
}

/** J joins, K turns to another car that may join, and N declines, on every screen. True when it was heard. */
export function answerInMenu(code: string, inField: boolean): boolean {
  if (inField || viewOf(useRaceStore.getState()) !== "asking") return false;
  if (code === "KeyJ") return joinFromMenu();
  if (code === "KeyK" && canTurnOffer(useRaceStore.getState())) {
    turnOffer(1);
    return true;
  }
  if (code !== "KeyN") return false;
  answerRace(false);
  return true;
}
