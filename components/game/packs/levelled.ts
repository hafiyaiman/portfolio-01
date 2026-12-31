import { CARS } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import { FrontDriveVehicle, setupsFor, type FrontDriveCar } from "../physics/frontDrive.ts";
import { X50 } from "../physics/malaysianCars.ts";
import type { Vehicle } from "../physics/vehicle.ts";

/** Everybody steers a go-kart, with keys, a stick or a thumb: it turns at once, holds about 40% more in bends and keeps its speed. */
const KART: NonNullable<Parameters<typeof setupsFor>[2]>["modded"] = { turning: [0.2, 0.1], ease: 0, cornering: { arcade: 1.9, sport: 1.9, pro: 1.9 }, rollCenter: 0.45, kart: 12 };

/** A car as everybody drives it in a pack race: its own size and wheels, and the character that all of them share.
 * That is the X50 with its springs for Genting, steered like a go-kart. Force, drag and springs go by the weight and the gears by the wheels, so each one pulls and holds alike. */
export function levelledCar(id: CarId): Vehicle {
  const { mass, mountY, ...body } = CARS[id].spec, { engine } = X50, heavy = mass / X50.mass, tall = body.radius / X50.setups.modded.spec.radius;
  const { modded } = setupsFor(body, mass, { modded: KART }), levelled: FrontDriveCar<"modded"> = {
    mass, drag: X50.drag * heavy,
    engine: { ...engine, torque: engine.torque.map(([rpm, nm]) => [rpm, nm * heavy]), ratios: engine.ratios.map(ratio => ratio * tall), reverse: engine.reverse * tall },
    setups: { modded: { ...modded, spec: { ...modded.spec, mountY } } },
  };
  return new FrontDriveVehicle(levelled, "modded");
}
