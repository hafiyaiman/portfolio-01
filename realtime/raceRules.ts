import { classOf, type CarClass, type Ride } from "../components/game/garage/carClass.ts";
import type { CarId, SetupId } from "../components/game/garage/catalog.ts";
import {
  COUNTDOWN_MS, HELD_SEAT_MS, inOrder, isScoredKind, JOIN_MS, mostPoints,
  type HitTotals, type Mode, type RaceKind, type RacePhase, type Racer, type RaceView, type Road, type ScoredKind,
} from "../components/game/multiplayer/raceMessages.ts";
import { finishOf, isRoute, LOOP_METRES, START_METRES, type RaceRouteId, type RouteId } from "../components/game/multiplayer/raceRoutes.ts";
import type { CarPlace } from "../components/game/multiplayer/protocol.ts";
import type { PackRequest, PackView } from "../components/game/packs/packMessages.ts";
import { PackGame, type PackSave } from "../components/game/packs/packRules.ts";
import { addEvening, eveningOf, type Evening } from "./evening.ts";
import { possible, soonest } from "./scoreRules.ts";

const MINUTE = 60_000;
/** Without this much new road in this time a racer is out, so nobody blocks the next race. */
const MOVES_METRES = 50, MOVES_WITHIN_MS = 90_000;
const AFTER_FIRST_MS: Record<RaceKind, number> = { time: 3 * MINUTE, drift: 5 * MINUTE, pack: 3 * MINUTE };
/** Nobody laps the loop faster than this all the way, in m/s. */
const LOOP_PACE = 70;
const LONGEST_MS = 40 * MINUTE;
/** A finish told later than this was not watched, such as one from before a lost connection. */
const FINISH_TOLD_MS = 5000;
/** Clocks in games run a little ahead or behind. */
const CLOCK_ERROR_MS = 2000;
/** Two cars side by side change places many times a second. Nobody needs to hear of it more often than this. */
const ORDER_EVERY_MS = 250;
const WRAP = 2 ** 32;

export type Entrant = Racer & {
  token: string;
  /** Progress and moment from which the next 50 m count. */
  mark: number;
  markAt: number;
  lostAt: number | null;
  /** When progress was last heard. A race begun before the leaderboards has neither of these. */
  seen?: number;
  /** Every report so far was possible, so the result may go on a leaderboard. */
  fair?: boolean;
};
/** All moments are Date.now(). */
export type Race = { id: number; kind: RaceKind; route: RaceRouteId; road: Road; phase: RacePhase; by: string; /** Only cars of this class. None: Open. */ cls?: CarClass; closes: number; go: number; ends: number; entrants: Entrant[]; declined: string[]; /** Once a pack race is over. */ hits?: HitTotals[]; /** Only in what is stored. */ packs?: PackSave };
type Seated = { token: string; slot: number; name: string; /** The page knows wet roads. An older one would keep its dry grip. */ wet?: boolean; /** The page knows pack races. */ packs?: boolean; /** The page knows classes. */ classes?: true };
type Knows = Pick<Seated, "wet" | "packs" | "classes">;
/** What a page has to know for a race. */
const canDrive = ({ kind, road, cls }: Pick<Race, "kind" | "road" | "cls">, { wet, packs, classes }: Knows) => (road !== "wet" || !!wet) && (kind !== "pack" || !!packs) && (!cls || !!classes);
const fitsClass = (cls?: CarClass, ride?: Ride) => !cls || (!!ride && classOf(ride) === cls);
/** Milliseconds from Go before which nobody has finished. */
const quickest = (route: RaceRouteId) => (isRoute(route) ? soonest(finishOf(route), route) : LOOP_METRES / LOOP_PACE * 1000);

/** The race as a page is told of it. The invitation of an older page shows only who asks, so that is where it reads what to do. */
export function viewFor(view: RaceView | null, knows: Knows): RaceView | null {
  if (!view || canDrive(view, knows)) return view;
  const shown = { ...view };
  if (!knows.classes) delete shown.cls;
  const asked = view.phase === "joining" ? { ...shown, by: `Reload to join. ${view.by}` } : null;
  // A kind of race it does not know it would drop without a word.
  return view.kind === "pack" ? asked && { ...asked, kind: "time", route: "full", road: "dry" } : asked ?? shown;
}

/** Has not come back in time. */
const isGone = ({ outcome, lostAt }: Entrant, now: number) => outcome === "racing" && lostAt !== null && now >= lostAt + HELD_SEAT_MS;

/** The race of one room. Every method returns whether something changed. */
export class RoomRace {
  private current: Race | null = null;
  /** Knows the rules of the packs. Only while a pack race is racing. */
  private referee: PackGame | null = null;
  /** What the pages have not heard about the packs: nothing, only a new order, or more. */
  private untold: "no" | "order" | "yes" = "no";
  private orderTold = -Infinity;
  private score: Evening | null;

