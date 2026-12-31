import { CatmullRomCurve3, Vector3, type PerspectiveCamera } from "three";

/** The home photo, `--menu-photo`, and the way along it that comes down to the car, clear of the edge lines with both wheels, from far away to where it runs straight, in its pixels. Measure again after changing the photo. */
export const PHOTO = { width: 1672, height: 941 };
const LANE = [[745, 408], [768, 411], [774, 415], [757, 421], [722, 428.5], [694, 437], [678, 447], [682, 459], [704, 475]] as const;
/** Metres at which a car is a few pixels tall. */
const FAR = 110;
/** Used where the car is not shown on the photo's road, as in a tall window: straight up from behind. */
const BEHIND = [-60, -30, -12];

/** A box in CSS pixels. */
type Box = { left: number; top: number; width: number; height: number };

/** The way to the car's place at the origin, on the ground. `canvas` is the box that the camera's view fills, `at` is the photo's background-position, 0 to 1. */
export function homeRoad(screen: Box, canvas: Box, camera: PerspectiveCamera, at = { x: 0.5, y: 0.5 }) {
  const scale = Math.max(screen.width / PHOTO.width, screen.height / PHOTO.height);
  const left = screen.left + (screen.width - PHOTO.width * scale) * at.x, top = screen.top + (screen.height - PHOTO.height * scale) * at.y;
  camera.updateMatrixWorld();
  const ground = LANE.map(([x, y]) => {
    const ray = new Vector3(
      ((left + x * scale - canvas.left) / canvas.width) * 2 - 1,
      1 - ((top + y * scale - canvas.top) / canvas.height) * 2,
      0.5,
    ).unproject(camera).sub(camera.position);
    // Above the horizon there is no ground to hit.
    return ray.y < 0 ? ray.multiplyScalar(-camera.position.y / ray.y).add(camera.position).setY(0) : null;
  });
  // In a taller window the end of the bend reaches the horizon. The car then starts a little nearer.
  const seen = ground.slice(ground.findLastIndex(point => !point || point.length() > FAR) + 1) as Vector3[];
  // Every point must lie nearer than the one before, and the last one behind the car.
  const fits = seen.length >= 2 && seen.every((point, i) => point.z < -10 && (!i || point.length() < seen[i - 1].length()));
  const way = fits ? seen : BEHIND.map(z => new Vector3(0, 0, z));
  // From there the lane is straight. The car drives and parks along it, so that it never steers while it stops.
  const bend = way[way.length - 1], straight = [2 / 3, 1 / 3, 0].map(share => bend.clone().multiplyScalar(share));
  return new CatmullRomCurve3([...way, ...straight], false, "centripetal");
}

/** Seconds from the bend to the car's place, and from there out of the picture. */
export const ARRIVE = 2.6, LEAVE = 0.75;
/** Metres past its place at which the car is out of the picture. */
export const GONE = 9;

/** Share of the way driven after this share of the time: fast far away, then braking to a soft stop. */
export const arriving = (time: number) => 1 - (1 - Math.min(time, 1)) ** 3;
/** Metres along the road of a car that leaves from `from`. A parked car pulls away, a moving one keeps going. */
export const leaving = (from: number, length: number, time: number) => from + (length + GONE - from) * Math.min(time, 1) ** (1 + from / length);
