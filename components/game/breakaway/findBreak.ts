import type { RapierRigidBody, useRapier } from "@react-three/rapier";
import { inCarPark } from "../environment/parkingSpot.ts";
import { isBesideRoads, nearestRoute, routeFrame } from "../environment/route.ts";
import { outsideSideRoads } from "../environment/sideRoads.ts";
import { Vector3 } from "three";
import { gapLine, type Point } from "./cut.ts";
import { breaks, hardHit, opening } from "./rule.ts";

type Physics = Pick<ReturnType<typeof useRapier>, "world" | "rapier">;
type Velocity = { x: number; y: number; z: number };

export type Gap = {
  /** Where the car hit it, at the foot of the divider. */
  at: Point;
  line: Point[];
  /** Away from the road, and the way the car went along it. */
  out: { x: number; z: number };
  along: { x: number; z: number };
  /** In m/s. */
  speed: number;
  /** The velocity that the car goes on with. */
  thrown: Velocity;
};

/** Dividers and walls slide; the ground grips. StreamedWorld gives them their friction. */
const isWall = (friction: number) => friction < 0.5;
/** No divider is this high. Behind it stand buildings and the walls of tunnels. */
const OVER = 2.9, FREE = 9;
/** Metres behind the divider at which the ground is looked at. */
const BEHIND = [2, 4, 8, 13, 19];
const HIGHEST = 0.8;
/** The middle divider is nearer to the centreline than this. */
const NEAREST = 4;
/** What the car keeps of its speed when it goes through, and how fast it is thrown up in m/s. */
const KEPT = 0.86, LIFT = 3.2;
/** It goes out at least this fast. In a flat hit the torn rail turns the car, or it would run into the end of the gap. */
const LEAST_OUT = 8;

/** Looks at the step that was just made. `before` is the speed that the car went into it with. Null unless a divider breaks. */
export function findBreak({ world, rapier }: Physics, body: RapierRigidBody, before: Velocity): Gap | null {
  const after = body.linvel(), speed = Math.hypot(before.x, before.z), lost = Math.hypot(before.x - after.x, before.z - after.z);
  if (!hardHit(speed, lost)) return null;
  const touched = wallTouched(world, body);
  if (!touched) return null;

  const place = nearestRoute(new Vector3().copy(body.translation())), { point, right, tangent } = place;
  const aside = (touched.x - point.x) * right.x + (touched.z - point.z) * right.z, side = Math.sign(aside);
  const out = { x: right.x * side, z: right.z * side };
  const flat = Math.hypot(tangent.x, tangent.z), way = before.x * tangent.x + before.z * tangent.z < 0 ? -1 : 1;
  const along = { x: (tangent.x / flat) * way, z: (tangent.z / flat) * way };
  const outward = before.x * out.x + before.z * out.z;
  const car = body.translation(), own = (car.x - point.x) * right.x + (car.z - point.z) * right.z;

  const ground = (x: number, z: number, from: number) => {
    const hit = world.castRay(new rapier.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), 200, true, undefined, undefined, undefined, body, collider => !isWall(collider.friction()));
    return hit ? from - hit.timeOfImpact : null;
  };
  const foot = ground(touched.x - out.x * 0.3, touched.z - out.z * 0.3, touched.y + 1.5) ?? touched.y - 0.5;
  const heights = BEHIND.map(far => ground(touched.x + out.x * far, touched.z + out.z * far, foot + 12));
  // Over the edge of the loaded ground nobody can say how deep it is.
  const known = heights.filter(height => height !== null), drop = known.length ? foot - Math.min(...known) : 0;
  const walled = !!world.castRay(new rapier.Ray({ x: car.x, y: foot + OVER, z: car.z }, { x: out.x, y: 0, z: out.z }), FREE, true, undefined, undefined, undefined, body)
    || !!world.castRay(new rapier.Ray({ x: car.x, y: car.y, z: car.z }, { x: 0, y: 1, z: 0 }), 12, true, undefined, undefined, undefined, body);
  const solid = outward <= 0 || Math.abs(aside) < NEAREST || (aside - own) * side < 0
    || walled || known.length < BEHIND.length || heights.some(height => height !== null && height > foot + HIGHEST)
    || outsideSideRoads(touched.x, touched.z) < 2 || inCarPark(car)
    || !isBesideRoads(touched.x + out.x * 3, touched.z + out.z * 3, 0.5);
  if (!breaks({ speed, lost, drop, solid })) return null;
  const leaving = Math.max(LEAST_OUT, outward * KEPT), onward = Math.sqrt(Math.max(0, (speed * KEPT) ** 2 - leaving ** 2));
  const line = gapLine(place.distance, aside, foot - routeFrame(place.distance).point.y, way, opening(onward, leaving));
  const thrown = { x: along.x * onward + out.x * leaving, y: Math.max(0, before.y) + LIFT, z: along.z * onward + out.z * leaving };
  return { at: { x: touched.x, y: foot, z: touched.z }, line, out, along, speed, thrown };
}

/** Where the car's body touches a divider or a wall, or null. */
function wallTouched(world: Physics["world"], body: RapierRigidBody): Point | null {
  for (let i = 0; i < body.numColliders(); i++) {
    const own = body.collider(i), others: ReturnType<typeof body.collider>[] = [];
    world.contactPairsWith(own, other => { if (isWall(other.friction())) others.push(other); });
    for (const other of others) {
      let at: Point | null = null;
      world.contactPair(own, other, manifold => {
        if (at || !manifold.numSolverContacts()) return;
        const { x, y, z } = manifold.solverContactPoint(0);
        at = { x, y, z };
      });
      if (at) return at;
    }
  }
  return null;
}

/** Sends the car on through the gap: the step has already stopped it at the divider. */
export function throwCar(body: RapierRigidBody, { thrown }: Gap, spin: Velocity) {
  const now = body.angvel();
  body.setLinvel(thrown, true);
  // Some of the knock stays, so that it tumbles, but it does not whirl.
  body.setAngvel({ x: spin.x + (now.x - spin.x) * 0.3, y: spin.y + (now.y - spin.y) * 0.2, z: spin.z + (now.z - spin.z) * 0.3 }, true);
}
