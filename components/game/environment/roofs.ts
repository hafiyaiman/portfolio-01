import { CEILING, TOLL_ROOF } from "../graphics/nightLights.ts";
import { isIndoors } from "./parkingFloors.ts";
import { tunnelAt, tunnelClear } from "./resortRoads.ts";
import { roadSurfaceHeightAt } from "./track.ts";

/** Whether rain cannot fall on a place, because it lies in a tunnel, in the car park or under the roof of the toll. */
export function underRoof(x: number, y: number, z: number) {
  const dx = x - CEILING.x, dz = z - CEILING.z, [ax, az] = CEILING.across;
  if (Math.abs(dx * ax + dz * az) < TOLL_ROOF.across && Math.abs(dx * az - dz * ax) < TOLL_ROOF.along) return y < CEILING.floor + CEILING.height + 1;
  if (isIndoors(x, y, z)) return true;
  const tunnel = tunnelAt(x, z);
  if (!tunnel) return false;
  const road = roadSurfaceHeightAt(x, z);
  return y > road - 1 && y < road + tunnelClear(tunnel.name);
}
