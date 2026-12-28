import { create } from "zustand";
import type { ListReply, ScoreList, ScoreNews } from "../multiplayer/scoreMessages.ts";

/** "daily": the server's free allowance for today is used up. */
export type Trouble = "failed" | "daily";
/** What the result card says about the finished run. */
export type News = ScoreNews | "sending" | /** It was told, and may have counted. */ "unanswered" | Trouble | null;
/** The list that a run alone stands on: of all cars when it was the best, else of its car. */
export type Around = { all: ScoreList | null; inCar: ScoreList | null };
type ScoreState = { news: News; around: Around | null; status: "loading" | "ready" | Trouble; lists: ListReply | null; /** The server knows lists of one car. */ perCar: boolean; /** The server knows wet lists. Null until it has said so. */ roads: boolean | null };
export const useScoreStore = create<ScoreState>(() => ({ news: null, around: null, status: "loading", lists: null, perCar: false, roads: null }));

const ANSWER_WITHIN_MS = 15_000;
let waiting: { race: number; timer: ReturnType<typeof setTimeout> } | null = null;

/** This player has finished a race in a room, and the room will say how it counts. */
export function waitForRoomScore(race: number) {
  clearTimeout(waiting?.timer);
  useScoreStore.setState({ news: "sending", around: null });
  waiting = { race, timer: setTimeout(() => useScoreStore.setState({ news: "unanswered" }), ANSWER_WITHIN_MS) };
}

/** May come late, after a lost connection. */
export function hearRoomScore(race: number, news: ScoreNews) {
  if (waiting?.race !== race) return;
  forgetRoomScore();
  useScoreStore.setState({ news });
}

export function forgetRoomScore() {
  clearTimeout(waiting?.timer);
  waiting = null;
}
