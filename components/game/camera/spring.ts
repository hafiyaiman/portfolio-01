/** Follows a target as fast as it can without swinging past it. The same at every frame rate. */
export class Spring {
  value: number;
  speed = 0;
  constructor(value = 0) { this.value = value; }

  /** `stiffness` is in 1/s: after 5 / stiffness seconds it is all but there. */
  to(target: number, stiffness: number, dt: number) {
    const t = Math.min(dt, 0.1), off = this.value - target, push = this.speed + stiffness * off, left = Math.exp(-stiffness * t);
    this.value = target + (off + push * t) * left;
    this.speed = (this.speed - stiffness * push * t) * left;
    return this.value;
  }

  set(value: number) {
    this.value = value;
    this.speed = 0;
  }
}
