/** Slower than this, in m/s, a car nobody drives is held where it is. */
const STANDING = 0.8;

/** Holds a car that was just put on the road, or that the driver stopped, until they use a pedal or the handbrake. */
export class ParkingBrake {
  private on = true;

  set(on: boolean) {
    this.on = on;
  }

  /** Brake to apply this step: full while parked, otherwise the driver's own. */
  step(touched: boolean, brake: number, speed: number) {
    if (touched) this.on = false;
    else if (speed < STANDING) this.on = true;
    return this.on ? 1 : brake;
  }
}
