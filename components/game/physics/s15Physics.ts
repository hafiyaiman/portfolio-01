import type { RapierRigidBody } from "@react-three/rapier";
import { clamp, engineBrakeTorque, mountsOf, Vehicle, type CarSpec, type PhysicsContext as Context, type VehicleInput } from "./vehicle.ts";

// Drift-spec S15: stripped interior, extended arms/spacers, coilover drop, chromoly flywheel.
// CG, inertia, balance and suspension/tire parameters are game-calibration estimates.
export const S15 = {
  mass: 1160,
  wheelbase: 2.5,
  frontTrack: 1.53,
  rearTrack: 1.51,
  radius: 0.31595,
  cgHeight: 0.47,
  frontWeight: 0.496,
  mountY: 0.02,
  inertia: { x: 1280, y: 1850, z: 450 },
  // Front: 8.5 kg/mm stiff ARB keeps nose flat. Rear: 6 kg/mm, soft ARB lets rear dig in.
  spring: [83400, 58900],
  compressionDamping: [3400, 2900],
  reboundDamping: [4400, 3700],
  antiRoll: [8500, 2500],
  minLength: 0.2,
  ratios: [3.626, 2.2, 1.541, 1.213, 1, 0.767],
  finalDrive: 4.08,
  reverseRatio: 3.437,
  wheelInertia: 0.9,
} satisfies CarSpec & Record<string, unknown>;
type Setup = {
  spec: CarSpec;
  /** Grip of the front and rear tires. */
  grip: [front: number, rear: number];
  /** How quickly the tires answer: the higher, the smaller the angle at which they hold best. */
  stiffness: number;
  /** Engine torque, as a share of the drift engine's. */
  power: number;
  /** How firmly the differential ties the rear wheels together, from 0 to 1. */
  locking: number;
  /** Height above the road, in meters, where the suspension passes side forces to the body. */
  rollCenter: number;
  /** For driving on grip: the front tires' best slip angle in radians, where the steering stops, and the share of
   *  the rear tires' grip that the engine may ask for. The easier settings also corner harder than the tires really
   *  can, as in the S70. Pro leaves all of it off, and a drift car never has it. */
  hold?: { angle: number; drive: number; cornering: { arcade: number; sport: number } };
};
export const S15_SETUPS = {
  /** The street car: 250 PS, full interior, softer springs, road tires. */
  stock: {
    spec: { ...S15, mass: 1315, inertia: { x: 1460, y: 2050, z: 500 }, spring: [38000, 33000], compressionDamping: [2500, 2100], reboundDamping: [3800, 3200], antiRoll: [11000, 4000] },
    grip: [0.98, 1.04], stiffness: 11, power: 0.74, locking: 0.3, rollCenter: 0.05, hold: { angle: 0.14, drive: 0.95, cornering: { arcade: 1.28, sport: 1.15 } },
  },
  /** For grip on Genting: stiff coilovers, soft tires, the big turbo. The rear still pushes, and can still step out. */
  modded: {
    spec: { ...S15, mass: 1210, inertia: { x: 1340, y: 1900, z: 465 }, spring: [70000, 58000], compressionDamping: [3500, 3100], reboundDamping: [5200, 4600], antiRoll: [14000, 5000] },
    grip: [1.25, 1.36], stiffness: 16, power: 1, locking: 0.5, rollCenter: 0.2, hold: { angle: 0.1, drive: 0.9, cornering: { arcade: 1.25, sport: 1.15 } },
  },
  drift: { spec: S15, grip: [0.94, 0.94], stiffness: 10, power: 1, locking: 1, rollCenter: 0 },
} satisfies Record<string, Setup>;
export type S15Setup = keyof typeof S15_SETUPS;
export const S15_WHEELS = mountsOf(S15);
export const S15_STATIC_LENGTH = S15.cgHeight + S15.mountY - S15.radius;

