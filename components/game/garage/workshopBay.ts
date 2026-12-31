import { Matrix4, Quaternion, Vector3 } from "three";
import { yardLevel } from "../environment/hotelDrive.ts";
import { outsideSolids } from "../environment/papanSuhu.ts";

/** The reference car stands on the open asphalt just left of the pedestrian crossing. */
const parked = { x: 887.85, z: -1501.1, yaw: -15 * Math.PI / 180 };
export const workshopBay = new Vector3(parked.x, yardLevel(parked.x, parked.z), parked.z);
const worldUp = new Vector3(yardLevel(parked.x - 1, parked.z) - workshopBay.y, 1, yardLevel(parked.x, parked.z - 1) - workshopBay.y).normalize();
const forward = new Vector3(Math.sin(parked.yaw), 0, Math.cos(parked.yaw)).projectOnPlane(worldUp).normalize();
const right = worldUp.clone().cross(forward);
export const bayRotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, worldUp, forward));

export function besideBay(side: number, ahead: number, height = 0) {
  return workshopBay.clone().addScaledVector(right, side).addScaledVector(forward, ahead).addScaledVector(worldUp, height);
}

// Look through the opening in the hedge, from slightly below the reference camera.
const eye = { x: 888.33, z: -1492.67 };
export const workshopEye = new Vector3(eye.x, yardLevel(eye.x, eye.z) + 2.4, eye.z);
export const workshopFocus = workshopEye.clone().add(new Vector3(-0.35, -1.58, -8.5));

/** Keep horizontal room for the screen in narrow panels without widening desktop views. */
export function workshopFov(aspect: number) {
  return Math.max(56, 2 * Math.atan(Math.tan(27 * Math.PI / 180) / aspect) * 180 / Math.PI);
}

/** Constrain the camera inside the bay's clear ground, above its sloped asphalt. */
export function keepWorkshopCamera(eye: Vector3, target: Vector3) {
  const closest = 3.6;
  const distance = eye.distanceTo(target);
  const steps = Math.ceil(Math.max(0, distance - closest) / 0.3);
  for (let i = 1; i <= steps; i++) {
    const t = (closest + (distance - closest) * i / steps) / distance;
    const x = target.x + t * (eye.x - target.x), y = target.y + t * (eye.y - target.y), z = target.z + t * (eye.z - target.z);
    if (y > yardLevel(x, z) + 2.4 || outsideSolids(x, z) > 0.4) continue;
    eye.lerp(target, 1 - (closest + (distance - closest) * (i - 1) / steps) / distance);
    break;
  }
  eye.y = Math.max(eye.y, yardLevel(eye.x, eye.z) + 0.45);
}
