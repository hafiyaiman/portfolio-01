/** On its side the car's roof points level (0), on its roof down (-1). */
const TIPPED = 0.35, TIPPED_FOR = 1;
/** Asked to go this long, all told, without getting this many metres away. */
const STUCK_FOR = 2.5, STUCK_REACH = 1;
/** Less gas than this may be holding the car on a hill. */
const PULLING = 0.5;
/** This far from the accident, on its wheels, the car drives again. */
const AWAY = 4;

type Place = { x: number; y: number; z: number };

/** Notices an accident the car cannot drive away from: it lies on its side or roof, or does not move with the gas down. */
export class CrashWatch {
  crashed = false;
  private tipped = 0;
  private stuck = 0;
  private from: Place | null = null;

  /** Call every physics step. `up` is how far the car's roof points upwards, 1 to -1. `gas` counts forwards and in reverse. */
  step({ x, y, z }: Place, up: number, gas: number, dt: number): boolean {
    this.from ??= { x, y, z };
    const { from } = this, moved = Math.hypot(x - from.x, y - from.y, z - from.z);
    this.tipped = up < TIPPED ? this.tipped + dt : 0;
    if (moved > (this.crashed ? AWAY : STUCK_REACH)) {
      this.from = { x, y, z };
      this.stuck = 0;
      if (up > TIPPED) this.crashed = false;
    } else if (gas > PULLING) this.stuck += dt;
    if (this.tipped > TIPPED_FOR || this.stuck > STUCK_FOR) this.crashed = true;
    return this.crashed;
  }

  /** The car was put somewhere. */
  clear() {
    this.crashed = false;
    this.tipped = this.stuck = 0;
    this.from = null;
  }
}
