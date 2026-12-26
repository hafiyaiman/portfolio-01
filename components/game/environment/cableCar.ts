/** A tower or station: where it stands, the height of its foot, and the height of the ropes there. */
export type CableStop = { x: number; z: number; foot: number; rope: number; station?: true };
export type CableLine = { name: string; stops: readonly CableStop[] };
type Point = { x: number; y: number; z: number };
/** Where a cabin's grip holds the rope, and the way it travels along the ground. */
export type CabinPlace = Point & { dx: number; dz: number };

/** Metres between the rope going up and the rope coming down. */
export const GAUGE = 6;
/** Metres per second, and metres from one cabin to the next. */
export const CABIN_SPEED = 6, CABIN_GAP = 53;
/** Metres from the rope to the bottom of a cabin. */
export const CABIN_REACH = 5.2;

/** Metres that a rope hangs below the straight line between two towers, at the share `t` of a span of `length` metres. */
export const sagAt = (length: number, t: number) => length * length / 3000 * t * (1 - t);

type Span = { from: number; length: number; a: Point[]; b: Point[]; dx: number; dz: number };

/** One line as a closed loop: up along one rope, round the top station, down along the other. */
export function cableLoop({ stops }: CableLine) {
  const directions = stops.slice(1).map((b, i) => { const a = stops[i], length = Math.hypot(b.x - a.x, b.z - a.z); return { length, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length }; });
  // At a bend both ropes share the corner, so that neither has a step.
  const ends = stops.map(({ x, z, rope }, i) => {
    const a = directions[Math.max(0, i - 1)], b = directions[Math.min(directions.length - 1, i)], long = Math.hypot(a.dx + b.dx, a.dz + b.dz);
    const dx = (a.dx + b.dx) / long, dz = (a.dz + b.dz) / long;
    return [1, -1].map(side => ({ x: x + dz * side * GAUGE / 2, y: rope, z: z - dx * side * GAUGE / 2 }));
  });
  let from = 0;
  const spans: Span[] = directions.map((direction, i) => { const span = { ...direction, from, a: ends[i], b: ends[i + 1] }; from += direction.length; return span; });
  const length = from, turn = Math.PI * GAUGE / 2, around = 2 * (length + turn), cabins = Math.floor(around / CABIN_GAP);

  /** Place on a rope, `along` metres from the lower station. Side 0 goes up, on the left; side 1 comes down. */
  function ropeAt(along: number, side: 0 | 1): CabinPlace {
    let i = spans.length - 1;
    while (i > 0 && spans[i].from > along) i--;
    const { from: start, length: long, a, b, dx, dz } = spans[i], t = Math.min(1, Math.max(0, (along - start) / long)), way = side ? -1 : 1;
    return { x: a[side].x + (b[side].x - a[side].x) * t, y: a[side].y + (b[side].y - a[side].y) * t - sagAt(long, t), z: a[side].z + (b[side].z - a[side].z) * t, dx: dx * way, dz: dz * way };
  }

  /** Place of a cabin at a time in seconds. */
  function cabinAt(cabin: number, seconds: number): CabinPlace {
    const at = (((cabin * around / cabins + seconds * CABIN_SPEED) % around) + around) % around;
    if (at < length) return ropeAt(at, 0);
    if (at >= length + turn && at < 2 * length + turn) return ropeAt(2 * length + turn - at, 1);
    // Half a circle round the wheel in a station.
    const top = at < length + turn, { x, z, rope } = stops[top ? stops.length - 1 : 0], { dx, dz } = directions[top ? directions.length - 1 : 0];
    const angle = (top ? at - length : at - 2 * length - turn) / (GAUGE / 2), way = top ? 1 : -1, c = Math.cos(angle) * way, s = Math.sin(angle) * way;
    return { x: x + (dz * c + dx * s) * GAUGE / 2, y: rope, z: z + (-dx * c + dz * s) * GAUGE / 2, dx: dx * c - dz * s, dz: dz * c + dx * s };
  }
  return { spans, length, cabins, ropeAt, cabinAt };
}
