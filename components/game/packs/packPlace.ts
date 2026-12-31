import { FINISH_METRES, LAP_START, LOOP_METRES, progressNear } from "../multiplayer/raceRoutes.ts";
import { frameAt } from "./loopPlace.ts";

type Point = { x: number; z: number };

/** Metres after the line, and metres to the left of the middle of the road. `distance` from Sempah is known only a few times a second, so it is brought up to date here. Null on the climb. */
export function packPlace(distance: number, { x, z }: Point, farthest: number): { metres: number; across: number } | null {
  if (distance < FINISH_METRES) return null;
  let at = distance, across = 0;
  for (let i = 0; i < 3; i++) {
    const { point, tangent: t, right } = frameAt(at - FINISH_METRES), dx = x - point.x, dz = z - point.z;
    at += (dx * t.x + dz * t.z) / Math.hypot(t.x, t.z);
    // Back over the place where the loop closes.
    if (at < FINISH_METRES) at += LOOP_METRES;
    across = dx * right.x + dz * right.z;
  }
  const progress = progressNear("loop", at, farthest);
  return progress === null ? null : { metres: progress - LAP_START, across };
}