  constructor(race: Race | null = null, score: Evening | null = null) {
    this.score = score;
    if (!race) return;
    const { packs, ...rest } = race;
    // One that began before there were routes or rain.
    this.current = { ...rest, route: race.route ?? "full", road: race.road ?? "dry" };
    if (packs) this.callReferee(packs);
  }

  get race() { return this.current; }
  /** The race with its packs, as it is stored. */
  get saved(): Race | null { return this.current && { ...this.current, ...(this.referee && { packs: this.referee.save() }) }; }
  /** The pack races of this room so far, as they are stored. */
  get evening() { return this.score; }
  get hasPacks() { return this.referee !== null; }
  get packs(): PackView | null { return this.referee?.view() ?? null; }

  /** The packs when the pages have to hear of them. It counts as told. */
  packNews(now: number): PackView | null {
    if (!this.referee || this.untold === "no" || (this.untold === "order" && now - this.orderTold < ORDER_EVERY_MS)) return null;
    this.untold = "no";
    this.orderTold = now;
    return this.referee.view();
  }

  /** From each state of a car. */
  see(token: string, { status, teleport, position, routeDistance }: CarPlace, now: number): boolean {
    const entrant = this.referee && this.racing(token);
    if (!entrant) return false;
    const over = this.referee!.tick(now), passed = this.referee!.see(entrant.grid, { metres: routeDistance, driving: status === "driving", teleport, position }, now);
    if (over) this.untold = "yes";
    else if (passed && this.untold === "no") this.untold = "order";
    return over || passed;
  }

  /** What a racer does with packs. */
  pack(message: PackRequest, token: string, now: number): boolean {
    const entrant = this.referee && this.racing(token);
    if (!entrant || message.id !== this.current!.id) return false;
    const changed = this.referee!.hear(entrant.grid, message, now);
    if (changed) this.untold = "yes";
    return changed;
  }

  private callReferee(saved?: PackSave) {
    const { id, entrants } = this.current!;
    this.referee = new PackGame(id, entrants.map(({ grid }) => grid), { saved });
    this.untold = "yes";
  }

  /** The referee hears that a racer drives no more, or not now. */
  private stopped({ grid }: Entrant, why: "lost" | "finished" | "out", now: number) {
    if (this.referee?.gone(grid, why, now)) this.untold = "yes";
  }

  start(kind: RaceKind, by: Seated, everyone: Seated[], now: number, route: RaceRouteId = "full", road: Road = "dry", { ride, cls }: { ride?: Ride; cls?: CarClass } = {}): boolean {
    const last = this.current;
    if ((last && last.phase !== "finished") || !canDrive({ kind, road, cls }, by)) return false;
    if ((cls && kind !== "time") || !fitsClass(cls, ride)) return false;
    // An emptied room forgets its races, but a page that was away may still remember one.
    const id = last ? last.id + 1 : 1 + Math.floor(now / 1000);
    this.current = { id, kind, route, road, phase: "joining", by: by.name, ...(cls && { cls }), closes: now + JOIN_MS, go: 0, ends: 0, entrants: [], declined: [] };
    this.enter(this.current, by, now, ride);
    this.closeJoining(this.current, everyone, now);
    return true;
  }

  answer(id: number, who: Seated, join: boolean, everyone: Seated[], now: number, ride?: Ride): boolean {
    const race = this.current;
    if (race?.id !== id || race.phase !== "joining") return false;
    // Not an answer yet, so that there is time to reload the page or to change the car.
    if (join && !(canDrive(race, who) && fitsClass(race.cls, ride))) return false;
    const entrant = race.entrants.find(({ token }) => token === who.token);
    if (join && entrant) {
      if (!ride || (ride.car === entrant.car && ride.setup === entrant.setup)) return false;
      Object.assign(entrant, ride);
      return true;
    }
    if (!entrant && !join && race.declined.includes(who.token)) return false;
    race.declined = race.declined.filter(token => token !== who.token);
    if (join) this.enter(race, who, now, ride);
    else this.decline(race, who.token);
    this.closeJoining(race, everyone, now);
    return true;
  }

  leave(id: number, token: string, now: number): boolean {
    const race = this.current, entrant = this.racing(token);
    if (!race || race.id !== id || !entrant) return false;
    if (race.phase === "joining") {
      this.decline(race, token);
      if (!race.entrants.length) this.current = null;
    } else this.out(entrant, now);
    this.closeRace(now);
    return true;
  }

