import { resortFrame, roadLength } from "./resortRoads.ts";

type Point = readonly [x: number, z: number];

/** The surveyed car park footprint, with the north and east corners cut to meet their approaches. */
export const ROOF_OUTLINE: readonly Point[] = [
  [942.4, -1566.22], [915.01, -1565.03], [874.52, -1576.35], [875.206495, -1580.798915],
  [869.01646, -1592.81966], [864.39, -1598.97], [871.54, -1631.72], [867.37, -1643.63],
  [846.53, -1659.11], [857.25, -1675.78], [914.41, -1640.65], [991.82, -1644.82],
  [999.56, -1599.57], [963.83, -1593.61], [967.4, -1566.82], [961.45, -1565.03],
  [956.237755, -1579.916255], [941.510875, -1576.605375],
];

export const ROOF_ENTRANCES = ["roofWest", "roofEast"] as const;
const west = resortFrame("roofWest", roadLength("roofWest"));
const east = resortFrame("roofEast", roadLength("roofEast"));
const span = Math.hypot(east.x - west.x, east.z - west.z);
export const ROOF_FOLDS = [8, 68] as const;
export const alongRoof = (x: number, z: number) => ((x - west.x) * (east.x - west.x) + (z - west.z) * (east.z - west.z)) / span;

/** The east entrance is one level higher than the west entrance. */
export function roofLevel(x: number, z: number) {
  const [from, to] = ROOF_FOLDS;
  return 471.9 + (476.26 - 471.9) * Math.max(0, Math.min(1, (alongRoof(x, z) - from) / (to - from)));
}

/** The car park has split levels: behind the deck lies a strip half a storey higher, and so on every floor below. These ramps lead from the strip of one floor up to the deck of the next, each from its foot in the west to its top in the east, one above the other. The last one comes out onto the roof beside the end of the raised strip, where a photo from September 2023 shows it. */
export const PARKING_RAMP = { foot: 939.5, top: 957.5, z: -1638, half: 3.2 } as const;
/** The opening in the deck above them. */
export const ROOF_OPENING: readonly Point[] = [
  [PARKING_RAMP.foot, PARKING_RAMP.z - PARKING_RAMP.half], [PARKING_RAMP.top, PARKING_RAMP.z - PARKING_RAMP.half],
  [PARKING_RAMP.top, PARKING_RAMP.z + PARKING_RAMP.half], [PARKING_RAMP.foot, PARKING_RAMP.z + PARKING_RAMP.half],
];

function distanceToRing(x: number, z: number, ring: readonly Point[]) {
  let inside = false, distance = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    distance = Math.min(distance, Math.hypot(x - ax - t * dx, z - az - t * dz));
    if ((az > z) !== (bz > z) && x < ax + dx * (z - az) / dz) inside = !inside;
  }
  return inside ? -distance : distance;
}

/** Metres outside the building, whatever the height; negative in it. */
export const outsideBuilding = (x: number, z: number) => x < 840 || x > 1005 || z < -1682 || z > -1540 ? Infinity : distanceToRing(x, z, ROOF_OUTLINE);
export function outsideRoof(x: number, z: number) {
  if (x < 840 || x > 1005 || z < -1682 || z > -1540) return Infinity;
  return Math.max(distanceToRing(x, z, ROOF_OUTLINE), -distanceToRing(x, z, ROOF_OPENING));
}
