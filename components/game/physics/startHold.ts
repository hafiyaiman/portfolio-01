type Triple = { x: number; y: number; z: number };
type Body = {
  translation(): Triple;
  linvel(): Triple;
  angvel(): Triple;
  setTranslation(at: Triple, wake: boolean): void;
  setLinvel(velocity: Triple, wake: boolean): void;
  setAngvel(velocity: Triple, wake: boolean): void;
};

/** The countdown is running. Read by CarController. */
export const startHold = { on: false };

/** Pins a car to the start line. Its engine, wheels and springs go on working. */
export class StartHold {
  private at: { x: number; z: number } | null = null;

  /** Call after the forces of a physics step were added and before the world moves. */
  step(body: Body) {
    const { x, y, z } = body.translation(), spin = body.angvel();
    this.at ??= { x, z };
    body.setTranslation({ x: this.at.x, y, z: this.at.z }, true);
    body.setLinvel({ x: 0, y: body.linvel().y, z: 0 }, true);
    body.setAngvel({ x: spin.x, y: 0, z: spin.z }, true);
  }

  release() {
    this.at = null;
  }
}
