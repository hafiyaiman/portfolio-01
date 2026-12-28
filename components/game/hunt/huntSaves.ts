import { CARS } from "../garage/cars.ts";
import { isCar, type CarId } from "../garage/catalog.ts";
import { NIGHT_IDS, type Night } from "./nights.ts";

const KEY = "genting_hunt_nights";
/** `best` is in seconds, `nearest` is the fewest metres that were left when it caught the player. */
export type HuntSaves = { escaped: Night[]; best: Partial<Record<Night, Partial<Record<CarId, number>>>>; nearest: Partial<Record<Night, number>>; gentle: boolean };

const record = (value: unknown) => (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

function readAll(): Record<string, unknown> {
  try {
    return record(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return {};
  }
}

/** Only what makes sense is taken over. */
export function readHunt(): HuntSaves {
  const all = readAll(), escaped = Array.isArray(all.escaped) ? all.escaped : [], bests = record(all.best), nearests = record(all.nearest);
  const saves: HuntSaves = { escaped: NIGHT_IDS.filter(night => escaped.includes(night)), best: {}, nearest: {}, gentle: all.gentle === true };
  for (const night of NIGHT_IDS) {
    const left = nearests[night];
    if (isAmount(left)) saves.nearest[night] = left;
    for (const [car, seconds] of Object.entries(record(bests[night]))) if (isCar(car) && isAmount(seconds)) (saves.best[night] ??= {})[car] = seconds;
  }
  return saves;
}

export function writeHunt(saves: HuntSaves) {
  try { localStorage.setItem(KEY, JSON.stringify(saves)); } catch { /* It still holds for this visit. */ }
}

/** A night opens when the one before it was escaped, with any car. */
export const isOpen = (saves: HuntSaves, night: Night) => night === 1 || saves.escaped.includes(night - 1 as Night);
/** The last open one. */
export const furthest = (saves: HuntSaves): Night => NIGHT_IDS.filter(night => isOpen(saves, night)).at(-1)!;

/** `opened` is the night that this escape has opened. */
export function withEscape(saves: HuntSaves, night: Night, car: CarId, seconds: number): { saves: HuntSaves; newBest: boolean; opened: Night | null } {
  const best = saves.best[night]?.[car], newBest = best === undefined || seconds < best;
  const after: HuntSaves = {
    ...saves,
    escaped: NIGHT_IDS.filter(id => id === night || saves.escaped.includes(id)),
    best: newBest ? { ...saves.best, [night]: { ...saves.best[night], [car]: seconds } } : saves.best,
  };
  return { saves: after, newBest, opened: NIGHT_IDS.find(id => isOpen(after, id) && !isOpen(saves, id)) ?? null };
}

/** `closest`: never so near before. Not for a night that was escaped, because nothing is nearer than that. */
export function withCaught(saves: HuntSaves, night: Night, left: number): { saves: HuntSaves; closest: boolean } {
  const closest = !saves.escaped.includes(night) && left < (saves.nearest[night] ?? Infinity);
  return { saves: closest ? { ...saves, nearest: { ...saves.nearest, [night]: left } } : saves, closest };
}

/** "640 m" or "1.4 km". */
export const inWords = (metres: number) => (metres < 1000 ? `${Math.ceil(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`);

/** "2:58.41". Rounded to hundredths first, so 59.999 is a whole minute. */
export function huntTime(seconds: number): string {
  const hundredths = Math.round(seconds * 100), two = (value: number) => String(value).padStart(2, "0");
  return `${Math.floor(hundredths / 6000)}:${two(Math.floor(hundredths / 100) % 60)}.${two(hundredths % 100)}`;
}

/** What the player has done in a night, with the car that is chosen. */
export function nightState(saves: HuntSaves, night: Night, car: CarId): string {
  if (!isOpen(saves, night)) return `Escape Night ${night - 1} to open`;
  const best = saves.best[night]?.[car], nearest = saves.nearest[night];
  if (best !== undefined) return `Your fastest: ${huntTime(best)} in the ${CARS[car].short}`;
  if (saves.escaped.includes(night)) return `Escaped. No time in the ${CARS[car].short} yet`;
  return `Not escaped yet${nearest === undefined ? "" : `. Closest: ${inWords(nearest)}`}`;
}
