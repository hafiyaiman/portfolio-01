import { carPlace } from "../physics/carBody.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { rideOf, sameRide, type Ride } from "./carClass.ts";
import type { Build } from "./catalog.ts";
import { ownBuild, useGarageStore, type Loan } from "./useGarageStore.ts";

/** Another car or setup is another body on the road, standing still where the first one was. */
function put(build: Build, loan: Loan | null) {
  const before = rideOf(useGarageStore.getState().build);
  useGarageStore.setState({ build, loan });
  if (sameRide(rideOf(build), before)) return false;
  useGameStore.getState().rebuildCar(carPlace.read());
  return true;
}

/** For a race that has not begun. The own car stays the one that is stored, so a reload, a closed tab or a full storage cannot lose it. */
export function lendRide(ride: Ride) {
  const { build, loan } = useGarageStore.getState(), own = ownBuild(build, loan);
  if (sameRide(rideOf(own), ride)) return put(own, null);
  return put({ ...own, car: ride.car, setups: { ...own.setups, [ride.car]: ride.setup } }, { ride, car: own.car, setup: own.setups[ride.car] });
}

/** Nothing is written: the storage has the own car already, or one that another tab has chosen since. Says whether the player drives another car now. */
export function giveBack() {
  const { build, loan } = useGarageStore.getState();
  return loan !== null && put(ownBuild(build, loan), null);
}

/** For a workshop that stays open meanwhile: car and setups of its draft become the own ones again, so that saving does not keep the lent car. The rest stays as chosen. */
export const followGivenBack = (change: (update: (draft: Build) => Build) => void) => useGarageStore.subscribe(({ build: { car, setups }, loan }, was) => {
  if (was.loan && !loan && setups !== was.build.setups) change(draft => ({ ...draft, car, setups }));
});

/** The race has begun in it, so it is the player's car from now on. */
export function keepLent() {
  const { build, loan, save } = useGarageStore.getState();
  if (!loan) return;
  useGarageStore.setState({ loan: null });
  save(build);
}
