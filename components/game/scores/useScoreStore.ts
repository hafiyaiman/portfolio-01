import { create } from "zustand";
import type { ListReply, ScoreNews } from "../multiplayer/scoreMessages.ts";

/** "daily": the server's free allowance for today is used up. */
export type Trouble = "failed" | "daily";
/** What the result card says about the finished run. */
export type News = ScoreNews | "sending" | /** It was told, and may have counted. */ "unanswered" | Trouble | null;
type ScoreState = { news: News; status: "loading" | "ready" | Trouble; lists: ListReply | null };
export const useScoreStore = create<ScoreState>(() => ({ news: null, status: "loading", lists: null }));

const ANSWER_WITHIN_MS = 15_000;
let waiting: { race: number; timer: ReturnType<typeof setTimeout> } | null = null;

/** This player has finished a race in a room, and the room will say how it counts. */
export function waitForRoomScore(race: number) {
  clearTimeout(waiting?.timer);
  useScoreStore.setState({ news: "sending" });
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
