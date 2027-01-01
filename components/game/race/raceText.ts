import { classOf, readRide, sameRide, type CarClass, type Ride } from "../garage/carClass.ts";
import { CARS, setupIn } from "../garage/cars.ts";
import { finishOf, FINISH_METRES, RACE_ROUTES } from "../multiplayer/raceRoutes.ts";
import type { EveningRow, HitTotals, Mode, RaceKind, Racer, RaceView } from "../multiplayer/raceMessages.ts";
import { since } from "../multiplayer/serverClock.ts";

export const EVENTS = { time: "Time attack", drift: "Drift race", pack: "Kelam Kabut" } as const;
export const MODE_TEXT = { arcade: "Arcade", sport: "Sport", pro: "Pro" } as const satisfies Record<Mode, string>;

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

/** The car and setup of a button, where they are not the player's own. */
export const inRide = (kind: RaceKind, own: Ride, ride: Ride) => (sameRide(own, ride) ? "" : ` in the ${CARS[ride.car].short}${kind === "drift" ? "" : ` ${setupIn(ride).name}`}`);

export const startsIn = ({ closes }: RaceView, now: number) => `Starts in ${Math.max(0, Math.ceil(-since(now, closes) / 1000))} s`;

/** `offer` is what the player would join in. */
export function popupText(race: RaceView, now: number, own: Ride, offer: Ride) {
  const { kind, route, road, by, cls } = race;
  const wet = road === "wet";
  const needsS15 = kind === "drift" && !CARS[own.car].drifts;
  return {
    title: `${by} wants to race: ${EVENT_ASKED[kind]}${cls ? `, class ${cls}` : ""}`,
    text: `${needsS15 ? `Your car scores no points.${wet ? " Wet road." : ""}` : `${RACE_ROUTES[route].way}${wet ? ", wet road" : ""}.${kind === "pack" ? ` ${PACK_HELP}` : ""}`} ${startsIn(race, now)}`,
    join: `Join${inRide(kind, own, offer)}`,
  };
}

/** The big and the small line of the clock. `time` is set from the finish line on, also while the room has not heard of it. */
export function clockText(kind: RaceKind, { elapsed, time, points, farthest, finish = FINISH_METRES }: { elapsed: number; time: number | null; points: number; farthest: number; finish?: number }): [string, string] {
  const clock = formatTime(time ?? elapsed), left = toGo(finish - farthest);
  return kind !== "drift" ? [clock, time === null ? left : "Finished"] : [formatPoints(points), `${clock}, ${time === null ? left : "finished"}`];
}

type Row = { grid: number; name: string; detail: string; you: boolean; /** For a time attack only. Null where it is not known, like `mode`. */ cls: CarClass | null; /** Not for a pack race, where all cars are alike. */ mode: Mode | null };

function driven(kind: RaceKind, { car, setup, mode }: Racer): Pick<Row, "cls" | "mode"> {
  const ride = kind === "time" ? readRide(car, setup) : null;
  return { cls: ride && classOf(ride), mode: kind === "pack" ? null : mode ?? null };
}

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
  const rows = racers.map((racer, i) => ({ grid: racer.grid, place: i + 1, name: racer.name, detail: detail(racer), you: racer.grid === own, ...driven(kind, racer) }));
  if (rows.length <= most) return rows;
  const from = Math.max(1, Math.min(at - 1, rows.length - (most - 1)));
  return [rows[0], ...rows.slice(from, from + most - 1)];
}

export function resultRows({ kind, route, racers }: RaceView, own: number | null): (Row & { place: number | null })[] {
  return racers.map((racer, i) => {
    const { grid, name, outcome, time, points, progress } = racer;
    const out = outcome === "out" || (outcome === "late" && (kind === "time" || (kind === "pack" && racers.length === 1)));
    const detail = out ? "Did not finish"
      : kind === "drift" ? `${formatPoints(points)}${outcome === "late" ? " (did not finish)" : ""}`
      : time !== null ? formatTime(time) : toGo(finishOf(route) - progress);
    return { grid, place: out ? null : i + 1, name, detail, you: grid === own, ...driven(kind, racer) };
  });
}

const ENDINGS: Record<number, string> = { 2: "2nd", 3: "3rd" };

export function resultTitle({ kind, racers }: RaceView, own: number, newBest = false): string {
  const at = racers.findIndex(({ grid }) => grid === own);
  // In a pack race who still drives at the end has a place, and points for it.
  const placed = racers[at]?.outcome === "finished" || (kind === "pack" && racers.length > 1 && racers[at]?.outcome === "late");
  if (!placed) return "You did not finish";
  if (racers.length === 1) return newBest ? `New best ${kind === "drift" ? "score" : "time"}` : "Finished";
  // Whoever is still driving can score more.
  if (kind === "drift" && racers.some(({ outcome }) => outcome === "racing")) return "Finished";
  return at === 0 ? "You won" : `You came ${ENDINGS[at + 1] ?? `${at + 1}th`}`;
}

const TIMES: Record<number, string> = { 1: "once", 2: "twice" };
const often = (count: number) => TIMES[count] ?? `${count} times`;

/** One line about the hits of a pack race: who got the most, or who gave the most when that is shared. */
export function funnyLine(totals: readonly HitTotals[], names: (grid: number) => string): string {
  const most = (what: "got" | "gave") => {
    const count = Math.max(0, ...totals.map(row => row[what])), all = totals.filter(row => row[what] === count);
    return count && all.length === 1 ? { name: names(all[0].grid), count } : null;
  };
  const hits = totals.reduce((sum, { got }) => sum + got, 0), got = most("got"), gave = most("gave");
  if (!hits) return "Nobody was hit. Too polite.";
  if (got) return `${got.name} was hit ${often(got.count)}. Sorry, ${got.name}.`;
  return gave ? `${gave.name} hit the others ${often(gave.count)}. Watch out for ${gave.name}.` : `${hits} hits, fairly shared.`;
}

/** Null after the first race, which says it by itself. */
export function eveningLine(evening: readonly EveningRow[]): string | null {
  if (evening.every(({ points, added }) => points === added)) return null;
  const { points } = evening[0], first = evening.filter(row => row.points === points).map(({ name }) => name);
  return `${first.length > 2 ? `${first.length} drivers` : first.join(" and ")} ${first.length > 1 ? "lead" : "leads"} the evening with ${points} points.`;
}
