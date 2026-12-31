// The computer driver's car as the packets of a friend would describe it, and the wheels of any partner for smoke and tyre marks.
import { Matrix4, Quaternion, Vector3 } from "three";
import { deckNormal } from "../environment/circuitLayout.ts";
import { roofSurface } from "../environment/roofStrip.ts";
import { CARS } from "../garage/cars.ts";
import type { CarState } from "../multiplayer/protocol.ts";
import type { Pose } from "../multiplayer/remoteTrack.ts";
import type { Vehicle } from "../physics/vehicle.ts";
import type { DriftCar } from "./driftCar.ts";
import { clamp } from "./tandemLine.ts";

const { spec } = CARS.s15;
const up = new Vector3(), ahead = new Vector3(), side = new Vector3(), basis = new Matrix4(), turn = new Quaternion(), lean = new Quaternion();
const ROLL = new Vector3(0, 0, 1), PITCH = new Vector3(1, 0, 0);

/** `teleport` changes with every new run. */
export function stateOf(car: Pick<DriftCar, "x" | "z" | "yaw" | "vx" | "vz" | "speed" | "angle" | "turning" | "along" | "across">, slot: number, time: number, teleport: number): CarState {
  const speed = car.speed, sliding = Math.abs(car.angle), pulling = car.along > -0.4;
  up.set(...deckNormal(car.x, car.z));
  ahead.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
  ahead.addScaledVector(up, -ahead.dot(up)).normalize();
  // It leans out of the bend and lifts its nose under power, by a degree or two.
  turn.setFromRotationMatrix(basis.makeBasis(side.crossVectors(up, ahead), up, ahead))
    .multiply(lean.setFromAxisAngle(ROLL, clamp(car.across * 0.0035, -0.035, 0.035))).multiply(lean.setFromAxisAngle(PITCH, clamp(-car.along * 0.0025, -0.012, 0.02)));
  const rolling = speed * Math.cos(car.angle);
  return {
    slot, status: "driving", braking: car.along < -1.2 && speed > 1, reversing: false, handbrake: false, horn: false, siren: 0, highBeam: false, lightsOff: false, teleport: teleport % 256, time,
    position: [car.x, roofSurface(car.x, car.z) + spec.cgHeight, car.z], rotation: [turn.x, turn.y, turn.z, turn.w], velocity: [car.vx, 0, car.vz], spin: [0, car.turning + (speed > 1 ? car.across / speed : 0), 0],
    // Against the slide, as a driver does who holds it.
    steer: clamp(-car.angle * 0.9, -0.7, 0.7), contacts: 15, rpm: clamp(1100 + speed * 210 + sliding * 3200, 1000, 7300), throttle: pulling ? clamp(0.35 + sliding, 0, 1) : 0,
    rearOmega: (rolling + (pulling ? sliding * 9 : 0)) / spec.radius, routeDistance: null,
  };
}

/** Enough of a car's physics for TireSmoke and SkidMarks. */
export type PartnerWheels = Pick<Vehicle, "spec" | "driven" | "wheels"> & { grounded: number; forwardSpeed: number };
export const partnerWheels = (): PartnerWheels => ({
  spec, driven: [2, 3], grounded: 0, forwardSpeed: 0,
  wheels: Array.from({ length: 4 }, () => ({ length: 0, compression: 0, load: 0, omega: 0, grip: 1, contact: false, slip: 0, point: new Vector3(), normal: new Vector3(0, 1, 0), velocity: new Vector3(), forward: new Vector3(), right: new Vector3() })),
});

const arm = new Vector3(), left = new Vector3(), nose = new Vector3();
export function followPartner(out: PartnerWheels, pose: Pose, state: CarState) {
  up.set(0, 1, 0).applyQuaternion(pose.rotation);
  nose.set(0, 0, 1).applyQuaternion(pose.rotation);
  left.set(1, 0, 0).applyQuaternion(pose.rotation);
  out.forwardSpeed = pose.velocity.dot(nose);
  out.grounded = 0;
  const front = spec.wheelbase * (1 - spec.frontWeight), rear = -spec.wheelbase * spec.frontWeight;
  out.wheels.forEach((wheel, i) => {
    const atFront = i < 2, aside = (i % 2 ? 1 : -1) * (atFront ? spec.frontTrack : spec.rearTrack) / 2;
    arm.copy(left).multiplyScalar(aside).addScaledVector(nose, atFront ? front : rear);
    wheel.point.copy(pose.position).add(arm).addScaledVector(up, -spec.cgHeight + 0.01);
    wheel.normal.copy(up);
    wheel.velocity.copy(pose.spin).cross(arm).add(pose.velocity);
    const steer = atFront ? state.steer : 0;
    wheel.forward.copy(nose).applyAxisAngle(up, steer);
    wheel.right.copy(left).applyAxisAngle(up, steer);
    const along = wheel.velocity.dot(wheel.forward), across = wheel.velocity.dot(wheel.right);
    wheel.slip = Math.hypot(along, across) > 2 ? Math.atan2(across, Math.max(1, Math.abs(along))) : 0;
    wheel.omega = atFront ? along / spec.radius : state.rearOmega;
    wheel.contact = state.status === "driving" && (state.contacts & (1 << i)) !== 0;
    wheel.load = wheel.contact ? 3000 : 0;
    if (wheel.contact) out.grounded++;
  });
}
/** No car, so no smoke and no marks. */
export function liftPartner(out: PartnerWheels) {
  out.grounded = 0;
  for (const wheel of out.wheels) wheel.contact = false;
}
