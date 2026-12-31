import type { Vector3 } from "three";
import { betweenWays } from "../environment/climb.ts";
import { inCarPark } from "../environment/parkingSpot.ts";
import { isBesideRoads } from "../environment/route.ts";

// By RouteTracker.off, where height counts three times: 60 m aside or 20 m below the road.
// On the road the tracker never reaches it: it searches again from 45 m on.
const FAR_OFF = 60;
const PATIENCE = 2.5;
// The barrier stands at most 1.17 m from the pavement, so the car's middle is then past it.
const OUTSIDE = 1.2;
// Staying within this many metres for this long is lying still. Falling or creeping covers more.
const STILL_REACH = 2;
const STILL_FOR = 4;

/** Notices a car that has left the road for good, such as one that rolled down the hillside. */
export class StrayWatch {
  private away = 0;
  private rest: { position: Vector3; since: number } | null = null;

  /** `off` is the tracker's distance from the road. True means the car should be brought back.
   * Leave out `position` while the car is held in place, which is not lying still. */
  step(off: number, dt: number, position?: Vector3) {
    this.away = off > FAR_OFF ? this.away + dt : 0;
    if (this.away < PATIENCE && !this.liesOutside(dt, position)) return false;
    this.clear();
    return true;
  }

  clear() {
    this.away = 0;
    this.rest = null;
  }

  private liesOutside(dt: number, position?: Vector3) {
    if (!position || !this.rest || this.rest.position.distanceTo(position) > STILL_REACH) {
      this.rest = position ? { position: position.clone(), since: 0 } : null;
      return false;
    }
    this.rest.since += dt;
    if (this.rest.since < STILL_FOR) return false;
    this.rest.since = 0;
    if (inCarPark(position)) return false;
    // Against every leg, not only the one the tracker follows.
    return isBesideRoads(position.x, position.z, OUTSIDE) || betweenWays(position.x, position.z) > OUTSIDE;
  }
}
