import { SETUPS, type CarId, type SetupId } from "../garage/catalog.ts";
import { CIVIC } from "./civicPhysics.ts";
import { engineTorque, type FrontDriveCar } from "./frontDrive.ts";
import { AXIA, MYVI, SAGA, X50 } from "./malaysianCars.ts";
import { S15_SETUPS, turboEngine, type S15Setup } from "./s15Physics.ts";
import { S70 } from "./s70Physics.ts";

/** A car with one of its setups. The two together have a class. */
export type Ride = { car: CarId; setup: SetupId };
export const RIDES: Ride[] = (Object.keys(SETUPS) as CarId[]).flatMap(car => SETUPS[car].map(setup => ({ car, setup })));
/** Fewest points of each class: in the widest gaps between the rides. */
export const LEAST = { S: 800, A: 710, B: 640, C: 0 };

const FRONT_DRIVEN: Record<Exclude<CarId, "s15">, FrontDriveCar<"stock" | "modded">> = { s70: S70, saga: SAGA, x50: X50, axia: AXIA, myvi: MYVI, civic: CIVIC };
/** Watts in one PS. */
const PS = 735.5;
/** Highest engine speed of the S15 under load, and what its gearbox and axle leave of the power. */
const S15_REVS = 7600, S15_EFFICIENCY = 0.88;

/** Highest power of an engine in watts, from its turning force in Nm at each speed up to `revs`. */
function peak(torque: (rpm: number) => number, revs: number) {
  let most = 0;
  for (let rpm = 1000; rpm <= revs; rpm += 10) most = Math.max(most, torque(rpm) * rpm * Math.PI / 30);
  return most;
}

/** Highest power at the wheels, in PS per tonne with the driver. */
export function powerOf({ car, setup }: Ride) {
  if (car === "s15") {
    const { spec, power } = S15_SETUPS[setup as S15Setup];
    // No time passes, so the turbo stays at full boost.
    return peak(rpm => turboEngine(1, rpm, 1, false, 4, 0).torque, S15_REVS) * power * S15_EFFICIENCY / PS / (spec.mass / 1000);
  }
  const { engine, mass } = FRONT_DRIVEN[car];
  return peak(rpm => engineTorque(engine, rpm), engine.redline) * engine.efficiency / PS / (mass / 1000);
}

/** Mean grip of the front and rear tires, with what Sport adds in a bend. */
export function gripOf({ car, setup }: Ride) {
  if (car === "s15") {
    const { grip: [front, rear], ...rest } = S15_SETUPS[setup as S15Setup];
    return (front + rear) / 2 * ("hold" in rest ? rest.hold.cornering.sport : 1);
  }
  const { grip: [front, rear], cornering } = FRONT_DRIVEN[car].setups[setup as "stock" | "modded"];
  return (front + rear) / 2 * cornering.sport;
}

/** Fitted to the recorded times by `node --experimental-strip-types scripts/class-times.mjs --record`, which prints them.
 *  `scale` is the time in seconds worth 1000 points, chosen so that the best ride has 891. */
export const FIT = { scale: 313.43, base: 6.4626, power: -0.1015, grip: -0.2296 };

/** Seconds for the three stretches together, by the formula. */
export const formulaTime = (ride: Ride, { base, power, grip }: Omit<typeof FIT, "scale"> = FIT) => Math.exp(base + power * Math.log(powerOf(ride)) + grip * Math.log(gripOf(ride)));
export const pointsFor = (seconds: number) => Math.round(1000 * (FIT.scale / seconds) ** 2);
export const formulaPoints = (ride: Ride) => pointsFor(formulaTime(ride));
export const classFor = (points: number) => (Object.keys(LEAST) as (keyof typeof LEAST)[]).find(name => points >= LEAST[name])!;
