import { routeFrame } from "../components/game/environment/route.ts";
import { hasWall, medianAt } from "../components/game/environment/toll.ts";
import { carIn } from "../components/game/garage/buildCode.ts";
import { sweptContact, touch, type Box } from "../components/game/packs/contactBox.ts";
import { CHASE_FINISH, CHASE_START, FIRST_UNIT, gridAt, type ChaseCorrection, type ChaseDriver, type ChaseImpact, type ChaseMode, type ChaseOutcome, type ChasePhase, type ChaseRequest, type ChaseView, type ChaseWinner } from "../components/game/chase/chaseMessages.ts";
import { unitCar } from "../components/game/chase/chaseCars.ts";
import type { CarState, Player } from "../components/game/multiplayer/protocol.ts";
import { carMass, unitMass } from "./chaseFleet.ts";
import { boxIn } from "./chaseBoxIn.ts";
import { cap, distanceBetween, isPatrol, knockUnit, moveUnits, stateBox, unitState, type RoadCar, type Unit } from "./chaseTraffic.ts";

const LOAD_MS = 90_000, COUNTDOWN_MS = 6000, ROUND_MS = 235_000, LOST_MS = 14_000;
const BUST_SECONDS = 4, HIDE_SECONDS = 8;
const HORIZON = 0.12;
const CORRECTION_MS = 1400;

type Seat = Player & { token: string };
type Entry = ChaseDriver & {
  token: string; build: string; setup?: Player["setup"]; heat: number; hidden: number; progress: number;
  report: CarState | null; heard: number; connected: boolean; lost: number; gridReady: boolean;
};
export type ChaseSave = {
  mode: ChaseMode; host: string | null; id: number; phase: ChasePhase;
  go: number; ends: number; winner: ChaseWinner | null; staging: boolean;
  entries: Entry[]; units: Unit[]; captureFinished?: boolean;
};

function entry(seat: Seat, now: number): Entry {
  return {
    slot: seat.slot, name: seat.name, token: seat.token, build: seat.build, setup: seat.setup,
    ready: false, grid: gridAt(seat.slot), role: "runner", outcome: "driving", level: 0,
    bust: 0, quiet: 0, nearest: null, roadblock: null, metres: 0, survived: 0, at: gridAt(seat.slot),
    heat: 0, hidden: 0, progress: 0, report: null, heard: now, connected: true, lost: 0, gridReady: false,
  };
}

function roadCar(person: Entry, now: number): RoadCar | null {
  const state = person.report;
  if (!state || state.routeDistance === null || now - person.heard > LOST_MS || person.outcome !== "driving") return null;
  const box = stateBox(state, person.role === "police" ? "civic" : carIn(person.build)), frame = routeFrame(state.routeDistance);
  const driving = state.status === "driving" && person.connected && now - person.heard < 900;
  const lead = driving ? cap((now - person.heard) / 1000, 0, HORIZON) : 0;
  box.x += box.vx * lead;
  box.z += box.vz * lead;
  if (!driving) box.vx = box.vz = 0;
  const way = frame.tangent.x * box.ax + frame.tangent.z * box.az >= 0 ? 1 : -1;
  const aside = (box.x - frame.point.x) * frame.right.x + (box.z - frame.point.z) * frame.right.z;
  return { slot: person.slot, at: state.routeDistance, aside, way, speed: Math.hypot(box.vx, box.vz), box };
}

export class Chase {
  readonly state: ChaseSave;
  private stepped = 0;
  private hits = new Map<number, number>();
  private impacts = new Map<number, Map<number, ChaseImpact>>();
  private corrections = new Map<number, number>();
  private trafficAt = -1;
  private trafficStates: CarState[] = [];

  constructor(mode: ChaseMode, saved?: ChaseSave) {
    this.state = saved ?? { mode, host: null, id: 0, phase: "lobby", go: 0, ends: 0, winner: null, staging: false, entries: [], units: [] };
  }

  get active() { return this.state.phase === "countdown" || this.state.phase === "running"; }
  includes(token: string) { return this.state.entries.some(person => person.token === token && person.outcome !== "left"); }
  held() {
    return this.active ? this.state.entries.filter(person => !person.connected) : [];
  }

