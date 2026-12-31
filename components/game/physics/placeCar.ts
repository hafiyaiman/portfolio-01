import { Quaternion, Vector3 } from "three";
import { directionOf, FINISH_METRES, RACE_ROUTES, type RaceRouteId } from "../multiplayer/raceRoutes.ts";
import { climbSurfaceAt } from "../environment/climb.ts";
import { drivingFrame } from "../environment/route.ts";
import { roadSurfaceHeightAt } from "../environment/track.ts";
import { spotFrame, type Spot } from "../environment/parkingSpot.ts";
import { carBody, movedCar } from "./carBody.ts";

const UP = new Vector3(0, 1, 0);

/** Where a racer stands: two columns of four, the first in front. */
export const gridPlace = (route: RaceRouteId, grid: number) =>
  ({ distance: RACE_ROUTES[route].begin + directionOf(route) * (24 - 8 * Math.floor(grid / 2)), direction: directionOf(route), aside: grid % 2 ? -1.6 : 1.6 });

/** Puts the car on the road at a distance from Sempah, moving at a speed in m/s.
 * `jump` is for a real change of place; steps of a guided drive leave it out. `aside` is for the start line, in metres to the left, `spot` for a place beside the route. */
export function placeCar(distance: number, speed: number, direction: 1 | -1 = speed < 0 ? -1 : 1, jump = false, aside = 0, spot: Spot | null = null) {
  const rb = carBody.current;
  if (!rb) throw new Error("The car is not loaded yet.");
  if (!Number.isFinite(distance) || !Number.isFinite(speed))
    throw new Error("Distance and speed must be finite numbers.");
  const along = Math.max(0, distance);
  const { point, tangent } = spot ? spotFrame(spot) : drivingFrame(along, direction);
  if (aside) {
    point.x += tangent.z * aside;
    point.z -= tangent.x * aside;
    point.y = along < FINISH_METRES ? climbSurfaceAt(along, point.x, point.z) : roadSurfaceHeightAt(point.x, point.z);
  }
  const pace = along === distance ? Math.abs(speed) : 0;
  const yaw = new Quaternion().setFromAxisAngle(UP, Math.atan2(tangent.x, tangent.z));
  rb.setTranslation({ x: point.x, y: point.y + carBody.cgHeight + 0.25, z: point.z }, true);
  rb.setRotation(yaw, true);
  rb.setLinvel({ x: tangent.x * pace, y: tangent.y * pace, z: tangent.z * pace }, true);
  rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
  movedCar.place = { distance: along, direction, jump };
}
