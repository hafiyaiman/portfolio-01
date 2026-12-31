// The computer driver in front of the player: the same computed car as chaser.ts, on a line of its own.
import { DriftCar, LIMIT, speedsFor, type Other } from "./driftCar.ts";
import { between } from "./judge.ts";
import type { Level } from "./levels.ts";
import { clamp, lineAt, placeOn, sideAt, wrap, TURNS } from "./tandemLine.ts";

const RAD = Math.PI / 180;
/** `angle` in degrees. `pace` is its share of the pull a bend allows. `slow` in m/s2: how early it slows down, so that the player can see it and do the same. `wide` in metres to the outside, where the zones are and the player has room beside it. `wander`: how far its line differs from run to run. */
type Style = { angle: number; pace: number; slow: number; wide: number; wander: number };
export const LEADERS: Record<Level, Style> = {
  beginner: { angle: 24, pace: 0.8, slow: 2.2, wide: 1.5, wander: 0.2 },
  street: { angle: 33, pace: 0.87, slow: 2.8, wide: 1.5, wander: 0.35 },
  pro: { angle: 42, pace: 0.91, slow: 3.4, wide: 1.2, wander: 0.5 },
};

export class Leader extends DriftCar {
  private readonly style: Style;
  private readonly most: (s: number) => number;
  private readonly wave: [number, number];
  private aim: number;

  /** `chance` from 0 to 1 varies its line. */
  constructor(level: Level, at: { x: number; z: number; yaw: number }, chance = 0.5) {
    super(at, 1);
    this.style = LEADERS[level];
    this.most = speedsFor(LIMIT.side * this.style.pace, this.style.slow);
    this.wave = [chance * Math.PI * 2, (chance * 7.3 % 1) * Math.PI * 2];
    this.aim = this.left;
  }

  step(dt: number, other: Other) {
    const { style, wave } = this, v = this.speed, here = placeOn(this.x, this.z, this.s);
    this.s = here.s; this.left = here.left;
    const place = lineAt(this.s), side = sideAt(this.s, 9, 14), was = this.aim;
    const goal = -style.wide * side + style.wander * (Math.sin(this.s / 21 + wave[0]) + 0.5 * Math.sin(this.s / 9 + wave[1])) * Math.abs(side);
    // After the last bend it holds its line: the player may still be at its door.
    if (this.s < TURNS[TURNS.length - 1].to) this.aim += clamp(goal - this.aim, -2.6 * dt, 2.6 * dt);
    const shrink = clamp(1 - place.curve * this.left, 0.6, 1.5), drifting = v * Math.sin(wrap(this.course - place.yaw)), firm = 2.6;
    let across = v * v * place.curve / shrink + firm ** 2 * (this.aim - this.left) + 2 * firm * ((this.aim - was) / dt - drifting);
    if (this.s < -12) across = clamp(across, -2.5, 2.5);
    // It keeps going when the player sits on its door, and waits a little when the player falls far behind.
    const behind = this.s - placeOn(other.x, other.z).s, wait = clamp(1 - (behind - 12) * 0.012, 0.86, 1), soon = this.s + v * 0.12;
    const wanted = this.most(soon) * Math.sqrt(shrink) * this.tucked(this.aim, place.curve) * (this.s > 0 ? wait : 1);
    const along = 3.5 * (wanted - v) + v * (this.most(soon + 0.5) - this.most(soon - 0.5));
    // A slide of the same size all the way looks like a rail, so it breathes a little.
    const angle = (style.angle + 4 * Math.sin(this.s / 13 + wave[1])) * RAD;
    // Hit by the player, it gives way and goes on, as far as its tail stays off the barriers.
    const { gap, nx, nz } = between(this, other), room = place.half - 1.9 - Math.sign(nx * Math.cos(place.yaw) - nz * Math.sin(place.yaw)) * this.left, lean = clamp(-gap * 5, 0, 3) * clamp(room, 0, 1);
    this.move(dt, along, across, sideAt(this.s, 8, 9) * angle, { drifting, leanX: nx * lean, leanZ: nz * lean });
  }
}
