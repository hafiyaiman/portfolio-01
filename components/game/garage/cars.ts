import { BODY_SCALE, PAINT, WHEEL_SCALE } from "../models/carFit.ts";
import type { CarDetail } from "../models/mergeCar.ts";
import { S15, S15Vehicle } from "../physics/s15Physics.ts";
import { S70_SETUPS, S70Vehicle } from "../physics/s70Physics.ts";
import type { CarSpec, Vehicle } from "../physics/vehicle.ts";
import type { Build, CarId, SetupId } from "./catalog.ts";

type Size = [x: number, y: number, z: number];
type Engine = { name: string; detail: string; redline: number };

/** Everything that differs from car to car. */
export type Car = {
  id: CarId;
  maker: string;
  name: string;
  drive: string;
  engine: Engine;
  /** What the driver can choose between, in the order shown. */
  setups: { id: SetupId; name: string; detail: string }[];
  /** With the setup chosen in this build. */
  create(build: Build): Vehicle;
  /** Its size, which no setup changes. */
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
    engine: { name: "2.0 turbo", detail: "SR20DET", redline: 7000 },
    setups: [
      { id: "stock", name: "Stock", detail: "250 PS, road tires and soft springs. Leans, and slides if you push." },
      { id: "modded", name: "Modded", detail: "Soft tires and stiff springs for fast, tidy corners." },
      { id: "drift", name: "Drift", detail: "Locked rear axle and wide steering, made to slide." },
    ],
    create: ({ setups }) => new S15Vehicle(setups.s15),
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
    engine: { name: "1.5 turbo", detail: "181 PS / 290 Nm, 7-speed dual clutch", redline: 6000 },
    setups: [
      { id: "stock", name: "Stock", detail: "Family car springs and road tires. Runs wide when you hurry." },
      { id: "modded", name: "Modded", detail: "Soft tires, stiff springs and a limited-slip front axle for Genting." },
    ],
    create: ({ setups }) => new S70Vehicle(setups.s70),
    spec: S70_SETUPS.stock.spec,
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
export const setupOf = (build: Build) => CARS[build.car].setups.find(({ id }) => id === build.setups[build.car])!;
