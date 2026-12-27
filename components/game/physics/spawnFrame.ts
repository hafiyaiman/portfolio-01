import { drivingFrame, START_POINTS, type StartPoint } from "../environment/route.ts";
import { spotFrame } from "../environment/parkingSpot.ts";
import type { RoutePlace } from "./routeTracker.ts";

/** Where the car appears: at the start of the run, or where it was left. */
export function spawnFrame(start: StartPoint, resumeAt: RoutePlace | null) {
  const { distance, direction, spot } = resumeAt ?? { distance: START_POINTS[start].distance, direction: 1 as const, spot: null };
  const { point, tangent } = spot ? spotFrame(spot) : drivingFrame(distance, direction);
  return { spawn: point, spawnYaw: Math.atan2(tangent.x, tangent.z), distance, direction };
}
