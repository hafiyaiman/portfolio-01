import { routeFrame } from "../environment/route.ts";
import { nearestLoopPoint } from "../environment/track.ts";
import { FINISH_METRES, LOOP_METRES } from "../multiplayer/raceRoutes.ts";
import type { RoadPlace } from "./pathOf.ts";

const round = (metres: number) => ((metres % LOOP_METRES) + LOOP_METRES) % LOOP_METRES;

/** Where on the loop something is, in metres from where the loop begins, and the way of the road there. */
export function loopFrame(x: number, z: number) {
  const { distance } = nearestLoopPoint(x, z), { point, tangent, right } = routeFrame(FINISH_METRES + distance);
  return { metres: distance, across: (x - point.x) * right.x + (z - point.z) * right.z, tangent, right };
}
export function onLoop(x: number, z: number): RoadPlace {
  const { metres, across } = loopFrame(x, z);
  return { metres, across };
}

/** The point on the road for such a place, and the way the road goes there. */
export function spotOf({ metres, across }: RoadPlace) {
  const { point, tangent, right } = routeFrame(FINISH_METRES + round(metres));
  return { point: point.clone().addScaledVector(right, across), tangent };
}

/** The same place, counted on from `metres` the shorter way round. */
export function bySide(metres: number, place: RoadPlace): RoadPlace {
  return { ...place, metres: metres + round(place.metres - metres + LOOP_METRES / 2) - LOOP_METRES / 2 };
}
