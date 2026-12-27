import { setupsFor, type FrontDriveCar } from "./frontDrive.ts";

// Size, wheelbase, tires, power, torque and weight are the makers' published figures. Weights include a driver of
// 75 kg. Tracks, balance, gear ratios and brakes are estimates.

const kmh = (speed: number) => speed / 3.6;

/** 1.3 with a five-speed manual. Light and simple; it has to be revved. */
export const SAGA: FrontDriveCar<"stock" | "modded"> = {
  engine: {
    torque: [[800, 80], [1500, 98], [2500, 110], [4000, 120], [5000, 119], [5750, 116], [6200, 104], [6400, 0]],
    ratios: [14.6, 8.2, 5.7, 4.3, 3.5],
    reverse: 13.5, idle: 800, redline: 6300, launch: 2600, shiftAt: 5900, kickdown: 0.47, turbo: 0,
    wait: 0.6, gap: 0.22, efficiency: 0.9, topSpeed: kmh(175),
  },
  mass: 1130, drag: 0.4,
  // 185/55 R15.
  setups: setupsFor({ wheelbase: 2.465, frontTrack: 1.42, rearTrack: 1.42, radius: 0.292, cgHeight: 0.53, frontWeight: 0.61 }, 1130, { stock: { grip: [0.97, 1.03] } }),
};

/** 1.5 turbo with a seven-speed dual clutch in a tall body, which leans more than the others. */
export const X50: FrontDriveCar<"stock" | "modded"> = {
  engine: {
    torque: [[800, 140], [1500, 230], [1800, 255], [4000, 255], [5500, 226], [5900, 206], [6100, 0]],
    ratios: [15.9, 10.1, 6.8, 4.9, 3.75, 3, 2.5],
    reverse: 15, idle: 850, redline: 6000, launch: 2300, shiftAt: 5400, kickdown: 0.42, turbo: 0.42,
    wait: 0.5, gap: 0.09, efficiency: 0.88, topSpeed: kmh(205),
  },
  mass: 1445, drag: 0.47,
  // 215/55 R18.
  setups: setupsFor({ wheelbase: 2.6, frontTrack: 1.55, rearTrack: 1.55, radius: 0.347, cgHeight: 0.61, frontWeight: 0.6 }, 1445),
};

/** 1.0 with a four-speed automatic: the lightest and slowest, on narrow tires. */
export const AXIA: FrontDriveCar<"stock" | "modded"> = {
  engine: {
    torque: [[800, 62], [1500, 76], [2500, 84], [3600, 90], [4400, 91], [5200, 87], [6000, 79.6], [6400, 68], [6600, 0]],
    ratios: [13.6, 7.6, 4.95, 3.4],
    reverse: 12.5, idle: 850, redline: 6500, launch: 2900, shiftAt: 6000, kickdown: 0.47, turbo: 0,
    wait: 0.6, gap: 0.16, efficiency: 0.86, topSpeed: kmh(155),
  },
  mass: 925, drag: 0.38,
  // 175/65 R14.
  setups: setupsFor({ wheelbase: 2.455, frontTrack: 1.415, rearTrack: 1.415, radius: 0.292, cgHeight: 0.54, frontWeight: 0.62 }, 925, { stock: { grip: [0.94, 1] } }),
};

/** 1.5 with a CVT. The gearbox has no steps of its own; seven close ones that change without a gap stand for it. */
export const MYVI: FrontDriveCar<"stock" | "modded"> = {
  engine: {
    torque: [[800, 92], [1500, 112], [2500, 125], [4200, 137], [5200, 131], [6000, 120.6], [6400, 106], [6600, 0]],
    ratios: [13.4, 9.6, 7.3, 5.8, 4.7, 3.9, 3.3],
    reverse: 13, idle: 850, redline: 6500, launch: 2800, shiftAt: 5900, kickdown: 0.55, turbo: 0,
    wait: 0.35, gap: 0.03, efficiency: 0.86, topSpeed: kmh(180),
  },
  mass: 1100, drag: 0.4,
  // 185/55 R15.
  setups: setupsFor({ wheelbase: 2.5, frontTrack: 1.51, rearTrack: 1.51, radius: 0.292, cgHeight: 0.54, frontWeight: 0.61 }, 1100, { stock: { grip: [0.98, 1.04] } }),
};
