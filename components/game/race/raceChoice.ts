import { create } from "zustand";
import { classOf, nearestRide, rideOf, ridesIn, type CarClass, type Ride } from "../garage/carClass.ts";
import { CAR_IDS, CARS } from "../garage/cars.ts";
import type { CarId, SetupId } from "../garage/catalog.ts";
import { fitRide } from "../garage/fitCar.ts";
import { useGarageStore } from "../garage/useGarageStore.ts";
import { isScoredKind, type RaceKind, type Road, type ScoredKind } from "../multiplayer/raceMessages.ts";
import { isRoute, type RaceRouteId } from "../multiplayer/raceRoutes.ts";
import { knowsClasses, useRoomStore } from "../multiplayer/useRoomStore.ts";
import { useGameStore } from "../stores/useGameStore.ts";
import { closeScreens, openScreen } from "../ui/menuStore.ts";
import { driveToRace, useStage } from "../ui/stage.ts";
import { roadNow } from "../weather/useWeatherStore.ts";
import { startRace } from "./raceControl.ts";
import { canStart, chooseRoute } from "./useRaceStore.ts";

export type RaceChoice = { kind: RaceKind; car: CarId; setup: SetupId; road: Road; /** Null: open to all. */ cls: CarClass | null };
type Draft = RaceChoice & {
  /** The S15's setup for a drift race, whatever drives the others. */
  drift?: SetupId;
  /** The ride the player chose last, so that a look at other classes does not lose it. */
  picked?: Ride;
};
/** What the Race screen shows. It is a draft until the race is started. The route is remembered in useRaceStore. */
export const useRaceChoice = create<Draft>(() => ({ kind: "time", car: "s15", setup: "drift", road: "dry", cls: null }));

/** The Race screen and the leaderboard share the choice, and have no pack race. */
export const listedKind = (kind: RaceKind): ScoredKind => (isScoredKind(kind) ? kind : "time");

/** Only the S15 scores drift points. */
export const shownCar = ({ kind, car }: Pick<RaceChoice, "kind" | "car">): CarId => (kind === "drift" ? "s15" : car);

const savedSetup = (car: CarId) => useGarageStore.getState().build.setups[car];
/** Classes are for the time attack, where the room knows them. */
export const shownClass = ({ kind, cls }: Pick<RaceChoice, "kind" | "cls">) => (kind === "time" && knowsClasses(useRoomStore.getState()) ? cls : null);
export function shownRide(choice: Draft): Ride {
  const { kind, car, setup, drift } = choice;
  return kind === "drift" ? { car: "s15", setup: drift ?? savedSetup("s15") } : nearestRide({ car, setup }, shownClass(choice));
}
/** What the shown car can choose between. */
export function setupsShown(choice: Draft): SetupId[] {
  const { car } = shownRide(choice), cls = shownClass(choice);
  return CARS[car].setups.map(({ id }) => id).filter(setup => !cls || classOf({ car, setup }) === cls);
}

const turned = <T,>(list: readonly T[], at: T, by: 1 | -1) => list[(list.indexOf(at) + by + list.length) % list.length];

export const chooseClass = (cls: CarClass | null) => useRaceChoice.setState(({ car, setup, picked = { car, setup } }) => ({ cls, ...nearestRide(picked, cls) }));
const pick = (ride: Ride) => ({ ...ride, picked: ride });

/** Through the cars of the class. Each comes with its own setup, or with one that fits. */
export function turnCar(by: 1 | -1) {
  useRaceChoice.setState(choice => {
    const cls = shownClass(choice), fitting = ridesIn(cls), car = turned(CAR_IDS.filter(id => fitting.some(ride => ride.car === id)), shownRide(choice).car, by);
    return pick(nearestRide({ car, setup: savedSetup(car) }, cls));
  });
}

export function turnSetup(by: 1 | -1) {
  useRaceChoice.setState(choice => {
    const { car, setup } = shownRide(choice), next = turned(setupsShown(choice), setup, by);
    return choice.kind === "drift" ? { drift: next } : pick({ car, setup: next });
  });
}

/** Kelam Kabut has its own screen in Fun Play, which opens only when it is named. Begins with the player's own car, or the nearest that fits a class that is named, the event of the last race and the road as it is now, where none is named. */
export function openRace(wanted: { kind?: RaceKind; route?: RaceRouteId; road?: Road; cls?: CarClass | null } = {}) {
  const kind = wanted.kind ?? listedKind(useRaceChoice.getState().kind);
  if (isRoute(wanted.route)) chooseRoute(wanted.route);
  const cls = kind === "time" ? wanted.cls ?? null : null;
  const own = rideOf(useGarageStore.getState().build);
  useRaceChoice.setState({ ...nearestRide(own, cls), picked: own, drift: undefined, road: wanted.road ?? roadNow(), kind, cls });
  openScreen(kind === "pack" ? "pack" : "race");
}

/** Fits the car with its setup and starts. When that cannot be, nothing changes. */
export function startChosen(choice: RaceChoice, chosen: RaceRouteId): "started" | "busy" | "offline" {
  const { status } = useRoomStore.getState(), { build, save } = useGarageStore.getState(), game = useGameStore.getState();
  if (status === "connecting" || status === "reconnecting") return "offline";
  if (!canStart()) return "busy";
  const ride = shownRide(choice), { car, setup } = ride, cls = shownClass(choice), onRoad = useStage.getState().stage === "drive", { kind, road } = choice;
  const route = kind === "pack" ? "loop" : chosen;
  if (onRoad) fitRide(ride);
  else if (car !== build.car || setup !== build.setups[car]) save({ ...build, car, setups: { ...build.setups, [car]: setup } });
  closeScreens();
  if (!onRoad) {
    driveToRace({ kind, route, road, ...(cls && { cls }) });
    return "started";
  }
  // The race begins at its own start line, whatever start was chosen before.
  game.keepRun();
  startRace(kind, route, road, cls);
  game.setPaused(false);
  return "started";
}