  arrive(seat: Seat, now: number) {
    const person = this.state.entries.find(person => person.token === seat.token);
    if (person) {
      person.connected = true;
      person.lost = 0;
      person.slot = seat.slot;
      person.name = seat.name;
      if (!this.active) { person.build = seat.build; person.setup = seat.setup; }
      return;
    }
    if (this.state.phase !== "lobby") return;
    this.state.entries.push(entry(seat, now));
    this.state.host ??= seat.token;
  }

  depart(token: string, now: number) {
    const person = this.state.entries.find(person => person.token === token);
    if (!person) return;
    if (this.state.phase === "lobby") {
      this.state.entries = this.state.entries.filter(other => other !== person);
      if (this.state.host === token) this.state.host = this.state.entries[0]?.token ?? null;
    } else {
      person.connected = false;
      person.lost = now;
    }
  }

  ask(message: Exclude<ChaseRequest, { t: "chase-setup" }>, seat: Seat, seats: Seat[], now: number): boolean {
    const s = this.state;
    if (message.t === "chase-grid") {
      const person = s.entries.find(person => person.token === seat.token);
      if (s.phase !== "countdown" || s.id !== message.id || !person?.connected || person.outcome !== "driving" || person.gridReady) return false;
      person.gridReady = true;
      return true;
    }
    if (message.t === "chase-forfeit") {
      const person = s.entries.find(person => person.token === seat.token);
      if (!person || person.outcome !== "driving" || !this.active || message.id !== s.id) return false;
      this.mark(person, "left", now);
      return true;
    }
    if (this.active) return false;
    if (s.phase === "finished") {
      if (message.t !== "chase-ready" || !message.ready) return false;
      s.phase = "lobby";
      s.winner = null;
      s.entries = seats.map(other => entry(other, now));
      s.host = seats.some(other => other.token === s.host) ? s.host : seats[0]?.token ?? null;
    }
    const person = s.entries.find(person => person.token === seat.token);
    if (!person) return false;
    if (message.t === "chase-start") {
      if (s.host !== seat.token) return false;
      return this.start(seats, now);
    }
    person.ready = message.ready;
    return true;
  }

  profile(seat: Seat) {
    const person = this.state.entries.find(person => person.token === seat.token);
    if (!person) return;
    person.name = seat.name;
    if (!this.active) { person.build = seat.build; person.setup = seat.setup; }
  }

  view(now: number): ChaseView {
    const { mode, phase, id, go, ends, winner, entries, host, staging, captureFinished } = this.state;
    return {
      mode, phase, id, go, ends, now, winner, captureFinished, staging: !!staging, host: entries.find(person => person.token === host)?.slot ?? null,
      drivers: entries.map(({ slot, name, role, outcome, grid, ready, level, bust, quiet, nearest, roadblock, metres, survived, at, capture }) => ({
        slot, name, role, outcome, grid, ready, level, bust: Math.round(bust * 100) / 100, quiet: Math.round(quiet * 100) / 100,
        nearest, roadblock, metres, survived, at: Math.round(at), capture,
      })),
    };
  }

  private start(seats: Seat[], now: number) {
    const s = this.state;
    const ready = s.entries.filter(person => person.ready);
    if (ready.length < (s.mode === "teams" ? 2 : 1)) return false;
    const entries = ready.flatMap(person => {
      const seat = seats.find(seat => seat.token === person.token);
      return seat ? [entry(seat, now)] : [];
    }).sort((a, b) => a.slot - b.slot);
    if (entries.length < (s.mode === "teams" ? 2 : 1)) return false;
    s.entries = entries;
    delete s.captureFinished;
    this.stepped = 0;
    s.id = Math.max(now, s.id + 1);
    s.phase = "countdown";
    s.staging = true;
    s.go = now + LOAD_MS;
    s.ends = s.go + ROUND_MS;
    s.winner = null;
    s.units = [];
    this.hits.clear();
    this.impacts.clear();
    this.corrections.clear();
    this.trafficAt = -1;
    const police = s.mode === "teams" ? Math.floor(s.entries.length / 2) : 0;
    const offset = s.id % s.entries.length;
    s.entries.forEach((person, i) => {
      person.role = (i + offset) % s.entries.length < police ? "police" : "runner";
      if (person.role === "police") person.grid -= 68;
      person.at = person.grid;
      person.heat = person.role === "runner" ? 14 : 0;
      person.level = person.role === "runner" ? 1 : 0;
    });
    return true;
  }

