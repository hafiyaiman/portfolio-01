import type { Ride } from "../garage/carClass.ts";
import type { CarId } from "../garage/catalog.ts";
import { CIVIC } from "./civicPhysics.ts";
import { engineTorque, type FrontDriveCar } from "./frontDrive.ts";
import { AXIA, MYVI, SAGA, X50 } from "./malaysianCars.ts";
import { S15_SETUPS, turboEngine, type S15Setup } from "./s15Physics.ts";
import { S70 } from "./s70Physics.ts";
import { SATRIA } from "./satriaPhysics.ts";

/** All but the S15 share one kind of physics, also the Satria, whose axles divide the whole power between them. */
const SHARED: Record<Exclude<CarId, "s15">, FrontDriveCar<"stock" | "modded">> = { s70: S70, saga: SAGA, x50: X50, axia: AXIA, myvi: MYVI, civic: CIVIC, satria: SATRIA };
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
  const { engine, mass } = SHARED[car];
  return peak(rpm => engineTorque(engine, rpm), engine.redline) * engine.efficiency / PS / (mass / 1000);
}

/** Mean grip of the front and rear tires, with what Sport adds in a bend. */
export function gripOf({ car, setup }: Ride) {
  if (car === "s15") {
    const { grip: [front, rear], ...rest } = S15_SETUPS[setup as S15Setup];
    return (front + rear) / 2 * ("hold" in rest ? rest.hold.cornering.sport : 1);
  }
  const { grip: [front, rear], cornering } = SHARED[car].setups[setup as "stock" | "modded"];
  return (front + rear) / 2 * cornering.sport;
}

/** Fitted to the recorded times by `node --experimental-strip-types scripts/class-times.mjs --record`, which prints them.
 *  `scale` is the time in seconds worth 1000 points, chosen so that the best ride has 891.
 *  Kept when the Satria was added: a new fit would move the points of every car. */
export const FIT = { scale: 313.43, base: 6.4626, power: -0.1015, grip: -0.2296 };

/** Seconds for the three stretches together, by the formula. */
export const formulaTime = (ride: Ride, { base, power, grip }: Omit<typeof FIT, "scale"> = FIT) => Math.exp(base + power * Math.log(powerOf(ride)) + grip * Math.log(gripOf(ride)));
export const pointsFor = (seconds: number) => Math.round(1000 * (FIT.scale / seconds) ** 2);
export const formulaPoints = (ride: Ride) => pointsFor(formulaTime(ride));