  progress(id: number, token: string, metres: number, points: number, now: number): boolean {
    const race = this.current, entrant = this.racing(token);
    if (race?.id !== id || race.phase !== "racing" || !entrant || metres > finishOf(race.route) || points > mostPoints(metres)) return false;
    if (metres <= entrant.progress && points <= entrant.points) return false;
    this.watch(entrant, metres, points, now);
    entrant.progress = Math.max(entrant.progress, metres);
    this.referee?.drove(entrant.grid, metres);
    entrant.points = Math.max(entrant.points, points);
    if (entrant.progress - entrant.mark >= MOVES_METRES) {
      entrant.mark = entrant.progress;
      entrant.markAt = now;
    }
    return true;
  }

  finish(id: number, token: string, time: number, points: number, now: number, mode?: Mode): boolean {
    const race = this.current, entrant = this.racing(token);
    if (race?.id !== id || race.phase !== "racing" || !entrant) return false;
    const finish = finishOf(race.route);
    if (time < quickest(race.route) || time > now - race.go + CLOCK_ERROR_MS || points > mostPoints(finish)) return false;
    this.watch(entrant, finish, points, now);
    if (now - race.go - time > FINISH_TOLD_MS) entrant.fair = false;
    if (!race.entrants.some(({ outcome }) => outcome === "finished")) race.ends = Math.min(race.ends, now + AFTER_FIRST_MS[race.kind]);
    Object.assign(entrant, { time, points: Math.max(entrant.points, points), progress: finish, outcome: "finished", ...(mode && { mode }) });
    this.stopped(entrant, "finished", now);
    this.closeRace(now);
    return true;
  }

  /** What a finished racer may put on the leaderboards. */
  fairResult(token: string): { kind: ScoredKind; route: RouteId; road: Road; result: number; /** As entered. An older page names neither these nor the mode. */ car?: CarId; setup?: SetupId; mode?: Mode } | null {
    const race = this.current, entrant = race?.entrants.find(one => one.token === token);
    if (!race || entrant?.outcome !== "finished" || !entrant.fair) return null;
    const { kind, route, road } = race, { car, setup, mode } = entrant, result = kind === "time" ? entrant.time! : entrant.points;
    return isScoredKind(kind) && isRoute(route) && result >= 1 ? { kind, route, road, result, ...(car && { car }), ...(setup && { setup }), ...(mode && { mode }) } : null;
  }

  private watch(entrant: Entrant, metres: number, points: number, now: number) {
    const { go, route } = this.current!, { progress, points: before, seen } = entrant;
    if (seen === undefined || !isRoute(route) || !possible({ metres: progress, points: before, at: Math.max(seen, go) }, { metres, points, at: now }, go, route)) entrant.fair = false;
    entrant.seen = now;
  }

  /** The connection of someone in the room has closed. `everyone` is who is left. */
  lost(token: string, everyone: Seated[], now: number): boolean {
    const race = this.current;
    if (!race) return this.dropIfEmpty(everyone, now);
    const entrant = race.entrants.find(one => one.token === token);
    if (entrant?.outcome === "racing") {
      entrant.lostAt = now;
      this.stopped(entrant, "lost", now);
    } else if (entrant) entrant.slot = null;
    this.closeJoining(race, everyone, now);
    this.dropIfEmpty(everyone, now);
    return true;
  }

  /** Someone has connected and has this seat now. `raceId` is the race their page is still in; a reloaded page knows of none. */
  back(token: string, raceId: number | null, now: number, slot: number): boolean {
    const race = this.current;
    if (!race) return false;
    let changed = false;
    for (const other of race.entrants) {
      if (isGone(other, now)) this.out(other, now);
      // A restarted server has not seen anyone leave.
      else if (other.token !== token && other.slot === slot) other.slot = null;
      else continue;
      changed = true;
    }
    const entrant = this.racing(token);
    if (!entrant) {
      this.closeRace(now);
      return changed;
    }
    if (raceId === race.id) {
      if (entrant.lostAt === null && entrant.slot === slot) return changed;
      entrant.lostAt = null;
      entrant.slot = slot;
    } else if (race.phase === "joining") {
      race.entrants = race.entrants.filter(one => one !== entrant);
      if (!race.entrants.length) this.current = null;
    } else this.out(entrant, now);
    this.closeRace(now);
    return true;
  }

