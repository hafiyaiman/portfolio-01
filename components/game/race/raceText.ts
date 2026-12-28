import { finishOf, FINISH_METRES, RACE_ROUTES } from "../multiplayer/raceRoutes.ts";
import type { RaceKind, Racer, RaceView } from "../multiplayer/raceMessages.ts";
import { since } from "../multiplayer/serverClock.ts";

export const EVENTS = { time: "Time attack", drift: "Drift race", pack: "Kelam Kabut" } as const;

export const formatPoints = (points: number) => Math.round(points).toLocaleString("en-US");

/** "04:12.6". Cut off, so a time never looks slower than it was. */
export function formatTime(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100)), two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(tenths / 600))}:${two(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
}

/** The metres still to drive. */
export const toGo = (metres: number) => `${Math.round(metres) < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`} to go`;

/** What to do in it, for who has not raced it yet. */
const PACK_HELP = "Grab packs, use them on your friends.";
const EVENT_ASKED = { ...EVENTS, drift: "Drift" };

export function popupText({ kind, route, road, by, closes }: RaceView, now: number, drifts: boolean) {
  const wet = road === "wet";
  const seconds = Math.max(0, Math.ceil(-since(now, closes) / 1000)), needsS15 = kind === "drift" && !drifts;
  return {
    title: `${by} wants to race: ${EVENT_ASKED[kind]}`,
    text: `${needsS15 ? `Your car scores no points.${wet ? " Wet road." : ""}` : `${RACE_ROUTES[route].way}${wet ? ", wet road" : ""}.${kind === "pack" ? ` ${PACK_HELP}` : ""}`} Starts in ${seconds} s`,
    join: needsS15 ? "Join in the S15" : "Join",
  };
}

/** The big and the small line of the clock. `time` is set from the finish line on, also while the room has not heard of it. */
export function clockText(kind: RaceKind, { elapsed, time, points, farthest, finish = FINISH_METRES }: { elapsed: number; time: number | null; points: number; farthest: number; finish?: number }): [string, string] {
  const clock = formatTime(time ?? elapsed), left = toGo(finish - farthest);
  return kind !== "drift" ? [clock, time === null ? left : "Finished"] : [formatPoints(points), `${clock}, ${time === null ? left : "finished"}`];
}

type Row = { grid: number; name: string; detail: string; you: boolean };

/** Who is where while driving. With room for four: the first, and those around you. `order` is that of the referee of a pack race, who sees every car many times a second. What the players report themselves is seconds older, so no distances stand beside it. */
export function listRows({ kind, racers: told }: RaceView, own: number, most: 4 | 8, order: readonly number[] | null = null): (Row & { place: number })[] {
  const rank = ({ grid, outcome }: Racer) => (outcome === "finished" ? -1 : outcome === "out" ? told.length + 1 : order!.includes(grid) ? order!.indexOf(grid) : told.length);
  const racers = order ? [...told].sort((a, b) => rank(a) - rank(b)) : told;
  const at = Math.max(0, racers.findIndex(({ grid }) => grid === own)), mine = racers[at];
  const detail = ({ grid, outcome, time, points, progress }: Racer) => {
    if (outcome === "out") return "Out";
    if (kind === "drift") return formatPoints(points);
    if (time !== null) return formatTime(time);
    if (order) return "";
    const metres = Math.round(progress - mine.progress);
    return grid === own ? "" : `${metres < 0 ? "" : "+"}${metres} m`;
  };
  const rows = racers.map((racer, i) => ({ grid: racer.grid, place: i + 1, name: racer.name, detail: detail(racer), you: racer.grid === own }));
  if (rows.length <= most) return rows;
  const from = Math.max(1, Math.min(at - 1, rows.length - (most - 1)));
  return [rows[0], ...rows.slice(from, from + most - 1)];
}

export function resultRows({ kind, route, racers }: RaceView, own: number | null): (Row & { place: number | null })[] {
  return racers.map(({ grid, name, outcome, time, points, progress }, i) => {
    const out = outcome === "out" || (kind !== "drift" && outcome === "late");
    const detail = out ? "Did not finish"
      : kind === "drift" ? `${formatPoints(points)}${outcome === "late" ? " (did not finish)" : ""}`
      : time !== null ? formatTime(time) : toGo(finishOf(route) - progress);
    return { grid, place: out ? null : i + 1, name, detail, you: grid === own };
  });
}

const ENDINGS: Record<number, string> = { 2: "2nd", 3: "3rd" };

export function resultTitle({ kind, racers }: RaceView, own: number, newBest = false): string {
  const at = racers.findIndex(({ grid }) => grid === own);
  if (racers[at]?.outcome !== "finished") return "You did not finish";
  if (racers.length === 1) return newBest ? `New best ${kind === "drift" ? "score" : "time"}` : "Finished";
  // Whoever is still driving can score more.
  if (kind === "drift" && racers.some(({ outcome }) => outcome === "racing")) return "Finished";
  return at === 0 ? "You won" : `You came ${ENDINGS[at + 1] ?? `${at + 1}th`}`;
}
