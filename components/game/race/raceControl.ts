import { rideOf, type Ride } from "../garage/carClass.ts";
import { carOf } from "../garage/cars.ts";
import { fitCar } from "../garage/fitCar.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { localStatus, net, sendRace, serverClock } from "../multiplayer/connection.ts";
import type { RaceKind, Road } from "../multiplayer/raceMessages.ts";
import { finishOf, START_METRES, type RaceRouteId } from "../multiplayer/raceRoutes.ts";
import { since } from "../multiplayer/serverClock.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";
import { carPlace } from "../physics/carBody.ts";
import { endSoloScore, followSolo, waitForRoomScore } from "../scores/scores.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { keepBest, readBests } from "./bests.ts";
import { isScored, type RaceRun } from "./raceRun.ts";
import { canStart, isRacing, isSolo, useRaceStore } from "./useRaceStore.ts";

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

function startSolo(kind: RaceKind, route: RaceRouteId, road: Road) {
  endSolo();
  solo.gone = -SOLO_COUNTDOWN_MS - 1;
  const { name } = useRoomStore.getState();
  set({
    race: { id: --lastSolo, kind, route, road, phase: "countdown", by: name, closes: 0, go: 0, racers: [{ grid: 0, slot: null, name, progress: START_METRES, points: 0, time: null, outcome: "racing" }] },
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

/** "needs-s15": the car on the road cannot score drift points. */
export function startRace(kind: RaceKind, route: RaceRouteId, road: Road): "started" | "needs-s15" | "busy" | "offline" {
  const { status } = useRoomStore.getState();
  if (status === "connecting" || status === "reconnecting") return "offline";
  if (!canStart()) return "busy";
  if (kind === "drift" && !carOf(useGarageStore.getState().build).drifts) return "needs-s15";
  if (status === "joined") sendRace({ t: "race-start", kind, route, road });
  else startSolo(kind, route, road);
  return "started";
}

/** Puts the player in the S15 they last built, at the same place. */
export function switchToS15() {
  fitCar("s15");
}

export function answerRace(join: boolean, switchCar = false) {
  const { race } = get();
  if (race?.phase !== "joining" || useRoomStore.getState().status !== "joined") return;
  if (join) {
    // The race begins at its own start line, whatever start was chosen in the menu.
    useGameStore.getState().keepRun();
    if (switchCar) switchToS15();
  }
  sendRace({ t: "race-answer", id: race.id, join });
  set({ answered: true });
}

export function leaveRace() {
  const { race } = get();
  if (!race) return;
  if (isSolo(race)) {
    endSolo();
    set({ race: null, own: null, resultOpen: false });
  } else {
    if (get().own !== null) sendRace({ t: "race-leave", id: race.id });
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
    return reportSolo(run, points, metres);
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

function reportSolo(run: RaceRun, points: number, progress: number) {
  const { race } = get(), finished = run.time !== null;
  if (!finished && (race!.phase === "racing" || elapsed() < 0)) return;
  const [me] = race!.racers;
  set({
    race: { ...race!, phase: finished ? "finished" : "racing", racers: [{ ...me, progress, points, time: finished ? Math.round(run.time!) : null, outcome: finished ? "finished" : "racing" }] },
    resultOpen: finished,
  });
  if (finished) endSolo();
}
