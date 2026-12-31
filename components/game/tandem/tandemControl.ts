import { create } from "zustand";
import { encodeBuild } from "../garage/buildCode.ts";
import { carOf } from "../garage/cars.ts";
import { DEFAULT_BUILD } from "../garage/catalog.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { leaveHunt } from "../hunt/huntControl.ts";
import { net, packets, remotes, sendBytes, serverClock } from "../multiplayer/connection.ts";
import { MAX_PLAYERS, type CarState, type Player } from "../multiplayer/protocol.ts";
import { newPose, RemoteTrack } from "../multiplayer/remoteTrack.ts";
import { since } from "../multiplayer/serverClock.ts";
import { inRoom, useRoomStore } from "../multiplayer/useRoomStore.ts";
import { startHold } from "../physics/startHold.ts";
import { clearDrivingInput } from "../physics/useDrivingInput.ts";
import { closeResult, switchToS15 } from "../race/raceControl.ts";
import { canStart } from "../race/useRaceStore.ts";
import { chosenNow, useWeatherStore } from "../weather/useWeatherStore.ts";
import { Chaser } from "./chaser.ts";
import { TandemJudge, type Seen } from "./judge.ts";
import { Leader } from "./leader.ts";
import { GOALS, LEVEL_NAMES, TARGETS, type Level } from "./levels.ts";
import { Nudge } from "./nudge.ts";
import { gridSpot, LAYOUT_VERSION, START, type Role } from "./tandemLine.ts";
import type { TandemKind, TandemMessage } from "./tandemMessages.ts";
import { encodeTandem } from "./tandemMessages.ts";
import { isOpen, nextUp, readTandem, withResult, writeTandem, type TandemSaves } from "./tandemSaves.ts";

export type Partner = { kind: "computer"; level: Level; slot: number; name: string } | { kind: "friend"; slot: number; name: string };
/** "asking": this player waits for an answer. "invited": a friend asks. "starting": the car is not in its box yet. "ready": both stand and count down. "between": after the first run of two. */
export type TandemView = "off" | "asking" | "invited" | "starting" | "ready" | "running" | "between" | "result";
type Result = { points: number; beat: boolean; newBest: boolean; opened: Level | null; marks: number };

const kept = readTandem();
export const useTandemStore = create<{
  view: TandemView;
  partner: Partner | null;
  role: Role;
  /** Counts on over all runs with this partner. Every second one ends a pair. */
  run: number;
  /** Of the pair that is driven, by run. */
  points: number[];
  result: Result | null;
  /** Said for a while on the driving screen: no answer, or the friend has left. */
  note: string | null;
  /** With a friend: who has asked for another pair. */
  again: { own: boolean; partner: boolean };
  saves: TandemSaves;
}>(() => ({ view: "off", partner: null, role: "chase", run: 1, points: [], result: null, note: null, again: { own: false, partner: false }, saves: kept }));

const set = useTandemStore.setState, get = useTandemStore.getState;

/** What changes in every step. */
export const tandem = {
  judge: null as TandemJudge | null,
  nudge: new Nudge(),
  driver: null as Leader | Chaser | null,
  /** Milliseconds from Go with a computer driver. It stands still in the menu. */
  clock: 0,
  counting: false,
  /** Server time at Go with a friend, once it is agreed. */
  go: null as number | null,
  /** The last run that the friend has reported ready for. */
  partnerReady: 0,
  saidReady: 0,
  /** Marks of the first run of the pair. */
  marks: 0,
  /** net.now() when the view last changed. */
  since: 0,
};

/** Milliseconds from ready to Go. The first second is for the words. */
export const COUNTDOWN = 4000;
const ANSWER_WITHIN = 30_000, NOTE_FOR = 5000;
/** The seat of a computer driver, which only a player outside of rooms can have. */
const COMPUTER_SLOT = MAX_PLAYERS - 1;
/** Each driver has a paint of its own. */
const PAINT: Record<Level, string> = { beginner: "#2f6fb5", street: "#c8c9c4", pro: "#1c1d20" };

/** Two cars drive together, from the way to the start until the result is closed. */
export const inTandem = () => { const { view } = get(); return view !== "off" && view !== "asking" && view !== "invited"; };
/** This car is on its run, or stands in its box for it. */
export const onRun = () => { const { view } = get(); return view === "ready" || view === "running"; };
export const isPartner = (slot: number) => get().partner?.slot === slot && inTandem();
/** The computer driver has a seat, but no number. */
export const isComputer = (slot: number) => { const { partner } = get(); return partner?.kind === "computer" && partner.slot === slot; };

function show(view: TandemView, more: Partial<ReturnType<typeof get>> = {}) {
  tandem.since = net.now();
  set({ view, ...more });
}
/** Milliseconds since the view changed. */
export const shownFor = () => net.now() - tandem.since;

let noteTimer: ReturnType<typeof setTimeout> | undefined, answerTimer: ReturnType<typeof setTimeout> | undefined;
function say(note: string) {
  clearTimeout(noteTimer);
  set({ note });
  noteTimer = setTimeout(() => set({ note: null }), NOTE_FOR);
}

