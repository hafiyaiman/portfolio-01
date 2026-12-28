import { HUNT, type Hunter, type Prey } from "./hunter.ts";
import type { huntRoad } from "./huntRoad.ts";
import { NIGHTS, type NightRules } from "./nights.ts";

/** What looks or sounds like the Yellow Car and can touch nobody.
 * "eyes": two lamps far behind that rush at the player and go out.
 * "watch": it stands on the other side of the wall and puts its lamps on when the player comes by.
 * "pass": it drives by and is not there.
 * "mirror": it fills the mirror for a moment, and the road behind is empty.
 * "block": it stands in the other lane, puts its lamps on and is gone before the player gets there. */
export type Phantom = {
  phase: "eyes" | "watch" | "pass" | "mirror" | "block"; at: number; aside: number; speed: number; way: 1 | -1; lights: "off" | "low" | "high"; braking: boolean; jumps: number;
  /** Where there is anything to see of it. */
  seen: "all" | "mirror" | "none";
};
/** Something strikes the car, or somebody breathes in it. */
type Heard = "knock" | "breath";
type Scare = Phantom["phase"] | "blackout" | Heard;
type Road = Pick<ReturnType<typeof huntRoad>, "pace" | "edges">;

/** Seconds before it comes in which everything goes quiet, and how much of that no scare may take. */
const HUSH = 2.2, QUIET = 1.6;
const EYES = { behind: 90, stops: 24, seconds: 2 }, PASS = { behind: 48, ahead: 75, faster: 26, seconds: 5 }, MIRROR = { behind: 8.5, seconds: 0.8 };
const WATCH = { nearest: 75, farthest: 130, wakes: 30, sleeps: -14, gone: -32 };
const BLOCK = { ahead: 95, wakes: 50, gone: 16, seconds: 5 };
/** Seconds without headlights, and how far the street lamps go out with them. */
const BLACKOUT = { seconds: 1, reach: 230 };
const KNOCK = 0.9, BREATH = 1.5;
/** While it follows from farther away than this, the player still hears things. */
const FAR = 50;
/** Lanes going up. */
const LANES = [0, -3.4];

/** Frightens the player between two visits of the Yellow Car, and while it is still far behind. It never sounds the horn, because that has a meaning, and changes nothing that the hunter does. */
export class Scares {
  phantom: Phantom | null = null;
  /** The quiet before it comes. */
  hush = false;
  /** The headlights are dead. */
  dark = false;
  /** Every street lamp up to here is out. */
  darkTo = 0;
  blackouts = 0;
  /** Counted for their sounds. */
  knocks = 0;
  breaths = 0;
  private wait = Infinity;
  private stir = 0;
  private age = 0;
  private busy = 0;
  private darkFor = 0;
  private count = 1000;
  private away = false;
  private follows = false;
  private last: Scare | null = null;
  private readonly used = new Map<Scare, number>();
  private readonly road: Road;
  private readonly chance: () => number;
  private readonly night: Pick<NightRules, "pause" | "blackouts">;
  /** Leaves out the hard ones: the blackout, the knock, and the car in the mirror or in the other lane. */
  private readonly gentle: boolean;

  constructor(road: Road, chance: () => number = Math.random, night: Pick<NightRules, "pause" | "blackouts"> = NIGHTS[2], gentle = false) {
    this.road = road;
    this.chance = chance;
    this.night = night;
    this.gentle = gentle;
  }

  step(dt: number, me: Prey, hunter: Pick<Hunter, "shown" | "calm" | "jumps" | "phase" | "at">) {
    this.darkFor -= dt;
    this.busy -= dt;
    this.dark = this.darkFor > 0;
    if (hunter.shown) {
      this.phantom = null;
      this.hush = this.away = false;
      return this.stirs(dt, hunter.phase === "stalk" && me.at - hunter.at > FAR);
    }
    this.follows = false;
    // The quiet before it has ever come stays quiet.
    if (!this.away) {
      this.away = true;
      this.wait = hunter.jumps ? this.pause() : Infinity;
    }
    if (!this.phantom && this.busy <= 0) this.wait -= dt;
    if (this.wait <= 0) this.next(me, hunter.calm);
    if (this.phantom) this.move(dt, me, this.phantom);
    // A player who brakes for it still gets the quiet.
    if (this.phantom?.phase === "block" && hunter.calm < QUIET) this.phantom = null;
    // One that still stands there puts its lamps out for the quiet.
    const stands = this.phantom?.phase === "watch";
    this.hush = hunter.calm < HUSH && this.busy <= 0 && (!this.phantom || stands);
    if (this.hush && this.phantom) this.phantom.lights = "off";
  }

  /** Whether the car falls silent, so that the scare is heard. */
  get silent() { return this.busy > 0 || this.phantom?.phase === "mirror" || (this.phantom?.phase === "block" && this.phantom.lights === "high"); }

  private pause() {
    const [from, to] = this.night.pause;
    return from + (to - from) * this.chance();
  }

  /** What the player hears while it is still far behind. */
  private stirs(dt: number, far: boolean) {
    if (!far) return;
    if (!this.follows) {
      this.follows = true;
      this.stir = 3 + 5 * this.chance();
    }
    this.stir -= dt;
    if (this.stir > 0) return;
    this.stir = 12 + 8 * this.chance();
    this.hear(this.gentle || this.last === "knock" || (this.last !== "breath" && this.chance() < 0.5) ? "breath" : "knock");
  }