export function lateralGrip(angle: number, load: number, grip = 0.94, stiffness = 10) {
  // Pacejka Magic Formula: Fy = D · sin(C · atan(B·α − E·(B·α − atan(B·α))))
  // B=stiffness (cornering), C=1.5 (shape), D=peak, E=0.5 (post-peak curvature).
  // Peak grip at ~8°; smooth post-peak decline to ~85% at 70° covers the full drift band.
  const D = load * grip;
  const x = stiffness * angle;
  return -(D * Math.sin(1.5 * Math.atan(x - 0.5 * (x - Math.atan(x)))));
}

/** SR20DET drift-spec: Garrett GT2871R / G25-550 calibration — quick spool, flat mid-range. */
export function turboEngine(
  boost: number,
  rpm: number,
  throttle: number,
  shifting: boolean,
  grounded: number,
  dt: number,
) {
  // Spool zone 3,200–4,200 RPM: narrower ramp = quicker on-boost snap like a small ball-bearing turbo.
  const spool = clamp((rpm - 3200) / 1000, 0, 1);
  const load = throttle * (shifting ? 0.25 : 1) * (grounded >= 2 ? 1 : 0.2);
  const target = 1.0 * spool * load; // Gauge pressure in bar; wastegate target 1.0 bar.
  const pressure =
    boost +
    (target - boost) * (1 - Math.exp(-dt / (target > boost ? 0.45 : 0.18)));
  const baseTorque = 165 + 30 * Math.exp(-(((rpm - 4600) / 2600) ** 2));
  return {
    boost: clamp(pressure, 0, 1),
    torque: rpm > 7900 ? 0 : baseTorque * (1 + pressure * 0.9),
  };
}

export function gearForSpeed(speed: number, current: number) {
  const gear = clamp(current, 1, 6);
  const rpm =
    (((Math.abs(speed) / S15.radius) * 60) / (2 * Math.PI)) *
    S15.ratios[gear - 1] *
    S15.finalDrive;
  if (rpm > 6600 && gear < 6) return gear + 1;
  if (gear > 1) {
    const downRpm = (rpm * S15.ratios[gear - 2]) / S15.ratios[gear - 1];
    if (rpm < 3000 && downRpm < 5600) return gear - 1;
  }
  return gear;
}

export function rpmForSpeed(
  speed: number,
  gear: number,
  throttle: number,
  grounded: number,
) {
  if (gear === 0) return 950 + throttle * (7600 - 950);
  const ratio =
    gear === -1 ? S15.reverseRatio : S15.ratios[clamp(gear, 1, 6) - 1];
  const coupled =
    (((Math.abs(speed) / S15.radius) * 60) / (2 * Math.PI)) *
    ratio *
    S15.finalDrive;
  return clamp(
    Math.max(950, coupled) +
      (grounded === 0
        ? throttle * 5000
        : throttle * Math.max(0, 1 - Math.abs(speed) / 8) * 1400),
    950,
    7600,
  );
}

/** Shared by the game and headless Rapier tests; no React state or visual dependencies. */
export class S15Vehicle extends Vehicle {
  readonly driven = [2, 3];
  readonly forwardGears = S15.ratios.length;
  private readonly setup: Setup;
  /** How far full steering has eased the engine off. */
  private tuck = 0;
  constructor(setup: S15Setup = "drift") {
    super(S15_SETUPS[setup].spec);
    this.setup = S15_SETUPS[setup];
  }

  rest() {
    super.rest();
    this.tuck = 0;
  }

  nextGear(speed: number, current: number) {
    return gearForSpeed(speed, current);
  }

