import type { CarId, SetupId } from "../components/game/garage/catalog.ts";

import { BEZZA_MASS, MOTORCYCLE_MASS, bezza, motorcycle, unitCar } from "../components/game/chase/chaseCars.ts";

function roadCar(middle: number, half: [number, number, number], mass: number, radius: number, cgHeight: number) {
  return { middle, floor: { half }, spec: { mass, radius, cgHeight } };
}

/** Dimensions and stock masses used by the referee and road AI. They match the driving catalog without loading its simulations. */
export const CHASE_FLEET = {
  s15: roadCar(0, [0.78, 0.12, 2.05], 1160, 0.31595, 0.47),
  s70: roadCar(-0.33, [0.84, 0.12, 2.2], 1380, 0.318, 0.54),
  saga: roadCar(-0.36, [0.78, 0.12, 2.08], 1130, 0.292, 0.53),
  x50: roadCar(-0.25, [0.84, 0.14, 2.08], 1445, 0.347, 0.61),
  axia: roadCar(-0.22, [0.74, 0.12, 1.74], 925, 0.292, 0.54),
  myvi: roadCar(-0.24, [0.8, 0.12, 1.86], 1100, 0.292, 0.54),
  civic: roadCar(-0.32, [0.88, 0.12, 2.2], 1455, 0.3275, 0.52),
  satria: roadCar(-0.06, [0.84, 0.12, 1.86], 1275, 0.33, 0.5),
} satisfies Record<CarId, ReturnType<typeof roadCar>>;

// The Silvia carries different equipment in each setup. The other builds keep their catalog mass.
const SILVIA_MASSES = { drift: 1160, stock: 1315, modded: 1210 };
export const carMass = (car: CarId, setup?: SetupId) => car === "s15"
  ? SILVIA_MASSES[setup ?? "drift"] : CHASE_FLEET[car].spec.mass;
export const unitMass = (slot: number) => motorcycle(slot) ? MOTORCYCLE_MASS
  : bezza(slot) ? BEZZA_MASS : carMass(unitCar(slot));
