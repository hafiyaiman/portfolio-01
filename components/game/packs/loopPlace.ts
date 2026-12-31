import { Vector3 } from "three";
import { routeFrame } from "../environment/route.ts";
import { nearestLoopPoint } from "../environment/track.ts";
import { FINISH_METRES, LOOP_METRES } from "../multiplayer/raceRoutes.ts";
import type { RoadPlace } from "./pathOf.ts";

const round = (metres: number) => ((metres % LOOP_METRES) + LOOP_METRES) % LOOP_METRES;

type Frame = { point: Vector3; tangent: Vector3; right: Vector3 };
/** The road at every whole metre that was asked for. Finding it anew is slow, and what flies over the road asks many times in each frame. */
const frames = new Map<number, Frame>();
function wholeMetre(metre: number): Frame {
  let frame = frames.get(metre);
  // Exactly where the loop begins, the road is still that of the climb, which comes from the side.
  if (!frame) frames.set(metre, (frame = routeFrame(FINISH_METRES + Math.max(0.01, metre))));
  return frame;
}
/** The road so many metres on from where the loop begins. */
export function frameAt(metres: number): Frame {
  const at = round(metres), before = Math.floor(at), a = wholeMetre(before), b = wholeMetre(before + 1), share = at - before;
  const between = (from: Vector3, to: Vector3) => new Vector3().lerpVectors(from, to, share);
  return { point: between(a.point, b.point), tangent: between(a.tangent, b.tangent).normalize(), right: between(a.right, b.right).normalize() };
}

/** Where on the loop something is, in metres from where the loop begins, and the way of the road there. */
export function loopFrame(x: number, z: number) {
  const { distance } = nearestLoopPoint(x, z), { point, tangent, right } = frameAt(distance);
  return { metres: distance, across: (x - point.x) * right.x + (z - point.z) * right.z, tangent, right };
}
export function onLoop(x: number, z: number): RoadPlace {
  const { metres, across } = loopFrame(x, z);
  return { metres, across };
}

/** The point on the road for such a place, and the way the road goes there. */
export function spotOf({ metres, across }: RoadPlace) {
  const { point, tangent, right } = frameAt(metres);
  return { point: point.addScaledVector(right, across), tangent };
}

/** The same place, counted on from `metres` the shorter way round. */
export function bySide(metres: number, place: RoadPlace): RoadPlace {
  return { ...place, metres: metres + round(place.metres - metres + LOOP_METRES / 2) - LOOP_METRES / 2 };
}