  /** The driver's Rapier simulation supplies telemetry. The room admits only plausible samples. */
  see(token: string, state: CarState, now: number): boolean {
    const s = this.state;
    if (!this.active) return false;
    const person = s.entries.find(person => person.token === token);
    if (!person?.connected || person.outcome !== "driving" || state.routeDistance === null) return false;
    const at = state.routeDistance, frame = routeFrame(at), [x, y, z] = state.position;
    if (Math.hypot(frame.point.x - x, frame.point.z - z) > 28 || Math.abs(frame.point.y - y) > 14 || Math.hypot(...state.velocity) > 112) return false;
    const previous = person.report;
    if (!previous) {
      if (Math.abs(at - person.grid) > 28) return false;
    } else {
      const gap = cap((now - person.heard) / 1000, 0.04, 4);
      const [px, py, pz] = previous.position;
      const moved = Math.hypot(px - x, py - y, pz - z);
      const jumped = previous.teleport !== state.teleport;
      const maxSpeed = Math.min(100, Math.max(Math.hypot(...previous.velocity), Math.hypot(...state.velocity)) + 15);
      if (moved > (jumped ? 34 : 5) + gap * maxSpeed || Math.abs(at - person.at) > (jumped ? 35 : 12) + gap * maxSpeed) return false;
      if (jumped && s.phase === "running") {
        person.heat = cap(person.heat + 8, 0, 100);
        // A recovery keeps the driver in the match but cannot advance the objective.
        person.progress -= Math.max(0, at - person.at);
      }
    }
    if (s.phase === "countdown" && Math.abs(at - person.grid) > 12) return false;
    if (previous && s.phase === "running" && state.status === "driving") {
      person.progress = Math.max(-200, person.progress + at - person.at);
      person.metres = Math.max(person.metres, Math.floor(person.progress));
    }
    person.report = state;
    person.at = at;
    person.heard = now;
    return true;
  }

  correct(token: string, now: number): ChaseCorrection | null {
    if (this.state.phase !== "running") return null;
    const person = this.state.entries.find(person => person.token === token);
    if (!person || person.outcome !== "driving" || now - person.heard < CORRECTION_MS ||
      now - (this.corrections.get(person.slot) ?? 0) < 2200) return null;
    this.corrections.set(person.slot, now);
    return { t: "chase-correct", id: this.state.id, at: person.at, way: roadCar(person, now)?.way ?? 1 };
  }

