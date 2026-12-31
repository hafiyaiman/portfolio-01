import type { CarClass, Ride } from "../garage/carClass.ts";
import type { CarId } from "../garage/catalog.ts";
import { ownKey, scoresUrl } from "../multiplayer/connection.ts";
import { START_METRES, type RouteId } from "../multiplayer/raceRoutes.ts";
import { parseListReply, parseScoreNews, type ListReply, type ScoreRequest } from "../multiplayer/scoreMessages.ts";
import type { Road } from "../multiplayer/raceMessages.ts";
import type { ScoredRun } from "../race/raceRun.ts";
import { forgetRoomScore, useScoreStore, type News, type Trouble } from "./useScoreStore.ts";

export { hearRoomScore, waitForRoomScore } from "./useScoreStore.ts";

const ANSWER_WITHIN_MS = 8000, REPORT_EVERY_METRES = 1000;
const set = useScoreStore.setState;

class ScoreError extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble) {
    super(trouble);
    this.trouble = trouble;
  }
}
const troubleOf = (error: unknown): Trouble => (error instanceof ScoreError ? error.trouble : "failed");

/** Plain text, so that the browser need not ask the server for permission first. */
async function ask(message: ScoreRequest): Promise<unknown> {
  const response = await fetch(scoresUrl(), { method: "POST", body: JSON.stringify(message), signal: AbortSignal.timeout(ANSWER_WITHIN_MS) });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ScoreError((answer as { error?: unknown } | null)?.error === "daily" ? "daily" : "failed");
  return answer;
}

/** The run driven alone. The server times it too, so it hears of the start, of every kilometre and of the finish. */
let solo: { run: ScoredRun; /** Null: the server cannot count it. */ id: Promise<string | null>; told: number; finished: boolean } | null = null;

async function begin(run: ScoredRun, { car, setup }: Ride): Promise<string | null> {
  const answer = await ask({ t: "start", key: ownKey(), kind: run.kind, route: run.route, road: run.road, car, setup }) as { run?: unknown; road?: unknown } | null;
  if (typeof answer?.run !== "string") throw new ScoreError("failed");
  // An older server would put it among the dry ones.
  return run.road === "wet" && answer.road !== "wet" ? null : answer.run;
}

/** Called often from Go on, and asks the server now and then. */
export function followSolo(run: ScoredRun, ride: Ride, name: string) {
  if (solo?.run !== run) {
    solo = { run, id: begin(run, ride), told: START_METRES, finished: false };
    // It is told on the result card, not while driving.
    solo.id.catch(() => {});
    forgetRoomScore();
    set({ news: null, around: null });
  }
  const mine = solo, points = Math.round(run.points), key = ownKey();
  if (mine.finished) return;
  if (run.time === null) {
    if (run.farthest - mine.told < REPORT_EVERY_METRES) return;
    const metres = mine.told = Math.round(run.farthest * 10) / 10;
    // One that gets lost is made up for by the next.
    mine.id.then(id => id && ask({ t: "progress", key, run: id, metres, points })).catch(() => {});
    return;
  }
  mine.finished = true;
  const time = Math.round(run.time);
  set({ news: "sending" });
  mine.id.then(
    (id): News | Promise<News> => id === null ? { counted: false, why: "unchecked" } : ask({ t: "finish", key, run: id, name, time, points, ...(run.mode && { mode: run.mode }) }).then(answer => parseScoreNews(answer) ?? "failed", error => (troubleOf(error) === "daily" ? "daily" : "unanswered")),
    troubleOf,
  )
    .then(async news => {
      if (solo !== mine) return;
      set({ news });
      if (!news || typeof news === "string" || !news.counted || !news.global) return;
      const { improved } = news.global, lists = await fetchList(null, run.route, improved ? undefined : ride.car, run.road);
      if (solo !== mine || !lists) return;
      const list = lists.global[run.kind];
      set({ around: { all: improved ? list : null, inCar: improved ? null : list } });
    });
}

/** A race in a room has begun, so no answer about a run alone belongs on its card. */
export const endSoloScore = () => { solo = null; };

let loading = 0, loaded = "";
/** What the page looks at now. */
let looksAt: { room: string | null; route: RouteId; car?: CarId; road?: Road } = { room: null, route: "full" };

async function askList(room: string | null, route: RouteId, car?: CarId, road: Road = "dry", cls?: CarClass | null): Promise<ListReply> {
  const lists = parseListReply(await ask({ t: "list", key: ownKey(), route, road, ...(room && { room }), ...(car && { car }), ...(cls && { cls }) }));
  if (!lists) throw new ScoreError("failed");
  return lists;
}

/** An older server answers with the dry lists, or with those open to all, whatever was asked. */
const fits = (lists: ListReply, road: Road, cls: CarClass | null = null) => (lists.road ?? "dry") === road && (lists.cls ?? null) === cls;

/** Only fetches, for who shows a list of their own. Null when the server cannot be reached or has no such list. */
export const fetchList = (room: string | null, route: RouteId, car?: CarId, road: Road = "dry", cls: CarClass | null = null): Promise<ListReply | null> => askList(room, route, car, road, cls).then(lists => (fits(lists, road, cls) ? lists : null), () => null);

/** Both leaderboards of a route, or only the global one without a room. With a car, only the results in it. */
export async function loadScores(room: string | null, route: RouteId, car?: CarId, road: Road = "dry") {
  const turn = ++loading, wanted = `${room} ${route} ${car} ${road}`;
  set({ status: "loading", ...(wanted !== loaded && { lists: null }) });
  loaded = wanted;
  looksAt = { room, route, car, road };
  try {
    const lists = await askList(room, route, car, road), known = { perCar: lists.global.time.of !== undefined, roads: lists.road !== undefined };
    if (turn !== loading) return;
    // Without wet lists the page turns to the dry ones, and asks again.
    set(fits(lists, road) ? { status: "ready", lists, ...known } : { lists: null, ...known });
  } catch (error) {
    if (turn === loading) set({ status: troubleOf(error) });
  }
}

let telling = false;

/** Whether this player is on the global leaderboard. False when the server could not be told. */
export async function showMe(show: boolean): Promise<boolean> {
  const mark = (shown: boolean) => set(({ lists }) => ({ lists: lists && { ...lists, shown } }));
  // Pressed again meanwhile, the answers could arrive in the wrong order.
  if (telling) return true;
  telling = true;
  mark(show);
  try {
    await ask({ t: "show", key: ownKey(), show });
  } catch {
    mark(!show);
    return false;
  } finally {
    telling = false;
  }
  // The page may have turned to another route while the server was told.
  await loadScores(looksAt.room, looksAt.route, looksAt.car, looksAt.road);
  return true;
}
