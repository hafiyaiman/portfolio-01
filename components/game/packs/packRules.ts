import type { HitTotals } from "../multiplayer/raceMessages.ts";
import { LAP_START, progressNear, START_METRES } from "../multiplayer/raceRoutes.ts";
import { PACK_IDS, type At, type EffectId, type Flight, type News, type PackId, type PackRequest, type PackView } from "./packMessages.ts";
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

/** Percent of each pack, in the order of PACK_IDS. */
const TABLE = {
  first: [15, 45, 40, 0, 0, 0],
  front: [25, 20, 25, 15, 15, 0],
  back: [35, 10, 10, 20, 20, 5],
  last: [45, 5, 0, 20, 15, 15],
  practice: [1, 1, 1, 1, 1, 1],
};
const rowOf = (place: number, drivers: number) => (place === 1 ? "first" : place === drivers ? "last" : place <= Math.ceil(drivers / 2) ? "front" : "back");

type Draw = { practice: boolean; /** One is held or rolling, and there is only one in a race. */ durianOut: boolean };

/** What is in a pack. `place` counts from 1, `share` is from 0 up to 1. */
export function drawPack(place: number, drivers: number, share: number, { practice, durianOut }: Draw): PackId {
  const row = TABLE[practice ? "practice" : rowOf(place, drivers)];
  let left = share * row.reduce((sum, part) => sum + part, 0);
  const drawn = PACK_IDS[row.findIndex(part => (left -= part) < 0)] ?? "turbo";
  return drawn === "durian" && durianOut ? "turbo" : drawn;
}

/** A pack counts as reached this many metres from it. The car goes on while its claim travels. */
const REACH = 40;
/** A place this far ahead was not driven to, as in RaceRun. Who was not heard of for a while may be as much farther as anyone can drive in that time, in m/s. */
const SHORT_CUT = 60, FASTEST = 70;
/** After a car was put back on the road, nobody aims at it for this long. "No one to hit" is said again after the same time. */
const PUT_BACK = 1000, SAID_AGAIN = 1000;
/** A game's word about the durian may come this long before it lands, as its clock may be a little ahead. */
const EARLY = 250;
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
  /** When the open Payung closes. */
  shield: number | null;
  /** Where the car was last seen. */
  position: At | null;
  teleport: number | null;
  /** Since when the player is in the menu. */
  paused: number | null;
  /** When the car was last put back on the road, and when it last drove on after that or after a pause. */
  put: number | null;
  back: number | null;
  /** Nothing hits before this. */
  safe: number;
  /** How often this driver was hit, and has hit others. */
  got: number;
  gave: number;
};
/** One on its way, with what only the referee knows. `due` is when it lands without any pause. */
type Travelling = Flight & { due: number; /** Whether a Payung was open when it landed. Null before. */ covered: boolean | null; /** What the target's game said about the durian. */ word: boolean | null };
type Taken = { row: number; box: number; back: number; by: number; pack: PackId };
export type PackSave = { drivers: Driver[]; taken: Taken[]; effects: PackView["effects"]; spills: PackView["spills"]; flights: Travelling[]; aim: PackView["aim"]; news: News[]; lastId: number };
export type Seen = { /** From Sempah. */ metres: number | null; driving: boolean; teleport: number; position: At };

const AIMED = ["kabus", "monyet", "durian"] as const;
const isAimed = (pack: PackId | null): pack is Flight["pack"] => (AIMED as readonly (PackId | null)[]).includes(pack);

/** All rules of the packs in one race. The room server runs one, and a player who practises alone runs one in the page. Every moment is Date.now(). Methods return whether the view has changed, also by what was due before. */
export class PackGame {
  private readonly race: number;
  private readonly random: () => number;
  private readonly practice: boolean;
  private state: PackSave;
  private changed = false;

  constructor(race: number, grids: number[], { random = Math.random, practice = false, saved }: { random?: () => number; practice?: boolean; saved?: PackSave } = {}) {
    this.race = race;
    this.random = random;
    this.practice = practice;
    this.state = saved ?? {
      drivers: grids.map(grid => ({ grid, farthest: START_METRES, at: START_METRES, seen: null, gone: null, held: null, shield: null, position: null, teleport: null, paused: null, put: null, back: null, safe: 0, got: 0, gave: 0 })),
      taken: [], effects: [], spills: [], flights: [], aim: grids.map(() => null), news: [], lastId: 0,
    };
  }

