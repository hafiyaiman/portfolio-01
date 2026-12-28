import { CARS } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import { FrontDriveVehicle, setupsFor, type FrontDriveCar } from "../physics/frontDrive.ts";
import { X50 } from "../physics/malaysianCars.ts";
import type { Vehicle } from "../physics/vehicle.ts";

/** A car as everybody drives it in a pack race: its own size and wheels, and the character that all six share.
 * That is the X50 with its springs for Genting. Force, drag and springs go by the weight and the gears by the wheels, so each one pulls and holds alike. */
export function levelledCar(id: CarId): Vehicle {
  const { mass, mountY, ...body } = CARS[id].spec, { engine } = X50, heavy = mass / X50.mass, tall = body.radius / X50.setups.modded.spec.radius;
  const { modded } = setupsFor(body, mass), levelled: FrontDriveCar<"modded"> = {
    mass, drag: X50.drag * heavy,
    engine: { ...engine, torque: engine.torque.map(([rpm, nm]) => [rpm, nm * heavy]), ratios: engine.ratios.map(ratio => ratio * tall), reverse: engine.reverse * tall },
    setups: { modded: { ...modded, spec: { ...modded.spec, mountY } } },
  };
  return new FrontDriveVehicle(levelled, "modded");
}