  step(
    body: RapierRigidBody,
    world: Context["world"],
    rapier: Context["rapier"],
    input: VehicleInput,
    dt: number,
  ) {
    this.read(body);
    const { setup, spec } = this;
    const level = input.assistLevel ?? "sport";
    const hold = level === "pro" ? undefined : setup.hold;
    const cornering = hold && level !== "pro" ? hold.cornering[level] : 1;
    // In any tight, slow turn the tail runs inside the nose, which is no slide yet. A drift car may take it for one.
    const counter = input.steer * this.beta > 0 && this.forwardSpeed > 5 && (!hold || Math.abs(this.beta) > 0.15);

    let lock: number;
    let desired: number;
    let steerSpeed: number;

    if (level === "pro") {
      // PRO (Simulation / Raw): Direct 1:1 mechanical rack, full ~57° angle kit lock, zero assists
      lock = 1.0;
      desired = clamp(input.steer * lock, -1.0, 1.0);
      steerSpeed = 12.0; // Instantaneous mechanical rack response
    } else if (level === "arcade") {
      // ARCADE (Beginner / Casual): Smooth slew rate, speed-damped lock, and active drift-catch assist
      const gripLock = Math.min(
        1.0,
        (S15.wheelbase * 2.2) / (this.speed * 0.85 + 4.0),
      );
      lock = counter
        ? Math.min(1.0, gripLock + Math.abs(this.beta) * 1.2 + 0.3)
        : Math.min(1.0, gripLock + Math.abs(this.beta) * 0.6);
      const driftAssist = counter
        ? this.beta * 0.28
        : Math.abs(this.beta) > 0.35
          ? this.beta * 0.18
          : 0;
      desired = clamp(input.steer * lock + driftAssist, -1.0, 1.0);
      steerSpeed = counter
        ? 6.5
        : Math.abs(desired) < Math.abs(this.steer)
          ? 5.0
          : 3.8;

      // Mild yaw damping if sliding past 40° to catch runaway 360° spinouts
      if (Math.abs(this.beta) > 0.7 && this.forwardSpeed > 3) {
        body.applyTorqueImpulse(
          this.impulse
            .copy(this.up)
            .multiplyScalar(-this.angular.y * spec.inertia.y * 0.08),
          true,
        );
      }
    } else {
      // SPORT (Enthusiast / Default): Quick-rack (7.5–10 rad/s), wide angle-kit, natural countersteer
      const gripLock = Math.min(
        1.0,
        (S15.wheelbase * 3.2) / (this.speed * 0.65 + 4.5),
      );
      lock = counter
        ? Math.min(1.0, gripLock + Math.abs(this.beta) * 1.0 + 0.25)
        : Math.min(1.0, gripLock + Math.abs(this.beta) * 0.8);
      desired = clamp(
        input.steer * lock + (counter ? this.beta * 0.12 : 0),
        -1.0,
        1.0,
      );
      steerSpeed = counter
        ? 10.0
        : Math.abs(desired) < Math.abs(this.steer)
          ? 9.0
          : 7.5;
    }

    if (hold && this.forwardSpeed > 2 && this.wheels[0].contact && this.wheels[1].contact) {
      // The faster the car, the less lock it needs. Turned past the angle where they hold best, the front tires only
      // push wide. A key is all or nothing, so turning in takes a moment and a short tap is a small correction.
      const caught = counter ? clamp(Math.abs(this.beta) - 0.1, 0, 0.25) : 0;
      const useful = Math.min(lock, (spec.wheelbase * 13 * setup.grip[0] * this.surface * cornering) / this.speed ** 2 + 0.045 + caught);
      desired = input.steer * useful;
      const slip = (this.wheels[0].slip + this.wheels[1].slip) / 2, most = hold.angle + 0.5 / this.speed;
      desired = clamp(desired, Math.min(0, slip + this.steer - most), Math.max(0, slip + this.steer + most));
      steerSpeed = useful / (Math.abs(desired) > Math.abs(this.steer) && desired * this.steer >= 0 ? 0.5 : 0.15);
    }
    this.steer += clamp(
      desired - this.steer,
      -steerSpeed * dt,
      steerSpeed * dt,
    );
    this.suspend(body, world, rapier);
    const lifted = level === "pro" ? 0 : this.lifted();

    const ratio =
      input.gear === 0 ? 0 : input.gear === -1
        ? S15.reverseRatio
        : S15.ratios[clamp(input.gear, 1, 6) - 1];
    const engineSpeed = Math.max(
      950,
      (Math.abs((this.wheels[2].omega + this.wheels[3].omega) / 2) *
        ratio *
        S15.finalDrive *
        60) /
        (2 * Math.PI),
    );
    const engine = turboEngine(
      this.boost,
      engineSpeed,
      input.throttle,
      input.shifting,
      this.grounded,
      dt,
    );
    this.boost = engine.boost;
    const engineTorque = engine.torque * setup.power;
    const reverseLimit =
      input.direction === -1
        ? clamp(1 - Math.max(0, -this.forwardSpeed) / 8, 0, 1)
        : 1;
    const tight = hold ? clamp((Math.abs(input.steer) - 0.55) / 0.35, 0, 1) * clamp((this.forwardSpeed - 9) / 5, 0, 1) : 0;
    this.tuck = Math.min(tight, this.tuck + 2.5 * dt);
    const driveTorque =
      (input.throttle * (1 - 0.8 * this.tuck) *
        input.direction *
        engineTorque *
        ratio *
        S15.finalDrive *
        0.87 *
        reverseLimit *
        (input.shifting ? 0.2 : 1)) /
      2;

    // 2-way LSD / spool: equal angular velocity on both rear wheels under throttle AND lift.
    // Inside and outside tires are forced through different arc lengths → both exceed slip limit
    // together, creating the predictable symmetric rear break-out that defines drift initiation.
    if (!input.handbrake) {
      const avgRearOmega = (this.wheels[2].omega + this.wheels[3].omega) / 2;
      this.wheels[2].omega += (avgRearOmega - this.wheels[2].omega) * setup.locking;
      this.wheels[3].omega += (avgRearOmega - this.wheels[3].omega) * setup.locking;
    }

    this.wheels.forEach((wheel, i) => {
      const rear = i >= 2;
      const handbrake = rear && input.handbrake;
      wheel.grip +=
        ((handbrake ? 0.42 : setup.grip[rear ? 1 : 0]) * this.surface - wheel.grip) * (1 - Math.exp(-dt / 0.12));
      let torque = rear ? driveTorque + engineBrakeTorque(input, wheel.omega, ratio * S15.finalDrive, 950) : 0;
      if (hold && rear) {
        const side = lateralGrip(wheel.slip, 1, 1, setup.stiffness);
        const most = wheel.load * wheel.grip * spec.radius * hold.drive * Math.sqrt(Math.max(0.2, 1 - side * side));
        torque = clamp(torque, -most, most);
      }
      if (!wheel.contact || wheel.load < 1) {
        wheel.omega = clamp(
          wheel.omega + (torque / S15.wheelInertia) * dt,
          -300,
          300,
        );
        return;
      }
      body.applyImpulseAtPoint(
        this.impulse.copy(wheel.normal).multiplyScalar(wheel.load * dt),
        wheel.point,
        true,
      );
      wheel.forward
        .copy(this.forward)
        .applyAxisAngle(this.up, rear ? 0 : this.steer);
      wheel.forward
        .addScaledVector(wheel.normal, -wheel.forward.dot(wheel.normal))
        .normalize();
      wheel.right.crossVectors(wheel.normal, wheel.forward).normalize();
      const longitudinal = wheel.velocity.dot(wheel.forward);
      const lateral = wheel.velocity.dot(wheel.right);
      const slip = Math.atan2(lateral, Math.max(Math.abs(longitudinal), 1.5));
      wheel.slip = slip;
      let fy = lateralGrip(slip, wheel.load, wheel.grip, setup.stiffness);
      const predictedOmega = wheel.omega + (torque * dt) / S15.wheelInertia;
      const stiffness = 10 * wheel.load;
      // Implicit longitudinal-slip step avoids wheel-inertia oscillation near zero speed.
      let fx =
        (stiffness * (S15.radius * predictedOmega - longitudinal)) /
        (Math.max(Math.abs(longitudinal), 2) +
          (stiffness * S15.radius ** 2 * dt) / S15.wheelInertia);
      const brakeInput =
        typeof input.braking === "number"
          ? clamp(input.braking, 0, 1)
          : input.braking
            ? 1
            : 0;
      const isBraking = brakeInput > 0 || handbrake;
      let bite = 1;
      if (isBraking) {
        if (brakeInput > 0 && !handbrake) bite = this.brakeBite();
        const maxBrake =
          brakeInput > 0 ? (rear ? 3200 : 5000) * brakeInput * bite : 3500;
        let most = maxBrake;
        if (hold && !handbrake) {
          // More brake for the axle that carries more, and never what the tire needs to hold the car in the bend.
          const [a, b, c, d] = this.wheels, side = lateralGrip(slip, 1, 1, setup.stiffness);
          if (rear) most = 5000 * brakeInput * bite * clamp((c.load + d.load) / Math.max(1, a.load + b.load), 0.1, 1);
          most = Math.min(most, wheel.load * wheel.grip * bite * Math.sqrt(Math.max(0.1, 1 - side * side)));
        }
        fx = -clamp((longitudinal * spec.mass) / (4 * dt), -most, most);
      }
      const limit = wheel.grip * wheel.load;
      const scale = Math.min(1, limit / Math.max(0.001, Math.hypot(fx / bite, fy)));
      fx *= scale;
      fy *= scale * (rear ? 1 + (cornering - 1) * 1.25 : isBraking ? 1 : cornering); // Braking lifts the tail, so the nose may not turn in harder then.
      if (isBraking) wheel.omega = handbrake ? 0 : longitudinal / S15.radius;
      else
        wheel.omega = clamp(
          predictedOmega - (fx * S15.radius * dt) / S15.wheelInertia,
          -300,
          300,
        );
      // Mild rolling resistance is separate from slip force and opposes travel.
      fx -= clamp(longitudinal * 30, -wheel.load * 0.012, wheel.load * 0.012);
      body.applyImpulseAtPoint(this.impulse.copy(wheel.forward).multiplyScalar(fx * dt), wheel.point, true);
      body.applyImpulseAtPoint(
        this.impulse.copy(wheel.right).multiplyScalar(fy * dt),
        this.sidePoint(wheel, setup.rollCenter, lifted),
        true,
      );
      this.tireSlip +=
        clamp(
          (Math.abs(lateral) +
            Math.abs(S15.radius * wheel.omega - longitudinal) * 0.3) /
            9,
          0,
          1,
        ) / 4;
    });
    // Modest yaw-only assistance; no roll/pitch locks or artificial upright torque.
    if (this.grounded >= 3 && counter) {
      const assist = clamp(
        this.beta * 600 - this.angular.dot(this.up) * 220,
        -450,
        450,
      );
      body.applyTorqueImpulse(
        this.impulse.copy(this.up).multiplyScalar(assist * dt),
        true,
      );
    }
    // High-caster self-aligning torque (~8° caster): tilted kingpin axis creates a continuous
    // restoring yaw moment proportional to front load × slip angle. Causes steering to naturally
    // whip into countersteer the moment the rear slides — no driver input required.
    if (this.grounded >= 2 && this.speed > 3) {
      const frontLoad = this.wheels[0].load + this.wheels[1].load;
      const satTorque = -this.beta * 0.05 * frontLoad;
      body.applyTorqueImpulse(
        this.impulse.copy(this.up).multiplyScalar(satTorque * dt),
        true,
      );
    }
    body.applyImpulse(
      this.impulse.copy(this.velocity).multiplyScalar(-0.42 * this.speed * dt),
      true,
    );
    const targetRpm = Math.max(
      rpmForSpeed(this.forwardSpeed, input.gear, input.throttle, this.grounded),
      Math.min(engineSpeed, 7600),
    );
    this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-12 * dt));
  }
}
