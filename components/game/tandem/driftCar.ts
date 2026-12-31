// How a computer driver's car moves: a computed drifting car that keeps to what the S15 did in tests.
import type { Seen } from "./judge.ts";
import { clamp, FINISH, lineAt, placeOn, smooth, START, TO } from "./tandemLine.ts";

export type Other = Omit<Seen, "at" | "wheels">;
/** m/s2 and rad/s, measured with the S15 on the roof. */
export const LIMIT = { side: 8.6, gain: 3.3, brake: 4, launch: 5.7, twist: 1.6 };
const TOP = 21;

/** The speed at each place that the bends allow with this sideways pull, slowing down in time for them by `brake` m/s2. */
export function speedsFor(pull: number, brake = 4.5) {
  const step = 0.5, from = START - 24, count = Math.ceil((TO - from) / step) + 1;
  const speeds = Array.from({ length: count }, (_, i) => Math.min(TOP, Math.sqrt(pull / Math.max(Math.abs(lineAt(from + i * step).curve), 1e-4)) * 0.985));
  for (let i = count - 2; i >= 0; i--) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * brake * step));
  return (s: number) => { const at = clamp((s - from) / step, 0, count - 1), i = Math.min(count - 2, Math.floor(at)); return speeds[i] + (speeds[i + 1] - speeds[i]) * (at - i); };
}

type Extra = { /** Speed across the line in m/s. */ drifting: number; /** Metres per second that it gives way without turning. */ leanX?: number; leanZ?: number; /** Brakes as hard as it can. */ hard?: boolean };

export class DriftCar {
  x: number; z: number; vx = 0; vz = 0; yaw: number;
  /** Metres along the run and to the left of its line. */
  s: number; left: number;
  /** Pull along and across its way, in m/s2, and its angle in radians with the speed of that. */
  along = 0; across = 0; angle = 0; turning = 0;
  protected course: number;
  private readonly help: number;

  constructor(at: { x: number; z: number; yaw: number }, help: number) {
    this.x = at.x; this.z = at.z; this.yaw = this.course = at.yaw; this.help = help;
    const place = placeOn(at.x, at.z);
    this.s = place.s; this.left = place.left;
  }

  get speed() { return Math.hypot(this.vx, this.vz); }

  /** Its share of a bump, see nudge.ts. */
  push(x: number, z: number) { this.vx += x; this.vz += z; }

  /** What a car that runs wide of its aim has left of its speed: without that it stays outside, because all its grip goes into the bend. */
  protected tucked(aim: number, curve: number) { return clamp(1 - 0.05 * Math.max(0, (aim - this.left) * Math.sign(curve) - 0.3), 0.8, 1); }

  /** Moves on by the wished pull, as far as the tyres can give it, and turns towards the wished angle. */
  protected move(dt: number, along: number, across: number, slide: number, { drifting, leanX = 0, leanZ = 0, hard = false }: Extra) {
    // Once it stands behind the finish it is parked.
    if (this.s > FINISH && this.speed < 0.6) { this.vx = this.vz = this.along = this.across = this.turning = 0; return; }
    const v = this.speed, fx = Math.sin(this.course), fz = Math.cos(this.course);
    // Behind the finish it stops well before the end of the deck.
    if (this.s > FINISH) along = Math.min(along, 3 * (Math.sqrt(Math.max(0, 2 * 4 * (TO - 8 - this.s))) - v));
    // Beside the track something solid may stand, and in a slide the tail gets there first. No player sees it drive through that.
    const out = Math.abs(this.left) - lineAt(this.s).half + 1.3;
    if (out > 0) across -= Math.sign(this.left) * (out * 14 + Math.max(0, drifting * Math.sign(this.left)) * 5);
    // The way round the bend comes first, then speed.
    const most = LIMIT.side * this.help * (out > 0 ? 1.5 : 1), gripping = Math.abs(this.angle) < 0.17;
    across = clamp(across, -most, most);
    const spare = Math.sqrt(Math.max(0.06, 1 - (across / most) ** 2));
    along = clamp(along, -Math.max(hard ? 5.5 : 3, LIMIT.brake * (gripping ? 1.8 : 1) * spare), (gripping ? (v < 14 ? LIMIT.launch : 4.2) : LIMIT.gain) * spare);
    if (v < 0.6 && along < 0) along = 0;
    this.along = along; this.across = across;
    const pull = across * Math.min(1, v / 2);
    this.vx += (fx * along + fz * pull) * dt; this.vz += (fz * along - fx * pull) * dt;
    this.x += (this.vx + leanX) * dt; this.z += (this.vz + leanZ) * dt;
    const twist = clamp(49 * (slide * smooth((this.speed - 6.5) / 3) - this.angle) - 11.9 * this.turning, -14, 14);
    this.turning = clamp(this.turning + twist * dt, -LIMIT.twist, LIMIT.twist);
    this.angle += this.turning * dt;
    if (this.speed > 0.5) this.course = Math.atan2(this.vx, this.vz);
    this.yaw = this.course + this.angle;
  }
}
