import { setupsFor, type FrontDriveCar } from "./frontDrive.ts";

/** Civic Type R (FK8). Size, wheelbase, tracks, tires, power, torque and weight are Honda's published figures, with a
 * driver of 75 kg. The wide tires hold better than those of the other cars. Balance, gear ratios and brakes are estimates tuned to the published times. Tires: 245/30 R20. */
export const CIVIC: FrontDriveCar<"stock" | "modded"> = {
  engine: {
    torque: [[800, 170], [1500, 290], [2500, 400], [4500, 400], [5500, 382], [6500, 346], [6900, 300], [7100, 0]],
    ratios: [14.9, 8.9, 6.1, 4.6, 3.7, 3],
    reverse: 14.5, idle: 850, redline: 7000, launch: 2600, shiftAt: 6500, kickdown: 0.45, turbo: 0.45,
    wait: 0.45, gap: 0.14, efficiency: 0.9, topSpeed: 272 / 3.6,
  },
  mass: 1455, drag: 0.4,
  setups: setupsFor({ wheelbase: 2.699, frontTrack: 1.599, rearTrack: 1.593, radius: 0.3275, cgHeight: 0.52, frontWeight: 0.62 }, 1455, { stock: { grip: [1.04, 1.1] }, modded: { grip: [1.13, 1.32], cornering: { arcade: 1.44, sport: 1.3, pro: 1 } } }),
};
