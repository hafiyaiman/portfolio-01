// The computer driver behind the player: a computed drifting car. It pulls no harder than the S15 did in tests, and its angle turns no faster, so it never spins and always comes back.
import { between, slipOf } from "./judge.ts";
import { DriftCar, LIMIT, speedsFor, type Other } from "./driftCar.ts";
import { clamp, lineAt, placeOn, sideAt, smooth, START, TURNS, wrap } from "./tandemLine.ts";
import type { Level } from "./levels.ts";

const RAD = Math.PI / 180;
/** `door` is the gap it wants beside the player and `back` how far it hangs behind, in metres. `angle` in degrees, `delay` in seconds. `firm` and `pull` are how hard it corrects sideways and along the road, `help` its share of extra grip. */
type Style = { angle: number; door: number; back: number; firm: number; pull: number; delay: number; help: number; over: number };
export const CHASERS: Record<Level, Style> = {
  beginner: { angle: 25, door: 1.6, back: 1.6, firm: 2.4, pull: 0.9, delay: 0.25, help: 1, over: 1 },
  street: { angle: 35, door: 1, back: 1.2, firm: 2.8, pull: 1.3, delay: 0.16, help: 1.04, over: 1.03 },
  pro: { angle: 43, door: 0.5, back: 0.9, firm: 3.2, pull: 1.8, delay: 0.08, help: 1.08, over: 1.06 },
};

/** Metres that it stays farther from the outside of a bend. */
const TAIL = 1.2;
/** Metres from middle to middle that it falls back to cross over: a car and a bit. */
const CROSS = 5.8;

export class Chaser extends DriftCar {
  private readonly style: Style;
  private readonly bend: (s: number) => number;
  private time = 0;
  private seen: (Other & { at: number })[] = [];
  private last: { course: number; at: number; speed: number } | null = null;
  private turn = 0;
  private slows = 0;
  private otherS: number;
  private side = 0;
  /** The side it was on while it is not clear of the player yet. */
  private hold = 0;
  private aim: number | null = null;
  private dodge = 0;
  private trace: [s: number, speed: number][] = [];

  constructor(level: Level, at: { x: number; z: number; yaw: number }, otherS: number) {
    super(at, CHASERS[level].help);
    this.style = CHASERS[level];
    this.bend = speedsFor(LIMIT.side * this.style.help);
    this.otherS = otherS;
  }

