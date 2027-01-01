import type { RapierRigidBody } from "@react-three/rapier";
import { clamp, engineBrakeTorque, Vehicle, type CarSpec, type PhysicsContext as Context, type VehicleInput } from "./vehicle.ts";

const WHEEL_INERTIA = 1;

export type Engine = {
  /** Turning force in Nm at full throttle, by engine speed. */
  torque: [rpm: number, nm: number][];
  /** From engine to wheels. */
  ratios: number[];
  reverse: number;
  idle: number;
  /** Highest engine speed. */
  redline: number;
  /** Engine speed held by the clutch while pulling away at full throttle. */
  launch: number;
  shiftAt: number;
  /** Share of the speed for changing up at which it changes down. An engine that needs revs has a higher one. */
  kickdown: number;
  /** Share of the torque that waits for the turbo. 0 has none. */
  turbo: number;
  /** Seconds from one change of gear to the next. */
  wait: number;
  /** Seconds without full drive while changing gear. */
  gap: number;
  efficiency: number;
  /** Metres per second. */
  topSpeed: number;
};

type ByAssist = { arcade: number; sport: number; pro: number };
type Springs = Pick<CarSpec, "spring" | "compressionDamping" | "reboundDamping" | "antiRoll">;
type Tuning = {
  springs: Springs;
  /** Grip of the front and rear tires at an even load, and how much of it goes as the load rises. */
  grip: [front: number, rear: number];
  loadLoss: number;
  /** How quickly the tires answer: the higher, the smaller the angle at which they hold best. */
  stiffness: number;
  /** Grip lost by a wheel that spins or locks. */
  slidingLoss: number;
  /** Even good tires feel stubborn at their real grip on this road, so the easier settings corner harder.
   *  Only sideways: starting and braking stay real. */
  cornering: ByAssist;
  /** Slip angle of the front tires, in radians, at which they give nearly all their cornering force. */
  bestAngle: ByAssist;
  /** Sideways pull in m/s2 that the steering counts on. */
  reach: number;
  /** Steering lock in radians that stays at any speed. */
  leastLock: number;
  /** Seconds until a key has turned the wheels fully in, and until they are straight again. */
  turning: [turnIn: number, letGo: number];
  /** Share of the engine that full steering takes away at speed. */
  ease: number;
  /** Height above the road, in meters, where the suspension passes side forces to the body. A higher one keeps the
   *  car flat and its inner wheels on the road. */
  rollCenter: number;
  /** Limited-slip differential: the share of the drive that it can move to the slower front wheel. 0 is an open one. */
  locking: number;
  /** A go-kart, whatever aids the driver has chosen: in place of stability control the body is turned the way the wheels
   *  point, with at most this many rad/s2 on a dry road, and neither power nor brakes take grip from a bend. */
  kart?: number;
};
type Setup = Omit<Tuning, "springs"> & { spec: CarSpec };
type Body = Pick<CarSpec, "wheelbase" | "frontTrack" | "rearTrack" | "radius" | "cgHeight" | "frontWeight">;
/** What makes one car with driven front wheels different from another. `rear` is the share of the engine that goes to the rear wheels, in a car that drives all four. */
export type FrontDriveCar<S extends string = string> = { engine: Engine; mass: number; drag: number; rear?: number; setups: Record<S, Setup> };

// Both kinds of setup were tuned on the S70, whose weight the springs and brakes below are for.
const TUNED = { mass: 1380, radius: 0.318, wheelbase: 2.627, track: 1.554 };
const STOCK = {
  springs: { spring: [31000, 27000], compressionDamping: [2300, 1900], reboundDamping: [3700, 2900], antiRoll: [15000, 5000] },
  grip: [1, 1.05], loadLoss: 0.055, stiffness: 10, slidingLoss: 0.24,
  cornering: { arcade: 1.32, sport: 1.18, pro: 1 }, bestAngle: { arcade: 0.14, sport: 0.16, pro: 1 },
  reach: 9, leastLock: 0.06, turning: [0.5, 0.15], ease: 1, rollCenter: 0.05, locking: 0,
} satisfies Tuning;
const MODDED = {
  springs: { spring: [44000, 40000], compressionDamping: [3000, 2600], reboundDamping: [4900, 4300], antiRoll: [15000, 9000] },
  grip: [1.12, 1.28], loadLoss: 0.045, stiffness: 17, slidingLoss: 0.18,
  cornering: { arcade: 1.38, sport: 1.26, pro: 1 }, bestAngle: { arcade: 0.09, sport: 0.1, pro: 1 },
  reach: 10.5, leastLock: 0.045, turning: [0.5, 0.15], ease: 0.72, rollCenter: 0.22, locking: 0.35,
} satisfies Tuning;

