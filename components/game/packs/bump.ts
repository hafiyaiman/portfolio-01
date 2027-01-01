import type { RapierRigidBody } from "@react-three/rapier";
import { Quaternion, Vector3 } from "three";
import { touch, type Box, type Flat } from "./contactBox.ts";
export { boxOf, touch, type Box } from "./contactBox.ts";

/** The share of the speed between two cars that a hit changes in each of them. Half would only stop them against each other. */
const BOUNCE = 0.65;
/** Most that one hit changes the speed, in m/s, and how quickly, in m/s2. */
const HARDEST = 7, SUDDEN = 120;
/** The push while they stay in each other: m/s2 for each metre, at most so much, and only until they leave at this speed. */
const SPRING = 100, PRESS = 30, LEAVES = 1.5;
/** Metres in each other from which the shortest way out is not to be trusted. A car first seen so deep passes through, and so does one that still comes this fast, in m/s. */
const DEEP = 1, RUSHES = 8;
/** For so many seconds after a hit this push gives no more than so much, in m/s2. News of the other car's own push comes late, and without this they fly apart faster than they came. */
const LATE = 0.25, HOLDS = 12;
/** Two cars slower than this, in m/s, that lean on each other for so many seconds pass through, so that nobody is trapped. */
const SLOW = 3, TRAPPED = 0.7;
const up = new Vector3(), turn = new Quaternion();

/** Another car, and how often it was put somewhere. */
export type Other = { box: Box; jumps: number };
type Pair = { jumps: number; /** They were apart once, so they hit each other. */ solid: boolean; touching: boolean; /** Speed that the last hit still has to give, and which way. */ owed: number; way: Flat; /** Seconds since they hit. */ since: number; /** Seconds that they lean on each other, both slow. */ stuck: number };

/** The bumps of this player's car. Every game pushes only its own car, and the friend's game pushes the other. */
export class Bumps {
  private pairs = new Map<number, Pair>();
  /** Hits so far, and how hard the last one was, 0 to 1. */
  readonly last = { count: 0, hard: 0 };

  /** Whether a car can be hit now, instead of passed through. */
  solid(slot: number) { return this.pairs.get(slot)?.solid ?? false; }

  /** This player's car was put somewhere, or could not be hit for a time. */
  clear() { this.pairs.clear(); }

  /** One step of the physics: how much it changes the speed of the own car. `others` drive on by the step, until their next picture. */
  step(own: Box, others: Map<number, Other>, dt: number): Flat | null {
    for (const slot of this.pairs.keys()) if (!others.has(slot)) this.pairs.delete(slot);
    let x = 0, z = 0;
    for (const [slot, { box, jumps }] of others) {
      let pair = this.pairs.get(slot);
      if (pair?.jumps !== jumps) this.pairs.set(slot, pair = { jumps, solid: false, touching: false, owed: 0, way: { x: 0, z: 0 }, since: 0, stuck: 0 });
      const at = touch(own, box);
      box.x += box.vx * dt;
      box.z += box.vz * dt;
      if (!at) {
        pair.solid = true;
        pair.touching = false;
        pair.owed = 0;
        // They come apart for a moment again and again while one drives against the other.
        pair.stuck = Math.max(0, pair.stuck - dt / 4);
        continue;
      }
      const deep = at.depth > DEEP;
      if (Math.hypot(own.vx, own.vz) < SLOW && Math.hypot(box.vx, box.vz) < SLOW) pair.stuck = Math.min(pair.stuck + dt, TRAPPED * 1.2);
      if ((!pair.touching && deep) || pair.stuck > TRAPPED) pair.solid = false;
      const begins = pair.solid && !pair.touching;
      // Deep in each other they may be nearer to another side, but they go back to where they came from.
      if (begins || (!deep && !pair.owed)) pair.way = at;
      pair.touching = true;
      const { way } = pair, leaving = (own.vx - box.vx) * way.x + (own.vz - box.vz) * way.z;
      pair.since = begins ? 0 : pair.since + dt;
      if (begins) pair.owed = Math.min(HARDEST, Math.max(0, -leaving * BOUNCE));
      if (begins && pair.owed) {
        this.last.count++;
        this.last.hard = pair.owed / HARDEST;
      }
      const hit = Math.min(pair.owed, SUDDEN * dt), past = (own.x - box.x) * way.x + (own.z - box.z) * way.z < 0;
      pair.owed -= hit;
      if (past || (deep && !pair.owed && leaving < -RUSHES)) pair.solid = false;
      // While a hit pushes them out, nothing else has to.
      const given = hit || (pair.solid && leaving < LEAVES ? Math.min(pair.since < LATE ? HOLDS : PRESS, SPRING * at.depth) * dt : 0);
      x += way.x * given;
      z += way.z * given;
    }
    return x || z ? { x, z } : null;
  }
}

/** Changes the speed of a car along the ground, through the middle of its mass, so that it does not turn or lean. */
export function push(body: Pick<RapierRigidBody, "applyImpulse" | "mass" | "rotation">, { x, z }: Flat) {
  up.set(0, 1, 0).applyQuaternion(turn.copy(body.rotation() as Quaternion));
  if (up.y < 0.5) return;
  const mass = body.mass();
  body.applyImpulse({ x: x * mass, y: -(up.x * x + up.z * z) / up.y * mass, z: z * mass }, true);
}

/** A push towards the edge of the road fades from the first of these to the second, in metres from the middle, so that nobody is shoved into the wall. */
const FADES = 3, EDGE = 4.8;
/** Counted where the car will be after so many seconds. */
const SOON = 0.5;

export function keepOnRoad({ x, z }: Flat, speed: Flat, { across, right }: { across: number; right: Flat }): Flat {
  const side = Math.sign(across), out = (x * right.x + z * right.z) * side;
  if (out <= 0) return { x, z };
  const at = Math.abs(across) + Math.max(0, (speed.x * right.x + speed.z * right.z) * side) * SOON;
  const less = out * side * (1 - Math.min(1, Math.max(0, (EDGE - at) / (EDGE - FADES))));
  return { x: x - right.x * less, z: z - right.z * less };
}
