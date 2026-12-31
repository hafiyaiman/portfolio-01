import { LEVELS, type Level } from "./levels.ts";
import { LAYOUT_VERSION } from "./tandemLine.ts";

const KEY = "genting_tandem";
/** `best` holds the most points over two runs. */
export type TandemSaves = { beaten: Level[]; best: Partial<Record<Level | "friend", number>> };

const record = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>;

/** Only what makes sense is taken over. Points from another layout cannot be compared, but whoever was beaten stays beaten. */
export function readTandem(): TandemSaves {
  let all: Record<string, unknown> = {};
  try { all = record(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { /* As if nothing was kept. */ }
  const beaten = Array.isArray(all.beaten) ? all.beaten : [], bests = all.layout === LAYOUT_VERSION ? record(all.best) : {}, saves: TandemSaves = { beaten: LEVELS.filter(level => beaten.includes(level)), best: {} };
  for (const id of [...LEVELS, "friend"] as const) { const points = bests[id]; if (typeof points === "number" && Number.isFinite(points) && points > 0) saves.best[id] = points; }
  return saves;
}
export function writeTandem(saves: TandemSaves) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...saves, layout: LAYOUT_VERSION })); } catch { /* It still holds for this visit. */ }
}

/** A driver opens when the one before was beaten. */
export const isOpen = (saves: TandemSaves, level: Level) => { const at = LEVELS.indexOf(level); return at === 0 || saves.beaten.includes(LEVELS[at - 1]); };
/** The next one to beat, or the last one of all. */
export const nextUp = (saves: TandemSaves): Level => LEVELS.find(level => isOpen(saves, level) && !saves.beaten.includes(level)) ?? LEVELS[LEVELS.length - 1];

/** `opened` is the driver that this result has opened. */
export function withResult(saves: TandemSaves, against: Level | "friend", points: number, target: number): { saves: TandemSaves; beat: boolean; newBest: boolean; opened: Level | null } {
  const beat = against !== "friend" && points >= target, newBest = points > (saves.best[against] ?? 0);
  const after: TandemSaves = { beaten: beat ? LEVELS.filter(level => level === against || saves.beaten.includes(level)) : saves.beaten, best: newBest ? { ...saves.best, [against]: points } : saves.best };
  return { saves: after, beat, newBest, opened: LEVELS.find(level => isOpen(after, level) && !isOpen(saves, level)) ?? null };
}
