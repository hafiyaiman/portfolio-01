"use client";

import { create } from "zustand";
import { classOf, nearestRide, rideOf, ridesIn, sameRide, type CarClass, type Ride } from "../garage/carClass.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import type { RaceKind, Racer, RaceView, Road } from "../multiplayer/raceMessages.ts";
import { isRoute, type RouteId } from "../multiplayer/raceRoutes.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";

/** Races driven alone count down from -1. Rooms count up. */
export const isSolo = (race: RaceView) => race.id < 0;

export type RaceState = {
  /** The race of the room, or the one driven alone. */
  race: RaceView | null;
  /** This player's `grid`. Null when not in the race. */
  own: number | null;
  /** Joined, declined or left, so nothing has to be asked. */
  answered: boolean;
  /** The car and setup this player would join in, while they are asked. */
  offer: Ride | null;
  /** Shown on the road for a moment. */
  notice: string | null;
  resultOpen: boolean;
  newBest: boolean;
  /** The best before the race that is over, in the same car. */
  before: number | null;
  /** Chosen for the next race. */
  route: RouteId;
};
const ROUTE_KEY = "genting_race_route";
function savedRoute(): RouteId {
  try {
    const saved = localStorage.getItem(ROUTE_KEY);
    return isRoute(saved) ? saved : "full";
  } catch {
    return "full";
  }
}
export const useRaceStore = create<RaceState>(() => ({ race: null, own: null, answered: false, offer: null, notice: null, resultOpen: false, newBest: false, before: null, route: savedRoute() }));

export function chooseRoute(route: RouteId) {
  useRaceStore.setState({ route });
  try { localStorage.setItem(ROUTE_KEY, route); } catch { /* Not kept. */ }
}

export const ownRacer = ({ race, own }: RaceState): Racer | null => race?.racers.find(({ grid }) => grid === own) ?? null;

/** From the countdown until this player has finished or is out. */
export function racing(state: RaceState): boolean {
  const phase = state.race?.phase;
  return (phase === "countdown" || phase === "racing") && ownRacer(state)?.outcome === "racing";
}
/** The road that everybody in the race has, until this player closes the result or is out. Null: the road of the player's own weather. */
export const roadInRace = (state: RaceState): Road | null =>
  (racing(state) || (state.resultOpen && state.race && state.race.phase !== "joining" && ownRacer(state)?.outcome !== "out") ? state.race!.road : null);
/** In a pack race all cars are equally fast, for as long as the road is the race's. */
export const drivesLevelled = (state: RaceState) => state.race?.kind === "pack" && roadInRace(state) !== null;
export const isRacing = () => racing(useRaceStore.getState());
/** Driving in a pack race now. */
export const inPackRace = () => isRacing() && useRaceStore.getState().race!.kind === "pack";
export const startable = ({ race }: RaceState) => !race || race.phase === "finished";
export const canStart = () => startable(useRaceStore.getState());

/** What this player would drive in it: their own car where it fits. Only the S15 scores drift points. */
export function rideInto({ kind, cls = null }: { kind: RaceKind; cls?: CarClass | null }): Ride {
  const { build } = useGarageStore.getState();
  return kind === "drift" ? { car: "s15", setup: build.setups.s15 } : nearestRide(rideOf(build), cls);
}
export const offerIn = ({ race, offer }: RaceState): Ride => offer ?? rideInto(race!);
/** Whoever does not fit the class may choose between the cars that do. */
export function canTurnOffer(state: RaceState): boolean {
  const cls = state.race?.cls;
  return viewOf(state) === "asking" && !!cls && classOf(rideOf(useGarageStore.getState().build)) !== cls && ridesIn(cls).length > 1;
}
export function turnOffer(by: 1 | -1) {
  const state = useRaceStore.getState();
  if (!canTurnOffer(state)) return;
  const rides = ridesIn(state.race!.cls!), at = rides.findIndex(ride => sameRide(ride, offerIn(state)));
  useRaceStore.setState({ offer: rides[(at + by + rides.length) % rides.length] });
}
// Another car fitted while the question stands is the one to join in.
useGarageStore.subscribe(({ build }, { build: before }) => {
  const { race, offer } = useRaceStore.getState();
  if (race && offer && !sameRide(rideOf(build), rideOf(before))) useRaceStore.setState({ offer: rideInto(race) });
});

/** The race as the room server knows it now. On a new connection an answer may have been lost with the old one. */
export function receiveRace(race: RaceView | null, connected = false) {
  const before = useRaceStore.getState();
  if (!race) return useRaceStore.setState({ race, own: null, answered: false, offer: null, resultOpen: false, newBest: false });
  const same = before.race?.id === race.id;
  // Seats are given to others later, so a racer is found by seat only until the start line is set.
  const own = same && before.race!.phase !== "joining" ? before.own
    : race.racers.find(({ slot }) => slot !== null && slot === useRoomStore.getState().slot)?.grid ?? null;
  const wasRacing = racing(before);
  const offer = own !== null || race.phase !== "joining" ? null : same && !connected && before.offer || rideInto(race);
  useRaceStore.setState({ race, own, offer, answered: own !== null || (same && before.answered && !(connected && race.phase === "joining")), ...(!same && { resultOpen: false, newBest: false }) });
  if (same && wasRacing && !isRacing()) useRaceStore.setState({ resultOpen: true });
}

/** The race this page would like to go on with after a lost connection. */
export function raceToResume(): number | undefined {
  const { race, own } = useRaceStore.getState();
  return race && !isSolo(race) && own !== null ? race.id : undefined;
}

export type RaceScreenView = "asking" | "waiting" | "racing" | "result";
/** What the driving screen shows of the race, or null for nothing. */
export function viewOf(state: RaceState): RaceScreenView | null {
  if (state.race?.phase === "joining") return state.own !== null ? "waiting" : state.answered ? null : "asking";
  return racing(state) ? "racing" : state.resultOpen && ownRacer(state) ? "result" : null;
}
// A notice about the race before must not wait behind this one, to be read after it.
useRaceStore.subscribe((now, was) => {
  const view = viewOf(now);
  if (view && view !== viewOf(was) && now.notice) useRaceStore.setState({ notice: null });
});
/** Car and setup are those the player joined with, until the race is over for them. */
export function rideFixed(state: RaceState): boolean {
  const view = viewOf(state);
  return view === "waiting" || view === "racing";
}
/** The finish line stands for those in the race only, and still while they cross it and read the result. */
export function seesFinish(state: RaceState): boolean {
  const own = ownRacer(state), phase = state.race?.phase;
  return !!own && own.outcome !== "out" && (phase === "countdown" || phase === "racing" || (phase === "finished" && state.resultOpen));
}
/** For those who are not in it. */
export const othersRace = (state: RaceState) => (state.race?.phase === "countdown" || state.race?.phase === "racing") && !racing(state);
