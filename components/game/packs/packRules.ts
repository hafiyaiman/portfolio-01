import { LAP_START, progressNear, START_METRES } from "../multiplayer/raceRoutes.ts";
import { PACK_IDS, type At, type News, type PackId, type PackView } from "./packMessages.ts";
import { PACK_ROWS } from "./packRows.ts";

/** Every number of the packs, in ms and metres. To be tuned by playing. */
export const PACK = {
  /** A taken pack is back after this. */
  boxBack: 4000,
  turbo: 2000, turboLast: 2500,
  payung: 12_000,
  spill: 20_000, spillOwn: 2000, spillWide: 3, slide: 1500, slideGrip: 0.5,
  mist: 3000,
  /** Kabus and Monyet, after they are used. */
  arrives: 1500,
  /** The Durian arrives after this, picks its side this long before, and hits within this many metres. */
  durian: 2500, durianPicks: 1000, durianReach: 2.5,
  spin: 2000,
  /** Nothing can hit a driver for this long after an effect. */
  safe: 4000,
  /** A hit that waited for a pause lands this long after it. */
  resume: 1000,
  /** How long the server waits for a game's word. */
  answer: 1000,
} as const;

/** The packs that have rules so far. The other four come next. */
export const READY: readonly PackId[] = ["turbo", "payung"];

/** Percent of each pack, in the order of PACK_IDS. */
const TABLE = {
  first: [15, 45, 40, 0, 0, 0],
  front: [25, 20, 25, 15, 15, 0],
  back: [35, 10, 10, 20, 20, 5],
  last: [45, 5, 0, 20, 15, 15],
  practice: [1, 1, 1, 1, 1, 1],
};
const rowOf = (place: number, drivers: number) => (place === 1 ? "first" : place === drivers ? "last" : place <= Math.ceil(drivers / 2) ? "front" : "back");

type Draw = { practice: boolean; /** One is held or rolling, and there is only one in a race. */ durianOut: boolean; /** The packs of this race. All when left out. */ only?: readonly PackId[] };

/** What is in a pack. `place` counts from 1, `share` is from 0 up to 1. */
export function drawPack(place: number, drivers: number, share: number, { practice, durianOut, only = PACK_IDS }: Draw): PackId {
  const row = TABLE[practice ? "practice" : rowOf(place, drivers)].map((part, i) => (only.includes(PACK_IDS[i]) ? part : 0));
  let left = share * row.reduce((sum, part) => sum + part, 0);
  const drawn = PACK_IDS[row.findIndex(part => (left -= part) < 0)] ?? "turbo";
  return drawn === "durian" && durianOut ? "turbo" : drawn;
}

/** A pack counts as reached this many metres from it. The car goes on while its claim travels. */
const REACH = 40;
/** A place this far ahead was not driven to, as in RaceRun. Who was not heard of for a while may be as much farther as anyone can drive in that time, in m/s. */
const SHORT_CUT = 60, FASTEST = 70;
const NEWS_KEPT = 6, CLOCK_WRAP = 2 ** 32;

type Gone = "lost" | "finished" | "out";
type Driver = {
  grid: number;
  /** Farthest place, and where the car is now, both as progress in the race. */
  farthest: number;
  at: number;
  /** When the car was last seen. */
  seen: number | null;
  gone: Gone | null;
  held: PackId | null;
  shield: number | null;
};
type Taken = { row: number; box: number; back: number; by: number; pack: PackId };
export type PackSave = { drivers: Driver[]; taken: Taken[]; effects: PackView["effects"]; news: News[]; lastId: number };
export type Seen = { /** From Sempah. */ metres: number | null; driving: boolean; teleport: number; position: At };

/** All rules of the packs in one race. The room server runs one, and a player who practises alone runs one in the page. Every moment is Date.now(). Methods return whether the view has changed. */
export class PackGame {
  private readonly race: number;
  private readonly random: () => number;
  private readonly practice: boolean;
  private readonly only?: readonly PackId[];
  private state: PackSave;

  constructor(race: number, grids: number[], { random = Math.random, practice = false, only, saved }: { random?: () => number; practice?: boolean; only?: readonly PackId[]; saved?: PackSave } = {}) {
    this.race = race;
    this.random = random;
    this.practice = practice;
    this.only = only;
    this.state = saved ?? {
      drivers: grids.map(grid => ({ grid, farthest: START_METRES, at: START_METRES, seen: null, gone: null, held: null, shield: null })),
      taken: [], effects: [], news: [], lastId: 0,
    };
  }