  step(now: number): void {
    const s = this.state;
    if (s.phase === "countdown" && s.staging) {
      const driving = s.entries.filter(person => person.outcome === "driving");
      if (driving.every(person => person.gridReady && person.connected) || now >= s.go) {
        const ready = driving.filter(person => person.gridReady && person.connected);
        if (ready.length < (s.mode === "teams" ? 2 : 1) ||
          (s.mode === "teams" && !ready.some(person => person.role === "police")) ||
          !ready.some(person => person.role === "runner") ||
          (s.mode === "wanted" && s.entries.length > 1 && ready.length < 2)) {
          for (const person of driving) if (!ready.includes(person)) this.mark(person, "left", now);
          s.staging = false;
          s.phase = "finished";
          s.winner = "draw";
          s.go = s.ends = 0;
          return;
        }
        for (const person of driving) if (!ready.includes(person)) this.mark(person, "left", now);
        s.staging = false;
        s.go = now + COUNTDOWN_MS;
        s.ends = s.go + ROUND_MS;
      }
    }
    if (s.phase === "countdown" && now >= s.go && !s.staging) {
      s.phase = "running";
      for (const person of s.entries) person.heard = now;
    }
    if (s.phase !== "running") return;
    const dt = this.stepped ? cap((now - this.stepped) / 1000, 0.01, 0.2) : 0.05;
    this.stepped = now;
    for (const person of s.entries) {
      if (person.outcome === "driving" && ((!person.connected && now - person.lost >= LOST_MS) || (now - person.heard >= LOST_MS))) this.mark(person, "left", now);
    }
    const live = s.entries.filter(person => person.outcome === "driving");
    const cars = live.flatMap(person => {
      const road = roadCar(person, now);
      return road ? [{ ...road, role: person.role, level: person.level,
        mass: carMass(person.role === "police" ? "civic" : carIn(person.build), person.setup) }] : [];
    });
    const cops = cars.filter(car => car.role === "police");
    const suspects = cars.filter(car => car.role === "runner");
    moveUnits(s.units, cars, suspects, cops, now, dt, cops.filter(car => live.find(person => person.slot === car.slot)?.report?.siren === 2));
    this.trafficAt = -1;
    const npcStates = this.traffic(now);
    const npcBoxes = npcStates.map(state => ({ slot: state.slot, box: stateBox(state, unitCar(state.slot)), mass: unitMass(state.slot) }));
    const policeBoxes = [...cops, ...npcBoxes.filter(({ slot }) => isPatrol(slot))];
    const contacts = this.collide(cars, npcBoxes, now, dt);
    let captured = false;
    for (const person of live) {
      person.survived = Math.max(0, Math.floor((Math.min(now, s.ends) - s.go) / 1000));
      const car = cars.find(car => car.slot === person.slot);
      if (!car) continue;
      if (person.role === "police") {
        const closest = Math.min(Infinity, ...suspects.map(target => distanceBetween(car.box, target.box)));
        person.nearest = closest < 350 ? Math.round(closest) : null;
        continue;
      }
      const closest = Math.min(Infinity, ...policeBoxes.map(patrol => distanceBetween(car.box, patrol.box)));
      person.nearest = closest < 350 ? Math.round(closest) : null;
      const block = s.units.filter(unit => unit.tactic === "block" && (unit.at - car.at) * car.way > 0)
        .reduce((best, unit) => Math.min(best, Math.abs(unit.at - car.at)), Infinity);
      person.roadblock = block < 220 ? Math.round(block) : null;
      const touching = contacts.has(person.slot);
      const policeContact = contacts.get(person.slot) ?? false;
      const teamNear = s.mode === "escape" && suspects.some(other => other !== car && other.speed > 5 && distanceBetween(car.box, other.box) < 13);
      const frame = routeFrame(car.at), median = medianAt(car.at);
      const boxed = car.speed < 3.1 ? boxIn(car.box, policeBoxes.filter(({ box }) => {
        if (distanceBetween(car.box, box) >= 10) return false;
        const aside = (box.x - frame.point.x) * frame.right.x + (box.z - frame.point.z) * frame.right.z;
        return !hasWall(car.at) || (car.aside >= median) === (aside >= median);
      })) : null;
      const visible = closest < 75 || s.units.some(unit => unit.target === person.slot && now - unit.seen < 300);
      person.hidden = visible ? 0 : Math.min(HIDE_SECONDS, person.hidden + dt * (teamNear ? 1.3 : 1));
      person.quiet = person.hidden / HIDE_SECONDS;
      person.heat = cap(person.heat + dt * ((visible ? 0.28 : person.hidden >= HIDE_SECONDS ? -4 : -0.2) +
        (visible && car.speed > 26 ? 1.3 : 0) + (policeContact ? 16 : touching ? 3 : 0)), 0, 100);
      person.level = Math.ceil(person.heat / 20);
      person.bust = cap(person.bust + dt * (boxed ? (policeContact ? 1.65 : 1) / BUST_SECONDS * (teamNear ? 0.55 : 1) : -0.65), 0, 1);
      if (person.bust >= 1 && boxed) {
        const patrol = boxed.flatMap(({ slot }) => {
          const state = slot < FIRST_UNIT ? live.find(driver => driver.slot === slot)?.report : npcStates.find(unit => unit.slot === slot);
          return state ? [{ slot, position: state.position, rotation: state.rotation }] : [];
        });
        if (patrol.length === 2) person.capture = { at: now, patrol };
        this.mark(person, "busted", now);
        captured = true;
      }
      else if (s.mode !== "wanted" && car.at >= CHASE_FINISH && person.metres >= CHASE_FINISH - CHASE_START - 65 && person.hidden >= HIDE_SECONDS)
        this.mark(person, "escaped", now);
    }
    this.resolve(now, captured);
  }