  private hear(scare: Heard) {
    this.last = scare;
    this.busy = scare === "knock" ? KNOCK : BREATH;
    if (scare === "knock") this.knocks++;
    else this.breaths++;
  }

  /** One of those that came least often so far. */
  private next(me: Prey, calm: number) {
    this.wait = this.pause();
    const able = (["eyes", "watch", "pass", "mirror", "block", "blackout", "knock", "breath"] as const).filter(scare => scare !== this.last && this.able(scare, me, calm));
    const fewest = Math.min(...able.map(scare => this.used.get(scare) ?? 0)), rare = able.filter(scare => (this.used.get(scare) ?? 0) === fewest);
    if (!rare.length) return;
    const scare = rare[Math.floor(this.chance() * rare.length) % rare.length];
    this.used.set(scare, fewest + 1);
    this.begin(scare, me, calm);
  }

  private able(scare: Scare, me: Prey, calm: number) {
    if (scare === "blackout" && !this.night.blackouts) return false;
    if (this.gentle && (scare === "blackout" || scare === "mirror" || scare === "block" || scare === "knock")) return false;
    switch (scare) {
      case "eyes": return calm > EYES.seconds + QUIET;
      case "pass": return calm > (PASS.ahead + PASS.behind) / PASS.faster + QUIET && me.speed > 8;
      case "mirror": return calm > MIRROR.seconds + QUIET && me.speed > 6;
      case "block": return me.speed > 12 && calm > (BLOCK.ahead - BLOCK.gone) / me.speed + 0.5 + QUIET && me.at < HUNT.to - 350 && !this.road.edges(me.at, me.aside).down;
      case "blackout": return calm > BLACKOUT.seconds + QUIET && me.at < HUNT.to - 400 && [0, 20, 40, 60].every(ahead => this.road.pace(me.at + ahead) > 21);
      case "watch": return this.place(me, calm) !== null;
      case "knock": return calm > KNOCK + QUIET;
      case "breath": return calm > BREATH + QUIET;
    }
  }

  /** Where it can stand so that the player has driven by before the real one comes. */
  private place(me: Prey, calm: number) {
    const ahead = Math.min(WATCH.farthest, 0.85 * me.speed * (calm - 0.5) + WATCH.gone), at = me.at + ahead;
    if (ahead < WATCH.nearest || at > HUNT.to - 300 || this.road.edges(me.at, me.aside).down) return null;
    const { left, right, down } = this.road.edges(at, -11);
    return down && left > -13 && left - right > 3 ? { at, aside: left - 1.2 } : null;
  }

  private begin(scare: Scare, me: Prey, calm: number) {
    this.last = scare;
    this.age = 0;
    if (scare === "knock" || scare === "breath") return this.hear(scare);
    if (scare === "blackout") {
      this.busy = this.darkFor = BLACKOUT.seconds;
      this.dark = true;
      this.darkTo = me.at + BLACKOUT.reach;
      this.blackouts++;
      return;
    }
    const plain = { phase: scare, braking: false, jumps: ++this.count, way: 1 as const, aside: 0, speed: me.speed }, other = LANES[me.aside < -1.7 ? 0 : 1];
    if (scare === "eyes") this.phantom = { ...plain, at: me.at - EYES.behind, lights: "low", seen: "all" };
    else if (scare === "pass") this.phantom = { ...plain, at: me.at - PASS.behind, aside: other, lights: "off", seen: "none" };
    else if (scare === "mirror") this.phantom = { ...plain, at: me.at - MIRROR.behind, aside: me.aside, lights: "high", seen: "mirror" };
    else if (scare === "block") this.phantom = { ...plain, at: me.at + BLOCK.ahead, aside: other, way: -1, speed: 0, lights: "off", seen: "all" };
    else {
      const stands = this.place(me, calm);
      if (stands) this.phantom = { ...plain, ...stands, way: -1, speed: 0, lights: "off", seen: "all" };
    }
  }

  private move(dt: number, me: Prey, phantom: Phantom) {
    this.age += dt;
    const pace = Math.max(0, me.speed), before = phantom.at;
    let over = false;
    switch (phantom.phase) {
      case "eyes":
        // Slow at first, and then much too fast.
        phantom.at = me.at - EYES.behind + (EYES.behind - EYES.stops) * Math.min(1, this.age / EYES.seconds) ** 2;
        phantom.speed = Math.max(0, (phantom.at - before) / dt);
        phantom.lights = this.age > EYES.seconds * 0.6 ? "high" : "low";
        over = this.age > EYES.seconds;
        break;
      case "pass":
        phantom.speed = pace + PASS.faster;
        phantom.at += phantom.speed * dt;
        over = phantom.at - me.at > PASS.ahead || this.age > PASS.seconds;
        break;
      case "mirror":
        phantom.at = me.at - MIRROR.behind;
        phantom.aside = me.aside;
        phantom.speed = pace;
        over = this.age > MIRROR.seconds;
        break;
      case "block":
        phantom.lights = phantom.at - me.at < BLOCK.wakes ? "high" : "off";
        over = phantom.at - me.at < BLOCK.gone || this.age > BLOCK.seconds;
        break;
      case "watch": {
        const ahead = phantom.at - me.at;
        phantom.lights = ahead < WATCH.wakes && ahead > WATCH.sleeps ? "high" : "off";
        over = ahead < WATCH.gone;
      }
    }
    if (over) this.phantom = null;
  }
}
