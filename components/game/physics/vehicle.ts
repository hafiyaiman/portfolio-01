import { Quaternion, Vector3 } from "three";
import { CHASE_BODY_GROUP } from "../chase/chaseBodies.ts";
import type { RapierRigidBody, useRapier } from "@react-three/rapier";

export type PhysicsContext = ReturnType<typeof useRapier>;
export const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/** In a straight line the brake pedal pulls this much harder than the tires really could. */
const BRAKE_BITE = 0.07;

/** Share of the load that has moved to the wheels of one side when the others are about to leave the road. */
const LIFTING = 0.9;

/** Sizes, weights and springs of a car. Pairs are front, then rear. */
export type CarSpec = {
  mass: number;
  wheelbase: number;
  frontTrack: number;
  rearTrack: number;
  /** Of the wheels. */
  radius: number;
  cgHeight: number;
  /** Share of the weight on the front wheels. */
  frontWeight: number;
  mountY: number;
  inertia: { x: number; y: number; z: number };
  spring: number[];
  compressionDamping: number[];
  reboundDamping: number[];
  antiRoll: number[];
  minLength: number;
};
/** Where the wheels hang, from the middle of the mass: front pair, then rear pair. */
export const mountsOf = (spec: CarSpec) => [
  [-spec.frontTrack / 2, spec.mountY, spec.wheelbase * (1 - spec.frontWeight)],
  [spec.frontTrack / 2, spec.mountY, spec.wheelbase * (1 - spec.frontWeight)],
  [-spec.rearTrack / 2, spec.mountY, -spec.wheelbase * spec.frontWeight],
  [spec.rearTrack / 2, spec.mountY, -spec.wheelbase * spec.frontWeight],
] as const;
export const staticLengthOf = (spec: CarSpec) => spec.cgHeight + spec.mountY - spec.radius;
const restOf = (spec: CarSpec) =>
  spec.spring.map(
    (k, axle) =>
      staticLengthOf(spec) +
      (spec.mass * 9.81 * (axle === 0 ? spec.frontWeight : 1 - spec.frontWeight)) / (2 * k),
  );

export type VehicleInput = {
  steer: number;
  throttle: number;
  direction: 1 | -1;
  braking: boolean | number;
  handbrake: boolean;
  gear: number;
  shifting: boolean;
  engineBraking?: boolean;
  assistLevel?: "arcade" | "sport" | "pro";
};

/** Torque at one driven wheel from the closed throttle. It drops out near idle as the clutch opens. */
export function engineBrakeTorque(input: VehicleInput, omega: number, ratio: number, idle: number) {
  if (!input.engineBraking || ratio === 0 || input.shifting || input.braking || input.handbrake) return 0;
  const rpm = Math.abs(omega) * ratio * 30 / Math.PI;
  const overrun = clamp((rpm - idle) / 4000, 0, 1);
  const lift = clamp(1 - input.throttle / 0.15, 0, 1);
  return -Math.sign(omega) * ratio * (18 + 22 * overrun) * overrun * lift / 2;
}
function wheelState(length: number) {
  return {
    length,
    compression: 0,
    load: 0,
    omega: 0,
    grip: 0.94,
    contact: false,
    slip: 0,
    point: new Vector3(),
    normal: new Vector3(),
    velocity: new Vector3(),
    forward: new Vector3(),
    right: new Vector3(),
  };
}

export type Wheel = ReturnType<typeof wheelState>;

/** Wheels on springs that find the road by rays. What the tires, engine and brakes do is each car's own. */
export abstract class Vehicle {
  wheels: Wheel[];
  steer = 0;
  speed = 0;
  forwardSpeed = 0;
  beta = 0;
  grounded = 0;
  tireSlip = 0;
  rpm = 950;
  boost = 0;
  /** Share of its dry grip that the road leaves the tires. */
  surface = 1;
  /** How strong the engine is, as a share of what it was built for. Only front-driven cars know it. */
  strength = 1;
  /** Driving aids at work in the last step, for the lamps on the dashboard. */
  aids = { abs: false, stability: false };
  protected p = new Vector3();
  protected q = new Quaternion();
  protected up = new Vector3();
  /** 1 on its wheels, 0 on its side, -1 on its roof. */
  get upright() { return this.up.y; }
  protected forward = new Vector3();
  protected right = new Vector3();
  protected velocity = new Vector3();
  protected angular = new Vector3();
  protected com = new Vector3();
  protected origin = new Vector3();
  protected down = new Vector3();
  protected arm = new Vector3();
  protected impulse = new Vector3();
  /** Seconds between gear changes, and how long each one interrupts the drive. */
  shift = { wait: 0.45, gap: 0.2 };
  /** The wheels the engine turns. */
  abstract readonly driven: readonly number[];
  abstract readonly forwardGears: number;
  readonly mounts;
  private lengths;
  readonly spec: CarSpec;

  constructor(spec: CarSpec) {
    this.spec = spec;
    this.wheels = Array.from({ length: 4 }, () => wheelState(staticLengthOf(spec)));
    this.mounts = mountsOf(spec);
    this.lengths = restOf(spec);
  }

  /** The gear for this speed, one step from the current one. */
  abstract nextGear(speed: number, current: number, throttle: number): number;

  /** How much of the grip along the car the brake pedal finds. Nothing extra in a bend, where a lighter tail would come round. */
  protected brakeBite() {
    return 1 + BRAKE_BITE * (1 - clamp(Math.abs(this.angular.dot(this.up)) * this.speed / 3, 0, 1));
  }

