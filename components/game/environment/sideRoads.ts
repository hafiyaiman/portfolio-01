// Everything paved beside loop and climb as one surface: the car park of the Papan Suhu, and the small roads round the resort and up to it.
// track.ts reads this file, so it reads nothing from there.
import { outsideYard, yardLevel } from "./hotelDrive.ts";
import { ease, outsideResort, resortLevel } from "./resortRoads.ts";

/** Metres outside the asphalt of all side roads; negative on it, Infinity when far away. */
export const outsideSideRoads = (x: number, z: number) => Math.min(outsideYard(x, z), outsideResort(x, z));

/** Metres from the edge of the car park over which a road gets a height of its own: the lanes of the hill fall away from it at once. */
export const leaving = (x: number) => x < 870 ? 7 : 22;

/** Height of the side roads at a place beside them, where the loop has nothing to say, or NaN far away. */
export function sideLevel(x: number, z: number, yard = outsideYard(x, z), resort = outsideResort(x, z)) {
  if (yard === Infinity) return resortLevel(x, z);
  const flat = yardLevel(x, z);
  // Every road leaves the car park at the height of that.
  if (yard <= 0 || resort === Infinity) return flat;
  const road = flat + (resortLevel(x, z) - flat) * ease(yard / leaving(x));
  return resort <= 0 ? road : (flat * resort ** 3 + road * yard ** 3) / (resort ** 3 + yard ** 3);
}

/** Height of the surface at a place, from what the loop alone would give; `loopAway` is how far its middle is. On the loop's own asphalt nothing changes. */
export function levelSideRoads(x: number, z: number, road: number, loopAway: (x: number, z: number) => number) {
  const yard = outsideYard(x, z), resort = outsideResort(x, z), beside = Math.max(0, Math.min(yard, resort));
  if (beside > 30) return road;
  const share = Math.min(ease((loopAway(x, z) - 6 - beside) / 7), 1 - ease((beside - 18) / 12));
  if (!share) return road;
  const own = sideLevel(x, z, yard, resort);
  return share === 1 || !Number.isFinite(road) ? own : road + (own - road) * share;
}
