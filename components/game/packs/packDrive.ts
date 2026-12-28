import type { RapierRigidBody } from "@react-three/rapier";
import { PACK } from "./packRules.ts";

/** What a Turbo adds, in m/s2. */
const TURBO = 5;
type Flat = { x: number; y: number; z: number };

/** The push of a Turbo, up to the speed that the road ahead allows. */
export function pushCar(body: Pick<RapierRigidBody, "applyImpulse" | "mass">, forward: Flat, { turbo, speed, limit, dt }: { /** Share of its time that is left. */ turbo: number; speed: number; limit: number; dt: number }) {
  if (turbo <= 0 || speed >= limit) return;
  const push = body.mass() * TURBO * dt;
  body.applyImpulse({ x: forward.x * push, y: forward.y * push, z: forward.z * push }, true);
}

/** The grip that is left on spilled tea. Steering goes on as before. */
export const gripUnder = (surface: number, sliding: boolean) => (sliding ? surface * PACK.slideGrip : surface);

/** How strong the engine has to be for so much more speed: against the air, speed grows with the third root of power. */
export const strengthOf = (tailwind: number) => 1 + 3 * tailwind;