/** Milliseconds from Go, negative before it, null while it is not known. */
export function sinceGo(): number | null {
  if (get().partner?.kind === "computer") return tandem.clock;
  return tandem.go === null ? null : since(serverClock.now(net.now()), tandem.go);
}

function clearRun() {
  Object.assign(tandem, { judge: null, driver: null, clock: -COUNTDOWN, counting: false, go: null });
  tandem.nudge.rest();
  startHold.on = false;
}

const computerPlayer = (level: Level): Player => ({ slot: COMPUTER_SLOT, name: LEVEL_NAMES[level], build: encodeBuild({ ...DEFAULT_BUILD, car: "s15", paint: PAINT[level] }), plate: level.toUpperCase().slice(0, 8) });

/** A computer driver is drawn and heard like a friend. */
function seat(level: Level) {
  const player = computerPlayer(level), now = net.now();
  serverClock.reset();
  serverClock.addSample(now, now, now);
  remotes.set(COMPUTER_SLOT, { player, track: new RemoteTrack(), pose: newPose(), drawn: false });
  useRoomStore.setState({ players: [player] });
}
function unseat() {
  // A room that was joined meanwhile has its own players.
  if (inRoom(useRoomStore.getState().status)) return;
  remotes.delete(COMPUTER_SLOT);
  serverClock.reset();
  useRoomStore.setState({ players: [] });
}

/** Puts both back to the start line, for run number `run`. */
function toStart(run: number, role: Role, more: Partial<ReturnType<typeof get>> = {}) {
  clearRun();
  show("starting", { run, role, ...(run % 2 === 1 && { points: [], result: null, again: { own: false, partner: false } }), ...more });
}

/** Tandem needs a car that drifts. */
function rightCar() {
  if (!carOf(useGarageStore.getState().build).drifts) switchToS15();
}

export const canMeetComputer = () => { const { status } = useRoomStore.getState(); return !inRoom(status) && status !== "connecting" && canStart(); };

/** The player chases first, then leads. False for a locked driver, in a room and in a race. */
export function meetComputer(level: Level = nextUp(get().saves)): boolean {
  if (!isOpen(get().saves, level) || !canMeetComputer()) return false;
  leaveTandem();
  leaveHunt();
  closeResult();
  clearDrivingInput();
  rightCar();
  // On a wet roof a slide goes much farther, and the drivers were made for a dry one.
  useWeatherStore.setState({ forced: { time: chosenNow().time, choice: "clear" } });
  seat(level);
  toStart(1, "chase", { partner: { kind: "computer", level, slot: COMPUTER_SLOT, name: LEVEL_NAMES[level] }, note: null });
  return true;
}

/** The car stands in its box and the ground is there. */
export function atStart() {
  const { partner, role, run } = get();
  if (partner?.kind === "computer") {
    const { level } = partner;
    tandem.driver = role === "chase" ? new Leader(level, gridSpot("lead"), Math.random()) : new Chaser(level, gridSpot("chase"), START - 2);
    tandem.judge = new TandemJudge(0, role === "lead" ? GOALS[level] : 1);
    tandem.clock = -COUNTDOWN;
    tandem.counting = true;
    return show("ready");
  }
  if (tandem.saidReady !== run) { tandem.saidReady = run; send("ready", run); }
  tryGo();
}

/** The same run once more, from the start line. Only with a computer driver, who has time. */
export function restartRun() {
  const { partner, run, role, points } = get();
  if (partner?.kind === "computer" && inTandem()) toStart(run, role, { points: points.slice(0, (run - 1) % 2) });
}

/** Both runs from the beginning. */
export function restartPair() {
  const { partner } = get();
  if (partner?.kind === "computer" && inTandem()) toStart(1, "chase");
}

/** Called when the judge has seen both cars over the finish. */
export function endRun() {
  const { judge } = tandem, { partner, run, points, saves } = get();
  if (!judge || !partner) return;
  const all = [...points, judge.points], first = run % 2 === 1;
  if (first) tandem.marks = judge.marks.size;
  if (first) return show("between", { points: all });
  const total = Math.round(all[0]) + Math.round(all[1]), against = partner.kind === "computer" ? partner.level : "friend";
  const { saves: after, ...news } = withResult(saves, against, total, partner.kind === "computer" ? TARGETS[partner.level] : Infinity);
  writeTandem(after);
  show("result", { points: all, saves: after, result: { points: total, marks: tandem.marks + judge.marks.size, ...news } });
}

/** After the first run the two change places. */
export function changeOver() {
  const { run, role } = get();
  toStart(run + 1, role === "lead" ? "chase" : "lead");
}

/** What the first button of the result does. */
export function onward() {
  const { view, partner, result, run, again } = get();
  if (view !== "result" || !partner || shownFor() < 700) return;
  if (partner.kind === "computer") return void (result?.opened ? meetComputer(result.opened) : restartPair());
  if (again.own) return;
  send("again", run);
  set({ again: { ...again, own: true } });
  bothAgain();
}
function bothAgain() { const { again } = get(); if (again.own && again.partner) changeOver(); }

