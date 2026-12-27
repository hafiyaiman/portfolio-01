import { CARS } from "../garage/cars.ts";
import type { RaceKind } from "../multiplayer/raceMessages.ts";
import type { ScoreList, ScoreRow } from "../multiplayer/scoreMessages.ts";
import { formatPoints, formatTime } from "../race/raceText.ts";
import type { News } from "./useScoreStore.ts";

export function ordinal(place: number): string {
  const teen = place % 100 > 10 && place % 100 < 14;
  return `${place}${teen ? "th" : (["th", "st", "nd", "rd"][place % 10] ?? "th")}`;
}

const inWords = (kind: RaceKind, result: number) => (kind === "time" ? formatTime(result) : formatPoints(result));

const WHY_NOT = {
  paused: "the game was paused, or the connection was too slow.",
  unchecked: "the server could not check this run.",
  points: "there were no drift points.",
  blocked: "this player is blocked.",
  failed: "no connection to the server.",
  daily: "it is closed until 8:00 am Malaysia time.",
};

/** Where a finished run stands, or null when there is nothing to say. */
export function scoreLine(news: News, kind: RaceKind): string | null {
  if (!news) return null;
  if (news === "sending") return "Checking your place on the leaderboard.";
  if (news === "unanswered") return "The server has not answered yet. Look at the leaderboard later.";
  if (typeof news === "string" || !news.counted) return `Not on the leaderboard: ${WHY_NOT[typeof news === "string" ? news : news.why]}`;
  const { global, room } = news, parts: string[] = [];
  if (global) parts.push(global.improved ? `Global: ${ordinal(global.place)}.` : `Your best is still ${inWords(kind, global.best)}, ${ordinal(global.place)}.`);
  if (room) parts.push(`Room: ${ordinal(room.place)}.`);
  if (news.missed) parts.push("The global leaderboard did not answer.");
  return parts.join(" ") || "You are hidden from the global leaderboard.";
}

/** "Ali #4821" where the list has another Ali. */
export function showName({ name, number }: ScoreRow, rows: ScoreRow[]): string {
  return number !== null && rows.filter(other => other.name === name).length > 1 ? `${name} #${number}` : name;
}

export type ShownRow = { id: string; place: number; label: string; note: string; help: string; own: boolean };
export function scoreRows({ rows, own }: ScoreList, kind: RaceKind): ShownRow[] {
  const all = own ? [...rows, own] : rows;
  return all.map(row => {
    const { place, car, result, you = false } = row, label = showName(row, all), { name } = CARS[car];
    return {
      id: `place-${place}`, place, label, own: you, 
      // Drift points are only for the S15.
      note: `${kind === "drift" ? "" : car === "s70" ? "S70, " : "S15, "}${inWords(kind, result)}`,
      help: you ? `You are ${ordinal(place)} in the ${name}.` : `${ordinal(place)}: ${label} in the ${name}.`,
    };
  });
}
