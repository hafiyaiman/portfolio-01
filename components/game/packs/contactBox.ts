export type Box = { x: number; y: number; z: number; /** The way it faces. */ ax: number; az: number; vx: number; vz: number; wide: number; long: number };
export type Flat = { x: number; z: number };
type Shape = { floor: { half: readonly [number, number, number] }; middle: number };

/** Farther apart in height they are on different roads. */
const HIGH = 1.2;
/** The bodies are this much rounder and wider than the blocks that hit walls. */
const ROUND = 0.05;

export function boxOf(at: { x: number; y: number; z: number }, { x, y, z, w }: { x: number; y: number; z: number; w: number }, speed: Flat, { floor: { half }, middle }: Shape): Box {
  const ax = 2 * (x * z + w * y), az = 1 - 2 * (x * x + y * y);
  const flat = Math.hypot(ax, az) || 1;
  return { x: at.x + ax * middle, y: at.y, z: at.z + az * middle, ax: ax / flat, az: az / flat, vx: speed.x, vz: speed.z, wide: half[0] + ROUND, long: half[2] + ROUND };
}

/** How deep two cars are in each other and the shortest way out for the first. */
export function touch(a: Box, b: Box): (Flat & { depth: number }) | null {
  if (Math.abs(a.y - b.y) > HIGH) return null;
  const dx = a.x - b.x, dz = a.z - b.z, along = Math.abs(a.ax * b.ax + a.az * b.az), across = Math.abs(a.ax * b.az - a.az * b.ax);
  let best: (Flat & { depth: number }) | null = null;
  for (const [one, two] of [[a, b], [b, a]]) for (const side of [false, true]) {
    const x = side ? one.az : one.ax, z = side ? -one.ax : one.az, apart = dx * x + dz * z;
    const depth = (side ? one.wide : one.long) + (side ? two.wide * along + two.long * across : two.long * along + two.wide * across) - Math.abs(apart);
    if (depth <= 0) return null;
    if (!best || depth < best.depth - 1e-6) best = apart < 0 ? { x: -x, z: -z, depth } : { x, z, depth };
  }
  return best;
}