/** Two setups for a car. Springs carry its own weight; `own` is what else sets it apart.
 *  Stock is as it leaves the factory: springs that lean and dive, touring tires, an open differential.
 *  Modded is for Genting: stiff, firmly damped springs, soft tires and a limited-slip differential. Same engine and
 *  driving aids; it still pulls from the front and will not drift. */
export function setupsFor(body: Body, mass: number, own: { stock?: Partial<Tuning>; modded?: Partial<Tuning> } = {}) {
  const heavy = mass / TUNED.mass, long = (body.wheelbase / TUNED.wheelbase) ** 2, wide = (body.frontTrack / TUNED.track) ** 2;
  const setup = (base: Tuning, change?: Partial<Tuning>): Setup => {
    const { springs, ...rest } = { ...base, ...change }, scaled = (values: number[]) => values.map(value => value * heavy);
    return { ...rest, spec: {
      ...body, mountY: 0, minLength: 0.13, mass, inertia: { x: 1980 * heavy * long, y: 2180 * heavy * long, z: 520 * heavy * wide },
      spring: scaled(springs.spring), compressionDamping: scaled(springs.compressionDamping), reboundDamping: scaled(springs.reboundDamping), antiRoll: scaled(springs.antiRoll),
    } };
  };
  return { stock: setup(STOCK, own.stock), modded: setup(MODDED, own.modded) };
}

export function engineTorque(engine: Engine, rpm: number) {
  const { torque } = engine, next = torque.findIndex(([at]) => at > rpm);
  if (next < 0) return 0;
  if (next === 0) return torque[0][1];
  const [a, low] = torque[next - 1], [b, high] = torque[next];
  return low + ((high - low) * (rpm - a)) / (b - a);
}

/** Share of a tire's grip that pushes sideways at an angle. */
const sideways = (angle: number, stiffness: number) => {
  const x = stiffness * angle;
  return -Math.sin(1.5 * Math.atan(x - 0.5 * (x - Math.atan(x))));
};
/** How much of the drive the differential moves for each radian a second between the front wheels. */
const LOCK_RATE = 0.12;

/** How fast the car may still turn the old way, in radians a second, before stability control steps in. */
const SWERVE = 0.35;
/** The tightest circle of a kart, in metres, and how quickly its body follows the wheels, in 1/s. */
const KART_ROUND = 5, KART_FOLLOWS = 12;
/** How a kart comes level again with its wheels off the road, so a barrier cannot throw it over: 1/s2 for each radian it leans, and 1/s against rolling on. */
const KART_LEVELS = 60, KART_STEADY = 12;
/** Wheelspin that traction control allows. */
const SPIN = 0.1;

/** A car driven and heavy at the front, so it runs wide where the Silvia slides.
 *  Its aids are its own: brakes that never lock, more brake force at the axle that carries more, stability
 *  and traction control, and a hold on hills. Pro turns stability and traction control off, never the brakes'.
 *  With a share for the rear wheels it is a four-wheel drive with a differential in each axle and a locked one between them. */
export class FrontDriveVehicle<S extends string = string> extends Vehicle {
  readonly driven: readonly number[];
  readonly engine: Engine;
  get forwardGears() { return this.engine.ratios.length; }
  private pressure = [0, 0, 0, 0];
  /** Share of its drive that each driven wheel gets. */
  private traction = [1, 1, 1, 1];
  private tuck = 0;
  private hold = 0;
  /** How much the driver has asked for lately. Easing off a pedal is not yet driving gently. */
  private demand = 0;
  private backing = false;

  private readonly setup: Setup;
  private readonly drag: number;
  /** Share of the engine for the front and the rear axle. */
  private readonly axles: [front: number, rear: number];
  /** Brake force and tires match the weight of the car. */
  private readonly brakes: number;
  private readonly evenLoad: number;

