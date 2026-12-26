import type { RapierRigidBody } from "@react-three/rapier";
import { clamp, Vehicle, type CarSpec, type PhysicsContext as Context, type VehicleInput } from "./vehicle.ts";

// Size, wheelbase, tracks, tires, power and torque are Proton's published figures. Weights include a driver of
// 75 kg. Balance, inertia, springs, gear ratios, brakes and tire grip are estimates tuned to the published times.
const BODY = {
  wheelbase: 2.627,
  frontTrack: 1.552,
  rearTrack: 1.556,
  // 205/50 R17.
  radius: 0.318,
  cgHeight: 0.54,
  frontWeight: 0.61,
  mountY: 0,
  // Family car springs: it leans and dives more than the Silvia on its coilovers.
  spring: [31000, 27000],
  compressionDamping: [2300, 1900],
  reboundDamping: [3700, 2900],
  antiRoll: [15000, 5000],
  minLength: 0.13,
};
const WHEEL_INERTIA = 1;
const REVERSE = 14;
const IDLE = 850;

type Engine = {
  name: string;
  /** Turning force in Nm at full throttle, by engine speed. */
  torque: [rpm: number, nm: number][];
  turbo: boolean;
  /** From engine to wheels. */
  ratios: number[];
  /** Engine speed held by the clutch or converter while pulling away at full throttle. */
  launch: number;
  shiftAt: number;
  /** Seconds without full drive while changing gear. */
  gap: number;
  efficiency: number;
  /** Metres per second. */
  topSpeed: number;
  spec: CarSpec;
};

export const S70_ENGINES: Engine[] = [
  {
    name: "1.5 turbo",
    torque: [[800, 150], [1500, 235], [2000, 290], [3500, 290], [4500, 266], [5500, 231], [6000, 200], [6400, 0]],
    turbo: true,
    // Seven speeds, two wet clutches.
    ratios: [14.6, 9.3, 6.2, 4.5, 3.45, 2.75, 2.3],
    launch: 2300,
    shiftAt: 5900,
    gap: 0.09,
    efficiency: 0.88,
    topSpeed: 210 / 3.6,
    spec: { ...BODY, mass: 1380, inertia: { x: 1980, y: 2180, z: 520 } },
  },
  {
    name: "1.5 non-turbo",
    torque: [[800, 98], [2000, 130], [3000, 142], [4000, 150], [5000, 150], [6100, 138.2], [6500, 120], [6800, 0]],
    turbo: false,
    // A belt drive without gears, which steps through eight ratios like the real one.
    ratios: [13.6, 10.4, 7.95, 6.1, 4.65, 3.55, 2.72, 2.15],
    launch: 2500,
    shiftAt: 6150,
    gap: 0,
    efficiency: 0.83,
    topSpeed: 190 / 3.6,
    spec: { ...BODY, mass: 1350, inertia: { x: 1940, y: 2140, z: 510 } },
  },
];

export function engineTorque(engine: Engine, rpm: number) {
  const { torque } = engine, next = torque.findIndex(([at]) => at > rpm);
  if (next < 0) return 0;
  if (next === 0) return torque[0][1];
  const [a, low] = torque[next - 1], [b, high] = torque[next];
  return low + ((high - low) * (rpm - a)) / (b - a);
}

/** Sideways and lengthwise grip of a road tire. It falls as the load rises, so the heavy nose lets go first;
 *  the rear suspension toes in under load, which holds the tail a little more. */
const gripOf = (load: number, front: boolean) => (front ? 1 : 1.05) - 0.055 * (load / 3400 - 1);
const sideways = (angle: number) => {
  const x = 10 * angle;
  return -Math.sin(1.5 * Math.atan(x - 0.5 * (x - Math.atan(x))));
};

/** Real tires hold about 0.9 g, which feels stubborn on this road, so the easier settings corner harder.
 *  Only sideways: starting and braking stay as published. */
const CORNERING = { arcade: 1.32, sport: 1.18, pro: 1 };

