import type { Vector3 } from "three";
import { CLIMB_LENGTH, climbFrame, nearestClimb, outsideClimb, type RoadFrame } from "./climb.ts";
import { nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadFrame, SPAWN_DISTANCE } from "./track.ts";

/** One climb and one lap. */
export const ROUTE_LENGTH = CLIMB_LENGTH + ROAD_LENGTH;

/** Road at a distance from Genting Sempah. Past the first lap it keeps lapping the loop. */
export function routeFrame(distance: number): RoadFrame {
  return distance < CLIMB_LENGTH ? climbFrame(distance) : roadFrame(((distance - CLIMB_LENGTH) / ROAD_LENGTH) % 1);
}

/** Road nearest to a position. Height counts, so a car recovers to the leg it was on. */
export function nearestRoute(position: Vector3): RoadFrame & { distance: number } {
  const climb = nearestClimb(position.x, position.y, position.z), loop = nearestLoopPoint(position.x, position.z);
  const lap = roadFrame(loop.distance / ROAD_LENGTH);
  if (Math.hypot(loop.away, 3 * (position.y - lap.point.y)) <= climb.away) return { ...lap, distance: CLIMB_LENGTH + loop.distance };
  return { ...climbFrame(climb.distance), distance: climb.distance };
}

export type StartPoint = "sempah" | "gohtong" | "resort";
export const START_POINTS: Record<StartPoint, { label: string; distance: number }> = {
  sempah: { label: "Genting Sempah", distance: 60 },
  gohtong: { label: "Gohtong Jaya", distance: 8250 },
  resort: { label: "Resort loop", distance: CLIMB_LENGTH + SPAWN_DISTANCE },
};

export function startFrame(start: StartPoint) {
  const { point, tangent } = routeFrame(START_POINTS[start].distance);
  return { spawn: point, yaw: Math.atan2(tangent.x, tangent.z) };
}

const AREAS: [until: number, name: string][] = [
  [1500, "Genting Sempah"],
  [7300, "Genting Sempah - Genting Highlands Highway"],
  [9100, "Gohtong Jaya"],
  [CLIMB_LENGTH, "Genting Highlands Highway"],
];

/** Name of the area at a distance from Sempah. */
export function areaAt(distance: number) {
  return AREAS.find(([until]) => distance < until)?.[1] ?? "Genting Highlands";
}

/** Whether a position keeps `margin` metres away from the pavement of the climb and the loop. */
export function isBesideRoads(x: number, z: number, margin: number) {
  return outsideClimb(x, z) >= margin && nearestLoopPoint(x, z).away - ROAD_WIDTH / 2 >= margin;
}
