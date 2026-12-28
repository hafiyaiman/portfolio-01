import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry } from "three";

/** Metres round the camera in which drops fall. One that leaves it comes in again on the other side. */
export const BOX = { x: 30, y: 18, z: 30 };
// Seconds that a drop smears while the eye sees one picture.
const EXPOSURE = 0.045, SHORTEST = 0.25, LONGEST = 2.5;

/** Metres that a drop looks long, falling and passed at these speeds in m/s. */
export const streak = (fall: number, speed: number) => Math.min(LONGEST, Math.max(SHORTEST, Math.hypot(fall, speed) * EXPOSURE));

/** Drops as shares of the box, with a number of their own for how they differ. */
export function rainGeometry(count: number) {
  const drop = new Float32Array(count * 4);
  // Steps of the plastic number fill the box evenly from the first drop on, without a pattern that shows.
  for (let i = 0; i < count; i++) for (let axis = 0; axis < 4; axis++) drop[i * 4 + axis] = (0.5 + (i + 1) * [0.8566748838545029, 0.733891856627126, 0.6287067210378087, 0.5385972572236101][axis]) % 1;
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute("drop", new InstancedBufferAttribute(drop, 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;
  return geometry;
}
