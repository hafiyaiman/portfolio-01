import type { CarId, SetupId } from "../garage/catalog.ts";
import type { ScoredKind, Road } from "../multiplayer/raceMessages.ts";
import { boardOf, type RouteId } from "../multiplayer/raceRoutes.ts";

const KEY = "genting_drift_bests";
export type Bests = { [kind in ScoredKind]?: number };

function readAll(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return value && typeof value === "object" ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** A setup's bests stand beside those of its car, which are also the ones saved before setups were told apart. */
const entryOf = (car: CarId, setup?: SetupId) => (setup ? `${car}:${setup}` : car);

/** Of one car, or one of its setups, on one route, dry or wet. */
export function readBests(car: CarId, route: RouteId, road: Road, setup?: SetupId): Bests {
  const saved = readAll()[entryOf(car, setup)] as Record<string, unknown> | undefined, bests: Bests = {};
  for (const kind of ["time", "drift"] as const) {
    const value = saved?.[boardOf(kind, route, road)];
    if (typeof value === "number" && value > 0) bests[kind] = value;
  }
  return bests;
}

/** Keeps it for the car and for the setup, where it beats them. True when it is a new best of the car. */
export function keepBest(car: CarId, kind: ScoredKind, route: RouteId, road: Road, result: number, setup?: SetupId): boolean {
  if (result <= 0) return false;
  const beats = (of?: SetupId) => {
    const best = readBests(car, route, road, of)[kind];
    return best === undefined || (kind === "time" ? result < best : result > best);
  };
  const newBest = beats(), all = readAll(), board = boardOf(kind, route, road);
  const better = [...(newBest ? [car] : []), ...(setup && beats(setup) ? [entryOf(car, setup)] : [])];
  if (better.length) {
    for (const entry of better) all[entry] = { ...all[entry] as object | undefined, [board]: result };
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* Not kept. */ }
  }
  return newBest;
}
