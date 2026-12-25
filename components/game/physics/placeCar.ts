import { Quaternion, Vector3 } from "three";
import { routeFrame } from "../environment/route.ts";
import { carBody, movedCar } from "./carBody.ts";
import { S15 } from "./s15Physics.ts";

const UP = new Vector3(0, 1, 0);

/** Puts the car on the centreline at a distance from Sempah, moving at a speed in m/s.
 * `jump` is for a real change of place; steps of a guided drive leave it out. */
export function placeCar(distance: number, speed: number, direction: 1 | -1 = speed < 0 ? -1 : 1, jump = false) {
  const rb = carBody.current;
  if (!rb) throw new Error("The car is not loaded yet.");
  if (!Number.isFinite(distance) || !Number.isFinite(speed))
    throw new Error("Distance and speed must be finite numbers.");
  const along = Math.max(0, distance);
  const { point, tangent } = routeFrame(along);
  tangent.multiplyScalar(direction);
  const pace = along === distance ? Math.abs(speed) : 0;
  const yaw = new Quaternion().setFromAxisAngle(UP, Math.atan2(tangent.x, tangent.z));
  rb.setTranslation({ x: point.x, y: point.y + S15.cgHeight + 0.25, z: point.z }, true);
  rb.setRotation(yaw, true);
  rb.setLinvel({ x: tangent.x * pace, y: tangent.y * pace, z: tangent.z * pace }, true);
  rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
  movedCar.place = { distance: along, direction, jump };
}
