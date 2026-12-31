import type { Vector3 } from "three";
import { CLIMB_LENGTH } from "../environment/climb.ts";
import { drivingFrame, nearestRoute, ROUTE_LENGTH, routeFrame, wayAt } from "../environment/route.ts";
import { outsideSideRoads } from "../environment/sideRoads.ts";
import { inCarPark, spotAt, type Spot } from "../environment/parkingSpot.ts";
import { ROAD_LENGTH, ROAD_WIDTH, roadSurfaceHeightAt } from "../environment/track.ts";

type Flat = { x: number; z: number };
type Place = { distance: number; off: number; aside: number };
/** A place on the route and the way the car faces there. */
export type RoutePlace = { distance: number; direction: 1 | -1; /** Set at the Papan Suhu, beside the route: exactly here. */ spot?: Spot | null };

// The end of the climb and the end of the lap both run into the start of the loop.
const JUNCTION = 80;
const JOIN = routeFrame(CLIMB_LENGTH);
// This close to its end, a leg goes over into the next one.
const LEG_END = 12;
// The two ends overlap for the last metres. They tell apart from here, and are well apart at PARTED.
const PARTING = 10;
const PARTED = 30;
// How many metres aside a course straight across a leg counts for.
const CROSSING = 8;
// Farther aside than this the car has left the pavement of a leg.
const LEFT_LEG = ROAD_WIDTH / 2 + 2;
// This far aside, the car may be on any of the other legs.
const ASTRAY = 20;
// Farther off than this the car is on another leg or in the hills, and the whole route is searched.
const LOST = 45;
const SWITCH = 2;
// Metres driven the other way before the driver counts as having turned round.
const TURNED = 8;
const LOWER_END = 20;

/** Follows the car along the route from Sempah without searching the whole route again. */
export class RouteTracker {
  /** Metres from Genting Sempah, below ROUTE_LENGTH. */
  distance = 0;
  /** 1 driving away from Sempah, -1 towards it. */
  direction: 1 | -1 = 1;
  /** Metres from the road at the last follow(), height counted three times. */
  off = 0;
  private against = 0;
  /** End of the leg the car reached the join from: of the climb or of the lap. */
  private cameFrom = CLIMB_LENGTH;
  /** Went back through the join, and which of the two ends it is on does not show yet. */
  private unsure = false;

  constructor(distance: number) {
    this.place(distance);
  }

  /** The car was put somewhere on purpose. */
  place(distance: number, direction: 1 | -1 = 1) {
    this.distance = distance < ROUTE_LENGTH ? Math.max(0, distance) : CLIMB_LENGTH + ((distance - CLIMB_LENGTH) % ROAD_LENGTH);
    this.direction = direction;
    this.against = 0;
    this.off = 0;
    this.cameFrom = CLIMB_LENGTH;
    this.unsure = false;
  }

  /** Call several times per second. `forwardSpeed` is negative while reversing, which is not turning round. */
  follow(position: Vector3, velocity: Flat, forwardSpeed: number, dt: number) {
    const near = this.nearby(position, velocity), lost = near.off > LOST;
    this.distance = near.distance;
    this.off = near.off;
    if (lost) {
      const found = nearestRoute(position);
      this.distance = found.distance;
      this.off = Math.min(near.off, offRoad(found, position), offSideRoads(position));
    }
    if (forwardSpeed < 1) return;
    const { tangent } = routeFrame(this.distance), along = velocity.x * tangent.x + velocity.z * tangent.z;
    this.against = Math.max(0, this.against - along * this.direction * dt);
    if (this.against > (lost ? 0 : TURNED)) {
      this.direction = this.direction === 1 ? -1 : 1;
      this.against = 0;
    }
  }

  /** Road to put the car back on: its own side of the wall, or facing the way it was driving where there is none.
   * `race` is the way of the race, which holds on the climb whatever side the car ended on and however it spun. */
  recover(position: Vector3, race?: 1 | -1) {
    const near = this.nearby(position), found = nearestRoute(position);
    // Where the route runs over the same pavement twice, stay on the leg being driven.
    const own = near.off <= offRoad(found, position) + 1 || (atJoin(near.distance) && near.off < LOST);
    this.distance = own ? near.distance : found.distance;
    this.direction = this.distance < LOWER_END ? 1 : race && this.distance < CLIMB_LENGTH ? race : wayAt(this.distance, position, this.direction);
    this.against = 0;
    return { ...drivingFrame(this.distance, this.direction), distance: this.distance };
  }

