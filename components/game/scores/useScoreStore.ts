import { create } from "zustand";
import type { ListReply, ScoreList, ScoreNews } from "../multiplayer/scoreMessages.ts";

/** "daily": the server's free allowance for today is used up. */
export type Trouble = "failed" | "daily";
/** What the result card says about the finished run. */
export type News = ScoreNews | "sending" | /** It was told, and may have counted. */ "unanswered" | Trouble | null;
/** The list that a run alone stands on: of its class where it has one, else of all cars when it was the best, else of its car. */
export type Around = { all: ScoreList | null; inCar: ScoreList | null; inClass?: ScoreList };
type ScoreState = { news: News; around: Around | null; status: "loading" | "ready" | Trouble; lists: ListReply | null; /** Which lists were asked for last. */ wanted: string; /** The server knows lists of one car. */ perCar: boolean; /** The server knows wet lists. Null until it has said so. */ roads: boolean | null; /** The leaderboard's server knows classes. Null until it has said so. The room's has its own word in useRoomStore. */ classes: boolean | null };
export const useScoreStore = create<ScoreState>(() => ({ news: null, around: null, status: "loading", lists: null, wanted: "", perCar: false, roads: null, classes: null }));

/** What the leaderboard may show under a heading: nothing that was asked for under another one. */
export const boardOf = ({ status, lists, wanted }: ScoreState, key: string): Pick<ScoreState, "status" | "lists"> => (wanted === key ? { status, lists } : { status: "loading", lists: null });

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
