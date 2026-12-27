import type { RaceKind } from "../multiplayer/raceMessages.ts";
import { lengthOf, RACE_ROUTES, ROUTE_IDS, type RouteId } from "../multiplayer/raceRoutes.ts";
import type { PauseRow } from "../ui/PauseMenuView";
import type { Bests } from "./bests.ts";
import { formatPoints, formatTime } from "./raceText.ts";
import type { RaceScreen } from "./useRaceStore.ts";

type Now = {
  view: RaceScreen | null;
  startable: boolean;
  /** Of the race that is asked about. */
  kind: RaceKind | null;
  /** Of the race that is asked about. */
  asked: RouteId | null;
  /** The route chosen for the next race. */
  route: RouteId;
  /** In a room, so friends are asked. */
  together: boolean;
  drifts: boolean;
  bests: Bests;
};
type Actions = { start(kind: RaceKind): void; choose(route: RouteId): void; join(): void; leave(): void };

const step = (route: RouteId, by: number) => ROUTE_IDS[(ROUTE_IDS.indexOf(route) + by + ROUTE_IDS.length) % ROUTE_IDS.length];

/** The row that turns through the routes, here and on the leaderboard. */
export function routeRow(route: RouteId, choose: (route: RouteId) => void, help?: string): PauseRow {
  const { label, way } = RACE_ROUTES[route], turn = (by: number) => () => choose(step(route, by));
  return { label: "Race route", value: label, isCycler: true, help: help ?? `${way}, ${(lengthOf(route) / 1000).toFixed(1)} km. Choose the route, then the race.`, run: turn(1), next: turn(1), prev: turn(-1) };
}

/** Rows of the Drive page: `first` go on top, `events` after recovering the car. */
export function raceRows({ view, startable, kind, asked, route, together, drifts, bests }: Now, { start, choose, join, leave }: Actions): { first: PauseRow[]; events: PauseRow[] } {
  if (view === "racing" || view === "waiting") return { first: [], events: [{ label: "Leave race", help: "Stop racing and drive on freely.", run: leave }] };
  const event = (label: string, kind: RaceKind, note: string | undefined, aim: string): PauseRow => startable
    ? { label, note, help: `${RACE_ROUTES[route].way}, ${aim}.${together ? " Your friends are asked to join." : ""}`, run: () => start(kind) }
    : { label, note, help: "Wait for the race to end.", unavailable: true, run: () => {} };
  return {
    first: view !== "asking" ? [] : [{
      label: "Join race", run: join,
      help: kind === "drift" && !drifts ? "Your car cannot score drift points. You join in your S15." : `${RACE_ROUTES[asked ?? "full"].way}. You are moved to the start line.`,
    }],
    events: [
      ...(startable ? [routeRow(route, choose)] : []),
      event("Time attack", "time", bests.time === undefined ? undefined : formatTime(bests.time), "against the clock"),
      event("Drift race", "drift", bests.drift === undefined ? undefined : formatPoints(bests.drift), "for the most drift points"),
    ],
  };
}
