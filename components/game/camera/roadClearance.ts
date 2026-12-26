import type { Vector3 } from "three";
import { CLIMB_LENGTH, CLIMB_WIDEST, climbFrame } from "../environment/climb.ts";
import { ROUTE_LENGTH } from "../environment/route.ts";
import { fallAt } from "../environment/toll.ts";
import { loopFrames, ROAD_LENGTH, ROAD_SEGMENTS, ROAD_WIDTH } from "../environment/track.ts";

const CLEARANCE = 2.3;
const REACH = 20;
const STEP = 2;

/** Like routeFrame, from the stored frames of the loop: measuring along its curve is slow. */
const frameNear = (d: number) => d < CLIMB_LENGTH ? climbFrame(d) : loopFrames[Math.round((d - CLIMB_LENGTH) / ROAD_LENGTH * ROAD_SEGMENTS)];

/** On a steep descent the road behind the car rises to the camera: lift it clear.
 * `near` is the car's distance along the route, a few metres old at most. */
export function liftOverRoad(camera: Vector3, near: number) {
  // Beside the climb's wall and at its toll cars drive far from the centreline.
  let nearest = near < CLIMB_LENGTH ? CLIMB_WIDEST : ROAD_WIDTH / 2 + 2;
  let road = -Infinity;
  for (let d = Math.max(0, near - REACH); d <= Math.min(ROUTE_LENGTH, near + REACH); d += STEP) {
    const { point, tangent, right } = frameNear(d);
    const x = camera.x - point.x, z = camera.z - point.z, away = Math.hypot(x, z);
    if (away >= nearest) continue;
    nearest = away;
    road = point.y + (x * tangent.x + z * tangent.z) * tangent.y / (tangent.x ** 2 + tangent.z ** 2) - (d < CLIMB_LENGTH ? fallAt(d, x * right.x + z * right.z) : 0);
  }
  const lift = road + CLEARANCE - camera.y;
  // More than 3 m is a road above the car, not the one it drives on.
  if (lift > 0 && lift < 3) camera.y += lift;
  return camera;
}
