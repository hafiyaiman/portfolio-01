import { closeResult } from "../race/raceControl.ts";
import { rideFixed, useRaceStore } from "../race/useRaceStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { closeScreens } from "../ui/menuStore.ts";
import { rideOf, sameRide } from "./carClass.ts";
import type { Build, CarId } from "./catalog.ts";
import { fitCar } from "./fitCar.ts";
import { useGarageStore } from "./useGarageStore.ts";

/** From pause: drives on in this car, at the same place, with the same score and in the same room. False in a race, whose result counts for the car it began in. */
export function changeCar(car: CarId): boolean {
  const game = useGameStore.getState();
  if (rideFixed(useRaceStore.getState())) return false;
  closeResult();
  fitCar(car);
  closeScreens();
  game.keepRun();
  game.setPaused(false);
  return true;
}

export const FIXED = "Your car is fixed until this race is over.";
/** From the workshop and from Home. In a race only what does not change how it drives is saved. False: nothing was. */
export function saveBuild(build: Build): boolean {
  const garage = useGarageStore.getState();
  if (rideFixed(useRaceStore.getState()) && !sameRide(rideOf(build), rideOf(garage.build))) return false;
  garage.save(build);
  return true;
}
