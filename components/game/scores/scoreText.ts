import { CARS } from "../garage/cars.ts";
import type { CarId } from "../garage/catalog.ts";
import type { ScoredKind } from "../multiplayer/raceMessages.ts";
import type { ScoreList, ScoreRow } from "../multiplayer/scoreMessages.ts";
import { formatPoints, formatTime } from "../race/raceText.ts";
import type { News } from "./useScoreStore.ts";

export function ordinal(place: number): string {
  const teen = place % 100 > 10 && place % 100 < 14;
  return `${place}${teen ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th")}`;
}

const inWords = (kind: ScoredKind, result: number) => (kind === "time" ? formatTime(result) : formatPoints(result));

const WHY_NOT = {
  paused: "the game was paused, or the connection was too slow.",
  unchecked: "the server could not check this run.",
  points: "there were no drift points.",
  blocked: "this player is blocked.",
  failed: "no connection to the server.",
  daily: "it is closed until 8:00 am Malaysia time.",
};

/** Where a finished run stands, or null when there is nothing to say. */
export function scoreLine(news: News, kind: ScoredKind): string | null {
  if (!news) return null;
  if (news === "sending") return "Checking your place on the leaderboard.";
  if (news === "unanswered") return "The server has not answered yet. Look at the leaderboard later.";
  if (typeof news === "string" || !news.counted) return `Not on the leaderboard: ${WHY_NOT[typeof news === "string" ? news : news.why]}`;
  const { global, room, inClass } = news, within = inClass?.global, parts: string[] = [];
  if (within) parts.push(within.improved ? `Class ${inClass.cls}: ${ordinal(within.place)}.` : `Your best in class ${inClass.cls} is still ${inWords(kind, within.best)}, ${ordinal(within.place)}.`);
  else if (inClass?.room) parts.push(`Class ${inClass.cls}: ${ordinal(inClass.room.place)} in this room.`);
  // The best of all cars may be from another class, and then it is not this run that stands there.
  if (global) parts.push(global.improved || (within && !within.improved) ? `Global: ${ordinal(global.place)}.` : within ? `Global: still ${ordinal(global.place)}, with ${inWords(kind, global.best)}.` : `Your best is still ${inWords(kind, global.best)}, ${ordinal(global.place)}.`);
  if (room) parts.push(`Room: ${ordinal(room.place)}.`);
  if (news.missed) parts.push("The global leaderboard did not answer.");
  return parts.join(" ") || "You are hidden from the global leaderboard.";
}

/** "Ali #4821" where the list has another Ali. */
export function showName({ name, number }: ScoreRow, rows: ScoreRow[]): string {
  return number !== null && rows.filter(other => other.name === name).length > 1 ? `${name} #${number}` : name;
}

/** The list with the rows around the player, who may be far below its end. Each place once. */
export function everyRow({ rows, own, near }: ScoreList): ScoreRow[] {
  const last = rows.at(-1)?.place ?? 0;
  return [...rows, ...(near ?? (own ? [own] : [])).filter(({ place }) => place > last)];
}

/** Between two speeds, in km/h. */
export const aheadText = (better: ScoreRow, worse: ScoreRow) => (better.result - worse.result).toFixed(1);

/** The distance between two rows. Times are cut off as on the screen, so that it agrees with them. */
export function aheadBy(kind: ScoredKind, better: ScoreRow, worse: ScoreRow): string {
  if (kind === "drift") return formatPoints(better.result - worse.result);
  return ((Math.floor(worse.result / 100) - Math.floor(better.result / 100)) / 10).toFixed(1);
}

export type Standings = {
  heading: string | null;
  /** "7th of 23", on the list the rows are from. */
  place: string | null;
  /** The player, and who is next above and below. */
  rows: ScoreRow[];
  line: string;
};

/** Where a run alone stands among the others. Null when only `scoreLine` can be said, as with an older server. */
export function resultStanding({ news, kind, car, result, all, inCar, inClass }: { news: News; kind: ScoredKind; car: CarId; result: number; all: ScoreList | null; inCar: ScoreList | null; inClass?: ScoreList }): Standings | null {
  if (!news || typeof news === "string" || !news.counted || !news.global || news.room) return null;
  const cls = inClass && news.inClass?.cls, { improved } = news.global, list = cls ? inClass : improved ? all : inCar, rows = list ? everyRow(list) : [], at = rows.findIndex(({ you }) => you), mine = rows[at];
  if (!mine || list?.of === undefined) return null;
  const place = `${ordinal(mine.place)} of ${list.of}`, name = CARS[car].short;
  if (mine.result !== result) return cls || improved ? null : { heading: null, place: null, rows: [], line: `Your best in the ${name} is still ${inWords(kind, mine.result)}, ${place}.` };
  const above = rows[at - 1], most = `Nobody${cls ? ` in class ${cls}` : ""} ${kind === "time" ? "is faster" : "has more points"}.`;
  const next = mine.place === 1 ? most : above ? `Next to beat: ${showName(above, rows)}, ${aheadBy(kind, above, mine)} ${kind === "time" ? "s" : "points"} ahead.` : "";
  return {
    heading: cls ? `Class ${cls}` : improved ? null : `In the ${name}`, place,
    rows: rows.filter(row => Math.abs(row.place - mine.place) <= 1),
    // The list is that of the class, so the place among all cars needs words.
    line: cls ? `${scoreLine(news, kind)} ${next}`.trim() : next,
  };
}
