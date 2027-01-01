import { setupsFor, type FrontDriveCar } from "./frontDrive.ts";

/** Proton Satria Neo S2000, the rally car. The rules of the S2000 class give the 2.0 engine without a turbo, about 270 PS
 * below 8,500 rpm, four driven wheels, six gears, the width and 1,200 kg; the wheelbase is Proton's. A driver of 75 kg is
 * added. Torque curve, gear ratios, balance and tracks are estimates. Its rally suspension is stiff on both kinds of tire. */
export const SATRIA: FrontDriveCar<"stock" | "modded"> = {
  engine: {
    torque: [[1000, 110], [2500, 165], [4000, 205], [5500, 236], [7000, 250], [8000, 237], [8400, 212], [8600, 0]],
    ratios: [13.6, 9.7, 7.6, 6.4, 5.6, 5],
    reverse: 14, idle: 1200, redline: 8500, launch: 5200, shiftAt: 8150, kickdown: 0.6, turbo: 0,
    wait: 0.3, gap: 0.06, efficiency: 0.82, topSpeed: 205 / 3.6,
  },
  mass: 1275, drag: 0.5, rear: 0.4,
  setups: setupsFor({ wheelbase: 2.44, frontTrack: 1.51, rearTrack: 1.51, radius: 0.33, cgHeight: 0.5, frontWeight: 0.58 }, 1275, {
    stock: { grip: [1.03, 1.18], locking: 0.3, rollCenter: 0.14, cornering: { arcade: 1.36, sport: 1.22, pro: 1 } },
    modded: { grip: [1.14, 1.38], ease: 0.95, cornering: { arcade: 1.42, sport: 1.29, pro: 1 } },
  }),
};
