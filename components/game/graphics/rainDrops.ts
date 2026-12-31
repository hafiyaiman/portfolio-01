import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry } from "three";

/** Metres round the camera in which drops fall. One that leaves it comes in again on the other side. */
export const BOX = { x: 30, y: 18, z: 30 };
/** Seconds after which every drop is back where it began. */
export const LOOP = 60;
/** Seconds that a drop smears while the eye sees one picture, and the metres that it looks long at least and at most. */
export const STREAK = { exposure: 0.062, shortest: 0.24, longest: 2.4 };

/** Numbers from 0 to 1 without any order, the same each time. */
function chance(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** `drop` is a place as shares of the box, and a size from 0 to 1. `falls` is how many boxes it falls, and how many the wind
 * takes it along x and z, in one loop. Evenly spread drops stand in rows, and drops of one speed show the same picture again and again. */
export function rainGeometry(count: number) {
  const drop = new Float32Array(count * 4), falls = new Float32Array(count * 3), next = chance(7);
  for (let i = 0; i < count; i++) {
    // Most are fine. Big ones fall at up to 10 m/s, fine ones at 5 to 7.
    const size = next() ** 2.2, speed = 5.4 + 1.2 * next() + 3.2 * size;
    drop.set([next(), next(), next(), size], i * 4);
    falls.set([Math.round(speed * LOOP / BOX.y), 1 + Math.floor(next() * 3), Math.floor(next() * 3)], i * 3);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setAttribute("drop", new InstancedBufferAttribute(drop, 4));
  geometry.setAttribute("falls", new InstancedBufferAttribute(falls, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;
  return geometry;
}
