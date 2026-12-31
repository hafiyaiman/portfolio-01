import { create } from "zustand";
import { CAR_IDS } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import { fitCar } from "../garage/fitCar.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { isScoredKind, type RaceKind, type Road, type ScoredKind } from "../multiplayer/raceMessages.ts";
import { isRoute, type RaceRouteId } from "../multiplayer/raceRoutes.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { closeScreens, openScreen } from "../ui/menuStore.ts";
import { driveToRace, useStage } from "../ui/stage.ts";
import { roadNow } from "../weather/useWeatherStore.ts";
import { startRace } from "./raceControl.ts";
import { canStart, chooseRoute } from "./useRaceStore.ts";

export type RaceChoice = { kind: RaceKind; car: CarId; road: Road };
/** What the Race screen shows. It is a draft until the race is started. The route is remembered in useRaceStore. */
export const useRaceChoice = create<RaceChoice>(() => ({ kind: "time", car: "s15", road: "dry" }));

/** The Race screen and the leaderboard share the choice, and have no pack race. */
export const listedKind = (kind: RaceKind): ScoredKind => (isScoredKind(kind) ? kind : "time");

/** Only the S15 scores drift points. */
export const shownCar = ({ kind, car }: Pick<RaceChoice, "kind" | "car">): CarId => (kind === "drift" ? "s15" : car);

export function turnCar(by: 1 | -1) {
  useRaceChoice.setState(({ car }) => ({ car: CAR_IDS[(CAR_IDS.indexOf(car) + by + CAR_IDS.length) % CAR_IDS.length] }));
}

/** Kelam Kabut has its own screen in Fun Play, which opens only when it is named. Begins with the player's own car, the event of the last race and the road as it is now, where none is named. */
export function openRace(wanted: { kind?: RaceKind; route?: RaceRouteId; road?: Road } = {}) {
  const kind = wanted.kind ?? listedKind(useRaceChoice.getState().kind);
  if (isRoute(wanted.route)) chooseRoute(wanted.route);
  useRaceChoice.setState({ car: useGarageStore.getState().build.car, road: wanted.road ?? roadNow(), kind });
  openScreen(kind === "pack" ? "pack" : "race");
}

/** Fits the car and starts. When that cannot be, nothing changes. */
export function startChosen(choice: RaceChoice, chosen: RaceRouteId): "started" | "busy" | "offline" {
  const { status } = useRoomStore.getState(), { build, save } = useGarageStore.getState(), game = useGameStore.getState();
  if (status === "connecting" || status === "reconnecting") return "offline";
  if (!canStart()) return "busy";
  const car = shownCar(choice), onRoad = useStage.getState().stage === "drive", { kind, road } = choice;
  const route = kind === "pack" ? "loop" : chosen;
  if (onRoad) fitCar(car);
  else if (car !== build.car) save({ ...build, car });
  closeScreens();
  if (!onRoad) {
    driveToRace({ kind, route, road });
    return "started";
  }
  // The race begins at its own start line, whatever start was chosen before.
  game.keepRun();
  startRace(kind, route, road);
  game.setPaused(false);
  return "started";
}
