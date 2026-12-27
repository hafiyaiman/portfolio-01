// The small roads round the resort as surfaces: where their asphalt ends, how high it lies, and which parts are tunnels. resortLines.ts holds where they run.
// track.ts reads this file, so it reads nothing from there.
import { CatmullRomCurve3, Vector3 } from "three";
import { RESORT_LINES, RING, type ResortRoad } from "./resortLines.ts";

/** Metres from the middle of a road to its edge, away from junctions. */
export const RESORT_HALF = 4.75;
export type RoadName = ResortRoad | "ring";

/** Heights at even steps along each road, the first and last included: the land's own, smoothed to at most 16%, and level with the other road where two meet. */
const HEIGHTS: Record<ResortRoad, readonly number[]> = {
  park: [
    428.94, 429.08, 429.51, 430.23, 430.95, 431.68, 432.4, 433.12, 433.84, 434.55, 435.25, 435.95, 436.64, 437.32, 438, 438.67, 439.33, 439.99, 440.64, 441.29, 441.94, 442.57, 443.21, 443.83, 444.31, 444.51, 444.39, 444.05,
    443.59, 443.09, 442.62, 442.23, 441.96, 441.8, 441.75, 441.79, 441.88, 441.99, 442.07, 442.1, 442.03, 441.86, 441.58, 441.22, 440.82, 440.42, 440.09, 439.86, 439.74, 439.73, 439.83, 440.01, 440.24, 440.49, 440.72, 440.9,
    440.96, 440.86, 440.56, 440.05, 439.42, 438.79, 438.14, 437.5, 436.86, 436.21, 435.56, 434.91, 434.25, 433.6, 432.95, 432.29, 431.64, 430.99, 430.35, 429.7, 429.06, 428.42, 427.78, 427.14, 426.51, 425.87, 425.26, 424.71,
    424.28, 423.97, 423.74, 423.56, 423.42, 423.29, 423.17, 423.05, 422.93, 422.81, 422.7, 422.62, 422.56, 422.53, 422.51, 422.46, 422.31, 422.01, 421.53, 420.92, 420.29, 419.65, 419, 418.36, 417.7, 417.05, 416.4, 415.74, 415.09,
    414.8, 414.68,
  ],
  link: [
    413.28, 412.92, 411.99, 411.04, 410.1, 409.16, 408.24, 407.32, 406.41, 405.51, 404.61, 403.72, 402.83, 401.96, 401.08, 400.21, 399.35, 398.48, 397.63, 396.77, 395.92, 395.08, 394.23, 393.39, 392.56, 391.72, 390.89, 390.07,
    389.24, 388.42, 387.61, 386.8, 385.99, 385.19, 384.39, 383.6, 382.81, 382.03, 381.25, 380.48, 379.72, 378.96, 378.21, 377.56, 377.22, 377.27, 377.55, 377.82, 377.95, 378.02,
  ],
  sky: [
    396.33, 395.85, 395.39, 394.93, 394.4, 393.83, 393.31, 393.08, 393.25, 393.75, 394.33, 394.92, 395.51, 396.12, 396.73, 397.35, 397.98, 398.62, 399.26, 399.91, 400.56, 401.22, 401.87, 402.52, 403.18, 403.83, 404.47, 405.11,
    405.74, 406.37, 406.99, 407.61, 408.22, 408.82, 409.42, 410.02, 410.62, 411.21, 411.79, 412.38, 412.96, 413.54, 414.12, 414.7, 415.27, 415.84, 416.41, 416.98, 417.54, 418.05, 418.47, 418.79, 419.02, 419.18, 419.28, 419.32,
    419.31, 419.24, 419.13, 418.96, 418.75, 418.47, 418.14, 417.74, 417.29, 416.8, 416.28, 415.74, 415.21, 414.71, 414.24, 413.85, 413.56, 413.41, 413.41, 413.53, 413.71, 413.82,
  ],
  tunnel: [
    474.12, 474.52, 474.93, 475.49, 476.21, 476.92, 477.63, 478.19, 478.36, 478.05, 477.38, 476.65, 475.92, 475.18, 474.44, 473.7, 472.95, 472.2, 471.44, 470.69, 469.94, 469.18, 468.43, 467.68, 466.93, 466.18, 465.43, 464.67,
    463.91, 463.15, 462.38, 461.61, 460.85, 460.08, 459.31, 458.54, 457.77, 457, 456.24, 455.48, 454.72, 453.97, 453.22, 452.47, 451.74, 451, 450.27, 449.55, 448.83, 448.16, 447.6, 447.12, 446.72, 446.37, 446.07, 445.81, 445.56,
    445.33, 445.09, 444.84, 444.58, 444.29, 443.97, 443.61, 443.22, 442.79, 442.32, 441.81, 441.27, 440.7, 440.1, 439.47, 438.82, 438.15, 437.48, 436.79, 436.1, 435.41, 434.73, 434.05, 433.38, 432.71, 432.06, 431.42, 430.79,
    430.16, 429.55, 428.95, 428.35, 427.76, 427.18, 426.6, 426.03, 425.46, 424.9, 424.34, 423.79, 423.24, 422.71, 422.19, 421.68, 421.19, 420.73, 420.29, 419.87, 419.51, 419.23, 419.08, 419.08, 419.21, 419.45, 419.76, 420.11,
    420.49, 420.86, 421.23, 421.58, 421.91, 422.24, 422.54, 422.83, 423.11, 423.35, 423.55, 423.72, 423.86, 423.96, 424.03, 424.08, 424.12, 424.13, 424.09, 423.97, 423.71, 423.27, 422.65, 421.94, 421.22, 420.49, 419.76, 419.03,
    418.29, 417.55, 416.8, 416.05, 415.31, 414.58, 414.37,
  ],
  arcade: [
    445.48, 445.56, 445.54, 445.44, 445.28, 445.08, 444.85, 444.62, 444.4, 444.21, 444.05, 443.96, 443.93, 443.97, 444.09, 444.29, 444.57, 444.94, 445.38, 445.88, 446.44, 447.06, 447.7, 448.36, 449.03, 449.69, 450.36, 451.02,
    451.68, 452.35, 453.01, 453.68, 454.34, 455, 455.65, 456.24, 456.72, 457.06, 457.22, 457.15, 456.81, 456.16, 455.49, 454.81, 454.12, 453.43, 452.73, 452.03, 451.33, 450.62, 449.91, 449.2, 448.49, 447.77, 447.06, 446.34,
    445.62, 444.9, 444.18, 443.49, 443.27,
  ],
};
/** The roundabout lies in one plane that falls a little with the land. */
const ringLevel = (x: number, z: number) => 414 - 0.04 * (x - RING.x) - 0.03 * (z - RING.z);

