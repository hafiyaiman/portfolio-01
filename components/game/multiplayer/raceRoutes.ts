import type { ScoredKind, Road } from "./raceMessages.ts";

/** Places are repeated here in metres from Genting Sempah, so the room server does not bundle the road. */
export const START_METRES = 60, FINISH_METRES = 13176.95;
/** One lap of the resort loop, and where on it a lap begins and ends. With three lanes, and straight where the grid stands. */
export const LOOP_METRES = 10106.39, LOOP_LINE = 1040;
/** From the last row of the grid to the line. */
const BEHIND_LINE = 30;
/** Progress at the line of the loop. */
export const LAP_START = START_METRES + BEHIND_LINE;
const GOHTONG = 8250;
/** The straight below the last bend before the resort, where the ways down begin. */
const TOP = 13_090;

/** In the order of the menu. Drivers know the Genting road as the full run to the resort and the half run to Gohtong Jaya. */
export const ROUTE_IDS = ["full", "half", "sprint", "descent", "downhill"] as const;
export type RouteId = (typeof ROUTE_IDS)[number];
/** The loop is raced for fun only, so it is in no list of scored routes. */
export type RaceRouteId = RouteId | "loop";
export type RaceRoute = {
  label: string;
  /** "Sempah to the resort" */
  way: string;
  goal: string;
  /** Place of the last row of the start line, in metres from Sempah. */
  begin: number;
  end: number;
};
export const RACE_ROUTES: Record<RaceRouteId, RaceRoute> = {
  full: { label: "Full climb", way: "Sempah to the resort", goal: "the resort", begin: START_METRES, end: FINISH_METRES },
  half: { label: "Half climb", way: "Sempah to Gohtong Jaya", goal: "Gohtong Jaya", begin: START_METRES, end: GOHTONG },
  sprint: { label: "Resort sprint", way: "Gohtong Jaya to the resort", goal: "the resort", begin: GOHTONG, end: FINISH_METRES },
  // Ends between the last hairpin and the closed end of the road, with room to stop.
  descent: { label: "Full downhill", way: "The resort to Sempah", goal: "Sempah", begin: TOP, end: 100 },
  downhill: { label: "Short downhill", way: "The resort to Gohtong Jaya", goal: "Gohtong Jaya", begin: TOP, end: GOHTONG },
  loop: { label: "Resort loop", way: "Once round the resort", goal: "the finish", begin: FINISH_METRES + LOOP_LINE - BEHIND_LINE, end: FINISH_METRES + LOOP_LINE + LOOP_METRES },
};

/** The way in the middle of a sentence. */
export const wayOf = (route: RaceRouteId) => RACE_ROUTES[route].way.replace(/^(The|Once)/, first => first.toLowerCase());

/** 1 for the way up, -1 for the way down. */
export const directionOf = (route: RaceRouteId): 1 | -1 => (RACE_ROUTES[route].end > RACE_ROUTES[route].begin ? 1 : -1);
export const lengthOf = (route: RaceRouteId) => Math.abs(RACE_ROUTES[route].end - RACE_ROUTES[route].begin);

// Progress in a race is counted in metres that begin at START_METRES on every route. On the way up from Sempah they are the metres of the road.
export const finishOf = (route: RaceRouteId) => (route === "full" ? FINISH_METRES : START_METRES + lengthOf(route));
/** Progress of a car at a place on the road. */
export const progressAt = (route: RouteId, distance: number) => START_METRES + directionOf(route) * (distance - RACE_ROUTES[route].begin);
/** The same for every route. A place on the loop is passed on each lap, so of its possible progresses this is the one nearest to `farthest`. Null on the climb, which is no part of the loop. */
export function progressNear(route: RaceRouteId, metres: number, farthest: number): number | null {
  if (route !== "loop") return progressAt(route, metres);
  if (metres < FINISH_METRES) return null;
  const once = START_METRES + metres - RACE_ROUTES.loop.begin;
  return once + Math.round((farthest - once) / LOOP_METRES) * LOOP_METRES;
}
/** Metres from Sempah of a car with this progress. Those of the loop start again where the climb joins it. */
export function placeOf(route: RaceRouteId, progress: number) {
  const place = RACE_ROUTES[route].begin + directionOf(route) * (progress - START_METRES);
  return route === "loop" ? FINISH_METRES + (((place - FINISH_METRES) % LOOP_METRES) + LOOP_METRES) % LOOP_METRES : place;
}

type DryBoard = ScoredKind | `${ScoredKind}@${Exclude<RouteId, "full">}`;
type WetBoard = `${ScoredKind}@${RouteId}~wet`;
/** The list that results of a race belong to. Those from before there were routes are of the full climb, and those from before the rain are dry. */
export type BoardId = DryBoard | WetBoard;
export const boardOf = (kind: ScoredKind, route: RouteId, road: Road = "dry"): BoardId => (road === "wet" ? `${kind}@${route}~wet` : route === "full" ? kind : `${kind}@${route}`);
export const kindOf = (board: BoardId) => board.split("@")[0] as ScoredKind;
export const routeOf = (board: BoardId) => (board.split(/[@~]/)[1] ?? "full") as RouteId;
export const roadOf = (board: BoardId): Road => (board.endsWith("~wet") ? "wet" : "dry");
export const BOARDS: readonly BoardId[] = (["dry", "wet"] as const).flatMap(road => ROUTE_IDS.flatMap(route => [boardOf("time", route, road), boardOf("drift", route, road)]));

export const isRoute = (value: unknown): value is RouteId => (ROUTE_IDS as readonly unknown[]).includes(value);
export const isRaceRoute = (value: unknown): value is RaceRouteId => value === "loop" || isRoute(value);
