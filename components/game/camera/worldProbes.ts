import type { useRapier } from "@react-three/rapier";
import type { Probes } from "./clearView.ts";
import { keepInTunnel } from "./tunnelView.ts";

/** Rails are lower than this. What still stands in the way so high over the road is a wall, a roof or a building. */
const OVER_RAILS = 3.2;

type Physics = Pick<ReturnType<typeof useRapier>, "world" | "rapier">;
/** Dividers and walls slide; the ground grips. StreamedWorld gives them their friction. */
const grips = (collider: { friction(): number }) => collider.friction() >= 0.5;

/** Asks the collision world. `road` is the height of the road under the car. */
export function probesOf({ world, rapier }: Physics, road: { y: number }): Probes {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), fixed = rapier.QueryFilterFlags.EXCLUDE_DYNAMIC;
  const cast = (x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number, ground: boolean) => {
    Object.assign(ray.origin, { x, y, z });
    Object.assign(ray.dir, { x: dx, y: dy, z: dz });
    return world.castRay(ray, far, true, fixed, undefined, undefined, undefined, ground ? grips : undefined);
  };
  return {
    ground(x, from, z) {
      const hit = cast(x, from, z, 0, -1, 0, 60, true);
      return hit && from - hit.timeOfImpact;
    },
    free(from, to) {
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      // The direction is the whole way, so the time of impact is the share of it.
      let hit = cast(from.x, from.y, from.z, dx, dy, dz, 1, false);
      if (hit && !grips(hit.collider) && !cast(from.x, road.y + OVER_RAILS, from.z, dx, 0, dz, 1, false)) hit = cast(from.x, from.y, from.z, dx, dy, dz, 1, true);
      return hit ? hit.timeOfImpact : 1;
    },
    tunnel: keepInTunnel,
  };
}
