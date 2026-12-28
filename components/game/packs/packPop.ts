/** Times its own size when near, and at most. */
const NEAR = 1.9, FAR = 3.7;
/** From this far, in metres, it grows with the distance, so that it does not shrink on the screen. */
const HOLDS = 50;

/** How much larger than itself a pack on the road is drawn, seen from so many metres. */
export const popSize = (distance: number) => Math.min(FAR, NEAR * Math.max(1, distance / HOLDS));

/** Metres above its middle place. Those of a row follow each other like a wave. */
export const bob = (seconds: number, box: number) => 0.14 * Math.sin(seconds * 2.6 - box * 0.9);

/** From 0 to 1, a little more on the way: how a pack springs up again. */
export const spring = (share: number) => 1 + 2.7 * (share - 1) ** 3 + 1.7 * (share - 1) ** 2;
