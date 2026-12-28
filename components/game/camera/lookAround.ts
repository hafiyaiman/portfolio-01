import type { Vector3 } from "three";

/** Whether the driver may turn the camera behind the car, at this speed in km/h. `looking` is whether they already do. */
export const mayLook = (speed: number, looking: boolean) => Math.abs(speed) < (looking ? 3 : 1);

/** Moves the camera round the car towards its place behind it, both measured from the car. True once it is there. */
export function swingBack(camera: Vector3, behind: Vector3, dt: number) {
  const part = 1 - Math.exp(-4 * Math.min(dt, 0.1)), wanted = Math.atan2(behind.x, behind.z);
  const yaw = Math.atan2(camera.x, camera.z), turn = Math.atan2(Math.sin(wanted - yaw), Math.cos(wanted - yaw));
  const far = Math.hypot(camera.x, camera.z), distance = far + (Math.hypot(behind.x, behind.z) - far) * part, angle = yaw + turn * part;
  camera.set(Math.sin(angle) * distance, camera.y + (behind.y - camera.y) * part, Math.cos(angle) * distance);
  return camera.distanceTo(behind) < 0.4;
}
