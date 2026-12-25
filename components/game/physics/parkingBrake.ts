/** Holds a car that was just put on the road until the driver does something. */
export class ParkingBrake {
  private on = true;

  set(on: boolean) {
    this.on = on;
  }

  /** Brake to apply this step: full while parked, otherwise the driver's own. */
  step(touched: boolean, brake: number) {
    if (touched) this.on = false;
    return this.on ? 1 : brake;
  }
}
