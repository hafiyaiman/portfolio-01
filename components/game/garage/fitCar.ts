import { carPlace } from "../physics/carBody.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import type { CarId } from "./catalog.ts";
import { useGarageStore } from "./useGarageStore.ts";

/** Puts the player in this car as they last built it, standing still where the other one was. */
export function fitCar(car: CarId) {
  const { build, save } = useGarageStore.getState();
  if (build.car === car) return;
  save({ ...build, car });
  useGameStore.getState().rebuildCar(carPlace.read());
}
