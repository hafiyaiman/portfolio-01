import { Quaternion, Vector3 } from "three";

const SMALLEST = 500;

/** The world is only drawn around the local car, so a car farther out would float.
 * Metres are horizontal, from the local car. */
export function shownAt(shown: boolean, distance: number, viewDistance: number): boolean {
  return distance < Math.min(viewDistance, SMALLEST) * (shown ? 0.9 : 0.85);
}

const WIDTH = 1.7, LENGTH = 4.4, HEIGHT = 1.5, CAMERA = 3, CAMERA_PARTNER = 2.2, LEAVE = 0.3;
const offset = new Vector3(), turn = new Quaternion();

/** Whether a car is drawn see-through: it overlaps the local car, or sits in the camera. A solid one bumps into the local car, so touching it is no overlap.
 * The partner of a tandem run belongs at the door, so it may also come nearer to the camera. */
export function ghosted(was: boolean, car: Vector3, own: Vector3, ownTurn: Quaternion, camera: Vector3, solid = false, partner = false): boolean {
  const spare = was ? LEAVE : 0;
  if (car.distanceTo(camera) < (partner ? CAMERA_PARTNER : CAMERA) + spare) return true;
  if (solid || partner) return false;
  offset.copy(car).sub(own).applyQuaternion(turn.copy(ownTurn).invert());
  return Math.abs(offset.x) < WIDTH + spare && Math.abs(offset.y) < HEIGHT && Math.abs(offset.z) < LENGTH + spare;
}

const CLOSE_CARS = 3, CLOSE = 45;

/** The few cars that are near enough to show more detail. One that has it keeps it a little longer, or two at the same distance would take turns. */
export function closeUp(had: ReadonlySet<number>, cars: [slot: number, distance: number][]): Set<number> {
  return nearest(cars.map(([slot, distance]): [number, number] => [slot, had.has(slot) ? distance * 0.85 : distance]).filter(([, distance]) => distance < CLOSE), CLOSE_CARS);
}

export function nearest(cars: [slot: number, distance: number][], most: number): Set<number> {
  return new Set([...cars].sort((a, b) => a[1] - b[1]).slice(0, most).map(([slot]) => slot));
}