  private collide(cars: (RoadCar & { mass: number })[], traffic: { slot: number; box: Box; mass: number }[], now: number, dt: number) {
    const contacts = new Map<number, boolean>(), all = [...cars, ...traffic];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      const reach = 6 + Math.hypot(a.box.vx - b.box.vx, a.box.vz - b.box.vz) * dt;
      if (Math.abs(a.box.x - b.box.x) > reach || Math.abs(a.box.z - b.box.z) > reach) continue;
      // The local solvers keep bodies apart, so the referee counts near-contact as well as penetration.
      const pad = (box: Box): Box => ({ ...box, wide: box.wide + 0.1, long: box.long + 0.1 });
      const current = touch(pad(a.box), pad(b.box));
      const hit = sweptContact(a.box, b.box, dt, 0.2) ?? current;
      if (!hit) continue;
      const isCop = (slot: number) => slot < FIRST_UNIT ? this.state.entries.some(person => person.slot === slot && person.role === "police") : isPatrol(slot);
      for (const [one, two] of [[a, b], [b, a]]) if (one.slot < FIRST_UNIT) contacts.set(one.slot, !!contacts.get(one.slot) || isCop(two.slot));
      const key = a.slot * 32 + b.slot;
      const closing = (b.box.vx - a.box.vx) * hit.x + (b.box.vz - a.box.vz) * hit.z;
      const last = this.hits.get(key) ?? -Infinity;
      if (now - last < 140 || (closing < 0.25 && (current?.depth ?? 0) < 0.32)) continue;
      const separation = Math.max(0, (current?.depth ?? 0) - 0.2) * 1.2;
      const speedChange = Math.max(0, closing) * (now - last > 380 ? 1.05 : 0.28) + separation;
      // One normal impulse, opposite on each body. Cap the shared impulse to keep stale snapshots from flinging a car.
      const impulse = Math.min(speedChange / (1 / a.mass + 1 / b.mass), 17 * Math.min(a.mass, b.mass));
      this.hits.set(key, now);
      for (const [one, other, direction] of [[a, b, 1], [b, a, -1]] as const) {
        const speed = impulse * direction / one.mass;
        const x = hit.x * speed, z = hit.z * speed;
        if (one.slot >= FIRST_UNIT) {
          const unit = this.state.units.find(unit => unit.slot === one.slot);
          if (unit) knockUnit(unit, x, z, now);
        } else {
          const rear = cap(((other.box.x - one.box.x) * one.box.ax + (other.box.z - one.box.z) * one.box.az) / 2, -1, 1);
          const yaw = cap((one.box.az * x - one.box.ax * z) * rear * (isCop(other.slot) ? 0.23 : 0.12), -1.5, 1.5);
          let impacts = this.impacts.get(one.slot);
          if (!impacts) this.impacts.set(one.slot, impacts = new Map());
          impacts.set(other.slot, { t: "chase-impact", id: this.state.id, against: other.slot, x, z, yaw });
        }
      }
    }
    return contacts;
  }

  takeImpacts(slot: number) {
    const hits = this.impacts.get(slot);
    this.impacts.delete(slot);
    return hits?.values() ?? [];
  }

  traffic(now: number) {
    if (!this.active) return [];
    if (this.trafficAt !== now) {
      this.trafficAt = now;
      this.trafficStates = this.state.units.map(unit => unitState(unit, now));
    }
    return this.trafficStates;
  }

  private mark(person: Entry, outcome: ChaseOutcome, now: number) {
    person.outcome = outcome;
    person.survived = Math.max(0, Math.floor((Math.min(now, this.state.ends) - this.state.go) / 1000));
  }

  private resolve(now: number, captured: boolean) {
    const s = this.state, runners = s.entries.filter(person => person.role === "runner");
    const alive = runners.filter(person => person.outcome === "driving");
    const escaped = runners.filter(person => person.outcome === "escaped").length;
    let winner: ChaseWinner | null = null;
    if (s.mode === "wanted") {
      if (runners.length > 1 && alive.length === 1) winner = alive[0].slot;
      else if (!alive.length) winner = "police";
      else if (now >= s.ends) winner = alive.length === 1 ? alive[0].slot : "draw";
    } else {
      const required = s.mode === "escape" ? Math.max(1, Math.ceil(runners.length * 0.6)) : 1;
      if (escaped >= required) winner = "runners";
      else if (escaped + alive.length < required || now >= s.ends) winner = "police";
    }
    if (winner === null) return;
    s.phase = "finished";
    if (captured) s.captureFinished = true;
    s.winner = winner;
    s.units = [];
  }
}
