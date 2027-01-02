import type { RapierRigidBody } from "@react-three/rapier";
import type { PhysicsContext } from "../physics/vehicle.ts";

type Point = { x: number; y: number; z: number };

export type PursuitImpact = {
  at: number;
  point: Point;
  normal: Point;
  velocity: Point;
  strength: number;
};

export type PursuitImpacts = { last: PursuitImpact | null; major: PursuitImpact | null };

const SCRAPE_SPEED = 5;
export const MAJOR_IMPACT = 9; // Speed changed along the collision normal, in m/s.

/** Find the body contact that best accounts for the knock. Ignore the road and speculative contacts. */
export function pursuitImpact(world: PhysicsContext["world"], body: RapierRigidBody, before: Point, now: number): PursuitImpact | null {
  const after = body.linvel(), dx = after.x - before.x, dz = after.z - before.z;
  const speed = Math.hypot(before.x, before.z), change = Math.hypot(dx, dz);
  if (speed < SCRAPE_SPEED && change < 1.4) return null;

  let best: PursuitImpact | null = null;
  for (let i = 0; i < body.numColliders(); i++) {
    const own = body.collider(i);
    world.contactPairsWith(own, other => {
      const moving = other.parent()?.linvel();
      world.contactPair(own, other, (manifold, flipped) => {
        const raw = manifold.normal(), side = flipped ? 1 : -1;
        if (!manifold.numSolverContacts() || Math.abs(raw.y) > 0.55) return;
        const normal = { x: raw.x * side, y: raw.y * side, z: raw.z * side };
        const knock = dx * normal.x + dz * normal.z;
        const slide = Math.abs((before.x - (moving?.x ?? 0)) * normal.z - (before.z - (moving?.z ?? 0)) * normal.x);
        const strength = knock >= 1.4 ? knock : slide >= SCRAPE_SPEED ? 0.8 : 0;
        if (strength <= (best?.strength ?? 0)) return;
        for (let j = 0; j < manifold.numSolverContacts(); j++) {
          if (manifold.solverContactDist(j) > 0.02) continue;
          best = { at: now, point: manifold.solverContactPoint(j), normal, velocity: before, strength };
          break;
        }
      });
    });
  }
  return best;
}

export function recordPursuitImpact(effects: PursuitImpacts, hit: PursuitImpact) {
  const prior = effects.last;
  const firstMajor = hit.strength >= MAJOR_IMPACT && hit.at - (effects.major?.at ?? -Infinity) >= 5000;
  if (firstMajor) effects.major = hit;
  const interval = hit.strength < 1.4 ? 105 : 170;
  if (firstMajor || hit.at - (prior?.at ?? -Infinity) >= interval || hit.strength > (prior?.strength ?? 0) * 2.5) effects.last = hit;
}
