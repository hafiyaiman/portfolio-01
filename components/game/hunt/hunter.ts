/** What the Yellow Car does. It lives on the road as metres from Sempah and metres aside, and knows nothing of the picture, so a test can play it. */
import { NIGHTS, type NightRules } from "./nights.ts";

/** Metres from Sempah: from above Gohtong Jaya to the end of the climb, where the finish line stands. */
export const HUNT = { from: 9380, to: 13_176 };
/** Metres aside from where a car belongs going up: its own lane, and the one beside the wall. */
export const LANES = { outer: 0, inner: -3.4 };
/** How near a flash of the high beam works, in metres. */
export const FLASH_REACH = 60;
export const FLASHES = 3;

/** `me` is the player: metres from Sempah, metres aside, m/s up the road, and where the headlights point: 1 up the road, -1 down, 0 across it. */
export type Prey = { at: number; aside: number; speed: number; facing: number };
export type HunterPhase = "hidden" | "stalk" | "lunge" | "tired" | "past" | "parked" | "oncoming";
type Road = {
  /** m/s that a good driver has at a place. */
  pace(at: number): number;
  /** Whether a bend hides one place from the other. */
  hides(from: number, to: number): boolean;
  /** How far aside a car can be at a place, on the same side of the wall as `beside`. `down` is the side for cars going down. */
  edges(at: number, beside: number): { left: number; right: number; down: boolean };
};

