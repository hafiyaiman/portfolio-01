// The part of a tandem run that belongs to a step of the physics: the computer driver moves, touching doors push, and the judge looks.
import type { RapierRigidBody } from "@react-three/rapier";
import { outsideCircuitSolids } from "../environment/circuitLayout.ts";
import { outsideRoof } from "../environment/roofDeck.ts";
import { outsideStripSolids } from "../environment/roofStrip.ts";
import { remotes } from "../multiplayer/connection.ts";
import { startHold } from "../physics/startHold.ts";
import type { Seen } from "./judge.ts";
import { Nudge } from "./nudge.ts";
import { inTandem, tandem, useTandemStore } from "./tandemControl.ts";

const JUDGE_STEPS = 6;
/** For the car of the computer, which is pushed just as lightly. */
let theirs = new Nudge(), nudged: unknown = null, steps = 0;

const yawOf = ({ x, y, z, w }: { x: number; y: number; z: number; w: number }) => Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
/** Something solid, or the edge of the deck, close on that side of a place. */
const blockedAt = (x: number, z: number) => (nx: number, nz: number) => [1.6, 3.2].some(far => {
  const px = x + nx * far, pz = z + nz * far;
  return outsideCircuitSolids(px, pz) < 0.9 || outsideStripSolids(px, pz) < 0.9 || outsideRoof(px, pz) > -0.9;
});

/** After the car's own forces were added. */
export function stepTandem(body: Pick<RapierRigidBody, "translation" | "rotation" | "linvel" | "applyImpulse">, mass: number, wheels: number, dt: number) {
  // Behind the finish the computer still has to stop.
  if (!inTandem()) return;
  const { driver, judge } = tandem, { partner, role } = useTandemStore.getState(), at = body.translation(), speed = body.linvel();
  const own: Seen = { at: 0, x: at.x, z: at.z, yaw: yawOf(body.rotation()), vx: speed.x, vz: speed.z, wheels };
  if (tandem.counting) {
    tandem.clock += dt * 1000;
    startHold.on = tandem.clock < 0;
  }
  if (driver && tandem.clock >= 0) {
    if (nudged !== driver) { nudged = driver; theirs = new Nudge(); steps = 0; }
    driver.step(dt, own);
    const push = theirs.step(driver, own, dt, blockedAt(driver.x, driver.z));
    if (push) driver.push(push.x, push.z);
    if (judge && steps++ % JUDGE_STEPS === 0) {
      const now = tandem.clock, other: Seen = { at: now, x: driver.x, z: driver.z, yaw: driver.yaw, vx: driver.vx, vz: driver.vz, wheels: 4 };
      judge.add(role === "lead" ? 0 : 1, { ...own, at: now });
      judge.add(role === "lead" ? 1 : 0, other);
    }
  }
  const pose = driver ? null : remotes.get(partner!.slot)?.pose;
  const other = driver ?? (pose && pose.position.lengthSq() ? { x: pose.position.x, z: pose.position.z, yaw: yawOf(pose.rotation), vx: pose.velocity.x, vz: pose.velocity.z } : null);
  // A friend on another floor is not at the door.
  if (!other || pose && Math.abs(pose.position.y - at.y) > 1.5) return;
  const push = tandem.nudge.step(own, other, dt, blockedAt(at.x, at.z));
  if (push) body.applyImpulse({ x: push.x * mass, y: 0, z: push.z * mass }, true);
}
