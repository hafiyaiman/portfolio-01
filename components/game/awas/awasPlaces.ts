import { RAIL_OFFSET, ROAD_WIDTH } from "../environment/track.ts";
import { climbSurfaceAt, outsideClimb } from "../environment/climb.ts";
import { routeFrame } from "../environment/route.ts";
import { AWAS_CAMERAS } from "./awasRule.ts";

/** Metres behind the edge of the asphalt: the rail stands at 0.65. */
const BEHIND = RAIL_OFFSET - ROAD_WIDTH / 2 + 0.55;

/** A place behind the rail on the left of a driver who goes `way`, turned towards that driver. */
function beside(distance: number, way: 1 | -1) {
  const { point, right, tangent } = routeFrame(distance), at = (o: number) => ({ x: point.x + right.x * way * o, z: point.z + right.z * way * o });
  let out = ROAD_WIDTH / 2;
  while (out < 20 && outsideClimb(at(out).x, at(out).z) < BEHIND) out += 0.05;
  const { x, z } = at(out), { x: ex, z: ez } = at(out - BEHIND - 0.1);
  return { x, y: climbSurfaceAt(distance, ex, ez), z, turn: Math.atan2(-tangent.x * way, -tangent.z * way) };
}

/** Each camera with its sign, which stands where the straight begins. */
export const awasPlaces = () => AWAS_CAMERAS.map(({ way, from, pole }) => ({ pole: beside(pole, way), sign: beside(from, way) }));