/** The cars stay where they are. */
export function leaveTandem(note?: string) {
  const { view, partner } = get();
  clearTimeout(answerTimer);
  if (note) say(note);
  if (view === "off") return;
  if (partner?.kind === "friend" && useRoomStore.getState().players.some(({ slot }) => slot === partner.slot)) send(view === "invited" ? "no" : "leave");
  if (partner?.kind === "computer") { unseat(); useWeatherStore.setState({ forced: null }); }
  clearRun();
  show("off", { partner: null, result: null, points: [], again: { own: false, partner: false } });
}

// With a friend

let pair = 0;
function send(kind: TandemKind, run = 0, time = 0) {
  const { partner } = get();
  if (partner?.kind === "friend") sendBytes(encodeTandem({ to: partner.slot, kind, pair, run, time, layout: LAYOUT_VERSION }));
}
const nameOf = (slot: number) => useRoomStore.getState().players.find(player => player.slot === slot)?.name ?? "Your friend";
const free = () => get().view === "off" && canStart() && useRoomStore.getState().status === "joined";

export function askFriend(slot: number): boolean {
  if (!free() || !useRoomStore.getState().players.some(player => player.slot === slot)) return false;
  pair = 1 + Math.floor(Math.random() * 0xfffffffe);
  show("asking", { partner: { kind: "friend", slot, name: nameOf(slot) }, note: null });
  send("invite");
  clearTimeout(answerTimer);
  answerTimer = setTimeout(() => leaveTandem(`${nameOf(slot)} did not answer.`), ANSWER_WITHIN);
  return true;
}

function meetFriend(leads: boolean) {
  clearTimeout(answerTimer);
  leaveHunt();
  closeResult();
  rightCar();
  Object.assign(tandem, { partnerReady: 0, saidReady: 0 });
  toStart(1, leads ? "lead" : "chase");
}
export function acceptFriend() {
  if (get().view !== "invited" || !canStart()) return;
  send("yes");
  meetFriend(false);
}

/** Whoever leads the first run sets the time, so that only one does. */
const setsTime = () => (get().role === "lead") === (get().run % 2 === 1);
function tryGo() {
  const { run, view } = get();
  if (view !== "starting" || tandem.saidReady !== run || tandem.partnerReady < run || !setsTime() || !serverClock.ready) return;
  const time = Math.round(serverClock.now(net.now()) + COUNTDOWN) % 2 ** 32;
  send("go", run, time);
  beginAt(time);
}
function beginAt(time: number) {
  tandem.go = time;
  tandem.judge = new TandemJudge(0);
  show("ready");
}

function hear({ from, to, kind, pair: theirs, run, time, layout }: TandemMessage) {
  const { view, partner } = get();
  if (to !== useRoomStore.getState().slot) return;
  if (kind === "invite") {
    const answer = () => sendBytes(encodeTandem({ to: from, kind: "no", pair: theirs, run: layout === LAYOUT_VERSION ? 1 : 2, time: 0, layout: LAYOUT_VERSION }));
    if (!free() || layout !== LAYOUT_VERSION) return answer();
    pair = theirs;
    show("invited", { partner: { kind: "friend", slot: from, name: nameOf(from) }, note: null });
    clearTimeout(answerTimer);
    answerTimer = setTimeout(() => leaveTandem(), ANSWER_WITHIN);
    return;
  }
  if (partner?.kind !== "friend" || partner.slot !== from || theirs !== pair) return;
  if (kind === "yes" && view === "asking") {
    if (canStart()) meetFriend(true); else leaveTandem();
  } else if (kind === "no" && view === "asking") {
    drop(run === 2 ? `${partner.name} has another version of the game. Both reload the page.` : run === 1 ? `${partner.name} is busy.` : `${partner.name} said not now.`);
  } else if (kind === "ready") { tandem.partnerReady = Math.max(tandem.partnerReady, run); tryGo(); }
  else if (kind === "go" && run === get().run && view === "starting") beginAt(time);
  else if (kind === "again" && inTandem()) { set(({ again }) => ({ again: { ...again, partner: true } })); if (view === "result") bothAgain(); }
  else if (kind === "leave") drop(view === "invited" ? `${partner.name} took the invitation back.` : `${partner.name} has left the tandem.`);
}
/** Ends it without telling the friend, who knows. */
export function drop(note: string) {
  if (get().view === "off") return;
  set({ partner: null });
  leaveTandem(note);
}

/** How the judge sees a car, from the packet that both browsers have. */
export function seenIn({ time, position, rotation: [x, y, z, w], velocity, contacts }: CarState, go: number): Seen {
  return { at: since(time, go), x: position[0], z: position[2], yaw: Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)), vx: velocity[0], vz: velocity[2], wheels: [1, 2, 4, 8].filter(bit => contacts & bit).length };
}
const judgeCar = (own: boolean, state: CarState) => {
  const { judge, go } = tandem;
  if (judge && go !== null && state.status === "driving") judge.add(own === (get().role === "lead") ? 0 : 1, seenIn(state, go));
};
packets.tandem = hear;
packets.sent = state => judgeCar(true, state);
packets.heard = state => { if (get().partner?.slot === state.slot) judgeCar(false, state); };
