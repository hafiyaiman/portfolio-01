import { halfAt, resortFrame, roadLength } from "./resortRoads.ts";

type Point = readonly [x: number, z: number];

/** The surveyed car park footprint, with the north and east corners cut to meet their approaches. */
export const ROOF_OUTLINE: readonly Point[] = [
  [942.4, -1566.22], [915.01, -1565.03], [874.52, -1576.35], [875.206495, -1580.798915],
  [869.01646, -1592.81966], [864.39, -1598.97], [871.54, -1631.72], [867.37, -1643.63],
  [846.53, -1659.11], [857.25, -1675.78], [914.41, -1640.65], [991.82, -1644.82],
  [999.56, -1599.57], [963.83, -1593.61], [967.4, -1566.82], [961.45, -1565.03],
  [956.237755, -1579.916255], [941.510875, -1576.605375],
];

export const ROOF_ENTRANCES = ["roofWest", "roofEast", "roofLower"] as const;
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

/** Opening over the last 39 m of the interior ramp, starting where a car needs headroom. */
const rampEnd = roadLength("roofLower");
const rampSides = [-1, 1].map(side => Array.from({ length: 27 }, (_, i): Point => {
  const s = rampEnd - 39 * (1 - i / 26), { x, z, rx, rz } = resortFrame("roofLower", s);
  const offset = side * (halfAt("roofLower", s, side) + 0.45);
  return [x + rx * offset, z + rz * offset];
}));
export const ROOF_OPENING: readonly Point[] = [...rampSides[0], ...rampSides[1].toReversed()];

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

export function outsideRoof(x: number, z: number) {
  if (x < 840 || x > 1005 || z < -1682 || z > -1540) return Infinity;
  return Math.max(distanceToRing(x, z, ROOF_OUTLINE), -distanceToRing(x, z, ROOF_OPENING));
}