  step(dt: number, other: Other) {
    const { style } = this, v = this.speed, here = placeOn(this.x, this.z, this.s), t = (this.time += dt);
    this.s = here.s; this.left = here.left;
    const fx = Math.sin(this.course), fz = Math.cos(this.course), place = lineAt(this.s), soon = this.s + v * 0.15;

    // It sees the player a moment late, and thinks the car on along its turn.
    this.seen.push({ ...other, at: t });
    while (this.seen.length > 1 && t - this.seen[1].at >= style.delay) this.seen.shift();
    const o = this.seen[0], lag = t - o.at, speed = Math.hypot(o.vx, o.vz), course = speed > 0.5 ? Math.atan2(o.vx, o.vz) : o.yaw;
    if (!this.last || o.at > this.last.at) {
      if (this.last) {
        const passed = o.at - this.last.at;
        this.turn += (wrap(course - this.last.course) / passed - this.turn) * 0.08;
        this.slows += ((speed - this.last.speed) / passed - this.slows) * (1 - Math.exp(-passed / 0.1));
      }
      this.last = { course, at: o.at, speed };
    }
    const turn = speed > 3 ? clamp(this.turn, -1.3, 1.3) : 0, going = course + turn * lag, middle = course + turn * lag / 2;
    const ox = o.x + Math.sin(middle) * speed * lag, oz = o.z + Math.cos(middle) * speed * lag, ovx = Math.sin(going) * speed, ovz = Math.cos(going) * speed, slide = speed > 3 ? clamp(slipOf(o) * RAD, -0.9, 0.9) : 0;
    const O = placeOn(ox, oz, this.otherS), there = lineAt(O.s);
    this.otherS = O.s;

    // Beside the door on the inside of the bend. Between bends it falls back and crosses over behind, and after the last one it stays there and both pull up side by side.
    const over = TURNS[TURNS.length - 1], inside = O.s > over.to - 10 ? over.left : sideAt(O.s, 15, 18), room = O.half - 2.2 - O.left * inside;
    this.side += (inside * smooth((room - 0.6 - style.door) / 1.4) - this.side) * (1 - Math.exp(-dt / 0.25));
    // It crosses over only once it really is behind, or it would cut into the rear of the player.
    const clear = smooth((O.s - this.s - 3.2) / 1.6);
    if (clear > 0.95 || this.side * this.hold >= this.hold ** 2 || (this.left - O.left) * this.side > 0.7) this.hold = this.side;
    const at = this.hold + (this.side - this.hold) * clear, beside = at * (1.66 + style.door), back = style.back + (CROSS - style.back) * (1 - this.side ** 2), faces = wrap(going - there.yaw) + slide * Math.abs(at);
    // Outside in a bend its tail hangs over the edge, where the barriers stand.
    const bent = clamp(place.curve / 0.05, -1, 1), wide = place.half - 2.2, goal = clamp(O.left + Math.cos(faces) * beside - Math.sin(faces) * back, -wide + TAIL * Math.max(0, bent), wide - TAIL * Math.max(0, -bent)), target = O.s - Math.sin(faces) * beside - Math.cos(faces) * back;
    // The player brakes far harder than a slide does, stands or spins: it goes to the free side.
    const ahead = O.s - this.s, alarm = this.s > START + 15 && ahead > -1 && ahead < 13 && (this.slows < -5.5 && v > speed + 0.3 || speed < 6.5 && v - speed > 2 || speed > 3 && Math.abs(slipOf(o)) > 65);
    if (alarm) this.dodge ||= this.left - O.left > 0.4 ? 1 : this.left - O.left < -0.4 ? -1 : O.left > 0 ? -1 : 1;
    else if (v - speed < 0.5) this.dodge = 0;
    const was = this.aim ?? this.left, pace = (this.dodge ? 7 : this.s < TURNS[0].from - 12 ? Math.min(2, v * 0.12) : (goal - was) * bent < 0 ? 4 - 2 * Math.abs(bent) : 4) * dt, wanted = this.dodge ? clamp(O.left + this.dodge * 3.4, 1.4 - place.half, place.half - 1.4) : goal;
    const aim = (this.aim = was + clamp(wanted - was, -pace, pace)), shrink = clamp(1 - place.curve * this.left, 0.6, 1.5), drifting = v * Math.sin(wrap(this.course - place.yaw));
    const pacing = speed * Math.cos(wrap(course - there.yaw)) / (1 - there.curve * O.left);
    let along = 3.5 * (Math.max(0, (pacing + style.pull * (target - this.s)) * shrink) - v);
    let across = v * v * place.curve / shrink + style.firm ** 2 * (aim - this.left) + 2 * style.firm * ((aim - was) / dt - drifting);
    let angle = clamp(Math.abs(slide) * 0.8 + style.angle * RAD * 0.2, 15 * RAD, (style.angle + 5) * RAD);
    if (this.dodge) { angle = 12 * RAD; along = Math.min(along, -7); }

    // Never much faster than its own bend allows. A little of what the player has just shown there is allowed too.
    const { trace } = this;
    if (!trace.length || O.s > trace[trace.length - 1][0] + 0.5) trace.push([O.s, speed]);
    while (trace.length > 2 && trace[1][0] < soon) trace.shift();
    const own = this.bend(soon) * Math.sqrt(shrink), shown = trace[0][0] < soon + 1 ? trace[0][1] * style.over : 0, most = Math.max(own, Math.min(shown, own * 1.12)) * this.tucked(aim, place.curve);
    along = Math.min(along, 3 * (most - v) + (shown > own ? 0 : v * (this.bend(soon + 0.5) - this.bend(soon - 0.5))));
    // Too close within a moment: it gives way.
    const h = 0.2, { gap } = between({ x: this.x + this.vx * h, z: this.z + this.vz * h, yaw: this.yaw }, { x: ox + ovx * h, z: oz + ovz * h, yaw: o.yaw });
    let leanX = 0, leanZ = 0;
    if (gap < 0.35) {
      const dx = this.x - ox, dz = this.z - oz, far = Math.hypot(dx, dz) || 1, push = (0.35 - gap) * 18, lean = clamp((0.25 - gap) * 3, 0, 1.2);
      along += (dx * fx + dz * fz) / far * push; across += (dx * fz - dz * fx) / far * push;
      leanX = dx / far * lean; leanZ = dz / far * lean;
    }
    // On the run-up a hard pull sideways would cost the speed that it needs to stay with the player.
    if (this.s < TURNS[0].from - 12 && !this.dodge) across = clamp(across, -2.5, 2.5);
    this.move(dt, along, across, sideAt(this.s, 7, 9) * angle, { drifting, leanX, leanZ, hard: this.dodge !== 0 });
  }
}
