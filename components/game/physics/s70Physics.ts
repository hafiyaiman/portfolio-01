import { setupsFor, type Engine, type FrontDriveCar } from "./frontDrive.ts";

const ENGINE: Engine = {
  torque: [[800, 150], [1500, 235], [2000, 290], [3500, 290], [4500, 266], [5500, 231], [5900, 208], [6100, 0]],
  // Seven speeds, two wet clutches.
  ratios: [14.6, 9.3, 6.2, 4.5, 3.45, 2.75, 2.3],
  reverse: 14, idle: 850, redline: 6000, launch: 2300, shiftAt: 5300, kickdown: 0.42, turbo: 0.42,
  wait: 0.5, gap: 0.09, efficiency: 0.88, topSpeed: 210 / 3.6,
};

const MASS = 1380;
// Size, wheelbase, tracks, tires, power and torque are Proton's published figures. Weights include a driver of
// 75 kg. Balance, inertia, gear ratios and brakes are estimates tuned to the published times. Tires: 205/50 R17.
const SETUPS = setupsFor({ wheelbase: 2.627, frontTrack: 1.552, rearTrack: 1.556, radius: 0.318, cgHeight: 0.54, frontWeight: 0.61 }, MASS);
export const S70: FrontDriveCar<keyof typeof SETUPS> = { engine: ENGINE, mass: MASS, drag: 0.4, setups: SETUPS };