/** How much wider a road gets on either side where it meets another at a right angle, so that cars can turn in, at its start and at its end. */
const MOUTHS: Record<ResortRoad, readonly [start: number, end: number]> = { park: [0, 2], link: [2, 0], sky: [0, 2], tunnel: [0, 2], arcade: [2, 3] };
const MOUTH_LENGTH = 13, MOUTH_FROM = 2.5;
/** Metres along a road between which it runs under the hotels. */
export const TUNNELS: Partial<Record<RoadName, readonly [from: number, to: number]>> = { tunnel: [300, 627], arcade: [0, 250] };
/** Clear height of the tunnels, and metres from the edge of the asphalt to their walls. */
export const TUNNEL = { clear: 5.2, wall: 0.65 };

export const ROAD_NAMES = Object.keys(RESORT_LINES) as ResortRoad[];
type Road = { length: number; count: number; points: Vector3[]; heights: Float64Array };
const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** Heights at every metre. Between the given ones a line with its corners rounded off. */
function profile(knots: readonly number[], count: number) {
  const at = (i: number) => { const u = Math.min(1, Math.max(0, i / count)) * (knots.length - 1), k = Math.min(knots.length - 2, Math.floor(u)); return knots[k] + (knots[k + 1] - knots[k]) * (u - k); };
  return Float64Array.from({ length: count + 1 }, (_, i) => {
    // Near an end the reach shrinks, so the end itself stays.
    const reach = Math.min(10, i, count - i);
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += at(i + k) * (reach + 1 - Math.abs(k));
    return sum / (reach + 1) ** 2;
  });
}

const ROADS = Object.fromEntries(ROAD_NAMES.map(name => {
  const curve = new CatmullRomCurve3(RESORT_LINES[name].map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal");
  curve.arcLengthDivisions = 2500;
  const length = curve.getLength(), count = Math.round(length);
  return [name, { length, count, points: Array.from({ length: count + 1 }, (_, i) => curve.getPointAt(i / count)), heights: profile(HEIGHTS[name], count) }];
})) as Record<ResortRoad, Road>;

export const roadLength = (name: RoadName) => name === "ring" ? 2 * Math.PI * RING.radius : ROADS[name].length;

/** Half the width at a place along a road. */
export function halfAt(name: RoadName, s: number) {
  if (name === "ring") return RESORT_HALF;
  const [start, end] = MOUTHS[name], left = ROADS[name].length - s;
  // On the other road it narrows again, or it would reach out on the far side of that.
  const wider = (most: number, from: number) => most * (from < MOUTH_FROM ? from / MOUTH_FROM : Math.max(0, 1 - Math.max(0, from - RESORT_HALF) / MOUTH_LENGTH) ** 2);
  return RESORT_HALF + wider(start, s) + wider(end, left);
}

/** Place on the middle of a road, the way it runs and the way to its left, as `right` of the other roads. */
export function resortFrame(name: RoadName, s: number) {
  if (name === "ring") {
    const a = s / RING.radius, x = Math.cos(a), z = Math.sin(a);
    return { x: RING.x + x * RING.radius, z: RING.z + z * RING.radius, tx: -z, tz: x, rx: x, rz: z };
  }
  const { length, count, points } = ROADS[name], at = Math.max(0, Math.min(count, s / length * count)), i = Math.min(count - 1, Math.floor(at)), t = at - i, a = points[i], b = points[i + 1];
  const way = (k: number) => { const p = points[Math.max(0, k - 1)], q = points[Math.min(count, k + 1)]; return [q.x - p.x, q.z - p.z]; };
  const [ax, az] = way(i), [bx, bz] = way(i + 1), dx = ax + (bx - ax) * t, dz = az + (bz - az) * t, long = Math.hypot(dx, dz);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: dx / long, tz: dz / long, rx: dz / long, rz: -dx / long };
}

