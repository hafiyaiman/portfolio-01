import { create } from "zustand";
import type { CarId } from "../garage/catalog.ts";
import { ownKey } from "../multiplayer/connection.ts";
import { parseAwasReply, parseScoreNews, type AwasReply, type ScoreList } from "../multiplayer/scoreMessages.ts";
import { useRoomStore } from "../multiplayer/useRoomStore.ts";
import { ask, troubleOf } from "../scores/scores.ts";
import { aheadText, everyRow, ordinal, showName } from "../scores/scoreText.ts";
import type { News, Trouble } from "../scores/useScoreStore.ts";
import type { Saman } from "./samanText.ts";

type BoardState = { status: "loading" | "ready" | Trouble; reply: AwasReply | null; /** What the server said about the last summons. */ news: News; /** The leaderboard opens at the cameras. */ wanted: boolean };
export const useAwasBoard = create<BoardState>(() => ({ status: "loading", reply: null, news: null, wanted: false }));

export const kmhText = (kmh: number) => `${kmh.toFixed(1)} km/h`;

let told = 0;
/** Tells the server of a speed that was caught. */
export async function reportSpeed({ id, kmh }: Saman, car: CarId) {
  told = id;
  useAwasBoard.setState({ news: "sending" });
  const news = await ask({ t: "awas", key: ownKey(), name: useRoomStore.getState().name, car, kmh }).then(answer => parseScoreNews(answer) ?? "failed" as const, troubleOf);
  if (told === id) useAwasBoard.setState({ news });
}

let loading = 0;
export async function loadSpeeds() {
  const turn = ++loading;
  useAwasBoard.setState({ status: "loading" });
  const next = await ask({ t: "awas-list", key: ownKey() }).then(answer => {
    const reply = parseAwasReply(answer);
    return reply ? { status: "ready" as const, reply } : { status: "failed" as const };
  }, error => ({ status: troubleOf(error) }));
  if (turn === loading) useAwasBoard.setState(next);
}

/** Where the last speed stands, or null when there is nothing to say. */
export function speedLine(news: News): string | null {
  if (!news) return null;
  if (news === "sending") return "Checking your place on the AWAS leaderboard.";
  if (typeof news === "string") return news === "daily" ? "The AWAS leaderboard is closed until 8:00 am Malaysia time." : "Not on the AWAS leaderboard: no connection to the server.";
  if (!news.counted) return `Not on the AWAS leaderboard: ${news.why === "blocked" ? "this player is blocked." : "the server did not accept this speed."}`;
  if (!news.global) return "You are hidden from the AWAS leaderboard.";
  const { improved, place, best } = news.global;
  return improved ? `AWAS leaderboard: ${ordinal(place)}.` : `Your fastest is still ${kmhText(best)}, ${ordinal(place)}.`;
}

/** "7th of 23. 4.4 km/h behind Farah." */
export function speedStanding(list: ScoreList): string {
  const rows = everyRow(list), at = rows.findIndex(({ you }) => you), mine = rows[at], above = rows[at - 1];
  if (!mine) return "";
  const where = `${ordinal(mine.place)}${list.of === undefined ? "" : ` of ${list.of}`}.`;
  return above?.place === mine.place - 1 ? `${where} ${aheadText(above, mine)} km/h behind ${showName(above, rows)}.` : where;
}
