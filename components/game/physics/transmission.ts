import { resolveDrive, type DirectionState } from "./driveDirection.ts";
import { clamp, type Vehicle } from "./vehicle.ts";

type Powertrain = Pick<Vehicle, "forwardSpeed" | "speed" | "grounded" | "forwardGears" | "nextGear" | "shift">;
type Drive = Pick<ReturnType<typeof resolveDrive>, "direction" | "throttle" | "braking" | "brakeAmount">;
export type GearShift = -1 | 0 | 1;

export class Transmission {
  gear = 1;
  private cooldown = 0;
  private direction: DirectionState = { direction: 1, stoppedFor: 0 };

  rest() {
    this.gear = 1;
    this.cooldown = 0;
    this.direction = { direction: 1, stoppedFor: 0 };
  }

  isShifting({ wait, gap }: Vehicle["shift"]) {
    return this.cooldown > wait - gap;
  }

  step(vehicle: Powertrain, pedals: { throttle: number; brake: number }, manual: boolean, request: GearShift, waiting: boolean, dt: number): Drive {
    const { speed, forwardSpeed, grounded, shift } = vehicle;
    const { throttle, brake } = pedals;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (manual) {
      if (request && !waiting) {
        const next = clamp(this.gear + request, -1, vehicle.forwardGears);
        // Engage reverse only when nearly stopped, and do not drive forward while rolling backwards.
        if (next !== this.gear && (next !== -1 || speed < 0.65) && (next !== 1 || forwardSpeed >= -0.65)) {
          this.gear = next;
          this.cooldown = shift.wait;
        }
      }
      const direction = this.gear === -1 ? -1 : 1;
      this.direction = { direction, stoppedFor: 0 };
      const braking = brake > 0.05;
      return { direction, throttle: braking ? 0 : throttle, braking, brakeAmount: braking ? brake : 0 };
    }

    const drive = resolveDrive(this.direction, throttle, brake, forwardSpeed, speed, dt);
    this.direction = drive;
    if (drive.direction === -1) this.gear = -1;
    else if (this.gear <= 0) {
      this.gear = 1;
      this.cooldown = shift.wait;
    }
    if (drive.direction === 1 && this.cooldown === 0 && grounded >= 3) {
      const next = waiting ? 1 : vehicle.nextGear(speed, this.gear, drive.throttle);
      if (next !== this.gear) {
        this.gear = next;
        this.cooldown = shift.wait;
      }
    }
    return drive;
  }
}