  /** From each state of a car. What it means for a pack on its way is seen at the next `tick`. */
  see(grid: number, { metres, driving, teleport, position }: Seen, now: number): boolean {
    const driver = this.driver(grid);
    if (!driver || driver.gone === "finished" || driver.gone === "out") return false;
    const before = this.order().join();
    driver.gone = null;
    if (driver.teleport !== null && driver.teleport !== teleport) driver.put = driver.back = now;
    driver.teleport = teleport;
    if (!driving) driver.paused ??= now;
    else if (driver.paused !== null) {
      driver.paused = null;
      driver.back = now;
    }
    driver.position = [...position];
    const away = Math.max(0, now - (driver.seen ?? now)) / 1000, at = metres === null ? null : progressNear("loop", metres, driver.farthest);
    driver.seen = now;
    if (at !== null && at <= driver.farthest + SHORT_CUT + away * FASTEST) {
      driver.at = at;
      driver.farthest = Math.max(driver.farthest, at);
    }
    if (this.order().join() !== before) this.changed = true;
    return this.told(now);
  }

  /** What the driver's own game reports, which knows about parts left out. After a gap in the states it is the way back into sight. */
  drove(grid: number, metres: number) {
    const driver = this.driver(grid);
    if (!driver || driver.gone === "finished" || driver.gone === "out" || metres <= driver.farthest) return;
    const before = this.order().join();
    driver.farthest = metres;
    if (this.order().join() !== before) this.changed = true;
  }

  /** Who is lost comes back when their car is seen. The others do not. */
  gone(grid: number, why: Gone, now: number): boolean {
    this.settle(now);
    const driver = this.driver(grid);
    if (!driver || driver.gone === "finished" || driver.gone === "out") return this.told(now);
    driver.gone = why;
    if (why === "lost") {
      driver.seen = now;
      driver.paused = null;
    } else {
      driver.held = driver.shield = null;
      this.state.effects = this.state.effects.filter(effect => effect.grid !== grid);
      this.state.flights = this.state.flights.filter(({ pack, by }) => pack !== "monyet" || by !== grid);
    }
    const flight = this.flightTo(grid);
    if (flight) this.end(flight, "gone", now);
    this.changed = true;
    return this.told(now);
  }

  /** What a driver's game asks for or reports. */
  hear(grid: number, request: PackRequest, now: number): boolean {
    switch (request.t) {
      case "race-pack-claim": return this.claim(grid, request.row, request.box, now);
      case "race-pack-use": return this.use(grid, now);
      case "race-pack-touch": return this.touch(grid, request.spill, now);
      case "race-pack-durian": return this.durian(grid, request.flight, request.hit, now);
    }
  }

  claim(grid: number, row: number, box: number, now: number): boolean {
    this.settle(now);
    const driver = this.driving(grid), place = PACK_ROWS[row];
    if (!driver || driver.held || this.fetching(grid) || !place || !(box in place.across) || Math.abs(LAP_START + place.metres - driver.at) > REACH) return this.told(now);
    const { taken } = this.state, before = taken.find(other => other.row === row && other.box === box);
    if (before) {
      if (before.by !== grid) this.tell({ at: now, what: "late", pack: before.pack, by: grid, to: null });
      return this.told(now);
    }
    const order = this.order(), pack = drawPack(order.indexOf(grid) + 1, order.length, this.random(), { practice: this.practice, durianOut: this.durianOut() });
    taken.push({ row, box, back: now + PACK.boxBack, by: grid, pack });
    driver.held = pack;
    this.changed = true;
    return this.told(now);
  }

  /** Puts a pack in empty hands: the dummy's, in practice. */
  give(grid: number, pack: PackId, now: number): boolean {
    this.settle(now);
    const driver = this.driving(grid);
    if (driver && !driver.held) {
      driver.held = pack;
      this.changed = true;
    }
    return this.told(now);
  }

  use(grid: number, now: number): boolean {
    this.settle(now);
    const driver = this.driving(grid), pack = driver?.held;
    if (!driver || !pack) return this.told(now);
    if (isAimed(pack)) {
      const to = this.target(grid, pack, now);
      if (to === null && pack !== "monyet") {
        if (!this.state.news.some(({ what, by, at }) => what === "nobody" && by === grid && now < at + SAID_AGAIN)) this.tell({ at: now, what: "nobody", pack, by: grid, to: null });
        return this.told(now);
      }
      const due = now + (pack === "durian" ? PACK.durian : PACK.arrives);
      this.state.flights.push({ id: ++this.state.lastId, pack, by: grid, to, used: now, lands: due, mark: null, due, covered: null, word: null });
    } else if (pack === "turbo") {
      const order = this.order(), place = order.indexOf(grid);
      this.state.effects = this.state.effects.filter(effect => effect.grid !== grid || effect.what !== "turbo");
      this.state.effects.push({ grid, what: "turbo", from: now, until: now + (!this.practice && place > 0 && place >= order.length - 2 ? PACK.turboLast : PACK.turbo) });
    } else if (pack === "payung") driver.shield = now + PACK.payung;
    else {
      if (!driver.position) return this.told(now);
      this.state.spills.push({ id: ++this.state.lastId, by: grid, at: [...driver.position], from: now, until: now + PACK.spill });
    }
    driver.held = null;
    this.changed = true;
    return this.told(now);
  }

