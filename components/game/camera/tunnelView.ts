import type { Vector3 } from "three";
import { inTunnel, resortPlaces, TUNNEL, TUNNELS, halfAt } from "../environment/resortRoads.ts";
import { roadSurfaceHeightAt } from "../environment/track.ts";

/** Metres that the camera keeps from walls and roof, and the thickness of both that nothing is seen through. */
const GAP = 0.45, THICK = 1.4, STEP = 0.5;
/** Farther than this from a tunnel's road nothing needs a look. */
const NEAR = 32;

/** Whether a place lies in the concrete of a tunnel, or too close to it. */
function isBlocked(x: number, y: number, z: number) {
  const roads = resortPlaces(x, z).filter(({ name, s }) => inTunnel(name, s)).map(({ name, s, away }) => away - halfAt(name, s));
  if (!roads.length) return false;
  const outside = Math.min(...roads), up = y - roadSurfaceHeightAt(x, z);
  if (outside < TUNNEL.wall - GAP) return up > TUNNEL.clear - GAP && up < TUNNEL.clear + THICK;
  return outside < TUNNEL.wall + THICK && up < TUNNEL.clear + THICK;
}

/** Moves the camera towards the car until no wall or roof of a tunnel is between them. */
export function keepInTunnel(camera: Vector3, car: Vector3) {
  if (!resortPlaces(car.x, car.z).some(({ name, away }) => away < NEAR && TUNNELS[name])) return camera;
  const dx = camera.x - car.x, dy = camera.y - car.y, dz = camera.z - car.z, steps = Math.ceil(Math.hypot(dx, dy, dz) / STEP);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isBlocked(car.x + dx * t, car.y + dy * t, car.z + dz * t)) continue;
    const back = (i - 1) / steps;
    return camera.set(car.x + dx * back, car.y + dy * back, car.z + dz * back);
  }
  return camera;
}