  /** From each state of a car. */
  see(grid: number, { metres }: Seen, now: number): boolean {
    const driver = this.driver(grid);
    if (!driver || driver.gone === "finished" || driver.gone === "out") return false;
    const before = this.order().join();
    driver.gone = null;
    const away = Math.max(0, now - (driver.seen ?? now)) / 1000, at = metres === null ? null : progressNear("loop", metres, driver.farthest);
    driver.seen = now;
    if (at !== null && at <= driver.farthest + SHORT_CUT + away * FASTEST) {
      driver.at = at;
      driver.farthest = Math.max(driver.farthest, at);
    }
    return this.order().join() !== before;
  }

  /** Who is lost comes back when their car is seen. The others do not. */
  gone(grid: number, why: Gone, now: number): boolean {
    const driver = this.driver(grid);
    if (!driver || driver.gone === "finished" || driver.gone === "out") return false;
    driver.gone = why;
    if (why === "lost") driver.seen = now;
    else {
      driver.held = driver.shield = null;
      this.state.effects = this.state.effects.filter(effect => effect.grid !== grid);
    }
    return true;
  }

  claim(grid: number, row: number, box: number, now: number): boolean {
    const driver = this.driving(grid), place = PACK_ROWS[row];
    if (!driver || driver.held || !place || !(box in place.across) || Math.abs(LAP_START + place.metres - driver.at) > REACH) return false;
    this.tick(now);
    const { taken } = this.state, before = taken.find(other => other.row === row && other.box === box);
    if (before) {
      if (before.by === grid) return false;
      this.tell({ at: now, what: "late", pack: before.pack, by: grid, to: null });
      return true;
    }
    const order = this.order(), pack = drawPack(order.indexOf(grid) + 1, order.length, this.random(), { practice: this.practice, durianOut: this.durianOut(), only: this.only });
    taken.push({ row, box, back: now + PACK.boxBack, by: grid, pack });
    driver.held = pack;
    return true;
  }

  use(grid: number, now: number): boolean {
    const driver = this.driving(grid);
    if (!driver?.held) return false;
    if (driver.held === "turbo") {
      const order = this.order(), place = order.indexOf(grid);
      this.state.effects = this.state.effects.filter(effect => effect.grid !== grid || effect.what !== "turbo");
      this.state.effects.push({ grid, what: "turbo", from: now, until: now + (place > 0 && place >= order.length - 2 ? PACK.turboLast : PACK.turbo) });
    } else if (driver.held === "payung") driver.shield = now + PACK.payung;
    else return false;
    driver.held = null;
    return true;
  }

  /** Ends what is over. */
  tick(now: number): boolean {
    const { state } = this, count = () => state.taken.length + state.effects.length + state.drivers.filter(({ shield }) => shield !== null).length, before = count();
    state.taken = state.taken.filter(({ back }) => now < back);
    state.effects = state.effects.filter(({ until }) => now < until);
    for (const driver of state.drivers) if (driver.shield !== null && now >= driver.shield) driver.shield = null;
    return count() !== before;
  }

  /** Grids of those still driving, first to last. */
  order(): number[] {
    return this.state.drivers.filter(({ gone }) => !gone).sort((a, b) => b.farthest - a.farthest || a.grid - b.grid).map(({ grid }) => grid);
  }

  view(): PackView {
    const clock = (moment: number) => moment % CLOCK_WRAP, { drivers, taken, effects, news } = this.state;
    return {
      race: this.race,
      order: this.order(),
      held: drivers.map(({ held }) => held),
      aim: drivers.map(() => null),
      taken: taken.map(({ row, box, back }) => ({ row, box, back: clock(back) })),
      shields: drivers.flatMap(({ grid, shield }) => (shield === null ? [] : [{ grid, until: clock(shield) }])),
      spills: [],
      flights: [],
      effects: effects.map(effect => ({ ...effect, from: clock(effect.from), until: clock(effect.until) })),
      news: news.map(one => ({ ...one, at: clock(one.at) })),
    };
  }

  /** Plain data, for a server that may be started again. */
  save(): PackSave { return structuredClone(this.state); }

  private driver(grid: number) { return this.state.drivers.find(driver => driver.grid === grid); }
  private driving(grid: number) {
    const driver = this.driver(grid);
    return driver && !driver.gone ? driver : undefined;
  }

  private durianOut() { return this.state.drivers.some(({ held }) => held === "durian"); }

  private tell(news: Omit<News, "id">) {
    this.state.news = [...this.state.news, { ...news, id: ++this.state.lastId }].slice(-NEWS_KEPT);
  }
}