  constructor(car: FrontDriveCar<S>, setup: S) {
    super(car.setups[setup].spec);
    this.setup = car.setups[setup];
    this.engine = car.engine;
    this.drag = car.drag;
    this.axles = [1 - (car.rear ?? 0), car.rear ?? 0];
    this.driven = car.rear ? [0, 1, 2, 3] : [0, 1];
    this.brakes = (car.mass / TUNED.mass) * (this.spec.radius / TUNED.radius);
    this.evenLoad = 3400 * (car.mass / TUNED.mass);
    this.shift = { wait: this.engine.wait, gap: this.engine.gap };
  }

  nextGear(speed: number, current: number, throttle: number) {
    const { ratios, shiftAt, kickdown } = this.engine, gear = clamp(current, 1, ratios.length);
    const rpm = (index: number) => (Math.abs(speed) / this.spec.radius) * ratios[index - 1] * (30 / Math.PI);
    // Lightly driven it changes up early, as a family car does. A turbo pulls hardest from 2,000 rpm, so it seldom needs a lower gear.
    const changeAt = (pedal: number) => 2300 + (shiftAt - 2300) * clamp(pedal * 1.15, 0, 1);
    // Off the pedal it avoids an early upshift so the gear is ready when power is needed again.
    const up = throttle < 0.05 ? shiftAt : changeAt(Math.max(throttle, this.demand)), down = changeAt(throttle);
    if (gear < ratios.length && rpm(gear) > up) return gear + 1;
    if (gear > 1 && rpm(gear) < down * kickdown && rpm(gear - 1) < down * 0.88) return gear - 1;
    return gear;
  }

  rest() {
    super.rest();
    this.pressure.fill(0);
    this.traction.fill(1);
    this.tuck = 0;
    this.hold = 0;
    this.demand = 0;
    this.backing = false;
  }

