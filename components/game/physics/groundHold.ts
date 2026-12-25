type Velocity = { x: number; y: number; z: number };
type Body = {
  linvel(): Velocity;
  angvel(): Velocity;
  setLinvel(velocity: Velocity, wake: boolean): void;
  setAngvel(velocity: Velocity, wake: boolean): void;
  setGravityScale(scale: number, wake: boolean): void;
};

const ZERO = { x: 0, y: 0, z: 0 };

/** Freezes the car while the ground under it is still loading. */
export class GroundHold {
  private stored: { linear: Velocity; angular: Velocity } | null = null;
  private readySteps = 0;

  /** Call before each physics step. True means the car must not be simulated. */
  step(body: Body, ready: boolean) {
    if (!this.stored) {
      if (ready) return false;
      this.stored = { linear: body.linvel(), angular: body.angvel() };
      body.setGravityScale(0, true);
    }
    this.readySteps = ready ? this.readySteps + 1 : 0;
    // New colliders become visible to the wheel raycasts one world step later.
    if (this.readySteps < 2) {
      body.setLinvel(ZERO, true);
      body.setAngvel(ZERO, true);
      return true;
    }
    const { linear, angular } = this.stored;
    this.stored = null;
    this.readySteps = 0;
    body.setGravityScale(1, true);
    body.setLinvel(linear, true);
    body.setAngvel(angular, true);
    return false;
  }

  /** The car was placed somewhere else: keep its new motion, not the old one. */
  moved(body: Body) {
    if (this.stored)
      this.stored = { linear: body.linvel(), angular: body.angvel() };
  }
}
