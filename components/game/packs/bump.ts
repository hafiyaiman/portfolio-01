import type { RapierRigidBody } from "@react-three/rapier";
import { Quaternion, Vector3 } from "three";
import type { Car } from "../garage/cars.ts";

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
/** Farther apart in height they are not on the same road. */
const HIGH = 1.2;
/** The bodies are this much rounder and wider than the blocks that hit walls. */
const ROUND = 0.05;

/** A car seen from above. */
export type Box = { x: number; y: number; z: number; /** The way it faces. */ ax: number; az: number; vx: number; vz: number; wide: number; long: number };
type Flat = { x: number; z: number };
type Shape = { floor: Pick<Car["floor"], "half">; middle: number };

const ahead = new Vector3(), up = new Vector3(), turn = new Quaternion();

export function boxOf(at: { x: number; y: number; z: number }, rotation: { x: number; y: number; z: number; w: number }, speed: Flat, { floor: { half }, middle }: Shape): Box {
  ahead.set(0, 0, 1).applyQuaternion(turn.copy(rotation as Quaternion));
  const flat = Math.hypot(ahead.x, ahead.z) || 1;
  return { x: at.x + ahead.x * middle, y: at.y, z: at.z + ahead.z * middle, ax: ahead.x / flat, az: ahead.z / flat, vx: speed.x, vz: speed.z, wide: half[0] + ROUND, long: half[2] + ROUND };
}

/** How deep two cars are in each other, and the shortest way out for the first. Null when they do not touch. */
export function touch(a: Box, b: Box): (Flat & { depth: number }) | null {
  if (Math.abs(a.y - b.y) > HIGH) return null;
  const dx = a.x - b.x, dz = a.z - b.z, along = Math.abs(a.ax * b.ax + a.az * b.az), across = Math.abs(a.ax * b.az - a.az * b.ax);
  let best: (Flat & { depth: number }) | null = null;
  for (const [one, two] of [[a, b], [b, a]]) for (const side of [false, true]) {
    const x = side ? one.az : one.ax, z = side ? -one.ax : one.az, apart = dx * x + dz * z;
    const depth = (side ? one.wide : one.long) + (side ? two.wide * along + two.long * across : two.long * along + two.wide * across) - Math.abs(apart);
    if (depth <= 0) return null;
    // Both games have to choose the same way when two are as short.
    if (!best || depth < best.depth - 1e-6) best = apart < 0 ? { x: -x, z: -z, depth } : { x, z, depth };
  }
  return best;
}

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
