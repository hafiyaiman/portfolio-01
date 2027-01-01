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

/** Earliest planar contact between the start of this step and the boxes' current positions. */
export function sweptContact(a: Box, b: Box, dt: number, padding = 0): Flat | null {
  if (Math.abs(a.y - b.y) > HIGH) return null;
  const vx = a.vx - b.vx, vz = a.vz - b.vz;
  const dx = a.x - b.x - vx * dt, dz = a.z - b.z - vz * dt;
  let enter = 0, exit = dt, normal: Flat | null = null;
  for (const one of [a, b]) for (const side of [false, true]) {
    const x = side ? one.az : one.ax, z = side ? -one.ax : one.az;
    const projection = (box: Box) => Math.abs(x * box.ax + z * box.az) * box.long + Math.abs(x * box.az - z * box.ax) * box.wide;
    const radius = projection(a) + projection(b) + padding;
    const start = dx * x + dz * z, speed = vx * x + vz * z;
    if (Math.abs(speed) < 1e-6) {
      if (Math.abs(start) > radius) return null;
      continue;
    }
    const edgeA = (-radius - start) / speed, edgeB = (radius - start) / speed;
    const first = Math.min(edgeA, edgeB);
    if (first > enter) {
      enter = first;
      const sign = speed > 0 ? -1 : 1;
      normal = { x: x * sign, z: z * sign };
    }
    exit = Math.min(exit, Math.max(edgeA, edgeB));
    if (enter > exit) return null;
  }
  return normal;
}