  step(body: RapierRigidBody, world: Context["world"], rapier: Context["rapier"], input: VehicleInput, dt: number) {
    this.read(body);
    const { spec, engine, setup, brakes, surface } = this, level = setup.kart ? "arcade" : input.assistLevel ?? "sport", aided = level !== "pro", cornering = setup.cornering[level], best = setup.bestAngle[level];
    const speed = Math.abs(this.forwardSpeed), yaw = this.angular.dot(this.up);

    this.demand = Math.max(input.throttle, this.demand - 0.4 * dt);

    // Power steering that needs less lock the faster the car goes. A little more than the tires can use still pushes wide.
    const useful = (spec.wheelbase * (setup.reach + 0.5) * surface * cornering * (level === "arcade" ? 1.1 : 1.4)) / Math.max(1, this.speed ** 2) + setup.leastLock;
    const catching = clamp(this.beta * input.steer > 0 ? Math.abs(this.beta) - 0.1 : 0, 0, 0.25);
    const lock = level === "pro" ? 0.62 : Math.min(0.62, useful + catching);
    let aim = input.steer * lock, rate = 5;
    if (aided) {
      // A tire turned past the angle where it holds best only drags, so the wheels stop there and follow the car round.
      const slip = (this.wheels[0].slip + this.wheels[1].slip) / 2, most = best + 0.5 / Math.max(1, this.speed);
      if (this.forwardSpeed > 2 && this.wheels[0].contact && this.wheels[1].contact) aim = clamp(aim, Math.min(0, slip + this.steer - most), Math.max(0, slip + this.steer + most));
      // A key is all or nothing: turning in takes a moment, so a short tap is a small correction. Letting go is quicker.
      rate = lock / (Math.abs(aim) > Math.abs(this.steer) && aim * this.steer >= 0 ? setup.turning[0] : setup.turning[1]);
    }
    this.steer += clamp(aim - this.steer, -rate * dt, rate * dt);
    this.suspend(body, world, rapier);
    const lifted = aided ? this.lifted() : 0;
    this.aids.abs = this.aids.stability = false;

    // How fast the car should turn for this steering, within what the tires can hold.
    const wanted = clamp(
      (this.forwardSpeed * Math.tan(this.steer)) / (spec.wheelbase * (1 + (speed / 24) ** 2)),
      (-setup.reach * surface * cornering) / Math.max(speed, 1), (setup.reach * surface * cornering) / Math.max(speed, 1),
    );
    const extra = [0, 0, 0, 0];
    let throttle = input.throttle;
    if (setup.kart) {
      if (this.grounded >= 3) {
        const most = Math.min(speed / KART_ROUND, (setup.reach * surface * cornering) / Math.max(speed, 1)), goal = (this.steer / lock) * most * Math.sign(this.forwardSpeed);
        const help = clamp((goal - yaw) * KART_FOLLOWS, -setup.kart, setup.kart) * surface * spec.inertia.y * dt;
        body.applyTorqueImpulse(this.impulse.copy(this.up).multiplyScalar(help), true);
      } else {
        // The way that turns the roof back to the sky; its turning about the upright stays its own.
        const { x, y, z } = body.angvel();
        body.setAngvel({ x: x + (-this.up.z * KART_LEVELS - x * KART_STEADY) * dt, y, z: z + (this.up.x * KART_LEVELS - z * KART_STEADY) * dt }, true);
      }
    } else if (aided && this.forwardSpeed > 6 && this.grounded >= 3) {
      const margin = level === "arcade" ? 0.07 : 0.12, sliding = Math.abs(this.beta) > (level === "arcade" ? 0.07 : 0.1);
      const over = Math.abs(yaw) - (yaw * wanted > 0 ? Math.abs(wanted) : 0) - margin;
      // Changing direction, the car always turns the old way for a moment; only a lot of that is a slide.
      if (over > 0 && (sliding || (yaw * wanted < 0 && over > SWERVE))) {
        // The tail comes round: brake the outer front wheel.
        extra[yaw > 0 ? 0 : 1] = brakes * Math.min(1700, over * 6500 + (Math.abs(this.beta) - 0.07) * 4000);
        throttle *= 0.35;
        this.aids.stability = true;
      } else if (yaw * wanted > 0 && Math.abs(wanted) - Math.abs(yaw) > margin + 0.1 && Math.abs(this.wheels[0].slip + this.wheels[1].slip) / 2 > best) {
        // The front tires are past their best and the nose runs wide: brake the inner rear wheel and ease off.
        extra[wanted > 0 ? 3 : 2] = 500 * brakes;
        throttle *= 0.75;
        this.aids.stability = true;
      }
    }

    // Full steering at speed asks for a tighter bend than the tires can hold, so the engine backs off and the car
    // tucks in as it slows. Short taps cost no speed, and below about 35 km/h it can take the bend at full power.
    const tight = aided ? clamp((Math.abs(input.steer) - 0.55) / 0.35, 0, 1) * clamp((this.forwardSpeed - 9) / 5, 0, 1) : 0;
    this.tuck = Math.min(tight, this.tuck + 2.5 * dt);
    throttle *= 1 - setup.ease * this.tuck;

    // Drive goes to the wheels through the differentials.
    const ratio = input.gear === 0 ? 0 : input.gear === -1 ? engine.reverse : engine.ratios[clamp(input.gear, 1, engine.ratios.length) - 1];
    const coupled = Math.abs(this.driven.reduce((sum, i) => sum + this.wheels[i].omega, 0) / this.driven.length) * ratio * (30 / Math.PI);
    const rpm = Math.max(coupled, engine.idle + ((input.gear === 0 ? engine.redline : engine.launch) - engine.idle) * input.throttle);
    const spooled = engine.turbo && input.throttle > 0.05 ? clamp((rpm - 1100) / 900, 0, 1) * Math.min(1, input.throttle * 1.3) : 0;
    this.boost += (spooled - this.boost) * (1 - Math.exp(-dt / (spooled > this.boost ? 0.3 : 0.12)));
    const full = engineTorque(engine, rpm) * (1 - engine.turbo + engine.turbo * this.boost) * this.strength;
    const limit = input.direction === -1 ? clamp(1 - Math.max(0, -this.forwardSpeed) / 8, 0, 1)
      : clamp((engine.topSpeed * Math.cbrt(this.strength) - this.forwardSpeed) / 1.5, 0, 1);
    // In a bend a steered wheel covers more road than the car does along its own length.
    const spins = this.driven.map(i => {
      const { contact, omega, velocity } = this.wheels[i], turned = i < 2 ? this.steer : 0;
      const road = contact ? Math.abs(velocity.dot(this.forward) * Math.cos(turned) + velocity.dot(this.right) * Math.sin(turned)) : speed;
      return (Math.abs(omega) * spec.radius - road) / Math.max(speed, 3);
    });
    // In a bend the inner wheel goes light and spins. Its own brake holds it, so the outer one keeps pulling.
    spins.forEach((spin, i) => {
      this.traction[i] = aided ? clamp(this.traction[i] + clamp((SPIN - spin) * 40, -20, 3.5) * dt, 0.05, 1) : 1;
    });
    if (aided && Math.min(...spins) > SPIN && throttle > 0.1 && speed > 1) this.aids.stability = true;
    const drive = (throttle * input.direction * full * ratio * engine.efficiency * limit * (input.shifting ? 0.35 : 1)) / 2;
    const moved = [0, 2].map(left => clamp((this.wheels[left + 1].omega - this.wheels[left].omega) * input.direction * LOCK_RATE, -setup.locking, setup.locking));
    // Traction control asks a tire for no more than it has left beside its cornering force, before it spins.
    const pull = this.driven.map(i => {
      const axle = i >> 1, part = i % 2 ? 1 - moved[axle] : 1 + moved[axle], share = this.axles[axle];
      const { load, grip, slip, omega } = this.wheels[i], side = sideways(slip, setup.stiffness);
      const most = aided ? load * grip * spec.radius * (setup.kart ? 1 : Math.sqrt(Math.max(0.2, 1 - side * side))) : Infinity;
      return clamp(drive * part * this.traction[i] * share + engineBrakeTorque(input, omega, ratio, engine.idle) * share, -most, most);
    });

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

    const bite = brake > 0 ? this.brakeBite() : 1;

    this.wheels.forEach((wheel, i) => {
      const front = i < 2, torque = pull[i] ?? 0;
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
      const asked = brakes * (brake * bite * (front ? 2300 : 2300 * share) + (!front && input.handbrake ? 900 : 0)) + extra[i];
      const slip = (wheel.omega * spec.radius - along) / Math.max(Math.abs(along), 1.5), slipping = slip * Math.sign(along) < -0.09;
      if (slipping && Math.abs(along) > 1.5 && asked > 0) {
        this.pressure[i] = Math.max(0, this.pressure[i] - 14 * dt);
        if (brake > 0) this.aids.abs = true;
      } else this.pressure[i] = asked > 0 ? Math.min(1, this.pressure[i] + 7 * dt) : 0;
      const braking = asked * this.pressure[i];

      // Grip falls as the load rises, so the heavy nose lets go first. The rear suspension toes in under load, which holds the tail.
      wheel.grip = surface * (setup.grip[front ? 0 : 1] - setup.loadLoss * (wheel.load / this.evenLoad - 1)) * (1 - setup.slidingLoss * clamp((Math.abs(slip) - 0.13) / 0.4, 0, 1));
      const most = wheel.grip * wheel.load;
      let fy = sideways(wheel.slip, setup.stiffness) * most, fx: number, omega: number;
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
        if (Math.abs(fx) > most * bite) {
          fx = Math.sign(fx) * most * bite;
          omega = free - (fx * spec.radius * dt) / WHEEL_INERTIA;
        }
        // Brakes stop a wheel; they never turn it backwards.
        if (braking > 0 && omega * turning < 0) omega = 0;
      }
      const both = setup.kart ? 1 : Math.min(1, most / Math.max(0.001, Math.hypot(fx / bite, fy)));
      fx = setup.kart ? clamp(fx, -most * bite, most * bite) : fx * both;
      // The rear gains a little more than the front, so the tail stays behind on the parking brake.
      fy *= both * (front ? cornering : 1 + (cornering - 1) * 1.25);
      wheel.omega = clamp(omega, -250, 250);
      fx -= clamp(along * 30, -wheel.load * 0.012, wheel.load * 0.012);
      body.applyImpulseAtPoint(this.impulse.copy(wheel.forward).multiplyScalar(fx * dt), wheel.point, true);
      body.applyImpulseAtPoint(this.impulse.copy(wheel.right).multiplyScalar(fy * dt), this.sidePoint(wheel, setup.rollCenter, lifted), true);
      this.tireSlip += clamp((Math.abs(across) + Math.abs(spec.radius * wheel.omega - along) * 0.3) / 9, 0, 1) / 4;
    });

    body.applyImpulse(this.impulse.copy(this.velocity).multiplyScalar(-this.drag * this.speed * dt), true);
    const target = this.grounded === 0 && input.gear !== 0 ? engine.idle + input.throttle * 4500 : Math.min(rpm, engine.redline);
    this.rpm += (target - this.rpm) * (1 - Math.exp(-12 * dt));
  }
}