/** Grip lost by a wheel that spins or locks. */
const slidingLoss = (slip: number) => 1 - 0.24 * clamp((Math.abs(slip) - 0.13) / 0.4, 0, 1);

/** The Proton S70: driven and heavy at the front, so it runs wide where the Silvia slides.
 *  Its aids are its own: brakes that never lock, more brake force at the axle that carries more, stability
 *  and traction control, and a hold on hills. Pro turns stability and traction control off, never the brakes'. */
export class S70Vehicle extends Vehicle {
  readonly driven = [0, 1];
  readonly engine: Engine;
  private pressure = [0, 0, 0, 0];
  private traction = 1;
  private tuck = 0;
  private hold = 0;
  private backing = false;

  constructor(engine = 0) {
    super(S70_ENGINES[engine].spec);
    this.engine = S70_ENGINES[engine];
    this.shift = { wait: 0.5, gap: this.engine.gap };
  }

  nextGear(speed: number, current: number, throttle: number) {
    const { ratios, shiftAt } = this.engine, gear = clamp(current, 1, ratios.length);
    const rpm = (index: number) => (Math.abs(speed) / this.spec.radius) * ratios[index - 1] * (30 / Math.PI);
    // Lightly driven it changes up early, as a family car does.
    const up = 2300 + (shiftAt - 2300) * clamp(throttle * 1.15, 0, 1);
    if (gear < ratios.length && rpm(gear) > up) return gear + 1;
    if (gear > 1 && rpm(gear) < up * 0.55 && rpm(gear - 1) < up * 0.88) return gear - 1;
    return gear;
  }

  rest() {
    super.rest();
    this.pressure.fill(0);
    this.traction = 1;
    this.tuck = 0;
    this.hold = 0;
    this.backing = false;
  }

