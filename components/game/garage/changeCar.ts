import { closeResult } from "../race/raceControl.ts";
import { useRaceStore, viewOf } from "../race/useRaceStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { closeScreens } from "../ui/menuStore.ts";
import type { CarId } from "./catalog.ts";
import { fitCar } from "./fitCar.ts";

/** From pause: drives on in this car, at the same place, with the same score and in the same room. False in a race, whose result counts for the car it began in. */
export function changeCar(car: CarId): boolean {
  const view = viewOf(useRaceStore.getState()), game = useGameStore.getState();
  if (view === "racing" || view === "waiting") return false;
  closeResult();
  fitCar(car);
  closeScreens();
  game.keepRun();
  game.setPaused(false);
  return true;
}
