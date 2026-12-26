import type { CarId } from "../garage/catalog.ts";
import type { RaceKind } from "../multiplayer/raceMessages.ts";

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

export function readBests(car: CarId): Bests {
  const saved = readAll()[car] as Record<string, unknown> | undefined, bests: Bests = {};
  for (const kind of ["time", "drift"] as const) {
    const value = saved?.[kind];
    if (typeof value === "number" && value > 0) bests[kind] = value;
  }
  return bests;
}

/** True when it is a new best. */
export function keepBest(car: CarId, kind: RaceKind, result: number): boolean {
  const bests = readBests(car), best = bests[kind];
  if (result <= 0 || (best !== undefined && (kind === "time" ? result >= best : result <= best))) return false;
  try { localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [car]: { ...bests, [kind]: result } })); } catch { /* Not kept. */ }
  return true;
}