  step(body: RapierRigidBody, world: Context["world"], rapier: Context["rapier"], input: VehicleInput, dt: number) {
    this.read(body);
    const { spec, engine } = this, level = input.assistLevel ?? "sport", aided = level !== "pro", cornering = CORNERING[level];
    const speed = Math.abs(this.forwardSpeed), yaw = this.angular.dot(this.up);

    // Power steering that needs less lock the faster the car goes. A little more than the tires can use still pushes wide.
    const useful = (spec.wheelbase * 9.6 * cornering * (level === "arcade" ? 1.1 : 1.4)) / Math.max(1, this.speed ** 2) + 0.06;
    const catching = clamp(this.beta * input.steer > 0 ? Math.abs(this.beta) - 0.1 : 0, 0, 0.25);
    const lock = level === "pro" ? 0.62 : Math.min(0.62, useful + catching);
    const rate = level === "pro" ? 5 : 3.2;
    this.steer += clamp(input.steer * lock - this.steer, -rate * dt, rate * dt);
    this.suspend(body, world, rapier);
    this.aids.abs = this.aids.stability = false;

    // How fast the car should turn for this steering, within what the tires can hold.
    const wanted = clamp(
      (this.forwardSpeed * Math.tan(this.steer)) / (spec.wheelbase * (1 + (speed / 24) ** 2)),
      (-9 * cornering) / Math.max(speed, 1), (9 * cornering) / Math.max(speed, 1),
    );
    const extra = [0, 0, 0, 0];
    let throttle = input.throttle;
    if (aided && this.forwardSpeed > 6 && this.grounded >= 3) {
      const margin = level === "arcade" ? 0.07 : 0.12, sliding = Math.abs(this.beta) > (level === "arcade" ? 0.07 : 0.1);
      const over = Math.abs(yaw) - (yaw * wanted > 0 ? Math.abs(wanted) : 0) - margin;
      if (over > 0 && (sliding || yaw * wanted < 0)) {
        // The tail comes round: brake the outer front wheel.
        extra[yaw > 0 ? 0 : 1] = Math.min(1700, over * 6500 + (Math.abs(this.beta) - 0.07) * 4000);
        throttle *= 0.35;
        this.aids.stability = true;
      } else if (Math.abs(wanted) - Math.abs(yaw) > margin + 0.1 && Math.abs(this.steer) > 0.05) {
        // The nose runs wide: brake the inner rear wheel and ease off.
        extra[wanted > 0 ? 3 : 2] = 350;
        throttle *= 0.6;
        this.aids.stability = true;
      }
    }

    // Full steering at speed asks for a tighter bend than the tires can hold, so the engine backs off and the car
    // tucks in as it slows. Short taps cost no speed, and below about 35 km/h it can take the bend at full power.
    const tight = aided ? clamp((Math.abs(input.steer) - 0.55) / 0.35, 0, 1) * clamp((this.forwardSpeed - 9) / 5, 0, 1) : 0;
    this.tuck = Math.min(tight, this.tuck + 2.5 * dt);
    throttle *= 1 - this.tuck;

    // Drive goes to the front wheels through an open differential.
    const ratio = input.gear === -1 ? REVERSE : engine.ratios[clamp(input.gear, 1, engine.ratios.length) - 1];
    const coupled = Math.abs((this.wheels[0].omega + this.wheels[1].omega) / 2) * ratio * (30 / Math.PI);
    const rpm = Math.max(coupled, IDLE + (engine.launch - IDLE) * input.throttle);
    const spooled = engine.turbo && input.throttle > 0.05 ? clamp((rpm - 1100) / 900, 0, 1) * Math.min(1, input.throttle * 1.3) : 0;
    this.boost += (spooled - this.boost) * (1 - Math.exp(-dt / (spooled > this.boost ? 0.3 : 0.12)));
    const full = engineTorque(engine, rpm) * (engine.turbo ? 0.58 + 0.42 * this.boost : 1);
    const limit = input.direction === -1 ? clamp(1 - Math.max(0, -this.forwardSpeed) / 8, 0, 1)
      : clamp((engine.topSpeed - this.forwardSpeed) / 1.5, 0, 1);
    // A converter multiplies what the engine gives while the car pulls away.
    const converter = engine.turbo ? 1 : 1 + 0.55 * clamp(1 - coupled / engine.launch, 0, 1);
    // In a bend a steered wheel covers more road than the car does along its own length.
    const spin = Math.max(...this.wheels.slice(0, 2).map(({ contact, omega, velocity }) => {
      const road = contact ? Math.abs(velocity.dot(this.forward) * Math.cos(this.steer) + velocity.dot(this.right) * Math.sin(this.steer)) : speed;
      return (Math.abs(omega) * spec.radius - road) / Math.max(speed, 3);
    }));
    if (aided) {
      this.traction = clamp(this.traction + (spin > 0.09 ? -9 : 3.5) * dt, 0.12, 1);
      if (spin > 0.09 && throttle > 0.1 && speed > 1) this.aids.stability = true;
    } else this.traction = 1;
    const drive = (throttle * input.direction * full * converter * ratio * engine.efficiency * limit * this.traction * (input.shifting ? 0.35 : 1)) / 2;

    let brake = clamp(Number(input.braking), 0, 1);
    // Hill hold: the brakes stay on for two seconds after the pedal or the parking brake, or until the engine pulls.
    // The brake key turns into reverse in a car that stands, so letting go of it there counts too.
    const pulling = input.throttle > 0.12, letGo = this.backing && !pulling && this.speed < 1;
    this.backing = input.direction === -1 && pulling;
    if (((brake > 0 || (input.handbrake && !pulling)) && this.speed < 0.3) || letGo) this.hold = 2;
    else this.hold = pulling || this.speed > 1 ? 0 : Math.max(0, this.hold - dt);
    if (this.hold > 0) brake = Math.max(brake, 0.7);
    const frontLoad = this.wheels[0].load + this.wheels[1].load, rearLoad = this.wheels[2].load + this.wheels[3].load;
    // The brakes ask the rear wheels for no more than their share of the load.
    const share = clamp(rearLoad / Math.max(1, frontLoad), 0.1, 0.8);

    this.wheels.forEach((wheel, i) => {
      const front = i < 2, torque = front ? drive : 0;
      if (!wheel.contact || wheel.load < 1) {
        wheel.omega = clamp(wheel.omega + (torque / WHEEL_INERTIA) * dt, -200, 200) * (brake > 0 ? 0.9 : 1);
        this.pressure[i] = 0;
        return;
      }
      body.applyImpulseAtPoint(this.impulse.copy(wheel.normal).multiplyScalar(wheel.load * dt), wheel.point, true);
      wheel.forward.copy(this.forward).applyAxisAngle(this.up, front ? this.steer : 0);
      wheel.forward.addScaledVector(wheel.normal, -wheel.forward.dot(wheel.normal)).normalize();
      wheel.right.crossVectors(wheel.normal, wheel.forward).normalize();
      const along = wheel.velocity.dot(wheel.forward), across = wheel.velocity.dot(wheel.right);
      wheel.slip = Math.atan2(across, Math.max(Math.abs(along), 1.5));

      // The parking brake is electric: it slows the car through the rear brakes and lets no wheel lock.
      const asked = brake * (front ? 2300 : 2300 * share) + (!front && input.handbrake ? 900 : 0) + extra[i];
      const slip = (wheel.omega * spec.radius - along) / Math.max(Math.abs(along), 1.5), slipping = slip * Math.sign(along) < -0.09;
      if (slipping && Math.abs(along) > 1.5 && asked > 0) {
        this.pressure[i] = Math.max(0, this.pressure[i] - 14 * dt);
        if (brake > 0) this.aids.abs = true;
      } else this.pressure[i] = asked > 0 ? Math.min(1, this.pressure[i] + 7 * dt) : 0;
      const braking = asked * this.pressure[i];

      wheel.grip = gripOf(wheel.load, front) * slidingLoss(slip);
      const most = wheel.grip * wheel.load;
      let fy = sideways(wheel.slip) * most, fx: number, omega: number;
      if (asked > 0 && Math.abs(along) < 1.5 && torque === 0) {
        // Nearly standing: hold the car instead of the wheel.
        fx = -clamp((along * spec.mass) / (4 * dt), -asked / spec.radius, asked / spec.radius);
        omega = 0;
      } else {
        // The wheel and the road settle together in one step, or a light wheel would rattle at low speed.
        const stiffness = (14 * wheel.load) / Math.max(Math.abs(along), 2), turning = Math.sign(wheel.omega || along);
        const free = wheel.omega + ((torque - braking * turning) * dt) / WHEEL_INERTIA;
        omega = (free + (dt / WHEEL_INERTIA) * spec.radius * stiffness * along) / (1 + (dt / WHEEL_INERTIA) * spec.radius ** 2 * stiffness);
        fx = stiffness * (omega * spec.radius - along);
        if (Math.abs(fx) > most) {
          fx = Math.sign(fx) * most;
          omega = free - (fx * spec.radius * dt) / WHEEL_INERTIA;
        }
        // Brakes stop a wheel; they never turn it backwards.
        if (braking > 0 && omega * turning < 0) omega = 0;
      }
      const both = Math.min(1, most / Math.max(0.001, Math.hypot(fx, fy)));
      fx *= both;
      // The rear gains a little more than the front, so the tail stays behind on the parking brake.
      fy *= both * (front ? cornering : 1 + (cornering - 1) * 1.25);
      wheel.omega = clamp(omega, -250, 250);
      fx -= clamp(along * 30, -wheel.load * 0.012, wheel.load * 0.012);
      body.applyImpulseAtPoint(this.impulse.copy(wheel.forward).multiplyScalar(fx).addScaledVector(wheel.right, fy).multiplyScalar(dt), wheel.point, true);
      this.tireSlip += clamp((Math.abs(across) + Math.abs(spec.radius * wheel.omega - along) * 0.3) / 9, 0, 1) / 4;
    });

    body.applyImpulse(this.impulse.copy(this.velocity).multiplyScalar(-0.4 * this.speed * dt), true);
    const target = this.grounded === 0 ? IDLE + input.throttle * 4500 : Math.min(rpm, 6500);
    this.rpm += (target - this.rpm) * (1 - Math.exp(-12 * dt));
  }
}
