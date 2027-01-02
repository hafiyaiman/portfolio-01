import { Quaternion, Vector3 } from "three";
import type { CarState } from "./protocol.ts";
import { since } from "./serverClock.ts";

export type Pose = { position: Vector3; rotation: Quaternion; velocity: Vector3; spin: Vector3 };
export const newPose = (): Pose => ({ position: new Vector3(), rotation: new Quaternion(), velocity: new Vector3(), spin: new Vector3() });

const KEPT = 12;
/** Seconds a car is predicted past its last packet. */
const LONGEST_GUESS = 0.4;
/** m/s² and rad/s². */
const STRONGEST_PULL = 15, STRONGEST_TWIST = 12;
/** Slower than this, in m/s, a car that braked stands. */
const STANDS = 0.5;
/** Milliseconds. */
export const SILENT_AFTER = 3000;
/** A car this close is drawn where it is now, a far one FAR_DELAY ms late, which is smoother. */
const NEAR = 20, FAR = 60, FAR_DELAY = 150;
const CORRECTION_TIME = 0.12;
const SNAP = 5;

const from = new Vector3(), to = new Vector3(), pull = new Vector3(), twist = new Vector3(), axis = new Vector3();
const turn = new Quaternion(), end = new Quaternion(), still = new Quaternion();
const old = newPose();

/** `stops`: a car that brakes comes to a stop, and is not guessed to roll back. */
function predict(history: CarState[], time: number, out: Pose, stops: boolean, traffic: boolean) {
  let i = history.length - 1;
  while (i >= 0 && since(time, history[i].time) < 0) i--;
  const a = history[Math.max(i, 0)], b = history[i + 1];
  out.position.fromArray(a.position);
  out.rotation.fromArray(a.rotation);
  out.velocity.fromArray(a.velocity);
  out.spin.fromArray(a.spin);
  if (i < 0) return;

  if (b) {
    const span = since(b.time, a.time) / 1000, s = since(time, a.time) / 1000 / span;
    from.copy(out.velocity);
    to.fromArray(b.velocity);
    // Cubic Hermite through both places and speeds.
    const s2 = s * s, s3 = s2 * s;
    out.position.multiplyScalar(2 * s3 - 3 * s2 + 1).addScaledVector(from, (s3 - 2 * s2 + s) * span)
      .addScaledVector(axis.fromArray(b.position), 3 * s2 - 2 * s3).addScaledVector(to, (s3 - s2) * span);
    out.velocity.lerp(to, s);
    out.spin.lerp(axis.fromArray(b.spin), s);
    out.rotation.slerp(end.fromArray(b.rotation), s);
    return;
  }

  if (a.status !== "driving") return;
  const silent = since(time, a.time) / 1000, t = Math.min(silent, LONGEST_GUESS), before = history[i - 1];
  const span = before ? since(a.time, before.time) / 1000 : 0;
  pull.set(0, 0, 0);
  twist.set(0, 0, 0);
  if (before && span > 0 && span < 0.5) {
    pull.copy(out.velocity).sub(from.fromArray(before.velocity)).divideScalar(span).clampLength(0, STRONGEST_PULL);
    if (traffic) {
      // AI snapshots usually carry zero spin, even when their road heading is turning.
      turn.copy(out.rotation).multiply(end.fromArray(before.rotation).invert()).normalize();
      const length = Math.hypot(turn.x, turn.y, turn.z), sign = turn.w < 0 ? -1 : 1;
      const speed = Math.min(4, 2 * Math.atan2(length, Math.abs(turn.w)) / span);
      if (length > 1e-6) out.spin.set(turn.x, turn.y, turn.z).multiplyScalar(sign * speed / length);
    } else twist.copy(out.spin).sub(from.fromArray(before.spin)).divideScalar(span).clampLength(0, STRONGEST_TWIST);
  }
  let moves = t;
  if (stops) {
    const slows = -pull.dot(out.velocity);
    if (out.velocity.length() < STANDS && before && pull.dot(from.fromArray(before.velocity)) < 0) moves = 0;
    else if (slows > 0) moves = Math.min(t, out.velocity.lengthSq() / slows);
  }
  out.position.addScaledVector(out.velocity, moves).addScaledVector(pull, moves * moves / 2);
  out.spin.addScaledVector(twist, t / 2);
  const speed = out.spin.length();
  if (speed > 1e-6) out.rotation.premultiply(turn.setFromAxisAngle(axis.copy(out.spin).divideScalar(speed), speed * t));
  if (silent >= LONGEST_GUESS) out.spin.set(0, 0, 0);
  if (silent >= LONGEST_GUESS || moves < t) out.velocity.set(0, 0, 0);
  else out.velocity.addScaledVector(pull, t);
  if (silent < LONGEST_GUESS) out.spin.addScaledVector(twist, t / 2);
}

/** One remote car: keeps its latest packets and says where to draw it. */
export class RemoteTrack {
  latest: CarState | null = null;
  /** Counts jumps, so effects can break their lines. */
  jumps = 0;
  private history: CarState[] = [];
  private previous: CarState[] | null = null;
  private delay: number | null = null;
  private offset = new Vector3();
  private turned = new Quaternion();
  private readonly traffic: boolean;

  constructor(traffic = false) { this.traffic = traffic; }

  push(state: CarState) {
    const latest = this.latest;
    if (latest) {
      const jumped = state.teleport !== latest.teleport;
      if (since(state.time, latest.time) <= 0) {
        // The socket keeps order, so a changed status is news even in the same millisecond.
        if (!jumped && state.status === latest.status) return;
        state = { ...state, time: latest.time };
        if (!jumped) {
          this.previous ??= this.history.slice();
          this.history[this.history.length - 1] = state;
          this.latest = state;
          return;
        }
      }
      if (jumped) {
        this.jumps++;
        this.history = [];
        this.previous = null;
        this.offset.set(0, 0, 0);
        this.turned.identity();
      } else this.previous ??= this.history.slice();
    }
    this.latest = state;
    this.history.push(state);
    if (this.history.length > KEPT) this.history.shift();
  }

  /** Call once per frame: it moves the delay and the correction on. False means nothing to draw. */
  sample(serverNow: number, distance: number, dt: number, out: Pose, stops = false): boolean {
    const latest = this.latest;
    if (!latest) return false;
    const wanted = FAR_DELAY * Math.min(1, Math.max(0, (distance - NEAR) / (FAR - NEAR)));
    this.delay = this.delay === null ? wanted : this.delay + Math.min(50 * dt, Math.max(-50 * dt, wanted - this.delay));
    const time = serverNow - this.delay;
    predict(this.history, time, out, stops, this.traffic);

    const left = Math.exp(-dt / CORRECTION_TIME);
    this.offset.multiplyScalar(left);
    this.turned.slerp(still, 1 - left);
    if (this.previous) {
      // What was drawn stays, and its difference to the new prediction fades.
      predict(this.previous, time, old, stops, this.traffic);
      this.offset.add(old.position).sub(out.position);
      this.turned.multiply(old.rotation).multiply(end.copy(out.rotation).invert());
      if (this.offset.length() > SNAP) {
        this.offset.set(0, 0, 0);
        this.turned.identity();
      }
      this.previous = null;
    }
    out.position.add(this.offset);
    out.rotation.premultiply(this.turned).normalize();
    return this.onRoad(serverNow);
  }

  /** False in the workshop, with the window hidden, or after a lost connection. */
  onRoad(serverNow: number): boolean {
    if (this.latest?.status === "driving") return since(serverNow, this.latest.time) <= SILENT_AFTER;
    return this.latest?.status === "paused";
  }
}