/** Squares of the map, each with the pieces of every road that can be the nearest somewhere in it. */
const SQUARE = 16, CORNER = SQUARE / Math.SQRT2, FAR = 62;
type Pieces = { name: ResortRoad; from: number[] }[];
const squares = new Map<number, Pieces>();
const all = [...ROAD_NAMES.flatMap(name => ROADS[name].points), new Vector3(RING.x - RING.radius, 0, RING.z), new Vector3(RING.x + RING.radius, 0, RING.z)], xs = all.map(p => p.x), zs = all.map(p => p.z);
const BOX = { x0: Math.min(...xs) - FAR, x1: Math.max(...xs) + FAR, z0: Math.min(...zs) - FAR, z1: Math.max(...zs) + FAR };
function piecesAt(x: number, z: number) {
  const i = Math.floor(x / SQUARE), j = Math.floor(z / SQUARE), key = i * 100003 + j;
  let found = squares.get(key);
  if (!found) {
    const cx = (i + 0.5) * SQUARE, cz = (j + 0.5) * SQUARE;
    found = ROAD_NAMES.flatMap(name => {
      const { points } = ROADS[name], away = points.map(p => Math.hypot(p.x - cx, p.z - cz)), least = Math.min(...away);
      return least > FAR + CORNER ? [] : [{ name, from: away.slice(0, -1).flatMap((d, k) => d <= least + 2 * CORNER + 1.5 ? [k] : []) }];
    });
    squares.set(key, found);
  }
  return found;
}

export type RoadPlace = { name: RoadName; /** Metres along the road. */ s: number; /** Metres to its middle. */ away: number };
/** The nearest place on every road within some 60 m. */
export function resortPlaces(x: number, z: number): RoadPlace[] {
  if (x < BOX.x0 || x > BOX.x1 || z < BOX.z0 || z > BOX.z1) return [];
  const found: RoadPlace[] = piecesAt(x, z).map(({ name, from }) => {
    const { length, count, points } = ROADS[name];
    let best = Infinity, s = 0;
    for (const i of from) {
      const a = points[i], dx = points[i + 1].x - a.x, dz = points[i + 1].z - a.z, px = x - a.x, pz = z - a.z, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz)));
      const away = (px - t * dx) ** 2 + (pz - t * dz) ** 2;
      if (away < best) { best = away; s = (i + t) / count * length; }
    }
    return { name, s, away: Math.sqrt(best) };
  });
  const long = Math.hypot(x - RING.x, z - RING.z);
  if (long < RING.radius + FAR) found.push({ name: "ring", s: (Math.atan2(z - RING.z, x - RING.x) + 2 * Math.PI) % (2 * Math.PI) * RING.radius, away: Math.abs(long - RING.radius) });
  return found;
}

const outsideOf = ({ name, s, away }: RoadPlace) => away - halfAt(name, s);
/** Metres outside the asphalt of one of the roads, or Infinity when far away. */
export function outsideRoad(name: RoadName, x: number, z: number) {
  const place = resortPlaces(x, z).find(p => p.name === name);
  return place ? outsideOf(place) : Infinity;
}
/** Metres outside the asphalt of all of them; negative on it, Infinity when far away. */
export const outsideResort = (x: number, z: number) => resortPlaces(x, z).reduce((best, place) => Math.min(best, outsideOf(place)), Infinity);

const heightOn = ({ name, s }: RoadPlace, x: number, z: number) => {
  if (name === "ring") return ringLevel(x, z);
  const { length, count, heights } = ROADS[name], at = Math.min(count - 1e-9, Math.max(0, s / length * count)), i = Math.floor(at);
  return heights[i] + (heights[i + 1] - heights[i]) * (at - i);
};
/** Height of the roads at a place on or beside them, or NaN far away. Near the middle of a road only its own height counts; between two they blend. */
export function resortLevel(x: number, z: number) {
  let sum = 0, weights = 0;
  for (const place of resortPlaces(x, z)) {
    const weight = 1 / (place.away ** 4 + 1e-3);
    sum += heightOn(place, x, z) * weight; weights += weight;
  }
  return sum / weights;
}

/** Whether metres along a road lie in a tunnel. */
export const inTunnel = (name: RoadName, s: number) => { const part = TUNNELS[name]; return !!part && s >= part[0] && s <= part[1]; };
/** The road of a tunnel at a place between its walls, or null in the open. */
export function tunnelAt(x: number, z: number): RoadPlace | null {
  return resortPlaces(x, z).find(place => inTunnel(place.name, place.s) && outsideOf(place) < TUNNEL.wall) ?? null;
}
/** Eases between 0 and 1, as all blending beside these roads does. */
export const ease = smooth;
