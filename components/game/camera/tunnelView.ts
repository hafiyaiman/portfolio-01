import type { Vector3 } from "three";
import { fromInnerWalls, inSlab, parkingAt } from "../environment/parkingFloors.ts";
import { outsideBuilding } from "../environment/roofDeck.ts";
import { inTunnel, outsideOf, resortPlaces, TUNNEL, TUNNELS, tunnelClear } from "../environment/resortRoads.ts";
import { roadSurfaceHeightAt } from "../environment/track.ts";

/** Metres that the camera keeps from walls and roof, and the thickness of both that nothing is seen through. */
const GAP = 0.45, THICK = 1.4, STEP = 0.5;
/** Farther than this from a tunnel's road nothing needs a look. */
const NEAR = 32;

/** Whether a place lies in the concrete of a tunnel, or too close to it. */
function isBlocked(x: number, y: number, z: number) {
  const places = resortPlaces(x, z);
  const openPavement = places.some(place => outsideOf(place) < -0.15 && !inTunnel(place.name, place.s));
  const roads = places.filter(place => inTunnel(place.name, place.s) && (!openPavement || outsideOf(place) <= 0));
  if (!roads.length) return false;
  const road = roads.reduce((nearest, here) => outsideOf(here) < outsideOf(nearest) ? here : nearest);
  const outside = outsideOf(road), up = y - roadSurfaceHeightAt(x, z), clear = tunnelClear(road.name);
  if (outside < TUNNEL.wall - GAP) return up > clear - GAP && up < clear + THICK;
  return outside < TUNNEL.wall + THICK && up < clear + THICK;
}

/** The same for a car in the car park, whose camera may look out over the open sides but not leave by them. */
const isBlockedInside = (x: number, y: number, z: number) => outsideBuilding(x, z) > -GAP - 0.4 || inSlab(x, y, z, 0.25) || fromInnerWalls(x, z) < 0.3;
/** Moves the camera towards the car until no wall or roof of a tunnel or of the car park is between them. */
export function keepInTunnel(camera: Vector3, car: Vector3) {
  const parked = !!parkingAt(car.x, car.y, car.z);
  if (!parked && !resortPlaces(car.x, car.z).some(({ name, away }) => away < NEAR && TUNNELS[name])) return camera;
  const dx = camera.x - car.x, dy = camera.y - car.y, dz = camera.z - car.z, steps = Math.ceil(Math.hypot(dx, dy, dz) / STEP);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!(parked ? isBlockedInside : isBlocked)(car.x + dx * t, car.y + dy * t, car.z + dz * t)) continue;
    const back = (i - 1) / steps;
    return camera.set(car.x + dx * back, car.y + dy * back, car.z + dz * back);
  }
  return camera;
}
