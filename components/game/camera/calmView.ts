/** How fast the camera turns back to the way of the car, as a share of the rest per second. */
const RETURNS = 4;
const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** For players who want less motion: the camera keeps its heading while the car spins, and then turns gently back behind it. */
export class CalmView {
  private last: number | null = null;
  /** From the heading of the car to that of the camera. */
  private off = 0;
  private held = false;

  /** The heading that the camera takes, in radians. */
  step(heading: number, spins: boolean, dt: number): number {
    if (spins) {
      this.held = true;
      return (this.last ??= heading);
    }
    if (this.held) this.off = wrapped(this.last! - heading);
    this.held = false;
    this.off *= Math.exp(-RETURNS * Math.min(dt, 0.1));
    if (Math.abs(this.off) < 0.002) this.off = 0;
    return (this.last = this.off ? wrapped(heading + this.off) : heading);
  }

  /** The car was put somewhere. */
  clear() {
    this.last = null;
    this.off = 0;
    this.held = false;
  }
}
