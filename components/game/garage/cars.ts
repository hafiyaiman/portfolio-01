import { BODY_SCALE, PAINT, WHEEL_SCALE } from "../models/carFit.ts";
import type { CarDetail } from "../models/mergeCar.ts";
import { S15, S15Vehicle } from "../physics/s15Physics.ts";
import { FrontDriveVehicle, type FrontDriveCar } from "../physics/frontDrive.ts";
import { AXIA, MYVI, SAGA, X50 } from "../physics/malaysianCars.ts";
import { CIVIC } from "../physics/civicPhysics.ts";
import { S70 } from "../physics/s70Physics.ts";
import { SATRIA } from "../physics/satriaPhysics.ts";
import type { CarSpec, Vehicle } from "../physics/vehicle.ts";
import type { Ride } from "./carClass.ts";
import type { Build, CarId, SetupId } from "./catalog.ts";

type Size = [x: number, y: number, z: number];
type Engine = { name: string; detail: string; redline: number; cylinders: 3 | 4 };

/** Middle of a number plate, from the ground under the middle of the mass, and how far its top leans to the car, in radians. */
export type PlateSpot = { y: number; z: number; lean: number };

/** Everything that differs from car to car. */
export type Car = {
  id: CarId;
  maker: string;
  name: string;
  /** For narrow places. */
  short: string;
  drive: "Front-wheel drive" | "Rear-wheel drive" | "Four-wheel drive";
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
  /** Where the number plates go, one front place for each front bumper. The Civic has them in its model instead. scripts/build-cars.mjs prints the places of the originals. */
  plates?: { width: number; front: PlateSpot[]; rear: PlateSpot };
  /** The place of its roof lights, which only the police livery has. */
  police?: { x: number; y: number; z: number };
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

/** What the cars with driven front wheels share, and the Satria, which drives all four. Their bodies are converted at their real size. */
const frontDriven = (id: Exclude<CarId, "s15">, name: string, version: number, facts: FrontDriveCar<"stock" | "modded">) => ({
  id, name, drive: facts.rear ? "Four-wheel drive" as const : "Front-wheel drive" as const,
  create: ({ setups }: Build) => new FrontDriveVehicle(facts, setups[id]),
  spec: facts.setups.stock.spec,
  files: { full: [`/models/${id}-full.glb?v=${version}`], medium: [`/models/${id}-medium.glb?v=${version}`], low: [`/models/${id}-low.glb?v=${version}`] },
  bodyScale: [1, 1, 1] as Size, wheelScale: [1, 1, 1] as Size,
  drifts: false, aids: true, quiet: true,
});

export const CARS: Record<CarId, Car> = {
  s15: {
    id: "s15", maker: "Nissan", name: "Silvia S15", short: "S15", drive: "Rear-wheel drive",
    engine: { name: "2.0 turbo", detail: "SR20DET", redline: 7000, cylinders: 4 },
    setups: [
      { id: "stock", name: "Stock", detail: "250 PS, road tires and soft springs. Leans, and slides if you push." },
      { id: "modded", name: "Modded", detail: "Soft tires and stiff springs for fast, tidy corners." },
      { id: "drift", name: "Drift", detail: "Locked rear axle and wide steering, made to slide." },
    ],
    create: ({ setups }) => new S15Vehicle(setups.s15),
    spec: S15,
    files: {
      full: ["/models/silvia-s15.glb?v=5", "/models/silvia-customization.glb?v=5"],
      medium: ["/models/silvia-drive-medium.glb?v=3"],
      low: ["/models/silvia-drive-low.glb?v=4"],
    },
    paint: PAINT, bodyScale: BODY_SCALE, wheelScale: WHEEL_SCALE,
    middle: 0,
    floor: { half: [0.78, 0.12, 2.05], y: -0.07 }, cabin: { half: [0.63, 0.2, 1], y: 0.42, z: -0.1 },
    beam: { y: 0.606, z: 2.035 },
    plates: { width: 0.46, front: [{ y: 0.47, z: 2.185, lean: 0.08 }, { y: 0.49, z: 2.245, lean: 0.08 }, { y: 0.47, z: 2.245, lean: 0.08 }, { y: 0.51, z: 2.215, lean: 0.08 }], rear: { y: 0.5, z: -2.258, lean: 0 } },
    drifts: true, aids: false, quiet: false,
  },
  s70: {
    ...frontDriven("s70", "S70 R3", 5, S70), maker: "Proton", short: "S70",
    engine: { name: "1.5 turbo", detail: "181 PS / 290 Nm, 7-speed dual clutch", redline: 6000, cylinders: 4 },
    setups: [
      { id: "stock", name: "Stock", detail: "Family car springs and road tires. Runs wide when you hurry." },
      { id: "modded", name: "Modded", detail: "Soft tires, stiff springs and a limited-slip front axle for Genting." },
    ],
    paint: "S70 paint",
    middle: -0.33,
    floor: { half: [0.84, 0.12, 2.2], y: -0.12 }, cabin: { half: [0.62, 0.2, 1.05], y: 0.52, z: -0.5 },
    beam: { y: 0.74, z: 1.8 },
    plates: { width: 0.52, front: [{ y: 0.456, z: 1.977, lean: 0.033 }], rear: { y: 0.78, z: -2.523, lean: 0.193 } },
  },
  saga: {
    ...frontDriven("saga", "Saga", 3, SAGA), maker: "Proton", short: "Saga",
    engine: { name: "1.3 VVT", detail: "95 PS / 120 Nm, 5-speed manual", redline: 6300, cylinders: 4 },
    setups: [
      { id: "stock", name: "Stock", detail: "Soft springs and road tires. Keep the engine turning on the climb." },
      { id: "modded", name: "Modded", detail: "Soft tires, stiff springs and a limited-slip front axle. Carry your speed." },
    ],
    paint: "Saga paint",
    middle: -0.36,
    floor: { half: [0.78, 0.12, 2.08], y: -0.12 }, cabin: { half: [0.58, 0.2, 1], y: 0.52, z: -0.55 },
    beam: { y: 0.67, z: 1.54 },
    plates: { width: 0.52, front: [{ y: 0.423, z: 1.809, lean: 0.04 }], rear: { y: 0.787, z: -2.345, lean: 0.131 } },
  },
  x50: {
    ...frontDriven("x50", "X50 Flagship", 3, X50), maker: "Proton", short: "X50",
    engine: { name: "1.5 turbo", detail: "177 PS / 255 Nm, 7-speed dual clutch", redline: 6000, cylinders: 3 },
    setups: [
      { id: "stock", name: "Stock", detail: "Tall and comfortable. Quick on the straights, leans in the bends." },
      { id: "modded", name: "Modded", detail: "Soft tires, stiff springs and a limited-slip front axle to hold the height down." },
    ],
    paint: "X50 Flagship paint",
    middle: -0.25,
    floor: { half: [0.84, 0.14, 2.08], y: -0.1 }, cabin: { half: [0.64, 0.24, 1.2], y: 0.58, z: -0.7 },
    beam: { y: 0.84, z: 1.58 },
    plates: { width: 0.514, front: [{ y: 0.535, z: 1.915, lean: 0.015 }], rear: { y: 0.937, z: -2.358, lean: 0.257 } },
  },
  axia: {
    ...frontDriven("axia", "Axia G", 3, AXIA), maker: "Perodua", short: "Axia",
    engine: { name: "1.0 VVT-i", detail: "68 PS / 91 Nm, 4-speed automatic", redline: 6500, cylinders: 3 },
    setups: [
      { id: "stock", name: "Stock", detail: "Light, narrow and slow. The hardest way to the top." },
      { id: "modded", name: "Modded", detail: "Soft tires, stiff springs and a limited-slip front axle. Hardly needs to brake." },
    ],
    paint: "Axia G paint",
    middle: -0.22,
    floor: { half: [0.74, 0.12, 1.74], y: -0.12 }, cabin: { half: [0.56, 0.22, 1.1], y: 0.54, z: -0.65 },
    beam: { y: 0.78, z: 1.3 },
    plates: { width: 0.493, front: [{ y: 0.435, z: 1.626, lean: 0.023 }], rear: { y: 0.44, z: -2.023, lean: 0.177 } },
  },
  myvi: {
    ...frontDriven("myvi", "Myvi", 3, MYVI), maker: "Perodua", short: "Myvi",
    engine: { name: "1.5 VVT-i", detail: "103 PS / 137 Nm, CVT", redline: 6500, cylinders: 4 },
    setups: [
      { id: "stock", name: "Stock", detail: "Easy and light on its feet. Runs wide when you hurry." },
      { id: "modded", name: "Modded", detail: "Soft tires, stiff springs and a limited-slip front axle. The king of the road." },
    ],
    paint: "Myvi paint",
    middle: -0.24,
    floor: { half: [0.8, 0.12, 1.86], y: -0.12 }, cabin: { half: [0.6, 0.22, 1.2], y: 0.54, z: -0.7 },
    beam: { y: 0.72, z: 1.44 },
    plates: { width: 0.495, front: [{ y: 0.426, z: 1.73, lean: 0 }], rear: { y: 0.376, z: -2.106, lean: 0.125 } },
  },
  civic: {
    ...frontDriven("civic", "Civic Type R", 10, CIVIC), maker: "Honda", short: "Civic",
    engine: { name: "2.0 VTEC turbo", detail: "320 PS / 400 Nm, 6-speed manual", redline: 7000, cylinders: 4 },
    setups: [
      { id: "stock", name: "Stock", detail: "Road tires and springs. More power than the front wheels can always use." },
      { id: "modded", name: "Modded", detail: "Soft tires, stiff springs and a limited-slip front axle. The fastest of the front-driven cars." },
    ],
    paint: "Civic paint", police: { x: 0.36, y: 1.5, z: -0.63 },
    middle: -0.32,
    floor: { half: [0.88, 0.12, 2.2], y: -0.12 }, cabin: { half: [0.64, 0.2, 1.1], y: 0.52, z: -0.5 },
    beam: { y: 0.69, z: 1.75 },
  },
  satria: {
    ...frontDriven("satria", "Satria Neo S2000", 2, SATRIA), maker: "Proton", short: "Satria",
    engine: { name: "2.0 rally", detail: "270 PS / 250 Nm, 6-speed sequential, four-wheel drive", redline: 8500, cylinders: 4 },
    setups: [
      { id: "stock", name: "Gravel", detail: "Rally tires with deep blocks. Pulls out of any bend, but moves about on tarmac." },
      { id: "modded", name: "Tarmac", detail: "Soft slicks and stiff springs. All four wheels pull, so go on the power early." },
    ],
    paint: "Satria paint",
    middle: -0.06,
    floor: { half: [0.84, 0.12, 1.86], y: -0.12 }, cabin: { half: [0.6, 0.2, 1.05], y: 0.52, z: -0.45 },
    beam: { y: 0.63, z: 1.55 },
    plates: { width: 0.46, front: [{ y: 0.455, z: 1.872, lean: 0.2 }], rear: { y: 0.765, z: -1.938, lean: 0.06 } },
    quiet: false,
  },
};
export const CAR_IDS = Object.keys(CARS) as CarId[];
export const carOf = (build: Build) => CARS[build.car];
export const setupIn = ({ car, setup }: Ride) => CARS[car].setups.find(({ id }) => id === setup)!;
export const setupOf = ({ car, setups }: Build) => setupIn({ car, setup: setups[car] });
