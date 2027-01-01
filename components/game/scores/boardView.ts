import { classOf, readRide, type CarClass } from "../garage/carClass.ts";
import { CARS, setupIn } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import type { Racer, RaceView, ScoredKind, Road } from "../multiplayer/raceMessages.ts";
import type { ListReply, ScoreList, ScoreRow } from "../multiplayer/scoreMessages.ts";
import { MODE_TEXT } from "../race/raceText.ts";
import { aheadBy, everyRow, ordinal, showName } from "./scoreText.ts";
import type { Trouble } from "./useScoreStore.ts";

export type BoardPlace = "global" | "room";
type Now = {
  status: "loading" | "ready" | Trouble;
  lists: ListReply | null;
  place: BoardPlace;
  kind: ScoredKind;
  /** Only results in this car. Null for all cars. */
  car: CarId | null;
  /** Only results in cars of this class. Null for Open. */
  cls?: CarClass | null;
  road?: Road;
};

const SHORT = 8, TOP = 3, AROUND = 2;

/** The rows to show. Unless all are wanted, a long list is cut to its first places and those around the player. */
export function boardView(list: ScoreList, all: boolean): (ScoreRow | "gap")[] {
  const rows = everyRow(list), mine = rows.find(({ you }) => you);
  const shown = all || (list.of ?? rows.length) <= SHORT ? rows
    : !mine || mine.place <= TOP + AROUND + 1 ? list.rows.slice(0, SHORT)
    : rows.filter(({ place }) => place <= TOP || Math.abs(place - mine.place) <= AROUND);
  return shown.flatMap((row, i) => (i && row.place !== shown[i - 1].place + 1 ? ["gap" as const, row] : [row]));
}

/** How far a row is behind the one above it. Nothing after a gap. */
export function gapText(kind: ScoredKind, row: ScoreRow, above?: ScoreRow): string {
  return above ? `${kind === "time" ? "+" : "-"}${aheadBy(kind, above, row)}` : "";
}

/** "7th of 23. 4.4 s behind Farah." Nothing for a player without a result. */
export function standingText(list: ScoreList, kind: ScoredKind): string {
  const rows = everyRow(list), at = rows.findIndex(({ you }) => you), mine = rows[at], above = rows[at - 1];
  if (!mine) return "";
  const where = `${ordinal(mine.place)}${list.of === undefined ? "" : ` of ${list.of}`}.`;
  return above?.place === mine.place - 1 ? `${where} ${aheadBy(kind, above, mine)} ${kind === "time" ? "s" : "points"} behind ${showName(above, rows)}.` : where;
}

/** What a row says besides the driver, the car and the result. Empty for what was never saved. Drift points have no class, and are only for the S15. */
export function rowWords(kind: ScoredKind, { car, setup, mode }: ScoreRow): { cls: CarClass | null; setup: string; mode: string } {
  const ride = kind === "time" ? readRide(car, setup) : null;
  return { cls: ride && classOf(ride), setup: ride ? setupIn(ride).name : "", mode: mode ? MODE_TEXT[mode] : "" };
}

/** The race this player has just driven to its end. In a room the others may still be driving. */
export const justDriven = <R extends Pick<RaceView, "phase"> & { racers: readonly Pick<Racer, "grid" | "outcome">[] }>(race: R | null, own: number | null): R | null =>
  race && own !== null && (race.phase === "finished" || race.racers.some(({ grid, outcome }) => grid === own && outcome === "finished")) ? race : null;

/** The class the leaderboard opens on: that of the race just driven, else `chosen` on the Race screen. Who comes from there with a class keeps it. */
export function firstClass({ race, own, chosen, fromRace }: { race: (Pick<RaceView, "kind" | "phase" | "cls"> & { racers: readonly Pick<Racer, "grid" | "outcome">[] }) | null; own: number | null; chosen: CarClass | null; fromRace: boolean }): CarClass | null {
  if (fromRace && chosen) return chosen;
  const driven = justDriven(race, own);
  return driven?.kind === "time" ? driven.cls ?? null : chosen;
}

/** Whether an event of the leaderboard is offered by class, and the class to show. `known`: the server knows classes, null until it has said so. */
export function classFilter(event: ScoredKind | "awas", known: boolean | null, wanted: CarClass | null): { offered: boolean; cls: CarClass | null } {
  const offered = event === "time" && known !== false;
  return { offered, cls: offered ? wanted : null };
}

const inTrouble = ({ status }: Now) => status === "failed" || status === "daily";
const listOf = ({ lists, place, kind }: Now) => lists?.[place]?.[kind];

/** Stands in the place of the list while there is none to show. */
export function boardMessage(now: Now): string {
  if (now.status === "failed") return "The leaderboard could not be loaded. Check your connection and try again.";
  if (now.status === "daily") return "The leaderboard has reached today's limit. It opens again at 8:00 am Malaysia time.";
  return listOf(now) ? "" : "Loading the leaderboard.";
}

/** Stands in the place of a list without anyone on it. */
export function boardEmpty(now: Now): string {
  if (inTrouble(now) || listOf(now)?.rows.length !== 0) return "";
  const where = now.place === "room" ? " in this room" : "", wet = now.road === "wet" ? "wet " : "";
  if (now.car && now.kind === "time") return `No ${wet}times in the ${CARS[now.car].short} yet${where}. Set the first one.`;
  if (now.cls && now.kind === "time") return `No ${wet}times in class ${now.cls} yet${where}. Finish a ${wet ? "wet race" : "time attack"} in a class ${now.cls} car to be the first.`;
  return now.kind === "time" ? `No ${wet}times yet${where}. Finish a ${wet ? "wet race" : "time attack"} to be the first.` : `No ${wet}points yet${where}. Finish a ${wet}drift race to be the first.`;
}
