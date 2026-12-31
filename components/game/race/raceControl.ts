import { classOf, nearestRide, readRide, rideOf, sameRide, type CarClass, type Ride } from "../garage/carClass.ts";
import { carOf } from "../garage/cars.ts";
import { fitCar, fitRide } from "../garage/fitCar.ts";
import { giveBack, keepLent, lendRide } from "../garage/lendCar.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { localStatus, net, sendRace, serverClock } from "../multiplayer/connection.ts";
import type { RaceKind, RaceView, Road } from "../multiplayer/raceMessages.ts";
import { finishOf, START_METRES, type RaceRouteId } from "../multiplayer/raceRoutes.ts";
import { since } from "../multiplayer/serverClock.ts";
import { knowsClasses, useRoomStore } from "../multiplayer/useRoomStore.ts";
import { carPlace } from "../physics/carBody.ts";
import { endSoloScore, followSolo, waitForRoomScore } from "../scores/scores.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { keepBest, readBests } from "./bests.ts";
import { isScored, type RaceRun } from "./raceRun.ts";
import { canStart, isRacing, isSolo, offerIn, ownRacer, rideFixed, rideInto, useRaceStore } from "./useRaceStore.ts";

const REPORT_EVERY_MS = 2000;
const SOLO_COUNTDOWN_MS = 3000;

const set = useRaceStore.setState, get = useRaceStore.getState;

/** The clock of a race driven alone. It stands still in the menu and while the page is hidden. */
const solo: { gone: number; since: number | null; stop: (() => void) | null } = { gone: 0, since: null, stop: null };

let lastSolo = 0;

function endSolo() {
  solo.stop?.();
  solo.stop = null;
  solo.since = null;
}

function startSolo(kind: RaceKind, route: RaceRouteId, road: Road, cls: CarClass | null) {
  endSolo();
  solo.gone = -SOLO_COUNTDOWN_MS - 1;
  const { name } = useRoomStore.getState();
  set({
    race: { id: --lastSolo, kind, route, road, phase: "countdown", by: name, closes: 0, go: 0, ...(cls && { cls }), racers: [{ grid: 0, slot: null, name, progress: START_METRES, points: 0, time: null, outcome: "racing" }] },
    own: 0, answered: true, resultOpen: false, newBest: false,
  });
}

/** The road at the start line is there, so the countdown begins. */
export function armSolo() {
  const { race } = get();
  if (!race || !isSolo(race) || solo.stop) return;
  solo.gone = -SOLO_COUNTDOWN_MS;
  const follow = () => {
    const driving = localStatus() === "driving";
    if (driving === (solo.since !== null)) return;
    if (driving) solo.since = net.now();
    else {
      solo.gone += net.now() - solo.since!;
      solo.since = null;
    }
  };
  const unsubscribe = useGameStore.subscribe(follow);
  document.addEventListener("visibilitychange", follow);
  solo.stop = () => {
    unsubscribe();
    document.removeEventListener("visibilitychange", follow);
  };
  follow();
}

/** Server time minus own time, kept while a new connection measures the clock again. */
let ahead = 0;

/** Milliseconds from Go, negative before it. */
export function elapsed(): number {
  const { race } = get(), now = net.now();
  if (!race) return 0;
  if (isSolo(race)) return solo.gone + (solo.since === null ? 0 : now - solo.since);
  if (serverClock.ready) ahead = since(serverClock.now(now), now);
  return since(now + ahead, race.go);
}

/** Car and setup, for a server that asks for them. In a pack race all cars are alike. */
const told = (kind: RaceKind, ride: Ride) => (kind !== "pack" && useRoomStore.getState().classes ? ride : {});

/** "needs-s15": the car on the road cannot score drift points. "needs-class": it is not in the class. A class counts for a time attack only, and where the room knows it. */
export function startRace(kind: RaceKind, route: RaceRouteId, road: Road, wanted: CarClass | null = null): "started" | "needs-s15" | "needs-class" | "busy" | "offline" {
  const room = useRoomStore.getState(), { status } = room, ride = rideOf(useGarageStore.getState().build);
  const cls = kind === "time" && knowsClasses(room) ? wanted : null;
  if (status === "connecting" || status === "reconnecting") return "offline";
  if (!canStart()) return "busy";
  if (kind === "drift" && !carOf(useGarageStore.getState().build).drifts) return "needs-s15";
  if (cls && classOf(ride) !== cls) return "needs-class";
  if (status === "joined") sendRace({ t: "race-start", kind, route, road, ...(cls && { cls }), ...told(kind, ride) });
  else startSolo(kind, route, road, cls);
  return "started";
}

/** The same, in a car that fits where the own one does not. Nothing is fitted for a race that cannot start. */
export function startFitted(kind: RaceKind, route: RaceRouteId, road: Road, cls: CarClass | null = null) {
  const answer = startRace(kind, route, road, cls);
  if (answer !== "needs-s15" && answer !== "needs-class") return answer;
  fitRide(rideInto({ kind, cls }));
  return startRace(kind, route, road, cls);
}

/** Puts the player in the S15 they last built, at the same place. */
export function switchToS15() {
  fitCar("s15");
}

/** The race this player has said yes to, or has started, and that has not begun. `placed`: the room has confirmed it. */
let entering: { id: number; placed: boolean } | null = null;

