import { Vector3 } from "three";
import { CLIMB_LENGTH, climbFrame, climbSurfaceAt, nearestClimb, outsideClimb, type RoadFrame } from "./climb.ts";
import { DRIVE_FROM } from "./hotelDrive.ts";
import { drivingOffset, hasWall, lowerWallAt, medianAt } from "./toll.ts";
import { loopClearance, nearestLoopPoint, ROAD_LENGTH, ROAD_WIDTH, roadFrame, SPAWN_DISTANCE } from "./track.ts";

const UP = new Vector3(0, 1, 0);

/** One climb and one lap. */
export const ROUTE_LENGTH = CLIMB_LENGTH + ROAD_LENGTH;

/** Road at a distance from Genting Sempah. Past the first lap it keeps lapping the loop. */
export function routeFrame(distance: number): RoadFrame {
  return distance < CLIMB_LENGTH ? climbFrame(distance) : roadFrame(((distance - CLIMB_LENGTH) / ROAD_LENGTH) % 1);
}

/** Where a car is put on the road and the way it faces: on its own side of the wall, and on the centreline where there is none. */
export function drivingFrame(distance: number, direction: 1 | -1) {
  const { point, tangent, right } = routeFrame(distance), offset = drivingOffset(distance, direction);
  if (offset) {
    const ahead = Math.atan2(drivingOffset(distance + 0.5, direction) - drivingOffset(distance - 0.5, direction), 1);
    point.addScaledVector(right, offset);
    point.y = climbSurfaceAt(distance, point.x, point.z);
    tangent.applyAxisAngle(UP, ahead);
  }
  return { point, tangent: tangent.multiplyScalar(direction) };
}

/** A driver this many metres before a billboard. Only on the climb do they come down as well: the loop is one-way, and its distances grow on the way down too. */
export const readerAt = ({ at, down }: { at: number; down?: boolean }, before: number) => drivingFrame(down ? at + before : at - before, down ? -1 : 1);

/** The way a car belongs to at a place on the route: that of its side of the dividing wall, and the way it faces where nothing divides the road. */
export function wayAt(distance: number, { x, z }: { x: number; z: number }, facing: 1 | -1): 1 | -1 {
  if (!hasWall(distance)) return facing;
  const { point, right } = climbFrame(distance), aside = (x - point.x) * right.x + (z - point.z) * right.z - (medianAt(distance) + lowerWallAt(distance)) / 2;
  // Right on the wall either side will do.
  return Math.abs(aside) < 0.5 ? facing : aside > 0 ? 1 : -1;
}

/** Road nearest to a position. Height counts, so a car recovers to the leg it was on. */
export function nearestRoute(position: Vector3): RoadFrame & { distance: number } {
  const climb = nearestClimb(position.x, position.y, position.z), loop = nearestLoopPoint(position.x, position.z);
  const lap = roadFrame(loop.distance / ROAD_LENGTH);
  if (Math.hypot(loop.away, 3 * (position.y - lap.point.y)) <= climb.away) return { ...lap, distance: CLIMB_LENGTH + loop.distance };
  return { ...climbFrame(climb.distance), distance: climb.distance };
}

export type StartPoint = "sempah" | "gohtong" | "resort" | "papanSuhu";
export const START_POINTS: Record<StartPoint, { label: string; distance: number }> = {
  sempah: { label: "Genting Sempah", distance: 60 },
  gohtong: { label: "Gohtong Jaya", distance: 8250 },
  resort: { label: "Resort loop", distance: CLIMB_LENGTH + SPAWN_DISTANCE },
  papanSuhu: { label: "Papan Suhu", distance: CLIMB_LENGTH + DRIVE_FROM - 40 },
};

export function startFrame(start: StartPoint) {
  const { point, tangent } = drivingFrame(START_POINTS[start].distance, 1);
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

/** Whether a position keeps `margin` metres away from the pavement of the climb and the loop, side roads included. */
export function isBesideRoads(x: number, z: number, margin: number) {
  return outsideClimb(x, z) >= margin && loopClearance(x, z) - ROAD_WIDTH / 2 >= margin;
}
