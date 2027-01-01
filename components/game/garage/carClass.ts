// The room server bundles this file, so it imports no physics and no Three.js.
import { isCar, SETUPS, type Build, type CarId, type SetupId, type Setups } from "./catalog.ts";

/** A car with one of its setups. The two together have a class. */
export type Ride = { car: CarId; setup: SetupId };
export const CLASSES = ["S", "A", "B", "C"] as const;
export type CarClass = (typeof CLASSES)[number];
/** Plain numbers from the formula in physics/carPoints.ts. The test names the right one when a car changes. */
export const POINTS: { [car in CarId]: Record<Setups[car], number> } = {
  s15: { drift: 725, stock: 732, modded: 891 },
  s70: { modded: 759, stock: 685 },
  saga: { modded: 696, stock: 621 },
  x50: { modded: 748, stock: 675 },
  axia: { modded: 671, stock: 591 },
  myvi: { modded: 705, stock: 632 },
  civic: { modded: 867, stock: 779 },
  satria: { modded: 852, stock: 782 },
};
/** Fewest points of each class: in the widest gaps between the rides. */
export const LEAST: Record<CarClass, number> = { S: 800, A: 710, B: 640, C: 0 };
export const RIDES: readonly Ride[] = (Object.keys(SETUPS) as CarId[]).flatMap(car => SETUPS[car].map(setup => ({ car, setup })));

export const classFor = (points: number) => CLASSES.find(cls => points >= LEAST[cls])!;
export const pointsOf = ({ car, setup }: Ride) => (POINTS[car] as Record<SetupId, number>)[setup];
export const classOf = (ride: Ride) => classFor(pointsOf(ride));
export const isClass = (value: unknown): value is CarClass => CLASSES.includes(value as CarClass);
export const readRide = (car: unknown, setup: unknown): Ride | null =>
  isCar(car) && (SETUPS[car] as unknown[]).includes(setup) ? { car, setup: setup as SetupId } : null;
/** The rides of a class, or all of them without one. */
export const ridesIn = (cls: CarClass | null) => RIDES.filter(ride => !cls || classOf(ride) === cls);
/** The ride itself where it fits the class, else the same car set up otherwise, else the first that fits. */
export function nearestRide(ride: Ride, cls: CarClass | null) {
  if (!cls || classOf(ride) === cls) return ride;
  const fitting = ridesIn(cls);
  return fitting.find(({ car }) => car === ride.car) ?? fitting[0];
}
export const rideOf = ({ car, setups }: Build): Ride => ({ car, setup: setups[car] });
export const sameRide = (a: Ride, b: Ride) => a.car === b.car && a.setup === b.setup;
export const rideText = (ride: Ride) => `${classOf(ride)} ${pointsOf(ride)}`;
