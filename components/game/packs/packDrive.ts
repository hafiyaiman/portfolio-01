import type { RapierRigidBody } from "@react-three/rapier";
import { Quaternion, Vector3 } from "three";
import { loopFrame } from "./loopPlace.ts";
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

/** A car that spins stays this near to the middle of the road, and is led there at most this fast, in m/s. */
const SPIN_LANE = 4, LED = 3;
/** The share of its speed that a spin takes. */
const SLOWED = 2 / 3;
/** Fastest turn in radians a second, and how far the car may lean before it is left to the physics. */
const FASTEST_TURN = 14, LEANS = 0.5;
/** A car that slides more than this to the right, in radians, goes on round to the right. All others spin to the left. */
const SLID = 0.4;
/** A spin that is first heard of later than this share of it is not played any more. */
const TOO_LATE = 0.5;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const eased = (share: number) => share * share * (3 - 2 * share);
const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
type Guided = Pick<RapierRigidBody, "translation" | "rotation" | "linvel" | "angvel" | "setLinvel" | "setAngvel">;
export type SpinStart = { /** Metres to the left of the middle of the road. */ across: number; /** Along the road, in m/s. */ speed: number; /** How far the car already stood turned from the way of the road. */ turned: number };

const turn = new Quaternion(), ahead = new Vector3(), up = new Vector3(), whirl = new Vector3();
/** The road under a car, its way there as an angle, and how far the car is turned from it. */
function look(body: Guided) {
  const { x, z } = body.translation(), road = loopFrame(x, z), { tangent } = road, long = Math.hypot(tangent.x, tangent.z);
  turn.copy(body.rotation());
  ahead.set(0, 0, 1).applyQuaternion(turn);
  up.set(0, 1, 0).applyQuaternion(turn);
  return { road, way: { x: tangent.x / long, z: tangent.z / long }, turned: wrapped(Math.atan2(ahead.x, ahead.z) - Math.atan2(tangent.x, tangent.z)) };
}

export function spinStart(body: Guided): SpinStart {
  const { road, way, turned } = look(body), { x, z } = body.linvel();
  return { across: road.across, speed: Math.max(0, x * way.x + z * way.z), turned };
}

/** One step of a spin, after the vehicle's own. It leads the car along its lane, slows it and turns it round once. Height, pitch and lean stay with the springs. */
export function spinStep(body: Guided, { across, speed, turned }: SpinStart, share: number, dt: number) {
  const { road, way, turned: now } = look(body), done = eased(share);
  if (up.y < LEANS) return;
  const along = speed * (1 - SLOWED * done), aside = clamp((clamp(across, -SPIN_LANE, SPIN_LANE) - road.across) * 4, -LED, LED);
  body.setLinvel({ x: way.x * along + road.right.x * aside, y: body.linvel().y, z: way.z * along + road.right.z * aside }, true);
  const goal = turned + ((turned < -SLID ? -1 : 1) * 2 * Math.PI - turned) * done, rate = clamp(wrapped(goal - now) / dt, -FASTEST_TURN, FASTEST_TURN);
  whirl.copy(body.angvel());
  whirl.addScaledVector(up, rate - whirl.dot(up));
  body.setAngvel(whirl, true);
}

/** The spin of the player's own car. It runs by the steps of the physics, so that it is smooth and always ends the right way round. */
export class SpinOut {
  private start: SpinStart | null = null;
  private passed = 0;
  private lasts = 0;
  /** This one is over, though the news of it still says otherwise. */
  private over = false;

  /** Call before each step with the share of the spin that has passed, or null. Whether the car spins, and its driver has no control. */
  on(body: Guided, share: number | null): boolean {
    if (share === null) this.over = false;
    else if (!this.start && !this.over) {
      if (share > TOO_LATE) this.over = true;
      else {
        this.start = spinStart(body);
        this.passed = 0;
        this.lasts = (1 - share) * PACK.spin / 1000;
      }
    }
    return this.start !== null;
  }

  /** Call after each step of the vehicle while it spins. */
  guide(body: Guided, dt: number) {
    if (!this.start) return;
    this.passed += dt;
    spinStep(body, this.start, Math.min(1, this.passed / this.lasts), dt);
    if (this.passed >= this.lasts) this.stop();
  }

  /** The car was put somewhere. */
  stop() {
    this.start = null;
    this.over = true;
  }
}