const QUIET = 9, APPEAR = 105, LOSE = 190, LUNGE_FROM = 23;
/** m/s². */
const PULL = 8;
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const limit = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export class Hunter {
  phase: HunterPhase = "hidden";
  at = HUNT.from - APPEAR;
  aside = 0;
  speed = 0;
  /** 1 driving up like the player, -1 facing them. */
  way: 1 | -1 = 1;
  lights: "off" | "low" | "high" = "off";
  horn = false;
  /** Brakes in front of the player. */
  braking = false;
  /** In a lunge: it holds its line now, so a change of lanes makes it miss. */
  committed = false;
  /** Counts the places it appeared at, because a car that jumps must not be drawn sliding there. */
  jumps = 0;
  /** Seconds until something changes in this phase. */
  private wait = QUIET;
  private average = 0;
  /** Seconds that the horn still sounds. */
  private sounds = 0;
  private blocks = false;
  /** Comes straight back after this pass. */
  private back = false;
  private last: "stalk" | "parked" | "oncoming" | null = null;
  /** After the player drove past it, it follows from here. */
  private follows: number | null = null;
  private readonly road: Road;
  private readonly chance: () => number;
  private readonly night: NightRules;

  constructor(road: Road, chance: () => number = Math.random, night: NightRules = NIGHTS[2]) {
    this.road = road;
    this.chance = chance;
    this.night = night;
  }

  get shown() { return this.phase !== "hidden"; }

  /** Seconds until it comes back. */
  get calm() { return this.phase === "hidden" ? Math.max(0, this.wait) : 0; }

  /** 0 is safe, 1 is right here. */
  dread(me: Prey) {
    if (!this.shown) return 0;
    const gap = me.at - this.at;
    return limit(1 - Math.abs(gap) / (gap > 0 ? APPEAR : 90));
  }

  step(dt: number, me: Prey) {
    this.average += (Math.max(0, me.speed) - this.average) * (1 - Math.exp(-dt / 5));
    this.wait -= dt;
    const gap = me.at - this.at, far = limit((me.at - HUNT.from) / (HUNT.to - HUNT.from)), waits = me.speed < 4;
    this.horn = false;
    switch (this.phase) {
      case "hidden":
        if (this.wait <= 0) this.appear(me, far);
        return;
      case "stalk": {
        if (gap > LOSE || gap < -12) return this.hide(4);
        // Half its own skill, half the player's pace: a slower car is not lost, and driving well still helps.
        const wanted = mix(this.road.pace(this.at) * mix(0.95, 1.12, far), this.average + mix(1.5, 4, far), 0.5);
        this.drive(dt, wanted);
        this.lights = gap < 90 ? "low" : "off";
        if (this.apart(me)) return this.hide(2);
        if (gap < 45) this.steer(dt, me, waits ? 4 : 1);
        if (gap < LUNGE_FROM) {
          this.committed = false;
          this.become("lunge", 6);
        }
        return;
      }
      case "lunge":
        this.drive(dt, Math.max(0, me.speed) + mix(...this.night.faster, far), 14);
        this.lights = "high";
        if (this.apart(me)) return this.hide(2);
        // Then it holds its line, and the horn says so: a driver who changes lanes at the last moment is missed. Standing still is no way out.
        if (gap <= this.night.line && !this.committed) {
          this.committed = true;
          // Time enough to go all the way past.
          this.wait = 9;
          this.sounds = 0.8;
        }
        this.sounds -= dt;
        this.horn = this.committed && this.sounds > 0;
        if (!this.committed || waits) this.steer(dt, me, waits ? 4 : 1.3);
        if (gap < -9) {
          this.blocks = this.chance() < mix(...this.night.brakes, far);
          // A night without this must not use up a random number here.
          this.back = !this.blocks && this.night.returns > 0 && this.chance() < this.night.returns;
          // To come back it has to get far enough ahead first, which takes longer.
          return this.become("past", this.blocks ? 12 : this.back ? 9 : 3);
        }
        if (this.wait <= 0 || gap > 40) this.become("tired", 3.5);
        return;
      case "tired":
        this.drive(dt, Math.max(0, me.speed - 7));
        this.lights = "low";
        if (gap < -9) return this.hide(5);
        if (this.wait <= 0) this.hide(6);
        return;
      case "past": {
        // It shot past. Now it is in the light of the player's lamps, and may brake there.
        const ahead = -gap, slows = this.blocks && (this.braking || ahead > 24);
        this.braking = slows;
        this.drive(dt, slows ? Math.max(0, me.speed - 4.5) : Math.max(0, me.speed) + 11, 9);
        this.lights = slows ? "low" : "off";
        if (slows && ahead > 20) this.steer(dt, me, 1.3);
        if (gap > 9) {
          this.follows = 45;
          return this.hide(4);
        }
        if (this.back && ahead > 60) {
          this.follows = 45;
          return this.hide(2.4, true);
        }
        if (ahead > 80 || this.wait <= 0) this.hide(5);
        return;
      }
      case "parked": {
        const ahead = -gap;
        this.speed = 0;
        this.lights = ahead > 75 ? "off" : ahead > 40 ? "low" : "high";
        if (gap > 7) {
          this.follows = 45;
          return this.hide(2);
        }
        // Somebody who waits for it to leave does not get away with it.
        if (this.wait <= 0) this.hide(1);
        return;
      }
      case "oncoming": {
        const ahead = -gap;
        this.drive(dt, mix(13, 19, far));
        this.lights = ahead > 85 ? "low" : "high";
        this.horn = ahead < 55 && ahead > 20;
        // It comes for the player and then has to stay on its line, so that the last moment belongs to them.
        if (ahead < 120 && ahead > 62) this.steer(dt, me, 1.8);
        if (gap > 14 || this.wait <= 0) this.hide(4);
      }
    }
  }

  /** Whether the high beam would hit it: it only shines forwards. */
  lit(me: Prey) {
    const ahead = this.at - me.at;
    return this.shown && Math.abs(ahead) < FLASH_REACH && Math.sign(ahead) * me.facing > 0.4;
  }

  /** The high beam. True when it drove the car away. */
  flash(me: Prey): boolean {
    if (!this.lit(me)) return false;
    this.follows = null;
    this.hide(9);
    return true;
  }

  private become(phase: HunterPhase, wait: number) {
    this.phase = phase;
    this.wait = wait;
  }

  /** The night stretches or shortens the wait, unless it is `exact`. */
  private hide(wait: number, exact = false) {
    this.become("hidden", exact ? wait : Math.max(this.night.least, wait * this.night.waits));
    this.lights = "off";
    this.horn = this.braking = this.committed = false;
    this.speed = 0;
  }

  /** The wall stands between them. */
  private apart(me: Prey) { return this.road.edges(this.at, this.aside).down !== this.road.edges(me.at, me.aside).down; }

  private appear(me: Prey, far: number) {
    const left = HUNT.to - me.at, dice = this.chance();
    this.jumps++;
    // The first time it comes from behind, and near the end there is no road left to wait on.
    const kind = this.follows !== null || this.last === null || left < 420 ? "stalk"
      : dice < 0.36 ? (this.last === "parked" ? "oncoming" : "parked")
      : dice < 0.66 ? (this.last === "oncoming" ? "stalk" : "oncoming") : this.last === "stalk" ? "parked" : "stalk";
    this.last = kind;
    if (kind === "stalk") {
      this.way = 1;
      this.at = me.at - (this.follows ?? mix(APPEAR, 75, far));
      this.aside = this.within(me);
      this.speed = this.follows ? me.speed * 0.8 : this.average;
      this.follows = null;
      return this.become("stalk", 0);
    }
    this.way = -1;
    const mine = me.aside < (LANES.outer + LANES.inner) / 2 ? LANES.inner : LANES.outer, other = mine === LANES.inner ? LANES.outer : LANES.inner;
    const lane = this.chance() < 0.7 ? mine : other;
    if (kind === "parked") {
      let ahead = 110;
      while (ahead < 240 && !this.road.hides(me.at, me.at + ahead)) ahead += 10;
      this.at = Math.min(HUNT.to - 130, me.at + ahead + 15);
      this.aside = this.onWay(me, lane);
      this.speed = 0;
      return this.become("parked", 22);
    }
    this.at = Math.min(HUNT.to - 40, me.at + 230);
    this.aside = this.onWay(me, lane);
    this.speed = 13;
    this.become("oncoming", 18);
  }

  private drive(dt: number, wanted: number, pull = PULL) {
    this.speed = Math.max(0, this.speed + limit(wanted - this.speed, -pull * dt, pull * dt));
    this.at += this.way * this.speed * dt;
  }

  /** The nearest to the player's own line that the road allows where this car is. */
  private within(me: Prey) {
    const { left, right } = this.road.edges(this.at, me.aside);
    return limit(me.aside, right, left);
  }

  /** `lane` belongs to the way up. Somebody on the way down is met there. */
  private onWay(me: Prey, lane: number) { return this.road.edges(me.at, me.aside).down ? this.within(me) : lane; }

  private steer(dt: number, me: Prey, speed: number) {
    this.aside += limit(this.within(me) - this.aside, -speed * dt, speed * dt);
  }
}

/** Half of a car, in metres. */
const WIDE = 0.86, LONG = 2.12, HIGH = 1.6;
/** Whether it touches the player: the player's place seen from the Yellow Car, to its side, above it and along it, and the cosine of the angle between the two cars. */
export function touches(aside: number, above: number, along: number, facing = 1) {
  const cos = Math.min(1, Math.abs(facing)), sin = Math.sqrt(1 - cos * cos);
  return Math.abs(above) < HIGH && Math.abs(aside) < WIDE + WIDE * cos + LONG * sin && Math.abs(along) < LONG + LONG * cos + WIDE * sin;
}