  /** The driver's own game says that the car is on a spill. */
  touch(grid: number, id: number, now: number): boolean {
    this.settle(now);
    const driver = this.driving(grid), spill = this.state.spills.find(one => one.id === id);
    if (!driver?.position || driver.paused !== null || !spill || now < driver.safe || (spill.by === grid && now < spill.from + PACK.spillOwn)) return this.told(now);
    if (Math.hypot(...driver.position.map((value, i) => value - spill.at[i])) > REACH) return this.told(now);
    if (driver.shield !== null) this.block(driver, "teh", spill.by, now);
    else this.hit(driver, "teh", spill.by, now);
    return this.told(now);
  }

  /** The target's own game says whether the durian met the car. */
  durian(grid: number, id: number, hit: boolean, now: number): boolean {
    this.settle(now);
    const flight = this.state.flights.find(one => one.id === id && one.to === grid && one.pack === "durian");
    if (flight && flight.lands !== null && flight.word === null && now >= flight.lands - EARLY) {
      flight.word = hit;
      this.settle(now);
    }
    return this.told(now);
  }

  /** Lets everything happen that is due. */
  tick(now: number): boolean {
    this.settle(now);
    return this.told(now);
  }

  holds(grid: number) { return !!this.driver(grid)?.held; }
  /** The durian that has reached a driver and waits for the word of their game. */
  rolling(grid: number, now: number): number | null {
    return this.state.flights.find(({ pack, to, lands, word }) => pack === "durian" && to === grid && lands !== null && now >= lands && word === null)?.id ?? null;
  }

  /** The farthest a driver was seen, as progress in the race. */
  farthest(grid: number) { return this.driver(grid)?.farthest ?? START_METRES; }

  /** Grids of those still driving, first to last. */
  order(): number[] {
    return this.state.drivers.filter(({ gone }) => !gone).sort((a, b) => b.farthest - a.farthest || a.grid - b.grid).map(({ grid }) => grid);
  }

  view(): PackView {
    const clock = (moment: number) => moment % CLOCK_WRAP, { drivers, taken, effects, spills, flights, aim, news } = this.state;
    return {
      race: this.race,
      order: this.order(),
      held: drivers.map(({ held }) => held),
      aim: [...aim],
      taken: taken.map(({ row, box, back }) => ({ row, box, back: clock(back) })),
      shields: drivers.flatMap(({ grid, shield }) => (shield === null ? [] : [{ grid, until: clock(shield) }])),
      spills: spills.map(spill => ({ ...spill, from: clock(spill.from), until: clock(spill.until) })),
      flights: flights.map(({ id, pack, by, to, used, lands, mark }) => ({ id, pack, by, to, used: clock(used), lands: lands === null ? null : clock(lands), mark })),
      effects: effects.map(effect => ({ ...effect, from: clock(effect.from), until: clock(effect.until) })),
      news: news.map(one => ({ ...one, at: clock(one.at) })),
    };
  }

  /** Who was hit how often, and by whom, for the result. */
  totals(): HitTotals[] { return this.state.drivers.map(({ grid, got, gave }) => ({ grid, got, gave })); }

  /** Plain data, for a server that may be started again. */
  save(): PackSave { return structuredClone(this.state); }

  private driver(grid: number) { return this.state.drivers.find(driver => driver.grid === grid); }
  private driving(grid: number) {
    const driver = this.driver(grid);
    return driver && !driver.gone ? driver : undefined;
  }

  private durianOut() { return this.state.drivers.some(({ held }) => held === "durian") || this.state.flights.some(({ pack }) => pack === "durian"); }
  private flightTo(grid: number) { return this.state.flights.find(({ to }) => to === grid); }
  /** Whether their monkey is on its way. Until it is back their hands are full. */
  private fetching(grid: number) { return this.state.flights.some(({ pack, by }) => pack === "monyet" && by === grid); }

  /** Who would be hit now: the nearest ahead, or behind the leader the nearest behind. */
  private target(grid: number, pack: Flight["pack"], now: number): number | null {
    const order = this.order(), place = order.indexOf(grid);
    const inReach = place === 0 ? order.slice(1) : order.slice(0, Math.max(0, place)).reverse();
    return inReach.find(other => {
      const { position, paused, put, safe, held } = this.driver(other)!;
      return position && paused === null && (put === null || now >= put + PUT_BACK) && now >= safe && !this.flightTo(other) && (pack !== "monyet" || held !== null);
    }) ?? null;
  }

