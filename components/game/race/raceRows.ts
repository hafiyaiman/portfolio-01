import type { RaceKind } from "../multiplayer/raceMessages.ts";
import type { PauseRow } from "../ui/PauseMenuView";
import type { Bests } from "./bests.ts";
import { formatPoints, formatTime } from "./raceText.ts";
import type { RaceScreen } from "./useRaceStore.ts";

type Now = {
  view: RaceScreen | null;
  startable: boolean;
  /** Of the race that is asked about. */
  kind: RaceKind | null;
  /** In a room, so friends are asked. */
  together: boolean;
  drifts: boolean;
  bests: Bests;
};
type Actions = { start(kind: RaceKind): void; join(): void; leave(): void };

/** Rows of the Drive page: `first` go on top, `events` after recovering the car. */
export function raceRows({ view, startable, kind, together, drifts, bests }: Now, { start, join, leave }: Actions): { first: PauseRow[]; events: PauseRow[] } {
  if (view === "racing" || view === "waiting") return { first: [], events: [{ label: "Leave race", help: "Stop racing and drive on freely.", run: leave }] };
  const event = (label: string, kind: RaceKind, note: string | undefined, aim: string): PauseRow => startable
    ? { label, note, help: `Genting Sempah to the resort, ${aim}.${together ? " Your friends are asked to join." : ""}`, run: () => start(kind) }
    : { label, note, help: "Wait for the race to end.", unavailable: true, run: () => {} };
  return {
    first: view !== "asking" ? [] : [{
      label: "Join race", run: join,
      help: kind === "drift" && !drifts ? "The S70 cannot score drift points. You join in your S15." : "Sempah to the resort. You are moved to the start line.",
    }],
    events: [
      event("Time attack", "time", bests.time === undefined ? undefined : formatTime(bests.time), "against the clock"),
      event("Drift race", "drift", bests.drift === undefined ? undefined : formatPoints(bests.drift), "for the most drift points"),
    ],
  };
}