/** The race goes on without this player, or not at all. When they are asked again, the question says enough. */
function missed(race: RaceView | null) {
  const { id } = entering!;
  entering = null;
  const changed = giveBack();
  // The room itself is gone, and says so.
  if (useRoomStore.getState().status !== "joined") return;
  if (race?.id === id) {
    if (race.phase !== "joining") set({ notice: "The race began without you." });
  } else if (changed) set({ notice: `${race ? "That race is over." : "The race was called off."} Your car is back.` });
}

useRaceStore.subscribe((now, was) => {
  const { race, own } = now;
  if (race === was.race) return;
  const same = race?.id === entering?.id;
  if (race && !isSolo(race) && own !== null && rideFixed(now)) {
    const me = ownRacer(now), entered = readRide(me?.car, me?.setup), begun = race.phase !== "joining";
    entering = begun ? null : { id: race.id, placed: true };
    // Changed while the message was on its way: the race counts for the car that was entered.
    if (entered && (was.own === null || was.race?.id !== race.id) && !sameRide(entered, rideOf(useGarageStore.getState().build))) lendRide(entered);
    if (begun) keepLent();
  } else if (entering && !(same && race!.phase === "joining" && !entering.placed && now.answered)) missed(race);
});

/** Joins in the ride that is offered, or in this one. */
export function answerRace(join: boolean, wanted?: Ride) {
  const { race } = get();
  if (race?.phase !== "joining" || useRoomStore.getState().status !== "joined") return;
  if (join) {
    // The race begins at its own start line, whatever start was chosen in the menu.
    useGameStore.getState().keepRun();
    // The server says nothing about a car that does not fit, so none is sent.
    const ride = nearestRide(wanted ?? offerIn(get()), race.cls ?? null);
    entering = { id: race.id, placed: false };
    lendRide(ride);
    sendRace({ t: "race-answer", id: race.id, join, ...told(race.kind, ride) });
  } else {
    entering = null;
    giveBack();
    sendRace({ t: "race-answer", id: race.id, join });
  }
  set({ answered: true, offer: null, notice: null });
}

export function leaveRace() {
  const { race } = get();
  if (!race) return;
  if (isSolo(race)) {
    endSolo();
    set({ race: null, own: null, resultOpen: false });
  } else {
    if (get().own !== null) sendRace({ t: "race-leave", id: race.id });
    entering = null;
    giveBack();
    set({ own: null, answered: true, resultOpen: false });
  }
}

export const closeResult = () => set({ resultOpen: false });

let reported: { run: RaceRun; at: number; sent: string; kept: boolean; /** The car and setup at Go. */ ride: Ride | null } | null = null;

/** Tells how far this player is. Called often, and sends now and then. */
export function report(run: RaceRun) {
  const { race } = get();
  if (!race || !isRacing()) return;
  if (reported?.run !== run) reported = { run, at: -Infinity, sent: "", kept: false, ride: null };
  // Held from Go on: whatever is fitted later, the result is of this one.
  const gone = run.time !== null || elapsed() >= 0;
  if (gone) reported.ride ??= rideOf(useGarageStore.getState().build);
  const points = Math.round(run.points), metres = Math.round(run.farthest * 10) / 10;
  if (run.time !== null && !reported.kept) {
    reported.kept = true;
    reported.at = -Infinity;
    const { car, setup } = reported.ride!;
    if (isScored(run)) {
      set({ before: readBests(car, run.route, run.road)[run.kind] ?? null });
      set({ newBest: keepBest(car, run.kind, run.route, run.road, run.kind === "time" ? Math.round(run.time!) : points, setup) });
    }
    if (!isSolo(race)) {
      endSoloScore();
      if (isScored(run)) waitForRoomScore(race.id);
    }
  }
  if (isSolo(race)) {
    if (gone && isScored(run)) followSolo(run, reported.ride!, useRoomStore.getState().name);
    return reportSolo(run, points, metres, reported.ride);
  }
  // Not stored as told while there is no connection, so it goes out with the next one.
  if (net.now() - reported.at < REPORT_EVERY_MS || useRoomStore.getState().status !== "joined") return;
  if (run.time !== null) sendRace({ t: "race-finish", id: race.id, time: Math.round(run.time), points, ...(run.mode && { mode: run.mode }) });
  else {
    const news = `${metres} ${points}`;
    if (elapsed() < 0 || news === reported.sent) return;
    reported.sent = news;
    sendRace({ t: "race-progress", id: race.id, metres: Math.min(metres, finishOf(race.route)), points });
  }
  reported.at = net.now();
}

function reportSolo(run: RaceRun, points: number, progress: number, ride: Ride | null) {
  const { race } = get(), finished = run.time !== null;
  if (!finished && (race!.phase === "racing" || elapsed() < 0)) return;
  const [me] = race!.racers;
  set({
    race: { ...race!, phase: finished ? "finished" : "racing", racers: [{ ...me, progress, points, time: finished ? Math.round(run.time!) : null, outcome: finished ? "finished" : "racing", ...(finished && ride), ...(finished && run.mode && { mode: run.mode }) }] },
    resultOpen: finished,
  });
  if (finished) endSolo();
}
