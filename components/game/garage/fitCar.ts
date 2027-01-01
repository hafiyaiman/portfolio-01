import { carPlace } from "../physics/carBody.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import type { Ride } from "./carClass.ts";
import type { CarId } from "./catalog.ts";
import { useGarageStore } from "./useGarageStore.ts";

/** Puts the player in this car with this setup, standing still where the other one was. Says whether anything changed. */
export function fitRide({ car, setup }: Ride) {
  const { build, save } = useGarageStore.getState();
  if (build.car === car && build.setups[car] === setup) return false;
  save({ ...build, car, setups: { ...build.setups, [car]: setup } });
  useGameStore.getState().rebuildCar(carPlace.read());
  return true;
}

/** Puts the player in this car as they last built it. */
export function fitCar(car: CarId) {
  fitRide({ car, setup: useGarageStore.getState().build.setups[car] });
}
