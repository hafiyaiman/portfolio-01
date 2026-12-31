// The light bump when the doors of a tandem pair touch. Each browser gives it to its own car only.
import { between, slipOf, type Seen } from "./judge.ts";
import { clamp } from "./tandemLine.ts";

/** At most this much speed in m/s from one touch, how fast it comes back in m/s2, and how hard it pushes in m/s2. It turns the course of a drifting car by 4 degrees at most. */
export const NUDGE = { most: 0.9, back: 0.6, hardest: 4 };
/** From this slide on, in degrees, nothing may turn the car farther. */
const DEEP_SLIDE = 50;

type Car = Omit<Seen, "at" | "wheels">;

export class Nudge {
  touching = false;
  /** 0 to 1, for the sparks and the sound. */
  strength = 0;
  /** Where the bodies meet, and the way from the partner to this car. */
  point = { x: 0, z: 0 };
  way = { x: 0, z: 0 };
  /** Counts every new touch. */
  touches = 0;
  private store = NUDGE.most;

  rest() { this.touching = false; this.strength = 0; this.store = NUDGE.most; }

  /** The change of speed for this step, or null. `blocked` says whether something solid is close on that side. */
  step(own: Car, partner: Car, dt: number, blocked: (x: number, z: number) => boolean): { x: number; z: number } | null {
    this.store = Math.min(NUDGE.most, this.store + NUDGE.back * dt);
    if (Math.hypot(own.x - partner.x, own.z - partner.z) > 6) { this.touching = false; this.strength = 0; return null; }
    const { gap, nx, nz } = between(own, partner), touching = gap <= (this.touching ? 0.06 : 0);
    if (touching && !this.touching) this.touches++;
    this.touching = touching;
    const closing = Math.max(0, (partner.vx - own.vx) * nx + (partner.vz - own.vz) * nz);
    this.strength = touching ? clamp(0.35 + closing / 3, 0, 1) : 0;
    if (!touching) return null;
    this.way = { x: nx, z: nz };
    this.point = { x: (own.x + partner.x) / 2, z: (own.z + partner.z) / 2 };
    const push = Math.min(this.store, dt * clamp(-20 * gap + 3 * closing, 0, NUDGE.hardest));
    if (push <= 0 || blocked(nx, nz)) return null;
    const slip = Math.abs(slipOf(own));
    if (slip > DEEP_SLIDE && Math.abs(slipOf({ ...own, vx: own.vx + nx * push, vz: own.vz + nz * push })) > slip) return null;
    this.store -= push;
    return { x: nx * push, z: nz * push };
  }
}
