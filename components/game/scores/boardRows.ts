import type { ListReply } from "../multiplayer/scoreMessages.ts";
import type { RaceKind } from "../multiplayer/raceMessages.ts";
import { wayOf, type RouteId } from "../multiplayer/raceRoutes.ts";
import { routeRow } from "../race/raceRows.ts";
import type { PauseRow } from "../ui/PauseMenuView";
import { scoreRows } from "./scoreText.ts";
import type { Trouble } from "./useScoreStore.ts";

export type BoardPlace = "global" | "room";
type Now = {
  status: "loading" | "ready" | Trouble;
  lists: ListReply | null;
  place: BoardPlace;
  kind: RaceKind;
  route: RouteId;
  /** In a room, which has a list of its own. */
  together: boolean;
};
type Actions = { turnPlace(): void; turnKind(): void; chooseRoute(route: RouteId): void; show(): void; retry(): void };

const inTrouble = ({ status }: Now) => status === "failed" || status === "daily";
const listOf = ({ lists, place, kind }: Now) => lists?.[place]?.[kind];

/** Stands above the rows while there is no list to show. */
export function boardMessage(now: Now): string {
  if (now.status === "failed") return "The leaderboard could not be loaded. Check your connection and try again.";
  if (now.status === "daily") return "The leaderboard has reached today's limit. It opens again at 8:00 am Malaysia time.";
  return listOf(now) ? "" : "Loading the leaderboard.";
}

/** Stands in the place of a list without anyone on it. */
export function boardEmpty(now: Now): string {
  if (inTrouble(now) || listOf(now)?.rows.length !== 0) return "";
  const where = now.place === "room" ? " in this room" : "";
  return now.kind === "time" ? `No times yet${where}. Finish a time attack to be the first.` : `No points yet${where}. Finish a drift race to be the first.`;
}

export function boardRows(now: Now, { turnPlace, turnKind, chooseRoute, show, retry }: Actions): PauseRow[] {
  const { place, kind, route, together, lists } = now, list = listOf(now), global = place === "global";
  const turning = (run: () => void) => ({ isCycler: true, run, prev: run, next: run });
  const way = wayOf(route);
  const rows: PauseRow[] = [routeRow(route, chooseRoute, `Results from ${way}.`), {
    label: "Event", value: kind === "time" ? "Time attack" : "Drift race", ...turning(turnKind),
    help: `${kind === "time" ? "The fastest" : "The most drift points"} from ${way}. ${global ? "Everyone who plays can see these names." : "Races in this room only."}`,
  }];
  if (together) rows.unshift({
    label: "Leaderboard", value: global ? "Global" : "This room", ...turning(turnPlace),
    help: global ? "Everyone who plays, in rooms and alone." : "Races in this room. The list is kept for 90 days after the last one.",
  });
  if (inTrouble(now)) return [...rows, { label: "Try again", help: "Load the leaderboard again.", run: retry }];
  for (const row of list ? scoreRows(list, kind) : []) rows.push({ ...row, unavailable: true, run: () => {} });
  if (global && lists) rows.push({
    label: "Show my results", value: lists.shown ? "On" : "Off", ...turning(show),
    help: lists.shown ? "Everyone who plays can see your name and best results here." : "You are not on the global leaderboard. Your results are kept, so you can come back.",
  });
  return rows;
}