  /** From 0 on all wheels to 1 when one side carries the whole car. */
  protected lifted() {
    const [a, b, c, d] = this.wheels, left = a.load + c.load, right = b.load + d.load;
    return left + right < 1 ? 0 : clamp((Math.abs(left - right) / (left + right) - LIFTING) / (1 - LIFTING), 0, 1);
  }

  /** Where a tire's side force meets the body: `rollCenter` above the road. As the inner wheels lift it moves up to the
   *  middle of the mass, where it still steers but tips the car no further, and the weight sets the car down again.
   *  The easier settings corner harder than real tires, so without this a car knocked onto two wheels would roll over. */
  protected sidePoint(wheel: Wheel, rollCenter: number, lifted: number) {
    const above = this.arm.copy(this.com).sub(wheel.point).dot(wheel.normal) - rollCenter * this.up.dot(wheel.normal);
    return this.origin.copy(wheel.point).addScaledVector(this.up, rollCenter).addScaledVector(wheel.normal, Math.max(0, above) * lifted);
  }

  /** Stops everything that turns, for a car that is put somewhere else. */
  rest() {
    for (const wheel of this.wheels) Object.assign(wheel, wheelState(staticLengthOf(this.spec)));
    this.steer = this.speed = this.forwardSpeed = this.beta = this.grounded = this.tireSlip = this.boost = 0;
    this.rpm = 950;
    this.aids.abs = this.aids.stability = false;
  }

  abstract step(body: RapierRigidBody, world: PhysicsContext["world"], rapier: PhysicsContext["rapier"], input: VehicleInput, dt: number): void;

  /** The car's place and speed at the start of a step. */
  protected read(body: RapierRigidBody) {
    this.p.copy(body.translation());
    this.q.copy(body.rotation());
    this.com.copy(body.worldCom());
    this.velocity.copy(body.linvel());
    this.angular.copy(body.angvel());
    this.up.set(0, 1, 0).applyQuaternion(this.q);
    this.forward.set(0, 0, 1).applyQuaternion(this.q);
    this.right.set(1, 0, 0).applyQuaternion(this.q);
    this.forwardSpeed = this.velocity.dot(this.forward);
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.beta = Math.atan2(
      this.velocity.dot(this.right),
      Math.max(this.forwardSpeed, 0.1),
    );
  }

  /** Finds the road under each wheel and the load it carries. */
  protected suspend(body: RapierRigidBody, world: PhysicsContext["world"], rapier: PhysicsContext["rapier"]) {
    this.grounded = 0;
    this.tireSlip = 0;

    const { spec, mounts, lengths: rest } = this;
    // Gather all contacts before applying axle-coupled anti-roll forces.
    const RAY_HEADROOM = 0.35; // Start raycast 35cm above axle mount so dips/curbs/penetrations never cause ray origin to fall below road surface
    this.wheels.forEach((wheel, i) => {
      const axle = i < 2 ? 0 : 1;
      const mount = mounts[i];
      this.origin
        .set(mount[0], mount[1] + RAY_HEADROOM, mount[2])
        .applyQuaternion(this.q)
        .add(this.p);
      this.down.copy(this.up).negate();
      const hit = world.castRayAndGetNormal(
        new rapier.Ray(this.origin, this.down),
        RAY_HEADROOM + rest[axle] + spec.radius,
        true,
        undefined,
        undefined,
        undefined,
        body,
        collider => collider.collisionGroups() >>> 16 !== CHASE_BODY_GROUP,
      );
      wheel.contact = !!hit && this.up.dot(hit.normal) > 0.55;
      wheel.length = rest[axle];
      wheel.load = 0;
      if (!hit || !wheel.contact) return;
      this.grounded++;
      const effectiveLength = hit.timeOfImpact - RAY_HEADROOM - spec.radius;
      wheel.length = clamp(
        effectiveLength,
        spec.minLength * 0.25,
        rest[axle],
      );
      wheel.compression = rest[axle] - effectiveLength;
      wheel.point
        .copy(this.origin)
        .addScaledVector(this.down, hit.timeOfImpact);
      wheel.normal.copy(hit.normal);
      this.arm.copy(wheel.point).sub(this.com);
      wheel.velocity.crossVectors(this.angular, this.arm).add(this.velocity);
      const alignment = Math.max(0.55, this.up.dot(wheel.normal));
      const travelVelocity = wheel.velocity.dot(wheel.normal) / alignment;
      const damping =
        travelVelocity < 0
          ? spec.compressionDamping[axle]
          : spec.reboundDamping[axle];
      // Digressive damping limits sharp-impact forces. Bump stop ramps progressively.
      const damperForce =
        (damping * travelVelocity) / (1 + Math.abs(travelVelocity) / 1.5);
      const bump = Math.max(0, spec.minLength - effectiveLength);
      wheel.load = clamp(
        (spec.spring[axle] * wheel.compression -
          damperForce +
          650000 * bump * bump) /
          alignment,
        0,
        18000,
      );
    });
    for (let axle = 0; axle < 2; axle++) {
      const left = this.wheels[axle * 2],
        right = this.wheels[axle * 2 + 1];
      if (!left.contact || !right.contact) continue;
      const force = clamp(
        (left.compression - right.compression) * spec.antiRoll[axle],
        -left.load,
        right.load,
      );
      left.load = clamp(left.load + force, 0, 12000);
      right.load = clamp(right.load - force, 0, 12000);
    }
  }
}
