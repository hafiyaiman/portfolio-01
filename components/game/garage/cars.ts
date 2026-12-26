import { BODY_SCALE, PAINT, WHEEL_SCALE } from "../models/carFit.ts";
import type { CarDetail } from "../models/mergeCar.ts";
import { S15, S15Vehicle } from "../physics/s15Physics.ts";
import { S70_ENGINES, S70Vehicle } from "../physics/s70Physics.ts";
import type { CarSpec, Vehicle } from "../physics/vehicle.ts";
import type { Build, CarId } from "./catalog.ts";

type Size = [x: number, y: number, z: number];
type Engine = { name: string; detail: string; turbo: boolean; redline: number };

/** Everything that differs from car to car. */
export type Car = {
  id: CarId;
  maker: string;
  name: string;
  drive: string;
  engines: Engine[];
  create(engine: number): Vehicle;
  /** Sizes are the same for every engine; the weight is that of the first. */
  spec: CarSpec;
  files: Record<CarDetail, string[]>;
  /** Name of the material that takes the chosen paint. */
  paint: string;
  bodyScale: Size;
  wheelScale: Size;
  /** Middle of the body along its length, from the middle of the mass. */
  middle: number;
  /** Half sizes and heights of the two blocks that hit things: body, then cabin. */
  floor: { half: Size; y: number };
  cabin: { half: Size; y: number; z: number };
  /** Height above the ground and place of the headlight beams. */
  beam: { y: number; z: number };
  /** Whether sliding scores points. */
  drifts: boolean;
  /** Lamps on the dashboard for the driving aids. */
  aids: boolean;
  /** A quiet exhaust and no blow-off valve. */
  quiet: boolean;
};

export const CARS: Record<CarId, Car> = {
  s15: {
    id: "s15", maker: "Nissan", name: "Silvia S15", drive: "Rear-wheel drive",
    engines: [{ name: "2.0 turbo", detail: "SR20DET", turbo: true, redline: 7000 }],
    create: () => new S15Vehicle(),
    spec: S15,
    files: {
      full: ["/models/silvia-s15.glb?v=4", "/models/silvia-customization.glb?v=4"],
      medium: ["/models/silvia-drive-medium.glb?v=2"],
      low: ["/models/silvia-drive-low.glb?v=2"],
    },
    paint: PAINT, bodyScale: BODY_SCALE, wheelScale: WHEEL_SCALE,
    middle: 0,
    floor: { half: [0.78, 0.12, 2.05], y: -0.07 }, cabin: { half: [0.63, 0.2, 1], y: 0.42, z: -0.1 },
    beam: { y: 0.606, z: 2.035 },
    drifts: true, aids: false, quiet: false,
  },
  s70: {
    id: "s70", maker: "Proton", name: "S70 R3", drive: "Front-wheel drive",
    engines: [
      { name: "1.5 turbo", detail: "181 PS / 290 Nm, 7-speed dual clutch", turbo: true, redline: 6000 },
      { name: "1.5 non-turbo", detail: "120 PS / 150 Nm, CVT", turbo: false, redline: 6400 },
    ],
    create: engine => new S70Vehicle(engine),
    spec: S70_ENGINES[0].spec,
    files: { full: ["/models/s70-full.glb?v=2"], medium: ["/models/s70-medium.glb?v=2"], low: ["/models/s70-low.glb?v=2"] },
    paint: "S70 paint", bodyScale: [1, 1, 1], wheelScale: [1, 1, 1],
    middle: -0.33,
    floor: { half: [0.84, 0.12, 2.2], y: -0.12 }, cabin: { half: [0.62, 0.2, 1.05], y: 0.52, z: -0.5 },
    beam: { y: 0.74, z: 1.8 },
    drifts: false, aids: true, quiet: true,
  },
};
export const CAR_IDS = Object.keys(CARS) as CarId[];
export const carOf = (build: Build) => CARS[build.car];
/** Every car with every engine, in the order they are offered. */
export const CAR_CHOICES = CAR_IDS.flatMap(id => CARS[id].engines.map((engine, index) => ({
  car: id, engine: index, name: CARS[id].name, engineName: engine.name, detail: engine.detail,
})));
export const engineOf = (build: Build) => CARS[build.car].engines[build.engine];
