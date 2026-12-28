import { create } from "zustand";
import { CAR_IDS } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import type { RaceKind } from "../multiplayer/raceMessages.ts";
import type { RouteId } from "../multiplayer/raceRoutes.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";
import { carPlace } from "../physics/carBody.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { closeScreens, openScreen } from "../ui/menuStore.ts";
import { driveToRace, useStage } from "../ui/stage.ts";
import { startRace } from "./raceControl.ts";
import { canStart, chooseRoute } from "./useRaceStore.ts";

export type RaceChoice = { kind: RaceKind; car: CarId };
/** What the Race screen shows. It is a draft until the race is started. The route is remembered in useRaceStore. */
export const useRaceChoice = create<RaceChoice>(() => ({ kind: "time", car: "s15" }));

/** Only the S15 scores drift points. */
export const shownCar = ({ kind, car }: RaceChoice): CarId => (kind === "drift" ? "s15" : car);

export function turnCar(by: 1 | -1) {
  useRaceChoice.setState(({ car }) => ({ car: CAR_IDS[(CAR_IDS.indexOf(car) + by + CAR_IDS.length) % CAR_IDS.length] }));
}

/** Begins with the player's own car, and with the event of the last race if none is named. */
export function openRace(wanted: { kind?: RaceKind; route?: RouteId } = {}) {
  if (wanted.route) chooseRoute(wanted.route);
  useRaceChoice.setState({ car: useGarageStore.getState().build.car, ...(wanted.kind && { kind: wanted.kind }) });
  openScreen("race");
}

/** Fits the car and starts. When that cannot be, nothing changes. */
export function startChosen(choice: RaceChoice, route: RouteId): "started" | "busy" | "offline" {
  const { status } = useRoomStore.getState(), { build, save } = useGarageStore.getState(), game = useGameStore.getState();
  if (status === "connecting" || status === "reconnecting") return "offline";
  if (!canStart()) return "busy";
  const car = shownCar(choice), onRoad = useStage.getState().stage === "drive", { kind } = choice;
  if (car !== build.car) {
    save({ ...build, car });
    if (onRoad) game.rebuildCar(carPlace.read());
  }
  closeScreens();
  if (!onRoad) {
    driveToRace({ kind, route });
    return "started";
  }
  // The race begins at its own start line, whatever start was chosen before.
  game.keepRun();
  startRace(kind, route);
  game.setPaused(false);
  return "started";
}