  /** Does whatever is due. */
  tick(everyone: Seated[], now: number): boolean {
    const race = this.current;
    if (!race) return false;
    const before = this.summary();
    if (race.phase === "joining" && now >= race.closes) this.countDown(race, now);
    if (race.phase === "countdown" && now >= race.go) {
      race.phase = "racing";
      for (const entrant of race.entrants) entrant.markAt = race.go;
      if (race.kind === "pack") this.callReferee();
    }
    if (this.referee?.tick(now)) this.untold = "yes";
    for (const entrant of race.entrants) {
      if (entrant.outcome !== "racing") continue;
      if (isGone(entrant, now) || (race.phase === "racing" && now >= entrant.markAt + MOVES_WITHIN_MS)) this.out(entrant, now);
    }
    this.closeRace(now);
    this.dropIfEmpty(everyone, now);
    return this.summary() !== before;
  }

  /** Seats that wait for a racer whose connection was lost. */
  held(now: number): { token: string; slot: number }[] {
    return (this.current?.entrants ?? []).flatMap(({ token, slot, outcome, lostAt }) =>
      outcome === "racing" && slot !== null && lostAt !== null && now < lostAt + HELD_SEAT_MS ? [{ token, slot }] : []);
  }

  /** The next moment tick() has something to do. */
  next(): number | null {
    const race = this.current;
    if (!race || race.phase === "finished") return null;
    if (race.phase === "joining") return race.closes;
    if (race.phase === "countdown") return race.go;
    return Math.min(race.ends, ...race.entrants.filter(({ outcome }) => outcome === "racing")
      .map(({ markAt, lostAt }) => Math.min(markAt + MOVES_WITHIN_MS, lostAt === null ? Infinity : lostAt + HELD_SEAT_MS)));
  }

  view(): RaceView | null {
    if (!this.current) return null;
    const { id, kind, route, road, phase, by, cls, closes, go, entrants, hits } = this.current;
    const racers = inOrder(kind, entrants).map(({ grid, slot, name, progress, points, time, outcome, car, setup, mode }): Racer => ({
      grid, slot, name, progress, points, time, outcome,
      // With them the welcome to a pack race would be too long for older pages.
      ...(kind !== "pack" && { ...(car && { car }), ...(setup && { setup }), ...(mode && { mode }) }),
    }));
    const evening = this.score?.race === id ? eveningOf(this.score, this.current) : null;
    return { id, kind, route, road, phase, by, closes: closes % WRAP, go: go % WRAP, ...(cls && { cls }), racers, ...(evening && { evening }), ...(hits && { hits }) };
  }

  private racing(token: string) {
    return this.current?.entrants.find(entrant => entrant.token === token && entrant.outcome === "racing");
  }

  private enter(race: Race, { token, slot, name }: Seated, now: number, ride?: Ride) {
    race.entrants.push({ token, slot, name, grid: race.entrants.length, progress: START_METRES, points: 0, time: null, outcome: "racing", mark: START_METRES, markAt: now, lostAt: null, seen: now, fair: true, ...ride });
  }

  private decline(race: Race, token: string) {
    race.entrants = race.entrants.filter(entrant => entrant.token !== token);
    race.declined.push(token);
  }

  private out(entrant: Entrant, now: number) {
    entrant.outcome = "out";
    this.stopped(entrant, "out", now);
    entrant.slot = null;
  }

  private closeJoining(race: Race, everyone: Seated[], now: number) {
    if (this.current !== race || race.phase !== "joining") return;
    if (!race.entrants.length) this.current = null;
    else if (everyone.every(({ token }) => race.declined.includes(token) || race.entrants.some(entrant => entrant.token === token))) this.countDown(race, now);
  }

  private countDown(race: Race, now: number) {
    race.phase = "countdown";
    race.go = now + COUNTDOWN_MS;
    race.ends = race.go + LONGEST_MS;
    // Someone may have changed their mind and left a gap.
    race.entrants.forEach((entrant, i) => { entrant.grid = i; });
  }

  private closeRace(now: number) {
    const race = this.current;
    if (!race || race.phase === "joining" || race.phase === "finished") return;
    const driving = race.entrants.filter(({ outcome }) => outcome === "racing");
    if (driving.length && now < race.ends) return;
    for (const entrant of driving) {
      entrant.outcome = "late";
      // Their own last report is seconds old, and points hang on the place.
      if (this.referee) entrant.progress = Math.max(entrant.progress, this.referee.farthest(entrant.grid));
    }
    race.phase = "finished";
    if (this.referee) race.hits = this.referee.totals();
    this.referee = null;
    if (race.kind === "pack") this.score = addEvening(this.score ?? { race: null, drivers: [] }, race);
  }

  /** Whether there was anything to forget. */
  private dropIfEmpty(everyone: Seated[], now: number): boolean {
    if (everyone.length || this.held(now).length || !(this.current || this.score)) return false;
    this.current = this.referee = this.score = null;
    return true;
  }

  private summary() {
    return this.current && `${this.current.phase} ${this.current.entrants.map(({ outcome }) => outcome).join()}`;
  }
}