  /** Whether the pages have to hear something, after looking who would be hit now. */
  private told(now: number): boolean {
    const aim = this.state.drivers.map(({ grid, held, gone }) => (!gone && isAimed(held) ? this.target(grid, held, now) : null));
    const changed = this.changed || aim.some((to, i) => to !== this.state.aim[i]);
    this.state.aim = aim;
    this.changed = false;
    return changed;
  }

  /** What was due until now happens, at its own moment. */
  private settle(now: number) {
    const { state } = this;
    for (const flight of [...state.flights]) this.travel(flight, now);
    const count = () => state.taken.length + state.effects.length + state.spills.length + state.drivers.filter(({ shield }) => shield !== null).length, before = count();
    state.taken = state.taken.filter(({ back }) => now < back);
    state.effects = state.effects.filter(({ until }) => now < until);
    state.spills = state.spills.filter(({ until }) => now < until);
    for (const driver of state.drivers) if (driver.shield !== null && now >= driver.shield) driver.shield = null;
    if (count() !== before) this.changed = true;
  }

  private travel(flight: Travelling, now: number) {
    const target = flight.to === null ? null : this.driver(flight.to)!;
    if (target) this.wait(flight, target);
    const { lands } = flight;
    if (lands === null) return;
    if (flight.pack === "durian" && !flight.mark && now >= lands - PACK.durianPicks) {
      flight.mark = target!.position;
      this.changed = true;
    }
    if (now < lands) return;
    if (flight.pack === "monyet") return this.fetch(flight, target, lands);
    // A spill in the meantime protects from this one too.
    if (flight.covered === null && lands < target!.safe) return this.end(flight, "dodged", lands);
    flight.covered ??= this.covers(target!, lands);
    if (flight.pack === "kabus") return this.arrive(flight, target!, lands);
    if (flight.word === false) return this.end(flight, "dodged", Math.max(now, lands));
    if (flight.word || now >= lands + PACK.answer) this.arrive(flight, target!, flight.word ? Math.max(now, lands) : lands + PACK.answer);
  }

  /** A pause or a car put back on the road puts the hit off. It never comes earlier than it would have. */
  private wait(flight: Travelling, { paused, back }: Driver) {
    const { lands } = flight, stopped = paused !== null && (lands === null || paused < lands);
    if (!stopped && (back === null || back <= flight.used || (lands !== null && back >= lands))) return;
    const next = stopped ? null : Math.max(flight.due, back! + PACK.resume);
    if (next === lands) return;
    Object.assign(flight, { lands: next, mark: null, word: null });
    this.changed = true;
  }

  private covers = ({ shield }: Driver, at: number) => shield !== null && at < shield;

  private arrive(flight: Travelling, target: Driver, at: number) {
    // A spill was quicker than the word about the durian.
    if (at < target.safe) return this.end(flight, "dodged", at);
    this.remove(flight);
    if (flight.covered) this.block(target, flight.pack, flight.by, at);
    else this.hit(target, flight.pack, flight.by, at);
  }

  /** The monkey is there: it takes the pack, or brings a Turbo when there is none to take. */
  private fetch(flight: Travelling, target: Driver | null, at: number) {
    const { by } = flight, safe = !!target && at < target.safe;
    this.remove(flight);
    if (target && !safe && this.covers(target, at)) return this.block(target, "monyet", by, at);
    const found = safe ? null : target?.held ?? null, pack = found ?? "turbo";
    if (found) {
      target!.held = null;
      target!.safe = at + PACK.safe;
    }
    this.driver(by)!.held = pack;
    this.tell({ at, what: found ? "stole" : "gone", pack, by, to: flight.to });
  }

  private hit(target: Driver, pack: "teh" | "kabus" | "durian" | "monyet", by: number, at: number) {
    const [what, lasts]: [EffectId, number] = pack === "teh" ? ["slide", PACK.slide] : pack === "kabus" ? ["mist", PACK.mist] : ["spin", PACK.spin], until = at + lasts;
    this.state.effects.push({ grid: target.grid, what, from: at, until });
    target.safe = until + PACK.safe;
    target.got++;
    if (by !== target.grid) this.driver(by)!.gave++;
    this.tell({ at, what: "hit", pack, by, to: target.grid });
  }

  private block(target: Driver, pack: PackId, by: number, at: number) {
    target.shield = null;
    target.safe = at + PACK.safe;
    this.tell({ at, what: "blocked", pack, by, to: target.grid });
  }

  private end(flight: Travelling, what: "gone" | "dodged", at: number) {
    this.remove(flight);
    this.tell({ at, what, pack: flight.pack, by: flight.by, to: flight.to });
  }
  private remove(flight: Travelling) { this.state.flights = this.state.flights.filter(one => one !== flight); }

  private tell(news: Omit<News, "id">) {
    this.state.news = [...this.state.news, { ...news, id: ++this.state.lastId }].slice(-NEWS_KEPT);
    this.changed = true;
  }
}