  /** The road beside the car and the way it faces, to put it back there later. */
  placeOf(position: Vector3, forward: Flat): RoutePlace {
    const { distance } = this.recover(position), { tangent } = routeFrame(distance);
    return { distance, direction: wayAt(distance, position, forward.x * tangent.x + forward.z * tangent.z < 0 ? -1 : 1), spot: spotAt(position, forward) };
  }

  /** The place beside the car on its own leg, or on the next one once it has passed the join. */
  private nearby(position: Vector3, velocity: Flat = { x: 0, z: 0 }): Place {
    let own = project(this.distance, position);
    if (!atJoin(this.distance)) return own;
    const { point, tangent } = JOIN, ahead = (position.x - point.x) * tangent.x + (position.z - point.z) * tangent.z;
    let end = endOf(own.distance);
    if (end === null) {
      if (ahead < 0 && own.distance < CLIMB_LENGTH + LEG_END) {
        // Reversing leads back to where the car came from. Downhill the climb is the way on.
        end = this.direction === 1 ? this.cameFrom : CLIMB_LENGTH;
        this.unsure = true;
        own = project(end - 0.01, position);
      }
    } else if (ahead >= 0 && end - own.distance < LEG_END) {
      this.cameFrom = end;
      this.unsure = false;
      return project(CLIMB_LENGTH, position);
    }
    if (end !== null) {
      const other = project((end === CLIMB_LENGTH ? ROUTE_LENGTH : CLIMB_LENGTH) - Math.max(0.01, end - own.distance), position);
      if (end - own.distance > PARTED) this.unsure = false;
      const leaving = along(own, velocity) < -1;
      const moved = this.unsure ? leaving && end - own.distance > PARTING && other.aside + across(other, velocity) < own.aside + across(own, velocity) - SWITCH
        : leaving && own.aside > LEFT_LEG && other.aside < Math.min(LEFT_LEG, own.aside - SWITCH);
      if (moved) {
        this.unsure = false;
        return other;
      }
    }
    if (own.aside < ASTRAY) return own;
    const best = [CLIMB_LENGTH - 20, CLIMB_LENGTH + 20, ROUTE_LENGTH - 20].map(from => project(from, position)).reduce((a, b) => (b.off < a.off ? b : a));
    return best.aside < LEFT_LEG && best.off < own.off - SWITCH ? best : own;
  }
}

const atJoin = (distance: number) => Math.abs(distance - CLIMB_LENGTH) < JUNCTION || distance > ROUTE_LENGTH - JUNCTION;
/** End of the leg that runs into the join, or null on the start of the loop. */
const endOf = (distance: number) => distance < CLIMB_LENGTH ? CLIMB_LENGTH : distance > ROUTE_LENGTH - JUNCTION ? ROUTE_LENGTH : null;

/** Speed along the road at a place, in m/s. */
function along({ distance }: Place, { x, z }: Flat) {
  const { right } = routeFrame(distance);
  return z * right.x - x * right.z;
}

/** How far the course leads across the road, as metres aside. */
function across({ distance }: Place, { x, z }: Flat) {
  const { right } = routeFrame(distance), speed = Math.hypot(x, z);
  return speed < 1 ? 0 : CROSSING * Math.abs(x * right.x + z * right.z) / speed;
}

/** Metres from the centreline. Height counts three times, as in nearestRoute. */
const offRoad = ({ point }: { point: Vector3 }, { x, y, z }: Vector3) => Math.hypot(point.x - x, point.z - z, 3 * (point.y - y));

/** The same from the side roads and the car park of the resort, which lead away from the route. */
function offSideRoads({ x, y, z }: Vector3) {
  if (inCarPark({ x, y, z })) return 0;
  const outside = outsideSideRoads(x, z);
  return outside < LOST ? Math.hypot(Math.max(0, outside), 3 * (y - roadSurfaceHeightAt(x, z))) : Infinity;
}

/** Closest place on the leg around `from`, staying on the climb or on the loop. */
function project(from: number, position: Vector3): Place {
  const [low, high] = from < CLIMB_LENGTH ? [0, CLIMB_LENGTH - 0.01] : [CLIMB_LENGTH, ROUTE_LENGTH - 0.01];
  let distance = from;
  for (let i = 0; i < 4; i++) {
    const { point, tangent: t } = routeFrame(distance);
    const ahead = ((position.x - point.x) * t.x + (position.z - point.z) * t.z) / Math.hypot(t.x, t.z);
    distance = Math.max(low, Math.min(high, distance + ahead));
  }
  const frame = routeFrame(distance);
  return { distance, off: offRoad(frame, position), aside: Math.hypot(frame.point.x - position.x, frame.point.z - position.z) };
}
