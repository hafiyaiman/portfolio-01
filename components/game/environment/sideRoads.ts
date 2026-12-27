// Everything paved beside loop and climb as one surface: the ramp to the Papan Suhu with its car park, and the small roads round the resort.
// track.ts reads this file, so it reads nothing from there.
import { driveLevel, outsideDrive, outsideYard, yardLevel } from "./hotelDrive.ts";
import { ease, outsideResort, resortLevel } from "./resortRoads.ts";

/** Metres outside the asphalt of all side roads; negative on it, Infinity when far away. */
export const outsideSideRoads = (x: number, z: number) => Math.min(outsideDrive(x, z), outsideResort(x, z));

/** Height of the side roads at a place beside them, where the loop has nothing to say, or NaN far away. */
export function sideLevel(x: number, z: number, drive = outsideDrive(x, z), resort = outsideResort(x, z)) {
  if (resort === Infinity) return driveLevel(x, z);
  if (drive === Infinity) return resortLevel(x, z);
  const yard = outsideYard(x, z), flat = yardLevel(x, z);
  // The road to First World leaves the car park at the height of that.
  if (drive <= 0) return driveLevel(x, z);
  const road = flat + (resortLevel(x, z) - flat) * ease(yard / 16);
  return resort <= 0 ? road : (driveLevel(x, z) * resort ** 3 + road * drive ** 3) / (resort ** 3 + drive ** 3);
}

/** Height of the surface at a place, from what the loop alone would give; `loopAway` is how far its middle is. On the loop's own asphalt nothing changes. */
export function levelSideRoads(x: number, z: number, road: number, loopAway: (x: number, z: number) => number) {
  const drive = outsideDrive(x, z), resort = outsideResort(x, z), beside = Math.max(0, Math.min(drive, resort));
  if (beside > 30) return road;
  const share = Math.min(ease((loopAway(x, z) - 6 - beside) / 7), 1 - ease((beside - 18) / 12));
  if (!share) return road;
  const own = sideLevel(x, z, drive, resort);
  return share === 1 || !Number.isFinite(road) ? own : road + (own - road) * share;
}
