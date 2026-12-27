import type { CarId } from "../garage/catalog.ts";
import type { RaceKind } from "../multiplayer/raceMessages.ts";
import { boardOf, type RouteId } from "../multiplayer/raceRoutes.ts";

const KEY = "genting_drift_bests";
export type Bests = { [kind in RaceKind]?: number };

function readAll(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return value && typeof value === "object" ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** Of one car on one route. */
export function readBests(car: CarId, route: RouteId): Bests {
  const saved = readAll()[car] as Record<string, unknown> | undefined, bests: Bests = {};
  for (const kind of ["time", "drift"] as const) {
    const value = saved?.[boardOf(kind, route)];
    if (typeof value === "number" && value > 0) bests[kind] = value;
  }
  return bests;
}

/** True when it is a new best. */
export function keepBest(car: CarId, kind: RaceKind, route: RouteId, result: number): boolean {
  const best = readBests(car, route)[kind];
  if (result <= 0 || (best !== undefined && (kind === "time" ? result >= best : result <= best))) return false;
  const all = readAll();
  try { localStorage.setItem(KEY, JSON.stringify({ ...all, [car]: { ...all[car] as object | undefined, [boardOf(kind, route)]: result } })); } catch { /* Not kept. */ }
  return true;
}
